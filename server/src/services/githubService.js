import { User } from '../models/User.js';
import { env } from '../config/env.js';

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com';

// In-memory TTL cache: key -> { data, expiry }
const ttlCache = new Map();
const TTL_MS = 15 * 60 * 1000; // 15 minutes

function cacheGet(key) {
  const entry = ttlCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    ttlCache.delete(key);
    return null;
  }
  return entry.data;
}

function cacheSet(key, data) {
  ttlCache.set(key, { data, expiry: Date.now() + TTL_MS });
}

/**
 * Clear the entire in-memory TTL cache. Call on server startup.
 */
function clearCache() {
  ttlCache.clear();
}

// Clear any stale cache entries on module load (server startup)
clearCache();

/**
 * Resolve the best available GitHub token with priority:
 * 1. User's githubAccessToken (if provided)
 * 2. process.env.GITHUB_TOKEN / env.GITHUB_TOKEN (server fallback - 5,000/hr)
 * 3. null (unauthenticated - public repos only, 60/hr limit)
 */
function resolveToken(userAccessToken) {
  if (userAccessToken) return userAccessToken.trim();
  const envToken = env.GITHUB_TOKEN || process.env.GITHUB_TOKEN;
  if (envToken) return envToken.trim();
  return null;
}

/**
 * Encode a file path for GitHub API URLs by encoding each path segment
 * individually. This prevents `encodeURIComponent` from turning `/` into `%2F`,
 * which would cause GitHub's API to return 404 for nested paths.
 *
 * @param {string} filePath - Full relative file path (e.g., "NeoBank_Frontend/src/App.jsx")
 * @returns {string} Safely encoded path (e.g., "NeoBank_Frontend%2Fsrc%2FApp.jsx")
 */
function encodePathSegments(filePath) {
  return filePath.split('/').map(segment => encodeURIComponent(segment)).join('/');
}

/**
 * Fetch raw file content directly from raw.githubusercontent.com.
 * Does NOT consume the GitHub REST API rate limit quota.
 */
async function fetchRawFile(owner, repo, ref, path) {
  const safePath = encodePathSegments(path);
  const url = `${GITHUB_RAW_BASE}/${owner}/${repo}/${ref}/${safePath}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'RepoMind-AI',
    },
  });
  if (!response.ok) {
    const error = new Error(`Raw GitHub fetch failed: ${response.status} ${response.statusText}`);
    error.status = response.status;
    throw error;
  }
  return response.text();
}

/**
 * GitHub API Service
 * Handles all interactions with GitHub REST API using user's access token
 */
class GitHubService {
  /**
   * Make a request to GitHub API with optional authentication and 401 fallback.
   * If accessToken is provided, it's used in the Authorization header.
   * If the request returns 401 (bad credentials / expired token), it automatically
   * retries WITHOUT the Authorization header so public repositories still work.
   *
   * @param {string|null} accessToken - User's GitHub access token (optional)
   * @param {string} endpoint - API endpoint (e.g., '/user/repos')
   * @param {Object} options - Fetch options
   * @returns {Promise<Object>} Parsed JSON response
   */
  async request(accessToken, endpoint, options = {}) {
    const envToken = env.GITHUB_TOKEN || process.env.GITHUB_TOKEN;
    const token = resolveToken(accessToken);
    const url = `${GITHUB_API_BASE}${endpoint}`;

    const makeRequest = (token) => {
      const headers = {
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'RepoMind-AI',
        'Content-Type': 'application/json',
        ...options.headers,
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      return fetch(url, {
        ...options,
        headers,
      });
    };

    let response = await makeRequest(token);

    // 401 fallback: if we used a user's token and got 401, retry with env.GITHUB_TOKEN
    // (not unauthenticated) so we don't burn the 60/hr unauthenticated quota
    if (accessToken && response.status === 401 && envToken) {
      console.warn(`⚠️ GitHub API 401 for ${endpoint}, retrying with server fallback token...`);
      response = await makeRequest(envToken);
    }

    // 403 rate limit: if we're not already using env.GITHUB_TOKEN, retry with it
    if (response.status === 403 && !accessToken && envToken && token !== envToken) {
      console.warn(`⚠️ GitHub API 403 for ${endpoint}, retrying with server fallback token...`);
      response = await makeRequest(envToken);
    }

    // 403 rate limit: provide a clear status so callers can surface a helpful message
    if (response.status === 403) {
      const errorData = await response.json().catch(() => ({}));
      const error = new Error(`GitHub API rate limit exceeded: ${response.status} ${response.statusText}`);
      error.status = response.status;
      error.response = errorData;
      error.isRateLimit = true;
      throw error;
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const error = new Error(`GitHub API error: ${response.status} ${response.statusText}`);
      error.status = response.status;
      error.response = errorData;
      throw error;
    }

    // Handle pagination
    const linkHeader = response.headers.get('link');
    const data = await response.json();

    if (linkHeader) {
      return { data, pagination: this.parseLinkHeader(linkHeader) };
    }

    return { data };
  }

  /**
   * Parse GitHub Link header for pagination
   * @param {string} linkHeader - Link header value
   * @returns {Object} Pagination info
   */
  parseLinkHeader(linkHeader) {
    const links = {};
    const parts = linkHeader.split(',');

    for (const part of parts) {
      const match = part.match(/<([^>]+)>;\s*rel="([^"]+)"/);
      if (match) {
        const url = new URL(match[1]);
        const page = url.searchParams.get('page');
        links[match[2]] = page ? parseInt(page, 10) : null;
      }
    }

    return links;
  }

  /**
   * Fetch all repositories for the authenticated user
   * @param {string} accessToken - User's GitHub access token
   * @param {Object} options - Query options
   * @returns {Promise<Array>} Normalized repository list
   */
  async getUserRepositories(accessToken, options = {}) {
    const {
      sort = 'updated',
      direction = 'desc',
      per_page = 100,
      page = 1,
      type = 'all',
    } = options;

    const endpoint = `/user/repos?sort=${sort}&direction=${direction}&per_page=${per_page}&page=${page}&type=${type}`;

    const result = await this.request(accessToken, endpoint);

    return result.data.map(repo => this.normalizeRepository(repo));
  }

  /**
   * Fetch a single repository by owner and name
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @returns {Promise<Object>} Normalized repository
   */
  async getRepository(accessToken, owner, repo) {
    const endpoint = `/repos/${owner}/${repo}`;
    const result = await this.request(accessToken, endpoint);
    return this.normalizeRepository(result.data);
  }

  /**
   * Check if user has access to a repository
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @returns {Promise<boolean>} True if user has access
   */
  async checkRepositoryAccess(accessToken, owner, repo) {
    try {
      await this.getRepository(accessToken, owner, repo);
      return true;
    } catch (error) {
      if (error.status === 404) return false;
      throw error;
    }
  }

  /**
   * Get repository languages
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @returns {Promise<Object>} Language breakdown
   */
  async getRepositoryLanguages(accessToken, owner, repo) {
    const endpoint = `/repos/${owner}/${repo}/languages`;
    const result = await this.request(accessToken, endpoint);
    return result.data;
  }

  /**
   * Get repository contents (for file tree)
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @param {string} path - Path within repo
   * @param {string} ref - Git reference (branch/commit)
   * @returns {Promise<Array>} Directory contents
   */
  async getRepositoryContents(accessToken, owner, repo, path = '', ref = '') {
    const refParam = ref ? `?ref=${ref}` : '';
    const endpoint = `/repos/${owner}/${repo}/contents/${path}${refParam}`;
    const result = await this.request(accessToken, endpoint);
    return result.data;
  }

  /**
   * Get file content from repository
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @param {string} path - File path
   * @param {string} ref - Git reference
   * @returns {Promise<Object>} File content (base64 encoded)
   */
  async getFileContent(accessToken, owner, repo, path, ref = '') {
    const refParam = ref ? `?ref=${ref}` : '';
    const endpoint = `/repos/${owner}/${repo}/contents/${path}${refParam}`;
    const result = await this.request(accessToken, endpoint);
    return result.data;
  }

  /**
   * Get file content with caching and raw.githubusercontent.com fallback.
   * Tries cache -> GitHub REST API (token priority) -> raw.githubusercontent.com -> Git Blob API (by sha).
   * Returns { content: string (decoded utf-8), size, sha, encoding }.
   */
  async getFileContentCached(accessToken, owner, repo, path, ref = '', sha = null) {
    const cacheKey = `file:${owner}/${repo}:${ref}:${path}`;
    const cached = cacheGet(cacheKey);
    if (cached) return cached;

    const safePath = encodePathSegments(path);
    let result;
    let usedRaw = false;

    // Try GitHub REST API first (with token priority + 401 fallback handled in request())
    try {
      result = await this.request(accessToken, `/repos/${owner}/${repo}/contents/${safePath}${ref ? `?ref=${ref}` : ''}`);
      usedRaw = false;
      // Cache the sha from the successful response for potential blob fallback
      if (result.data && result.data.sha) sha = result.data.sha;
    } catch (err) {
      // On 401/403/404, fall back to raw.githubusercontent.com (no rate limit)
      if (err.status === 401 || err.status === 403 || err.status === 404) {
        try {
          const rawText = await fetchRawFile(owner, repo, ref, path);
          result = {
            data: {
              content: Buffer.from(rawText).toString('base64'),
              encoding: 'base64',
              size: rawText.length,
              sha: sha || '',
            },
          };
          usedRaw = true;
        } catch (rawErr) {
          // Both REST API and raw.githubusercontent.com failed; try Git Blob API as last resort
          if (sha) {
            try {
              const blobResult = await this.getFileContentBySha(accessToken, owner, repo, sha);
              result = { data: blobResult };
              usedRaw = false;
            } catch (blobErr) {
              throw err; // Throw the original 404 error
            }
          } else {
            throw err;
          }
        }
      } else {
        throw err;
      }
    }

    if (!result || !result.data || !result.data.content) {
      const error = new Error('File content is empty');
      error.status = 404;
      throw error;
    }

    const decoded = Buffer.from(result.data.content, 'base64').toString('utf-8');
    const data = {
      content: decoded,
      encoding: result.data.encoding || 'utf-8',
      size: result.data.size || decoded.length,
      sha: result.data.sha || '',
    };

    cacheSet(cacheKey, data);
    return data;
  }

  /**
   * Get file content via GitHub's Git Blob API.
   * Always returns the exact file content cleanly regardless of path encoding.
   * @param {string|null} accessToken - User's GitHub access token (optional)
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @param {string} sha - Git blob SHA
   * @returns {Promise<Object>} { content, encoding, size, sha }
   */
  async getFileContentBySha(accessToken, owner, repo, sha) {
    const result = await this.request(accessToken, `/repos/${owner}/${repo}/git/blobs/${sha}`);
    const data = result.data || result;
    const content = data.content ? Buffer.from(data.content, data.encoding === 'base64' ? 'base64' : 'utf-8').toString('utf-8') : '';
    return {
      content,
      encoding: data.encoding || 'utf-8',
      size: data.size || content.length,
      sha: data.sha || sha,
    };
  }

  /**
   * Get file content from repository
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @param {string} path - File path
   * @param {string} ref - Git reference
   * @returns {Promise<Object>} File content (base64 encoded)
   */
  async getFileContent(accessToken, owner, repo, path, ref = '') {
    const safePath = encodePathSegments(path);
    const refParam = ref ? `?ref=${ref}` : '';
    const endpoint = `/repos/${owner}/${repo}/contents/${safePath}${refParam}`;
    const result = await this.request(accessToken, endpoint);
    return result.data;
  }

  /**
   * Get repository tree with caching.
   * Returns { tree: Array, sha: string }.
   */
  async getRepositoryTreeCached(accessToken, owner, repo, treeSha, recursive = true) {
    const cacheKey = `tree:${owner}/${repo}`;
    const cached = cacheGet(cacheKey);
    if (cached) return cached;

    const recursiveParam = recursive ? '?recursive=1' : '';
    const endpoint = `/repos/${owner}/${repo}/git/trees/${treeSha}${recursiveParam}`;
    const result = await this.request(accessToken, endpoint);

    const data = {
      tree: result.data.tree || [],
      sha: result.data.sha,
    };

    cacheSet(cacheKey, data);
    return data;
  }

  /**
   * Clear the TTL cache (call when user manually refreshes the tree).
   */
  static clearCache() {
    ttlCache.clear();
  }

  /**
   * Get repository tree (recursive)
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @param {string} treeSha - Tree SHA (usually from commit)
   * @param {boolean} recursive - Whether to get recursive tree
   * @returns {Promise<Object>} Git tree
   */
  async getRepositoryTree(accessToken, owner, repo, treeSha, recursive = true) {
    const recursiveParam = recursive ? '?recursive=1' : '';
    const endpoint = `/repos/${owner}/${repo}/git/trees/${treeSha}${recursiveParam}`;
    const result = await this.request(accessToken, endpoint);
    return result.data;
  }

  /**
   * Normalize GitHub repository data to our schema
   * @param {Object} repo - Raw GitHub repository object
   * @returns {Object} Normalized repository data
   */
  normalizeRepository(repo) {
    return {
      githubRepoId: repo.id,
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description || '',
      htmlUrl: repo.html_url,
      defaultBranch: repo.default_branch || 'main',
      language: repo.language || '',
      isPrivate: repo.private,
      // Additional metadata we might need
      owner: {
        login: repo.owner?.login,
        id: repo.owner?.id,
        avatarUrl: repo.owner?.avatar_url,
        type: repo.owner?.type,
      },
      createdAt: repo.created_at,
      updatedAt: repo.updated_at,
      pushedAt: repo.pushed_at,
      size: repo.size,
      stargazersCount: repo.stargazers_count,
      forksCount: repo.forks_count,
      openIssuesCount: repo.open_issues_count,
      topics: repo.topics || [],
      hasIssues: repo.has_issues,
      hasProjects: repo.has_projects,
      hasWiki: repo.has_wiki,
      archived: repo.archived,
      disabled: repo.disabled,
      visibility: repo.visibility,
    };
  }

  /**
   * Create a webhook for a repository
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @param {string} webhookUrl - URL to receive webhooks
   * @param {string} webhookSecret - Secret for webhook verification
   * @param {Array<string>} events - Events to subscribe to
   * @returns {Promise<Object>} Created webhook
   */
  async createWebhook(accessToken, owner, repo, webhookUrl, webhookSecret, events = ['pull_request', 'push']) {
    const endpoint = `/repos/${owner}/${repo}/hooks`;
    const result = await this.request(accessToken, endpoint, {
      method: 'POST',
      body: JSON.stringify({
        name: 'web',
        active: true,
        events,
        config: {
          url: webhookUrl,
          content_type: 'json',
          secret: webhookSecret,
          insecure_ssl: '0',
        },
      }),
    });
    return result.data;
  }

  /**
   * Delete a webhook
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @param {number} hookId - Webhook ID
   * @returns {Promise<void>}
   */
  async deleteWebhook(accessToken, owner, repo, hookId) {
    const endpoint = `/repos/${owner}/${repo}/hooks/${hookId}`;
    await this.request(accessToken, endpoint, { method: 'DELETE' });
  }

  /**
   * Get repository webhooks
   * @param {string} accessToken - User's GitHub access token
   * @param {string} owner - Repository owner
   * @param {string} repo - Repository name
   * @returns {Promise<Array>} List of webhooks
   */
  async getWebhooks(accessToken, owner, repo) {
    const endpoint = `/repos/${owner}/${repo}/hooks`;
    const result = await this.request(accessToken, endpoint);
    return result.data;
  }

  /**
   * Get user's GitHub profile
   * @param {string} accessToken - User's GitHub access token
   * @returns {Promise<Object>} User profile
   */
  async getUserProfile(accessToken) {
    const endpoint = '/user';
    const result = await this.request(accessToken, endpoint);
    return result.data;
  }

  /**
   * Get user's email addresses
   * @param {string} accessToken - User's GitHub access token
   * @returns {Promise<Array>} Email addresses
   */
  async getUserEmails(accessToken) {
    const endpoint = '/user/emails';
    const result = await this.request(accessToken, endpoint);
    return result.data;
  }

  /**
   * Get installation repositories (for GitHub Apps)
   * @param {string} installationToken - Installation access token
   * @returns {Promise<Array>} Repositories the installation can access
   */
  async getInstallationRepositories(installationToken) {
    const endpoint = '/installation/repositories';
    const result = await this.request(installationToken, endpoint);
    return result.data;
  }
}

// Export singleton instance
export const githubService = new GitHubService();

export default githubService;