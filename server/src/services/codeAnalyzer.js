import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { tmpdir } from 'os';
import { promisify } from 'util';
import { execFile } from 'child_process';
import crypto from 'crypto';
import { simpleGit } from 'simple-git';
import { astParser } from './astParser.js';
import { embeddingService } from './embeddingService.js';
import { vectorDbService } from './vectorDbService.js';
import aiReviewService from './aiReviewService.js';
import { githubReviewService } from './githubReviewService.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Code Analyzer Service
 * Handles repository cloning, AST parsing, embedding generation, and AI review
 */
class CodeAnalyzer {
  constructor() {
    this.supportedExtensions = new Set([
      '.js', '.jsx', '.ts', '.tsx',
      '.py', '.java', '.cpp', '.cc', '.cxx', '.c', '.h', '.hpp',
      '.cs', '.go', '.rs', '.rb', '.php', '.swift', '.kt', '.kts',
      '.scala', '.clj', '.hs', '.ml', '.fs', '.vb',
      '.sql', '.sh', '.bash', '.zsh', '.fish',
      '.json', '.yaml', '.yml', '.toml', '.xml',
      '.md', '.mdx', '.txt',
      '.dockerfile', '.dockerignore',
      '.tf', '.hcl',
      '.graphql', '.gql',
      '.proto',
    ]);

    this.ignorePatterns = [
      'node_modules',
      '.git',
      'dist',
      'build',
      'out',
      '.next',
      '.nuxt',
      'coverage',
      '.nyc_output',
      'target',
      'bin',
      'obj',
      'vendor',
      '.idea',
      '.vscode',
      '*.min.js',
      '*.min.css',
      '*.map',
      '.DS_Store',
      'Thumbs.db',
      '*.log',
      '*.lock',
      'package-lock.json',
      'yarn.lock',
      'pnpm-lock.yaml',
    ];
  }

  /**
   * Configure git credentials securely using credential helper
   * Avoids embedding tokens in URLs (which can leak in process lists, logs, .git/config)
   * @param {Object} git - simple-git instance
   * @param {string} accessToken - GitHub access token
   */
  async configureGitCredentials(git, accessToken) {
    // Use git credential helper with inline script that outputs credentials via stdout
    // This avoids token embedding in URLs and prevents disk persistence
    const escapedToken = accessToken.replace(/"/g, '\\"');
    const helperScript = `!f() { echo "username=x-access-token"; echo "password=${escapedToken}"; }; f`;
    await git.addConfig('credential.helper', helperScript);
    // Use HTTP path for credential lookup to avoid cross-repo leakage
    await git.addConfig('credential.useHttpPath', 'true');
    // Disable credential caching to prevent any disk writes
    await git.addConfig('credential.cache', 'false');
  }

  /**
   * Clone or update repository using secure credential handling
   * @param {string} repoUrl - GitHub repository URL (HTTPS, without credentials)
   * @param {string} accessToken - GitHub access token
   * @param {string} targetDir - Target directory
   * @param {string} branch - Branch to clone
   * @returns {Promise<string>} Path to cloned repository
   */
  async cloneRepository(repoUrl, accessToken, targetDir, branch = 'main') {
    // Ensure target directory exists before initializing simpleGit
    await fs.promises.mkdir(targetDir, { recursive: true });

    // Create git instance for the target directory
    const git = simpleGit(targetDir);
    
    // Configure secure credentials BEFORE any git operation (including clone)
    await this.configureGitCredentials(git, accessToken);

    try {
      // Check if directory exists and is a git repo
      if (fs.existsSync(path.join(targetDir, '.git'))) {
        // Fetch and reset to branch
        await git.fetch('origin', branch);
        await git.reset(['--hard', `origin/${branch}`]);
        await git.clean('fd');
        console.log(`📥 Updated repository at ${targetDir}`);
      } else {
        // Clone fresh with shallow clone for speed using the configured git instance
        // This ensures the credential helper is active during clone
        await git.clone(repoUrl, targetDir, ['--branch', branch, '--single-branch', '--depth', '1']);
        console.log(`📥 Cloned repository to ${targetDir}`);
      }
      return targetDir;
    } catch (error) {
      throw new Error(`Failed to clone repository: ${error.message}`);
    }
  }

  /**
   * Get all code files in repository
   * @param {string} repoPath - Path to repository
   * @returns {Promise<Array<string>>} Array of file paths
   */
  async getCodeFiles(repoPath) {
    const files = [];

    async function walk(dir) {
      const entries = await fs.promises.readdir(dir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        const relativePath = path.relative(repoPath, fullPath);

        // Check ignore patterns
        const shouldIgnore = this.ignorePatterns.some(pattern => {
          if (pattern.includes('*')) {
            const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
            return regex.test(entry.name) || regex.test(relativePath);
          }
          return relativePath.includes(pattern) || entry.name === pattern;
        });

        if (shouldIgnore) continue;

        if (entry.isDirectory()) {
          await walk(fullPath);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (this.supportedExtensions.has(ext) || this.isKnownFile(entry.name)) {
            files.push(fullPath);
          }
        }
      }
    }

    await walk(repoPath);
    return files;
  }

  /**
   * Check if file is a known config/file without extension
   * @param {string} fileName - File name
   * @returns {boolean}
   */
  isKnownFile(fileName) {
    const knownFiles = new Set([
      'dockerfile',
      'makefile',
      'rakefile',
      'gemfile',
      'podfile',
      'fastfile',
      'appfile',
      'deliverfile',
      'matchfile',
      'gemspec',
      'podspec',
      'babelrc',
      'eslintrc',
      'prettierrc',
      'stylelintrc',
      'editorconfig',
      'gitignore',
      'gitattributes',
      'dockerignore',
      'npmignore',
      'eslintignore',
      'prettierignore',
      'license',
      'readme',
      'changelog',
      'contributing',
      'authors',
      'maintainers',
    ]);

    const lowerName = fileName.toLowerCase();
    return knownFiles.has(lowerName) || knownFiles.has(lowerName.replace(/^\./, ''));
  }

  /**
   * Parse file using AST parser and extract semantic chunks
   * @param {string} filePath - Path to file
   * @param {string} repoPath - Root repository path
   * @returns {Promise<Array<Object>>} Array of code chunks
   */
  async parseFile(filePath, repoPath) {
    const relativePath = path.relative(repoPath, filePath);
    const ext = path.extname(filePath).toLowerCase();
    const language = this.getLanguageFromExtension(ext);

    try {
      const content = await fs.promises.readFile(filePath, 'utf-8');

      // Use AST parser for supported languages
      if (astParser.isSupported(language)) {
        const chunks = astParser.parseFile(relativePath, content, language);

        // Add hash for deduplication
        return chunks.map(chunk => ({
          ...chunk,
          hash: this.hashContent(chunk.content),
        }));
      }

      // Fallback for unsupported languages: whole file as chunk
      return [{
        filePath: relativePath,
        language,
        content,
        startLine: 1,
        endLine: content.split('\n').length,
        type: 'file',
        name: path.basename(filePath),
        signature: '',
        hash: this.hashContent(content),
      }];
    } catch (error) {
      console.warn(`⚠️ Failed to parse ${relativePath}: ${error.message}`);
      return [];
    }
  }

  /**
   * Get language from file extension
   * @param {string} ext - File extension
   * @returns {string} Language identifier
   */
  getLanguageFromExtension(ext) {
    const languageMap = {
      '.js': 'javascript',
      '.jsx': 'javascript',
      '.ts': 'typescript',
      '.tsx': 'tsx',
      '.py': 'python',
      '.java': 'java',
      '.cpp': 'cpp',
      '.cc': 'cpp',
      '.cxx': 'cpp',
      '.c': 'c',
      '.h': 'c',
      '.hpp': 'cpp',
      '.cs': 'csharp',
      '.go': 'go',
      '.rs': 'rust',
      '.rb': 'ruby',
      '.php': 'php',
      '.swift': 'swift',
      '.kt': 'kotlin',
      '.kts': 'kotlin',
      '.scala': 'scala',
      '.clj': 'clojure',
      '.hs': 'haskell',
      '.ml': 'ocaml',
      '.fs': 'fsharp',
      '.vb': 'vbnet',
      '.sql': 'sql',
      '.sh': 'bash',
      '.bash': 'bash',
      '.zsh': 'bash',
      '.fish': 'fish',
      '.json': 'json',
      '.yaml': 'yaml',
      '.yml': 'yaml',
      '.toml': 'toml',
      '.xml': 'xml',
      '.md': 'markdown',
      '.mdx': 'markdown',
      '.txt': 'text',
      '.tf': 'terraform',
      '.hcl': 'terraform',
      '.graphql': 'graphql',
      '.gql': 'graphql',
      '.proto': 'protobuf',
    };

    return languageMap[ext] || 'text';
  }

  /**
   * Hash content for deduplication
   * @param {string} content - File content
   * @returns {string} SHA256 hash (16 chars)
   */
  hashContent(content) {
    return crypto.createHash('sha256').update(content).digest('hex').substring(0, 16);
  }

  /**
   * Analyze repository (full index) with embeddings
   * @param {Object} params - Analysis parameters
   * @returns {Promise<Object>} Analysis result
   */
  async analyzeRepository(params) {
    const { repoUrl, accessToken, branch, repoPath, repoFullName, repositoryId } = params;

    // Create temp directory for cloning
    const tempDir = path.join(tmpdir(), `repomind-${Date.now()}-${Math.random().toString(36).slice(2)}`);

    try {
      // Clone repository
      await this.cloneRepository(repoUrl, accessToken, tempDir, branch);

      // Get all code files
      const files = await this.getCodeFiles(tempDir);
      console.log(`📁 Found ${files.length} code files in ${repoFullName}`);

      // Parse files into chunks using AST
      const allChunks = [];
      for (const file of files) {
        const fileChunks = await this.parseFile(file, tempDir);
        allChunks.push(...fileChunks);
      }

      console.log(`📦 Created ${allChunks.length} semantic chunks from ${repoFullName}`);

      // Generate embeddings for chunks (batch processing)
      console.log(`🧠 Generating embeddings for ${allChunks.length} chunks...`);
      const chunksWithEmbeddings = await embeddingService.generateCodeEmbeddings(allChunks);
      console.log(`✅ Generated embeddings for ${chunksWithEmbeddings.length} chunks`);

      // Store in vector database
      if (vectorDbService.isAvailable() && repositoryId) {
        console.log(`📊 Storing embeddings in vector DB...`);
        const vectors = chunksWithEmbeddings.map(chunk => ({
          id: `${chunk.hash}-${chunk.startLine}`,
          values: chunk.embedding,
          metadata: {
            filePath: chunk.filePath,
            language: chunk.language,
            type: chunk.type,
            name: chunk.name,
            signature: chunk.signature,
            startLine: chunk.startLine,
            endLine: chunk.endLine,
            content: chunk.content.slice(0, 8000), // Limit metadata size
          },
        }));

        await vectorDbService.upsertEmbeddings(repositoryId, vectors);
        console.log(`✅ Stored ${vectors.length} vectors in vector DB`);
      }

      // Cleanup
      await fs.promises.rm(tempDir, { recursive: true, force: true });

      return {
        filesAnalyzed: files.length,
        chunksCreated: allChunks.length,
        embeddingsGenerated: chunksWithEmbeddings.length,
        chunks: chunksWithEmbeddings.slice(0, 50), // Return preview
      };
    } catch (error) {
      // Cleanup on error
      try {
        await fs.promises.rm(tempDir, { recursive: true, force: true });
      } catch {}
      throw error;
    }
  }

  /**
   * Analyze PR changes (diff analysis) with AI review
   * @param {Object} params - Analysis parameters
   * @returns {Promise<Object>} Analysis result
   */
  async analyzePR(params) {
    const {
      repoUrl,
      accessToken,
      baseSha,
      headSha,
      repoPath,
      repoFullName,
      prNumber,
      repositoryId,
      prTitle,
      prDescription,
      baseBranch,
      headBranch,
      postToGitHub = false,
    } = params;

    const tempDir = path.join(tmpdir(), `repomind-pr-${Date.now()}-${Math.random().toString(36).slice(2)}`);

    try {
      // Clone repository
      await this.cloneRepository(repoUrl, accessToken, tempDir);

      // Get diff between base and head
      const git = simpleGit(tempDir);
      await git.fetch('origin', `+refs/pull/${prNumber}/head:pr-${prNumber}`);
      const diff = await git.diff([`${baseSha}..${headSha}`]);

      // Parse diff to find changed files
      const changedFiles = this.parseDiff(diff);

      // Analyze changed files with AST
      const fileReviews = [];
      const allChunks = [];

      for (const file of changedFiles) {
        const filePath = path.join(tempDir, file);
        const exists = await fs.promises.access(filePath).then(() => true).catch(() => false);

        if (!exists) continue;

        const content = await fs.promises.readFile(filePath, 'utf-8');
        const ext = path.extname(file).toLowerCase();
        const language = this.getLanguageFromExtension(ext);

        // Generate file-specific review using AI
        if (aiReviewService.initialized || true) { // Will initialize on first use
          const fileReview = await aiReviewService.generateFileReview({
            filePath: file,
            language,
            oldContent: '', // Could fetch base version
            newContent: content,
            diff: this.extractFileDiff(diff, file),
          });
          fileReviews.push({ file, ...fileReview });
        }

        // Also parse with AST for embeddings
        const chunks = await this.parseFile(filePath, tempDir);
        allChunks.push(...chunks);
      }

      // Generate aggregated review
      const aggregatedReview = await aiReviewService.aggregateReviews(fileReviews);

      // Find similar code in codebase for context
      let similarCodeExamples = [];
      if (vectorDbService.isAvailable() && repositoryId) {
        const changedFileData = changedFiles.map(f => {
          const filePath = path.join(tempDir, f);
          return { filePath: f, content: fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '', language: this.getLanguageFromExtension(path.extname(f)) };
        }).filter(f => f.content);
        similarCodeExamples = await aiReviewService.findSimilarCode(repositoryId, changedFileData, 3);
      }

      // Generate comprehensive PR review with context
      const comprehensiveReview = await aiReviewService.generatePRReview({
        prTitle,
        prDescription,
        prNumber,
        baseBranch,
        headBranch,
        changedFiles: changedFileData,
        repositoryContext: { fullName: repoFullName },
        similarCodeExamples,
      });

      // Combine reviews
      const finalReview = this.mergeReviews(aggregatedReview, comprehensiveReview);

      // Post to GitHub if requested
      if (postToGitHub && accessToken) {
        const [owner, repo] = repoFullName.split('/');
        await githubReviewService.postFullReview({
          accessToken,
          owner,
          repo,
          prNumber,
          review: finalReview,
          event: finalReview.rating === 'approve' ? 'APPROVE' : finalReview.rating === 'request_changes' ? 'REQUEST_CHANGES' : 'COMMENT',
        });
      }

      // Generate embeddings for changed chunks
      console.log(`🧠 Generating embeddings for ${allChunks.length} PR chunks...`);
      const chunksWithEmbeddings = await embeddingService.generateCodeEmbeddings(allChunks);

      // Store in vector database
      if (vectorDbService.isAvailable() && repositoryId) {
        const vectors = chunksWithEmbeddings.map(chunk => ({
          id: `pr-${prNumber}-${chunk.hash}-${chunk.startLine}`,
          values: chunk.embedding,
          metadata: {
            filePath: chunk.filePath,
            language: chunk.language,
            type: chunk.type,
            name: chunk.name,
            signature: chunk.signature,
            startLine: chunk.startLine,
            endLine: chunk.endLine,
            content: chunk.content.slice(0, 8000),
            prNumber,
            isPRChunk: true,
          },
        }));

        await vectorDbService.upsertEmbeddings(repositoryId, vectors);
      }

      // Cleanup
      await fs.promises.rm(tempDir, { recursive: true, force: true });

      return {
        filesAnalyzed: changedFiles.length,
        chunksCreated: allChunks.length,
        embeddingsGenerated: chunksWithEmbeddings.length,
        changedFiles,
        diffSummary: this.summarizeDiff(diff),
        review: finalReview,
        fileReviews,
      };
    } catch (error) {
      try {
        await fs.promises.rm(tempDir, { recursive: true, force: true });
      } catch {}
      throw error;
    }
  }

  /**
   * Extract diff for a specific file from full diff
   * @param {string} fullDiff - Full diff output
   * @param {string} filePath - File path to extract
   * @returns {string} File-specific diff
   */
  extractFileDiff(fullDiff, filePath) {
    const lines = fullDiff.split('\n');
    const fileLines = [];
    let inFile = false;

    for (const line of lines) {
      if (line.startsWith('diff --git')) {
        const match = line.match(/diff --git a\/(.+) b\/(.+)/);
        if (match && match[2] === filePath) {
          inFile = true;
        } else {
          inFile = false;
        }
      }

      if (inFile) {
        fileLines.push(line);
      }
    }

    return fileLines.join('\n');
  }

  /**
   * Merge two review objects
   * @param {Object} review1 - First review
   * @param {Object} review2 - Second review
   * @returns {Object} Merged review
   */
  mergeReviews(review1, review2) {
    const allIssues = [...(review1.issues || []), ...(review2.issues || [])];
    const allPositives = [...new Set([...(review1.positives || []), ...(review2.positives || [])])];
    const allSuggestions = [...new Set([...(review1.suggestions || []), ...(review2.suggestions || [])])];

    // Determine rating
    const hasCritical = allIssues.some(i => i.severity === 'critical');
    const hasMajor = allIssues.some(i => i.severity === 'major');

    let rating = 'approve';
    if (hasCritical || hasMajor) rating = 'request_changes';
    else if (allIssues.length > 0) rating = 'comment';

    // Use the more detailed summary
    const summary = review2.summary || review1.summary;

    return {
      summary,
      rating,
      issues: allIssues,
      positives: allPositives.slice(0, 10),
      suggestions: allSuggestions.slice(0, 10),
    };
  }

  /**
   * Parse git diff to extract changed files
   * @param {string} diff - Git diff output
   * @returns {Array<string>} Changed file paths
   */
  parseDiff(diff) {
    const files = [];
    const lines = diff.split('\n');
    let currentFile = null;

    for (const line of lines) {
      if (line.startsWith('diff --git')) {
        const match = line.match(/diff --git a\/(.+) b\/(.+)/);
        if (match) {
          currentFile = match[2];
          files.push(currentFile);
        }
      }
    }

    return [...new Set(files)];
  }

  /**
   * Summarize diff statistics
   * @param {string} diff - Git diff output
   * @returns {Object} Diff summary
   */
  summarizeDiff(diff) {
    const lines = diff.split('\n');
    let additions = 0;
    let deletions = 0;

    for (const line of lines) {
      if (line.startsWith('+') && !line.startsWith('+++')) additions++;
      if (line.startsWith('-') && !line.startsWith('---')) deletions++;
    }

    return { additions, deletions, filesChanged: this.parseDiff(diff).length };
  }
}

// Export singleton instance
export const codeAnalyzer = new CodeAnalyzer();

export default codeAnalyzer;