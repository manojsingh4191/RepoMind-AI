import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../config/env.js';
import { vectorDbService } from './vectorDbService.js';
import { embeddingService } from './embeddingService.js';
import { githubService } from './githubService.js';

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

    try {
      const result = await this.model.generateContent(prompt);
      const response = result.response.text();

      // Parse the structured response
      return this.parseReviewResponse(response);
    } catch (error) {
      console.error('❌ AI review generation failed:', error.message);
      throw new Error(`Failed to generate AI review: ${error.message}`);
    }
  }

  /**
   * Build the review prompt
   * @param {Object} params - Review parameters
   * @returns {string} Formatted prompt
   */
  buildReviewPrompt(params) {
    const { prTitle, prDescription, prNumber, baseBranch, headBranch, changedFiles, repositoryContext, similarCodeExamples } = params;

    // Format changed files for the prompt
    const filesContext = changedFiles.map(file => `
=== FILE: ${file.filePath} (${file.language}) ===
${file.diff || file.content}
`).join('\n');

    // Format similar code examples
    const examplesContext = similarCodeExamples.length > 0
      ? `\n=== SIMILAR CODE EXAMPLES FROM CODEBASE ===\n${similarCodeExamples.map(ex => `
--- Example from ${ex.filePath} (similarity: ${ex.score?.toFixed(2)}) ---
${ex.content}
`).join('\n')}\n`
      : '';

    return `
You are an expert code reviewer for a professional software engineering team. Your task is to provide a thorough, constructive code review for Pull Request #${prNumber}.

## PR Context
- **Title**: ${prTitle}
- **Description**: ${prDescription || 'No description provided'}
- **Base Branch**: ${baseBranch}
- **Head Branch**: ${headBranch}
- **Repository**: ${repositoryContext?.fullName || 'Unknown'}

## Changed Files
${filesContext}
${examplesContext}

## Review Instructions

Analyze the changes and provide a comprehensive review covering:

1. **Correctness & Logic**: Are there bugs, edge cases, or logical errors?
2. **Security**: Any security vulnerabilities (SQL injection, XSS, auth bypass, etc.)?
3. **Performance**: Inefficient algorithms, unnecessary computations, memory leaks?
4. **Code Quality**: Readability, maintainability, naming, complexity?
5. **Best Practices**: Follow language/framework conventions, design patterns?
6. **Testing**: Are tests needed? Are existing tests sufficient?
7. **Documentation**: Are comments/docs needed for complex logic?
8. **Consistency**: Does the code match the existing codebase style (refer to examples)?

## Output Format

Return a JSON object with this exact structure:
\`\`\`json
{
  "summary": "Brief 2-3 sentence overall assessment",
  "rating": "approve|request_changes|comment",
  "issues": [
    {
      "file": "path/to/file.ts",
      "line": 42,
      "severity": "critical|major|minor|info",
      "category": "bug|security|performance|style|testing|documentation",
      "title": "Short issue title",
      "description": "Detailed explanation",
      "suggestion": "Specific fix suggestion",
      "codeSnippet": "relevant code snippet"
    }
  ],
  "positives": [
    "Good use of error handling",
    "Clean separation of concerns"
  ],
  "suggestions": [
    "Consider adding integration tests for the new API endpoint",
    "Extract the validation logic into a reusable utility"
  ]
}
\`\`\`

## Severity Guidelines
- **critical**: Security vulnerabilities, data loss, crashes
- **major**: Significant bugs, performance issues, maintainability problems
- **minor**: Style issues, minor improvements, missing edge cases
- **info**: Suggestions, best practices, documentation

## Rating Guidelines
- **approve**: No critical/major issues, code is production-ready
- **request_changes**: Critical or major issues that must be fixed
- **comment**: Minor issues or suggestions, generally acceptable

Be thorough but fair. Focus on actionable feedback.
    `.trim();
  }

  /**
   * Parse the AI response
   * @param {string} response - Raw AI response
   * @returns {Object} Parsed review
   */
  parseReviewResponse(response) {
    try {
      // Extract JSON from response (handle markdown code blocks)
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const parsed = JSON.parse(jsonMatch[0]);

      // Validate structure
      const validated = {
        summary: parsed.summary || 'Review completed',
        rating: ['approve', 'request_changes', 'comment'].includes(parsed.rating)
          ? parsed.rating
          : 'comment',
        issues: Array.isArray(parsed.issues) ? parsed.issues.map(this.validateIssue).filter(Boolean) : [],
        positives: Array.isArray(parsed.positives) ? parsed.positives : [],
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
      };

      return validated;
    } catch (error) {
      console.error('❌ Failed to parse AI review response:', error.message);
      console.log('Raw response:', response.slice(0, 500));

      // Return fallback review
      return {
        summary: 'AI review generated but response parsing failed. Please review manually.',
        rating: 'comment',
        issues: [],
        positives: [],
        suggestions: ['Review the AI response manually for detailed feedback'],
      };
    }
  }

  /**
   * Validate issue object
   * @param {Object} issue - Issue object
   * @returns {Object|null} Validated issue or null
   */
  validateIssue(issue) {
    if (!issue.file || !issue.severity || !issue.category) return null;

    return {
      file: issue.file,
      line: typeof issue.line === 'number' ? issue.line : 1,
      severity: ['critical', 'major', 'minor', 'info'].includes(issue.severity) ? issue.severity : 'minor',
      category: ['bug', 'security', 'performance', 'style', 'testing', 'documentation'].includes(issue.category)
        ? issue.category
        : 'style',
      title: issue.title || 'Issue detected',
      description: issue.description || '',
      suggestion: issue.suggestion || '',
      codeSnippet: issue.codeSnippet || '',
    };
  }

  /**
   * Find similar code in repository for context
   * @param {string} repositoryId - Repository ID
   * @param {Array<Object>} changedFiles - Changed files with content
   * @param {number} topK - Number of similar chunks per file
   * @returns {Promise<Array<Object>>} Similar code examples
   */
  async findSimilarCode(repositoryId, changedFiles, topK = 3) {
    if (!vectorDbService.isAvailable()) {
      return [];
    }

    const allExamples = [];

    for (const file of changedFiles) {
      if (!file.content) continue;

      try {
        // Generate embedding for the changed file content (or a representative chunk)
        const embedding = await embeddingService.generateEmbedding(file.content.slice(0, 5000));

        // Query vector DB
        const matches = await vectorDbService.querySimilar(repositoryId, embedding, {
          topK,
          filter: { language: file.language },
        });

        for (const match of matches) {
          allExamples.push({
            filePath: match.metadata?.filePath || 'unknown',
            language: match.metadata?.language || file.language,
            content: match.metadata?.content || '',
            score: match.score,
          });
        }
      } catch (error) {
        console.warn(`⚠️ Failed to find similar code for ${file.filePath}:`, error.message);
      }
    }

    return allExamples;
  }

  /**
   * Generate review for a specific file change
   * @param {Object} params - File review parameters
   * @returns {Promise<Object>} File-specific review
   */
  async generateFileReview(params) {
    await this.initialize();

    const { filePath, language, oldContent, newContent, diff } = params;

    const prompt = `
You are an expert code reviewer. Review the changes in this single file.

## File: ${filePath} (${language})

## Diff
\`\`\`diff
${diff}
\`\`\`

## Instructions
Focus on this specific file. Identify issues, suggest improvements, and note positives.

Return JSON:
\`\`\`json
{
  "issues": [
    {
      "line": 10,
      "severity": "major",
      "category": "bug",
      "title": "Issue title",
      "description": "Details",
      "suggestion": "Fix suggestion",
      "codeSnippet": "problematic code"
    }
  ],
  "positives": ["Good thing"],
  "suggestions": ["Improvement idea"]
}
\`\`\`
    `.trim();

    try {
      const result = await this.model.generateContent(prompt);
      const response = result.response.text();
      return this.parseReviewResponse(response);
    } catch (error) {
      console.error('❌ File review failed:', error.message);
      return { issues: [], positives: [], suggestions: [] };
    }
  }

  /**
   * Generate summary of multiple file reviews
   * @param {Array<Object>} fileReviews - Reviews for individual files
   * @returns {Promise<Object>} Aggregated review
   */
  async aggregateReviews(fileReviews) {
    if (fileReviews.length === 0) {
      return { summary: 'No changes to review', rating: 'approve', issues: [], positives: [], suggestions: [] };
    }

    if (fileReviews.length === 1) {
      return fileReviews[0];
    }

    // Combine all issues
    const allIssues = fileReviews.flatMap(r => r.issues || []);
    const allPositives = fileReviews.flatMap(r => r.positives || []);
    const allSuggestions = fileReviews.flatMap(r => r.suggestions || []);

    // Determine overall rating
    const hasCritical = allIssues.some(i => i.severity === 'critical');
    const hasMajor = allIssues.some(i => i.severity === 'major');

    let rating = 'approve';
    if (hasCritical || hasMajor) rating = 'request_changes';
    else if (allIssues.length > 0) rating = 'comment';

    // Generate summary
    const criticalCount = allIssues.filter(i => i.severity === 'critical').length;
    const majorCount = allIssues.filter(i => i.severity === 'major').length;
    const minorCount = allIssues.filter(i => i.severity === 'minor').length;

    const summaryParts = [];
    if (criticalCount) summaryParts.push(`${criticalCount} critical issue(s)`);
    if (majorCount) summaryParts.push(`${majorCount} major issue(s)`);
    if (minorCount) summaryParts.push(`${minorCount} minor issue(s)`);

    const summary = summaryParts.length > 0
      ? `Found ${summaryParts.join(', ')} across ${fileReviews.length} file(s).`
      : 'No significant issues found.';

    return {
      summary,
      rating,
      issues: allIssues,
      positives: [...new Set(allPositives)].slice(0, 10),
      suggestions: [...new Set(allSuggestions)].slice(0, 10),
    };
  }

  /**
   * Answer a question about the codebase using RAG
   * @param {Object} params - Question parameters
   * @returns {Promise<Object>} Answer with sources
   */
  async answerCodebaseQuestion(params) {
    await this.initialize();

    const { question, repository, githubAccessToken } = params;

    // Get relevant context from vector database if available
    let contextChunks = [];
    let sources = [];

    if (vectorDbService.isAvailable() && repository) {
      try {
        // Generate embedding for the question
        const questionEmbedding = await embeddingService.generateEmbedding(question);

        // Search for relevant code chunks
        const matches = await vectorDbService.querySimilar(repository._id.toString(), questionEmbedding, {
          topK: 10,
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

    const prompt = `
You are an expert software engineer answering questions about a specific codebase.

## Repository: ${repository?.fullName || 'Unknown'}
## Primary Language: ${repository?.language || 'Mixed'}

## Relevant Code Context
${contextText || 'No specific code context available. Answer based on general knowledge of the repository structure.'}

## User Question
${question}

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

    try {
      const result = await this.model.generateContent(prompt);
      const response = result.response.text();

      return {
        answer: response,
        sources: sources.slice(0, 5),
        confidence: contextChunks.length > 0 ? 0.9 : 0.6,
      };
    } catch (error) {
      console.error('❌ AI question answering failed:', error.message);
      throw new Error(`Failed to generate answer: ${error.message}`);
    }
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

    const prompt = `
You are a senior software engineer fixing a specific issue in a codebase.

## Repository: ${repository?.fullName || 'Unknown'}
## File: ${filePath}
## Language: ${this.getLanguageFromPath(filePath)}
## Issue to Fix: ${issue}

## File Content
\`\`\`
${content}
\`\`\`

${contextText ? `## Related Code Context\n${contextText}` : ''}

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

    try {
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
    } catch (error) {
      console.error('❌ Code fix failed:', error.message);
      throw new Error(`Failed to fix code: ${error.message}`);
    }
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
   * Generate architecture audit for a repository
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

    // Retry configuration for transient errors (e.g., 503 Service Unavailable)
    const MAX_RETRIES = 3;
    const BASE_DELAY_MS = 1000;
    const MAX_DELAY_MS = 8000;

    const isTransientError = (err) => {
      const msg = (err?.message || '').toLowerCase();
      const status = err?.status || err?.response?.status;
      return (
        status === 503 ||
        status === 502 ||
        status === 504 ||
        msg.includes('503') ||
        msg.includes('service unavailable') ||
        msg.includes('overloaded') ||
        msg.includes('high demand') ||
        msg.includes('temporarily unavailable') ||
        msg.includes('quota exceeded') ||
        msg.includes('rate limit')
      );
    };

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    let lastError;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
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
      } catch (error) {
        lastError = error;

        // If this is the last attempt or not a transient error, stop retrying
        if (attempt === MAX_RETRIES || !isTransientError(error)) {
          break;
        }

        // Exponential backoff with jitter
        const delay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 500, MAX_DELAY_MS);
        console.warn(`⚠️ Architecture audit attempt ${attempt + 1} failed (transient), retrying in ${Math.round(delay)}ms:`, error.message);
        await sleep(delay);
      }
    }

    // All retries exhausted or non-transient error
    console.error('❌ Architecture audit failed after retries:', lastError?.message);
    // Sanitize error message for user-facing response
    const isTransient = isTransientError(lastError);
    const userMessage = isTransient
      ? 'The AI service is temporarily overloaded. Please try again in a moment.'
      : 'Failed to generate architecture audit. Please try again later.';
    const error = new Error(userMessage);
    error.isTransient = isTransient;
    error.status = lastError?.status || lastError?.response?.status || 500;
    throw error;
  }

  /**
   * Explain a specific file with AI
   * @param {Object} params - Explanation parameters
   * @returns {Promise<Object>} File explanation
   */
  async explainFile(params) {
    await this.initialize();

    const { filePath, content, repository } = params;

    const prompt = `
You are a senior software engineer explaining a specific file to a colleague.

## Repository: ${repository?.fullName || 'Unknown'}
## File: ${filePath}
## Language: ${this.getLanguageFromPath(filePath)}

## File Content
\`\`\`
${content}
\`\`\`

## Instructions
Provide a comprehensive explanation of this file. Return a JSON object with:

{
  "purpose": "1-2 sentences describing what this file does",
  "keyComponents": [
    "Main functions, classes, or exports with brief descriptions"
  ],
  "complexity": {
    "score": 5,
    "level": "low|medium|high",
    "factors": ["What makes it complex/simple"]
  },
  "dependencies": [
    "External/internal dependencies this file relies on"
  ],
  "potentialIssues": [
    {
      "type": "bug|performance|security|maintainability|style",
      "severity": "high|medium|low",
      "description": "Description of the issue",
      "location": "Function/line reference if applicable",
      "suggestion": "How to fix"
    }
  ],
  "refactoringSuggestions": [
    {
      "title": "Brief title",
      "description": "Detailed suggestion",
      "impact": "high|medium|low",
      "effort": "low|medium|high"
    }
  ],
  "summary": "2-3 sentence executive summary"
}

## Guidelines
- Be concise but thorough
- Focus on actionable insights
- If code is clean, note that positively
- Severity: high = critical bug/security, medium = performance/maintainability, low = style/nitpick
- Empty arrays if none found
`.trim();

    try {
      const result = await this.model.generateContent(prompt);
      const response = result.response.text();

      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in explanation response');
      }

      const explanation = JSON.parse(jsonMatch[0]);

      return {
        purpose: explanation.purpose || 'Purpose unclear from analysis.',
        keyComponents: Array.isArray(explanation.keyComponents) ? explanation.keyComponents : [],
        complexity: explanation.complexity || { score: 5, level: 'medium', factors: [] },
        dependencies: Array.isArray(explanation.dependencies) ? explanation.dependencies : [],
        potentialIssues: Array.isArray(explanation.potentialIssues) ? explanation.potentialIssues : [],
        refactoringSuggestions: Array.isArray(explanation.refactoringSuggestions) ? explanation.refactoringSuggestions : [],
        summary: explanation.summary || 'File analyzed.',
        generatedAt: new Date().toISOString(),
      };
    } catch (error) {
      console.error('❌ File explanation failed:', error.message);
      throw new Error(`Failed to explain file: ${error.message}`);
    }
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

    const prompt = `
You are a senior software engineer fixing a specific issue in a codebase.

## Repository: ${repository?.fullName || 'Unknown'}
## File: ${filePath}
## Language: ${this.getLanguageFromPath(filePath)}
## Issue to Fix: ${issue}

## File Content
\`\`\`
${content}
\`\`\`

${contextText ? `## Related Code Context\n${contextText}` : ''}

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

    try {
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
    } catch (error) {
      console.error('❌ Code fix failed:', error.message);
      throw new Error(`Failed to fix code: ${error.message}`);
    }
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
}

// Export singleton instance
export const aiReviewService = new AIReviewService();

export default aiReviewService;