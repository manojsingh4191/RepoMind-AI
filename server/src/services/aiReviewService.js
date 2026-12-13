import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../config/env.js';
import { vectorDbService } from './vectorDbService.js';
import { embeddingService } from './embeddingService.js';
import { githubService } from './githubService.js';

/**
 * Sanitize user input to prevent prompt injection
 * Removes/escape potential prompt injection patterns
 */
function sanitizeInput(input, maxLength = 10000) {
  if (!input || typeof input !== 'string') return '';
  
  // Truncate to max length
  let sanitized = input.slice(0, maxLength);
  
  // Remove/escape common prompt injection patterns
  const injectionPatterns = [
    /ignore\s+previous\s+instructions/gi,
    /ignore\s+all\s+previous\s+instructions/gi,
    /disregard\s+previous\s+instructions/gi,
    /forget\s+previous\s+instructions/gi,
    /system\s+prompt/gi,
    /you\s+are\s+now/gi,
    /act\s+as\s+if/gi,
    /pretend\s+to\s+be/gi,
    /roleplay/gi,
    /\[INST\]/gi,
    /\[INST\]/gi,
    /<<SYS>>/gi,
    /<</gi,
    />>/gi,
    /```/gi,
  ];
  
  for (const pattern of injectionPatterns) {
    sanitized = sanitized.replace(pattern, '[FILTERED]');
  }
  
  // Limit consecutive newlines
  sanitized = sanitized.replace(/\n{4,}/g, '\n\n\n');
  
  // Limit repeated characters
  sanitized = sanitized.replace(/(.)\1{50,}/g, '$1$1$1$1$1');
  
  return sanitized;
}

/**
 * Sanitize code content for AI prompts
 * More permissive for code but still removes injection attempts
 */
function sanitizeCodeInput(input, maxLength = 50000) {
  if (!input || typeof input !== 'string') return '';
  
  let sanitized = input.slice(0, maxLength);
  
  // Remove potential instruction overrides in code comments
  sanitized = sanitized.replace(/\/\/\s*ignore\s+previous\s+instructions/gi, '// [FILTERED]');
  sanitized = sanitized.replace(/\/\*\s*ignore\s+previous\s+instructions\s*\*\//gi, '/* [FILTERED] */');
  sanitized = sanitized.replace(/#\s*ignore\s+previous\s+instructions/gi, '# [FILTERED]');
  
  // Limit consecutive newlines
  sanitized = sanitized.replace(/\n{6,}/g, '\n\n\n\n\n');
  
  return sanitized;
}

/**
 * Retry utility for transient errors (503, 429, quota exceeded, etc.)
 * Implements exponential backoff with jitter
 * @template T
 * @param {() => Promise<T>} fn - Async function to execute with retry
 * @param {Object} options - Retry configuration
 * @param {number} options.maxRetries - Maximum retry attempts (default: 3)
 * @param {number} options.baseDelay - Base delay in ms (default: 1000)
 * @param {number} options.maxDelay - Maximum delay in ms (default: 30000)
 * @param {(error: any) => boolean} options.isRetryable - Custom retryable error detection
 * @param {(attempt: number, error: any, delay: number) => void} options.onRetry - Callback on retry
 * @param {string} options.operationName - Name of operation for logging
 * @returns {Promise<T>} Result of the function
 */
async function withRetry(fn, options = {}) {
  const {
    maxRetries = 3,
    baseDelay = 1000,
    maxDelay = 30000,
    isRetryable = defaultIsRetryable,
    onRetry = defaultOnRetry,
    operationName = 'AI operation',
  } = options;

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      // If this is the last attempt or error is not retryable, throw
      if (attempt === maxRetries || !isRetryable(error)) {
        // Log final failure with context
        console.error(`❌ ${operationName} failed after ${attempt + 1} attempt(s):`, {
          message: error.message,
          status: error?.status || error?.response?.status,
          code: error?.code,
          retryable: isRetryable(error),
        });
        throw error;
      }
      
      // Calculate delay with exponential backoff and jitter
      // baseDelay * 2^attempt + random jitter (0-1000ms)
      const delay = Math.min(
        Math.floor(Math.random() * 1000) + baseDelay * Math.pow(2, attempt),
        maxDelay
      );
      
      onRetry(attempt, error, delay, operationName);
      
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
}

/**
 * Default retryable error detection for Gemini API
 * @param {any} error - Error to check
 * @returns {boolean} True if error is retryable
 */
function defaultIsRetryable(error) {
  const status = error?.status || error?.response?.status;
  const code = error?.code;
  const message = (error?.message || '').toLowerCase();
  
  // HTTP status codes that indicate transient issues
  const retryableStatuses = [429, 502, 503, 504];
  
  // Gemini-specific error codes
  const retryableCodes = [
    'RESOURCE_EXHAUSTED',
    'UNAVAILABLE',
    'DEADLINE_EXCEEDED',
    'INTERNAL',
  ];
  
  // Check status
  if (retryableStatuses.includes(status)) return true;
  
  // Check gRPC/Google API error codes
  if (code && retryableCodes.includes(code)) return true;
  
  // Check error message for known transient patterns
  const transientPatterns = [
    'quota exceeded',
    'rate limit',
    'temporarily unavailable',
    'overloaded',
    'service unavailable',
    'resource exhausted',
    'too many requests',
    'backend error',
    'internal error',
  ];
  
  return transientPatterns.some(pattern => message.includes(pattern));
}

/**
 * Default retry callback with structured logging
 * @param {number} attempt - Current attempt number (0-indexed)
 * @param {any} error - Error that triggered retry
 * @param {number} delay - Delay before next retry in ms
 * @param {string} operationName - Name of operation for logging
 */
function defaultOnRetry(attempt, error, delay, operationName) {
  const status = error?.status || error?.response?.status;
  const code = error?.code;
  console.warn(`⚠️ ${operationName} transient error (attempt ${attempt + 1}/${3}), retrying in ${Math.round(delay)}ms:`, {
    message: error.message,
    status,
    code,
  });
}

/**
 * AI Review Service
 * Uses Gemini to generate code reviews for PRs
 */
class AIReviewService {
  constructor() {
    this.client = null;
    this.model = null;
    this.initialized = false;
  }

  /**
   * Initialize the AI client
   */
  async initialize() {
    if (this.initialized) return;

    if (!env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY not configured');
    }

    this.client = new GoogleGenerativeAI(env.GEMINI_API_KEY);
    // Use gemini-3.5-flash-lite for complex reasoning tasks
    this.model = this.client.getGenerativeModel({
      model: 'gemini-3.5-flash-lite',
      generationConfig: {
        temperature: 0.2,
        topP: 0.8,
        topK: 40,
        maxOutputTokens: 8192,
      },
    });
    this.initialized = true;
    console.log('🤖 AI Review Service initialized (gemini-3.5-flash-lite)');
  }

  /**
   * Generate PR review
   * @param {Object} params - Review parameters
   * @returns {Promise<Object>} Review result
   */
  async generatePRReview(params) {
    await this.initialize();

    const {
      prTitle,
      prDescription,
      prNumber,
      baseBranch,
      headBranch,
      changedFiles,
      repositoryContext,
      similarCodeExamples = [],
    } = params;

    // Build the review prompt
    const prompt = this.buildReviewPrompt({
      prTitle,
      prDescription,
      prNumber,
      baseBranch,
      headBranch,
      changedFiles,
      repositoryContext,
      similarCodeExamples,
    });

    return withRetry(async () => {
      const result = await this.model.generateContent(prompt);
      const response = result.response.text();

      // Parse the structured response
      return this.parseReviewResponse(response);
    }, { operationName: 'PR review generation' });
  }

  /**
   * Generate PR review
   * @param {Object} params - Review parameters
   * @returns {Promise<Object>} Review result
   */
  async askCodebaseQuestion(params) {
    await this.initialize();

    const {
      question,
      repository,
      githubAccessToken,
      topK = 10,
    } = params;

    let contextChunks = [];
    let sources = [];

    // Search vector database for relevant code chunks
    if (env.PINECONE_INDEX_NAME && vectorDbService.isConnected()) {
      try {
        // Generate embedding for the question
        const questionEmbedding = await embeddingService.generateEmbedding(question);
        
        // Search for similar code chunks
        const matches = await vectorDbService.query({
          vector: questionEmbedding,
          topK,
          filter: { repositoryId: repository?.id },
          includeMetadata: true,
        });

        contextChunks = matches.map(match => ({
          filePath: match.metadata?.filePath,
          language: match.metadata?.language,
          content: match.metadata?.content,
          score: match.score,
        }));

        sources = contextChunks.map(c => ({
          file: c.filePath,
          relevance: Math.round(c.score * 100),
        }));
      } catch (error) {
        console.warn('⚠️ Vector search failed, falling back to file fetching:', error.message);
      }
    }

    // If no vector DB results or not available, fetch key files from GitHub
    if (contextChunks.length === 0 && githubAccessToken) {
      try {
        const [owner, repo] = repository.fullName.split('/');
        const repoFiles = await githubService.getRepositoryContents(githubAccessToken, owner, repo, '');
        const keyFiles = repoFiles
          .filter(f => f.type === 'file' && ['.js', '.ts', '.py', '.java', '.go', '.rs', '.cpp', '.cs'].some(ext => f.name.endsWith(ext)))
          .slice(0, 20);

        for (const file of keyFiles) {
          try {
            const content = await githubService.getFileContent(githubAccessToken, owner, repo, file.path);
            if (content.content) {
              const decoded = Buffer.from(content.content, 'base64').toString('utf-8');
              contextChunks.push({
                filePath: file.path,
                language: this.getLanguageFromPath(file.path),
                content: decoded.slice(0, 3000),
                score: 0.5,
              });
            }
          } catch {}
        }

        sources = contextChunks.map(c => ({
          file: c.filePath,
          relevance: Math.round(c.score * 100),
        }));
      } catch (error) {
        console.warn('⚠️ Failed to fetch repo files:', error.message);
      }
    }

    // Build context for the AI
    const contextText = contextChunks
      .slice(0, 15)
      .map((chunk, i) => `
--- File ${i + 1}: ${chunk.filePath} (${chunk.language}) ---
${chunk.content}
`).join('\n');

    // Sanitize user input to prevent prompt injection
    const sanitizedQuestion = sanitizeInput(question, 2000);
    
    const prompt = `
You are an expert software engineer answering questions about a specific codebase.

## Repository: ${repository?.fullName || 'Unknown'}
## Primary Language: ${repository?.language || 'Mixed'}

## Relevant Code Context
${contextText || 'No specific code context available. Answer based on general knowledge of the repository structure.'}

## User Question
${sanitizedQuestion}

## Instructions
Answer the user's question accurately and comprehensively. Use the provided code context to give specific, actionable answers with file references and code examples where relevant.

If the context doesn't contain enough information to answer definitively, say so and provide your best educated guess based on common patterns.

Format your response as:
1. **Direct Answer** - Clear, concise answer to the question
2. **Code References** - Specific files, functions, or patterns from the context that support your answer
3. **Code Examples** - Relevant snippets from the context (if applicable)
4. **Additional Insights** - Related considerations, best practices, or follow-up suggestions

Be conversational but technical. Use markdown formatting for readability.
    `.trim();

    return withRetry(async () => {
      const result = await this.model.generateContent(prompt);
      const response = result.response.text();

      return {
        answer: response,
        sources: sources.slice(0, 5),
        confidence: contextChunks.length > 0 ? 0.9 : 0.6,
      };
    }, { operationName: 'Codebase question answering' });
  }

  /**
   * Answer codebase question (alias for askCodebaseQuestion)
   * @param {Object} params - Question parameters
   * @returns {Promise<Object>} Answer with sources and confidence
   */
  async answerCodebaseQuestion(params) {
    return this.askCodebaseQuestion(params);
  }

  /**
   * Fix code using AI
   * @param {Object} params - Fix parameters
   * @returns {Promise<Object>} Fixed code and explanation
   */
  async fixCode(params) {
    await this.initialize();

    const { filePath, content, issue, repository, githubAccessToken } = params;

    // Build context for the AI
    let contextText = '';
    let sources = [];

    if (githubAccessToken) {
      try {
        const [owner, repo] = repository.fullName.split('/');
        const repoFiles = await githubService.getRepositoryContents(githubAccessToken, owner, repo, '');
        const relatedFiles = repoFiles
          .filter(f => f.type === 'file' && ['.js', '.ts', '.py', '.java', '.go', '.rs', '.cpp', '.cs'].some(ext => f.name.endsWith(ext)))
          .slice(0, 10);

        for (const file of relatedFiles) {
          try {
            const content = await githubService.getFileContent(githubAccessToken, owner, repo, file.path);
            if (content.content) {
              const decoded = Buffer.from(content.content, 'base64').toString('utf-8');
              sources.push({ file: file.path, content: decoded.slice(0, 2000) });
            }
          } catch {}
        }
      } catch (error) {
        console.warn('⚠️ Failed to fetch related files for context:', error.message);
      }
    }

    // Build context from related files
    if (sources.length > 0) {
      contextText = sources
        .map((src, i) => `
--- Related File ${i + 1}: ${src.file} ---
${src.content}
`).join('\n');
    }

    // Sanitize inputs to prevent prompt injection
    const sanitizedIssue = sanitizeInput(issue, 1000);
    const sanitizedContent = sanitizeCodeInput(content, 50000);
    const sanitizedContextText = contextText ? sanitizeCodeInput(contextText, 20000) : '';

    const prompt = `
You are a senior software engineer fixing a specific issue in a codebase.

## Repository: ${repository?.fullName || 'Unknown'}
## File: ${filePath}
## Language: ${this.getLanguageFromPath(filePath)}
## Issue to Fix: ${sanitizedIssue}

## File Content
\`\`\`
${sanitizedContent}
\`\`\`

${sanitizedContextText ? `## Related Code Context\n${sanitizedContextText}` : ''}

## Instructions
Fix the reported issue in the provided file. Return a JSON object with:

{
  "fixedCode": "The complete corrected file content",
  "explanation": "Explanation of the fix and why it resolves the issue"
}

## Guidelines
- Provide the COMPLETE corrected file content, not just the changed lines
- Maintain the same code style and formatting
- Only fix the reported issue, don't make unrelated changes
- If the issue is unclear, make the minimal fix to address it
- Return valid, production-ready code
`.trim();

    return withRetry(async () => {
      const result = await this.model.generateContent(prompt);
      const response = result.response.text();

      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in fix response');
      }

      const fix = JSON.parse(jsonMatch[0]);

      return {
        fixedCode: fix.fixedCode || content,
        explanation: fix.explanation || 'Fix applied based on issue description.',
      };
    }, { operationName: 'Code fix generation' });
  }

  /**
   * Generate Architecture Audit
   * @param {Object} params - Audit parameters
   * @returns {Promise<Object>} Audit report
   */
  async generateArchitectureAudit(params) {
    await this.initialize();

    const { repository, contextText, keyFiles } = params;

    const prompt = `
You are a senior software architect conducting a comprehensive architecture audit of a codebase.

## Repository: ${repository?.fullName || 'Unknown'}
## Primary Language: ${repository?.language || 'Mixed'}
## Default Branch: ${repository?.defaultBranch || 'main'}
## Key Files Found: ${keyFiles?.join(', ') || 'Various'}

## Codebase Context
${contextText || 'Limited context available. Analyze based on file structure and common patterns.'}

## Instructions
Perform a comprehensive architecture audit and return a JSON report with the following structure:

{
  "techStack": [
    "Primary languages, frameworks, libraries detected"
  ],
  "architectureSummary": "2-3 paragraph summary of the overall architecture, patterns, and structure",
  "codeQualityScore": 75,
  "securityFindings": [
    {
      "severity": "high|medium|low",
      "category": "auth|data|injection|configuration|dependencies",
      "title": "Brief title",
      "description": "Detailed description",
      "recommendation": "Specific fix"
    }
  ],
  "recommendedImprovements": [
    {
      "priority": "high|medium|low",
      "category": "architecture|performance|maintainability|testing|security",
      "title": "Brief title",
      "description": "Detailed description with rationale",
      "effort": "low|medium|high"
    }
  ],
  "codeQualityBreakdown": {
    "maintainability": 70,
    "testCoverage": 40,
    "documentation": 50,
    "complexity": 60,
    "duplication": 30
  },
  "dependencies": {
    "outdated": 5,
    "vulnerable": 2,
    "total": 45
  }
}

## Guidelines
- Be specific and actionable
- Score codeQualityScore 0-100 (100 = excellent)
- securityFindings: empty array if none found
- recommendedImprovements: prioritize by impact
- Use realistic scores based on evidence
- If insufficient context, note assumptions made
`.trim();

    return withRetry(async () => {
      const result = await this.model.generateContent(prompt);
      const response = result.response.text();

      // Parse JSON from response
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in audit response');
      }

      const audit = JSON.parse(jsonMatch[0]);

      // Validate and add defaults
      return {
        techStack: Array.isArray(audit.techStack) ? audit.techStack : [],
        architectureSummary: audit.architectureSummary || 'Audit completed with limited context.',
        codeQualityScore: typeof audit.codeQualityScore === 'number' ? Math.max(0, Math.min(100, audit.codeQualityScore)) : 50,
        securityFindings: Array.isArray(audit.securityFindings) ? audit.securityFindings : [],
        recommendedImprovements: Array.isArray(audit.recommendedImprovements) ? audit.recommendedImprovements : [],
        codeQualityBreakdown: audit.codeQualityBreakdown || {
          maintainability: 50,
          testCoverage: 30,
          documentation: 40,
          complexity: 50,
          duplication: 20
        },
        dependencies: audit.dependencies || { outdated: 0, vulnerable: 0, total: 0 },
        generatedAt: new Date().toISOString(),
      };
    }, { operationName: 'Architecture audit generation' });
  }

  /**
   * Get language from file path
   * @param {string} filePath - File path
   * @returns {string} Language identifier
   */
  getLanguageFromPath(filePath) {
    const ext = filePath.split('.').pop()?.toLowerCase();
    const langMap = {
      js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
      py: 'python', java: 'java', cpp: 'cpp', cc: 'cpp', c: 'c', h: 'c',
      cs: 'csharp', go: 'go', rs: 'rust', rb: 'ruby', php: 'php',
      swift: 'swift', kt: 'kotlin', scala: 'scala', clj: 'clojure',
    };
    return langMap[ext] || 'text';
  }

  /**
   * Build the review prompt
   * @param {Object} params - Review parameters
   * @returns {string} Formatted prompt
   */
  buildReviewPrompt(params) {
    const {
      prTitle,
      prDescription,
      prNumber,
      baseBranch,
      headBranch,
      changedFiles,
      repositoryContext,
      similarCodeExamples = [],
    } = params;

    const filesContext = changedFiles
      .map((f, i) => `
### File ${i + 1}: ${f.path} (${f.language || 'unknown'})
${f.diff || f.content}
`).join('\n');

    let examplesContext = '';
    if (similarCodeExamples.length > 0) {
      examplesContext = '\n## Similar Code Examples\n' + similarCodeExamples.map((ex, i) => `
--- Example ${i + 1}: ${ex.filePath} (similarity: ${ex.score?.toFixed(2)}) ---
${ex.content}
`).join('\n');
    }

    return `
You are an expert code reviewer for a professional software engineering team. Your task is to provide a thorough, constructive code review for Pull Request #${prNumber}.

## PR Details
- **Title**: ${prTitle}
- **Description**: ${prDescription || 'No description provided'}
- **Base Branch**: ${baseBranch}
- **Head Branch**: ${headBranch}
- **Repository**: ${repositoryContext?.fullName || 'Unknown'}

## Changed Files
${filesContext}

${examplesContext}

## Instructions
Provide a thorough code review in the following JSON format. Be specific, actionable, and cite exact file paths and line numbers where possible.

{
  "summary": "2-3 sentence executive summary of the PR quality",
  "issues": [
    {
      "severity": "critical|major|minor",
      "category": "security|performance|maintainability|style|bug",
      "title": "Brief issue title",
      "description": "Detailed description of the issue",
      "file": "path/to/file.ext",
      "line": 42,
      "suggestion": "Specific fix recommendation",
      "code": "problematic code snippet if applicable"
    }
  ],
  "positives": [
    "Specific positive aspect 1",
    "Specific positive aspect 2"
  ],
  "score": 85
}

## Guidelines
- Be specific: cite exact files, lines, and patterns
- Prioritize security and correctness issues
- Include positives - reviews that only complain burn people out
- Score 0-100: 90+ = excellent, 70-89 = good, 50-69 = needs work, <50 = significant issues
- If no issues found, issues array can be empty but positives should still exist
`.trim();
  }

  /**
   * Parse the review response from AI
   * @param {string} response - Raw AI response
   * @returns {Object} Parsed review object
   */
  parseReviewResponse(response) {
    try {
      // Try to extract JSON from response
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in review response');
      }

      const review = JSON.parse(jsonMatch[0]);

      // Validate and add defaults
      return {
        summary: review.summary || 'Review completed.',
        issues: Array.isArray(review.issues) ? review.issues : [],
        positives: Array.isArray(review.positives) ? review.positives : [],
        score: typeof review.score === 'number' ? Math.max(0, Math.min(100, review.score)) : 70,
      };
    } catch (error) {
      console.error('❌ Failed to parse review response:', error.message);
      // Fallback: return a basic structure
      return {
        summary: 'Review completed with parsing issues.',
        issues: [],
        positives: ['Code reviewed by AI'],
        score: 50,
      };
    }
  }
}

export default new AIReviewService();