import { Repository } from '../models/Repository.js';
import { User } from '../models/User.js';
import { PullRequest } from '../models/PullRequest.js';
import { AnalysisJob } from '../models/AnalysisJob.js';
import { ChatMessage } from '../models/ChatMessage.js';
import { githubService } from '../services/githubService.js';
import { codeAnalyzer } from '../services/codeAnalyzer.js';
import aiReviewService from '../services/aiReviewService.js';
import { repoIndexingQueue, prAnalysisQueue } from '../queues/index.js';
import { connectRepoSchema } from '../models/Repository.js';
import { z } from 'zod';

/**
 * Fetch user's live GitHub repositories
 * @route GET /api/repos/github
 */
export async function getGitHubRepositories(req, res, next) {
  try {
    const user = req.user;

    // Get user with GitHub access token
    const userWithToken = await User.findById(user._id).select('+githubAccessToken');

    if (!userWithToken?.githubAccessToken) {
      return res.status(400).json({
        status: 'error',
        code: 'NO_GITHUB_TOKEN',
        message: 'GitHub account not connected. Please link your GitHub account first.',
      });
    }

    // Fetch repositories from GitHub
    const repositories = await githubService.getUserRepositories(userWithToken.githubAccessToken, {
      sort: 'updated',
      per_page: 100,
    });

    // Get already connected repo IDs to mark them
    const connectedRepos = await Repository.find({ owner: user._id }).select('githubRepoId');
    const connectedRepoIds = new Set(connectedRepos.map(r => r.githubRepoId));

    // Mark connected repositories
    const reposWithConnectionStatus = repositories.map(repo => ({
      ...repo,
      isConnected: connectedRepoIds.has(repo.githubRepoId),
    }));

    res.json({
      status: 'success',
      data: {
        repositories: reposWithConnectionStatus,
        total: reposWithConnectionStatus.length,
      },
    });
  } catch (error) {
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'GitHub access token expired. Please re-authenticate.',
      });
    }
    next(error);
  }
}

/**
 * Connect/save a selected GitHub repository
 * @route POST /api/repos/connect
 */
export async function connectRepository(req, res, next) {
  try {
    const user = req.user;
    const validatedData = connectRepoSchema.parse(req.body);
    const { githubRepoId } = validatedData;

    // Get user with GitHub access token
    const userWithToken = await User.findById(user._id).select('+githubAccessToken');

    if (!userWithToken?.githubAccessToken) {
      return res.status(400).json({
        status: 'error',
        code: 'NO_GITHUB_TOKEN',
        message: 'GitHub account not connected. Please link your GitHub account first.',
      });
    }

    // Check if already connected
    const existingRepo = await Repository.findByGithubId(user._id, githubRepoId);
    if (existingRepo) {
      return res.status(409).json({
        status: 'error',
        code: 'ALREADY_CONNECTED',
        message: 'This repository is already connected',
        data: {
          repository: existingRepo.toPublicJSON(),
        },
      });
    }

    // Fetch repository details from GitHub
    // We need to find the repo in user's list first to get owner/name
    const repositories = await githubService.getUserRepositories(userWithToken.githubAccessToken, {
      per_page: 100,
    });

    const githubRepo = repositories.find(r => r.githubRepoId === githubRepoId);

    if (!githubRepo) {
      return res.status(404).json({
        status: 'error',
        code: 'REPO_NOT_FOUND',
        message: 'Repository not found in your GitHub account',
      });
    }

    // Create repository document
    const repository = await Repository.create({
      owner: user._id,
      githubRepoId: githubRepo.githubRepoId,
      name: githubRepo.name,
      fullName: githubRepo.fullName,
      description: githubRepo.description,
      htmlUrl: githubRepo.htmlUrl,
      defaultBranch: githubRepo.defaultBranch,
      language: githubRepo.language,
      isPrivate: githubRepo.isPrivate,
      indexingStatus: 'pending',
    });

    // TODO: Create webhook on GitHub (will be implemented in Phase 1 Part 2)

    res.status(201).json({
      status: 'success',
      message: 'Repository connected successfully',
      data: {
        repository: repository.toPublicJSON(),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: 'error',
        code: 'VALIDATION_ERROR',
        message: 'Invalid input data',
        details: error.errors.map(e => `${e.path.join('.')}: ${e.message}`),
      });
    }
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'GitHub access token expired. Please re-authenticate.',
      });
    }
    next(error);
  }
}

/**
 * List all connected repositories for the logged-in user
 * @route GET /api/repos
 */
export async function getConnectedRepositories(req, res, next) {
  try {
    const user = req.user;
    const { status, page = 1, limit = 20 } = req.query;

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);

    const options = {
      status,
      limit: parseInt(limit, 10),
      skip,
      sort: { createdAt: -1 },
    };

    const repositories = await Repository.findByOwner(user._id, options);
    const total = await Repository.countDocuments({ owner: user._id });

    res.json({
      status: 'success',
      data: {
        repositories: repositories.map(r => r.toPublicJSON()),
        pagination: {
          page: parseInt(page, 10),
          limit: parseInt(limit, 10),
          total,
          pages: Math.ceil(total / parseInt(limit, 10)),
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get a single connected repository by ID
 * @route GET /api/repos/:repoId
 */
export async function getRepositoryById(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    res.json({
      status: 'success',
      data: {
        repository: repository.toPublicJSON(),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Disconnect/delete a connected repository
 * @route DELETE /api/repos/:repoId
 */
export async function disconnectRepository(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;

    const repository = await Repository.findOneAndDelete({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    // TODO: Delete webhook from GitHub (will be implemented in Phase 1 Part 2)

    res.json({
      status: 'success',
      message: 'Repository disconnected successfully',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Update repository settings
 * @route PATCH /api/repos/:repoId
 */
export async function updateRepository(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    // Only allow updating certain fields
    const allowedUpdates = ['description'];
    const updates = Object.keys(req.body)
      .filter(key => allowedUpdates.includes(key))
      .reduce((obj, key) => {
        obj[key] = req.body[key];
        return obj;
      }, {});

    Object.assign(repository, updates);
    await repository.save();

    res.json({
      status: 'success',
      message: 'Repository updated successfully',
      data: {
        repository: repository.toPublicJSON(),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Trigger repository re-indexing
 * @route POST /api/repos/:repoId/reindex
 */
export async function triggerReindex(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    if (repository.indexingStatus === 'indexing') {
      return res.status(409).json({
        status: 'error',
        code: 'ALREADY_INDEXING',
        message: 'Repository is already being indexed',
      });
    }

    // Get user with GitHub token
    const userWithToken = await User.findById(user._id).select('+githubAccessToken');

    if (!userWithToken?.githubAccessToken) {
      return res.status(400).json({
        status: 'error',
        code: 'NO_GITHUB_TOKEN',
        message: 'GitHub account not connected',
      });
    }

    // Update status to pending
    repository.indexingStatus = 'pending';
    repository.totalFilesIndexed = 0;
    repository.totalChunksIndexed = 0;
    await repository.save();

    // Fetch file count from GitHub tree immediately for accurate Dashboard count
    try {
      const [owner, repo] = repository.fullName.split('/');
      const tree = await githubService.getRepositoryTree(userWithToken.githubAccessToken, owner, repo, repository.defaultBranch, true);
      const fileCount = tree.tree?.filter(item => item.type === 'blob').length || 0;
      
      repository.totalFilesIndexed = fileCount;
      await repository.save();
      console.log(`📊 Pre-counted ${fileCount} files for ${repository.fullName}`);
    } catch (treeError) {
      console.warn('⚠️ Failed to pre-count files from GitHub tree:', treeError.message);
    }

    // Create analysis job record
    const analysisJob = await AnalysisJob.create({
      repository: repository._id,
      type: 'full_index',
      priority: 5,
      input: {
        branch: repository.defaultBranch,
      },
      status: 'queued',
    });

    // Add to BullMQ queue
    const job = await repoIndexingQueue.add('index-repo', {
      analysisJobId: analysisJob._id.toString(),
      repositoryId: repository._id.toString(),
      repoFullName: repository.fullName,
      branch: repository.defaultBranch,
      isIncremental: false,
    });

    // Update analysis job with Bull job ID
    analysisJob.bullJobId = job.id;
    await analysisJob.save();

    console.log(`📋 Queued repo indexing job: ${job.id} for ${repository.fullName}`);

    res.json({
      status: 'success',
      message: 'Re-indexing triggered successfully',
      data: {
        repository: repository.toPublicJSON(),
        jobId: job.id,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Ask a question about the codebase (AI Chat)
 * @route POST /api/repos/:repoId/ask
 */
export async function askCodebase(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;
    const { question } = req.body;

    if (!question || question.trim().length === 0) {
      return res.status(400).json({
        status: 'error',
        code: 'MISSING_QUESTION',
        message: 'Question is required',
      });
    }

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    // Get user with GitHub token for fetching repo context if needed
    const userWithToken = await User.findById(user._id).select('+githubAccessToken');

    // Use the AI review service to answer the question
    // This will use vector search if available, otherwise fetch key files
    const answer = await aiReviewService.answerCodebaseQuestion({
      question: question.trim(),
      repository,
      githubAccessToken: userWithToken?.githubAccessToken,
    });

    // Save conversation to chat history
    try {
      await ChatMessage.saveConversation(
        repository._id,
        user._id,
        question.trim(),
        answer.answer,
        {
          sources: answer.sources,
          confidence: answer.confidence,
        }
      );
    } catch (chatError) {
      console.warn('⚠️ Failed to save chat message:', chatError.message);
      // Don't fail the request if chat saving fails
    }

    res.json({
      status: 'success',
      data: {
        question: question.trim(),
        answer: answer.answer,
        sources: answer.sources || [],
        confidence: answer.confidence || 0.8,
      },
    });
  } catch (error) {
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'GitHub access token expired. Please re-authenticate.',
      });
    }
    next(error);
  }
}

/**
 * Get Pull Requests for a repository from GitHub
 * @route GET /api/repos/:repoId/prs
 */
export async function getRepositoryPRs(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;
    const { state = 'open', page = 1, per_page = 30 } = req.query;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    const userWithToken = await User.findById(user._id).select('+githubAccessToken');

    if (!userWithToken?.githubAccessToken) {
      return res.status(400).json({
        status: 'error',
        code: 'NO_GITHUB_TOKEN',
        message: 'GitHub account not connected',
      });
    }

    // Fetch PRs from GitHub
    const endpoint = `/repos/${repository.fullName}/pulls?state=${state}&page=${page}&per_page=${per_page}&sort=updated&direction=desc`;
    const prsResponse = await githubService.request(userWithToken.githubAccessToken, endpoint);
    const prs = Array.isArray(prsResponse.data) ? prsResponse.data : (prsResponse?.data || []);

    // Also get local PR records for AI review status
    const localPRs = await PullRequest.find({ repository: repository._id })
      .sort({ updatedAt: -1 })
      .limit(50);

    const localPRMap = new Map(localPRs.map(pr => [pr.number, pr]));

    // Merge GitHub data with local AI review status
    const mergedPRs = prs.map(pr => {
      const localPR = localPRMap.get(pr.number);
      return {
        ...pr,
        aiReviewStatus: localPR?.aiReviewStatus || 'pending',
        aiReviewSummary: localPR?.aiReviewSummary || null,
        aiReviewDetails: localPR?.aiReviewDetails || null,
        lastAnalyzedAt: localPR?.lastAnalyzedAt || null,
      };
    });

    res.json({
      status: 'success',
      data: {
        pullRequests: mergedPRs,
        pagination: {
          page: parseInt(page, 10),
          per_page: parseInt(per_page, 10),
        },
      },
    });
  } catch (error) {
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'GitHub access token expired. Please re-authenticate.',
      });
    }
    next(error);
  }
}

/**
 * Trigger AI review for a specific PR
 * @route POST /api/repos/:repoId/review-pr
 */
export async function reviewPR(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;
    const { prNumber } = req.body;

    if (!prNumber || !Number.isInteger(prNumber) || prNumber <= 0) {
      return res.status(400).json({
        status: 'error',
        code: 'INVALID_PR_NUMBER',
        message: 'Valid PR number is required',
      });
    }

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    const userWithToken = await User.findById(user._id).select('+githubAccessToken');

    if (!userWithToken?.githubAccessToken) {
      return res.status(400).json({
        status: 'error',
        code: 'NO_GITHUB_TOKEN',
        message: 'GitHub account not connected',
      });
    }

    // Fetch PR details from GitHub
    const prEndpoint = `/repos/${repository.fullName}/pulls/${prNumber}`;
    const githubPR = await githubService.request(userWithToken.githubAccessToken, prEndpoint);

    // Find or create local PR record
    let localPR = await PullRequest.findByGithubId(repository._id, githubPR.id);

    if (!localPR) {
      localPR = await PullRequest.create({
        repository: repository._id,
        githubPrId: githubPR.id,
        number: githubPR.number,
        title: githubPR.title,
        description: githubPR.body || '',
        state: githubPR.state === 'closed' && githubPR.merged ? 'merged' : githubPR.state,
        isDraft: githubPR.draft,
        baseBranch: githubPR.base.ref,
        headBranch: githubPR.head.ref,
        baseSha: githubPR.base.sha,
        headSha: githubPR.head.sha,
        additions: githubPR.additions || 0,
        deletions: githubPR.deletions || 0,
        changedFiles: githubPR.changed_files || 0,
        author: {
          login: githubPR.user?.login,
          id: githubPR.user?.id,
          avatarUrl: githubPR.user?.avatar_url,
          type: githubPR.user?.type,
        },
        htmlUrl: githubPR.html_url,
        diffUrl: githubPR.diff_url,
        patchUrl: githubPR.patch_url,
        aiReviewStatus: 'pending',
      });
    }

    // Update PR status to analyzing
    localPR.aiReviewStatus = 'analyzing';
    await localPR.save();

    // Create analysis job
    const analysisJob = await AnalysisJob.create({
      repository: repository._id,
      pullRequest: localPR._id,
      type: 'pr_analysis',
      priority: 10,
      input: {
        baseSha: localPR.baseSha,
        headSha: localPR.headSha,
        prNumber: localPR.number,
      },
      status: 'queued',
    });

    // Add to PR analysis queue
    const job = await prAnalysisQueue.add('analyze-pr', {
      analysisJobId: analysisJob._id.toString(),
      repositoryId: repository._id.toString(),
      pullRequestId: localPR._id.toString(),
      baseSha: localPR.baseSha,
      headSha: localPR.headSha,
      prNumber: localPR.number,
      repoFullName: repository.fullName,
      repoDefaultBranch: repository.defaultBranch,
      isPrivate: repository.isPrivate,
      postReviewToGitHub: false, // We'll return the review to the user instead
    });

    analysisJob.bullJobId = job.id;
    await analysisJob.save();

    // Return immediately with the PR info and job status
    // The actual review will be generated asynchronously
    res.json({
      status: 'success',
      message: 'AI review started',
      data: {
        pullRequest: localPR.toPublicJSON(),
        jobId: job.id,
        status: 'analyzing',
      },
    });
  } catch (error) {
    if (error.status === 404) {
      return res.status(404).json({
        status: 'error',
        code: 'PR_NOT_FOUND',
        message: 'Pull request not found',
      });
    }
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'GitHub access token expired. Please re-authenticate.',
      });
    }
    next(error);
  }
}

/**
 * Get AI review result for a PR (polling endpoint)
 * @route GET /api/repos/:repoId/prs/:prNumber/review
 */
export async function getPRReview(req, res, next) {
  try {
    const user = req.user;
    const { repoId, prNumber } = req.params;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    const localPR = await PullRequest.findOne({
      repository: repository._id,
      number: parseInt(prNumber, 10),
    });

    if (!localPR) {
      return res.status(404).json({
        status: 'error',
        code: 'PR_NOT_FOUND',
        message: 'Pull request not found in local records',
      });
    }

    res.json({
      status: 'success',
      data: {
        pullRequest: localPR.toPublicJSON(),
        aiReviewStatus: localPR.aiReviewStatus,
        aiReviewSummary: localPR.aiReviewSummary,
        aiReviewDetails: localPR.aiReviewDetails,
        lastAnalyzedAt: localPR.lastAnalyzedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get chat history for a repository
 * @route GET /api/repos/:repoId/chat
 */
export async function getChatHistory(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;
    const { limit = 50, skip = 0 } = req.query;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    const messages = await ChatMessage.findByRepositoryAndUser(repoId, user._id, {
      limit: parseInt(limit, 10),
      skip: parseInt(skip, 10),
      sort: { createdAt: -1 },
    });

    const total = await ChatMessage.countDocuments({ repository: repoId, user: user._id });

    res.json({
      status: 'success',
      data: {
        messages: messages.map(m => m.toPublicJSON()).reverse(), // Return in chronological order
        pagination: {
          limit: parseInt(limit, 10),
          skip: parseInt(skip, 10),
          total,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Clear chat history for a repository
 * @route DELETE /api/repos/:repoId/chat
 */
export async function clearChatHistory(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    await ChatMessage.deleteMany({ repository: repoId, user: user._id });

    res.json({
      status: 'success',
      message: 'Chat history cleared successfully',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Resolve the correct default branch for a repository.
 * Tries: GitHub API metadata -> repository.defaultBranch -> main -> master -> HEAD
 */
async function resolveDefaultBranch(githubService, accessToken, owner, repo, storedDefaultBranch) {
  // 1. Try fetching real repo metadata from GitHub
  try {
    const metadata = await githubService.getRepository(accessToken, owner, repo);
    if (metadata && metadata.defaultBranch) {
      return metadata.defaultBranch;
    }
  } catch (_) {
    // Fall through to stored/fallback branches
  }

  // 2. Use stored defaultBranch if present
  if (storedDefaultBranch) {
    return storedDefaultBranch;
  }

  // 3. Fallback chain
  return 'main';
}

export async function getFileTree(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    // 1. Check if indexed file tree/chunks exist in MongoDB for this repository
    const existingJob = await AnalysisJob.findOne({
      repository: repository._id,
      type: { $in: ['full_index', 'incremental_index'] },
      status: 'completed',
    }).sort({ completedAt: -1 });

    const hasIndexedData = !!existingJob && (existingJob.output?.chunksCreated || 0) > 0;

    const [owner, repo] = repository.fullName.split('/');

    if (!owner || !repo) {
      return res.status(400).json({
        status: 'error',
        code: 'INVALID_REPO_FULLNAME',
        message: 'Repository fullName is malformed. Please reconnect the repository.',
      });
    }

    // 2. Get user's GitHub access token (optional - only use if present)
    const userWithToken = await User.findById(user._id).select('+githubAccessToken');
    const accessToken = userWithToken?.githubAccessToken || null;

    // 3. Resolve the correct default branch (GitHub API -> stored -> fallback)
    const defaultBranch = await resolveDefaultBranch(
      githubService,
      accessToken,
      owner,
      repo,
      repository.defaultBranch
    );

    // 4. Fetch tree from GitHub API (with cache + token priority + 401 fallback)
    const tree = await githubService.getRepositoryTreeCached(accessToken, owner, repo, defaultBranch, true);

    res.json({
      status: 'success',
      data: {
        tree: tree.tree || [],
        sha: tree.sha,
        hasIndexedData,
        defaultBranch,
      },
    });
  } catch (error) {
    // 403 rate limit: clear, actionable message
    if (error.status === 403 || error.isRateLimit) {
      return res.status(403).json({
        status: 'error',
        code: 'GITHUB_RATE_LIMIT',
        message: 'GitHub API hourly rate limit reached. Reconnect your GitHub account in Profile -> Accounts for 5,000 requests/hour, or try again shortly.',
      });
    }
    // Only return clean error if both authenticated and unauthenticated requests fail
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'Repository not found or is Private on GitHub. Please reconnect your GitHub account in Profile -> Accounts to access private repositories.',
      });
    }
    if (error.status === 404) {
      return res.status(404).json({
        status: 'error',
        code: 'REPO_NOT_FOUND_ON_GITHUB',
        message: 'Repository not found or is Private on GitHub. Please reconnect your GitHub account in Profile -> Accounts to access private repositories.',
      });
    }
    next(error);
  }
}

/**
 * Get file content from repository
 * @route GET /api/repos/:repoId/file?path=<filePath>
 */
export async function getFileContent(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;
    const filePath = req.query.path || req.query.filePath || req.body?.path;

    if (!filePath) {
      return res.status(400).json({
        status: 'error',
        code: 'MISSING_FILE_PATH',
        message: 'File path is required',
      });
    }

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    // 2. Get user's GitHub access token (optional - only use if present)
    const userWithToken = await User.findById(user._id).select('+githubAccessToken');
    const accessToken = userWithToken?.githubAccessToken || null;

    const [owner, repo] = repository.fullName.split('/');

    if (!owner || !repo) {
      return res.status(400).json({
        status: 'error',
        code: 'INVALID_REPO_FULLNAME',
        message: 'Repository fullName is malformed. Please reconnect the repository.',
      });
    }

    // 3. Resolve the correct default branch (GitHub API -> stored -> fallback)
    const defaultBranch = await resolveDefaultBranch(
      githubService,
      accessToken,
      owner,
      repo,
      repository.defaultBranch
    );

    // 4. Fetch file content from GitHub API (cache + token priority + raw fallback on 401/403/404)
    const file = await githubService.getFileContentCached(accessToken, owner, repo, filePath, defaultBranch);

    if (!file.content) {
      return res.status(404).json({
        status: 'error',
        code: 'FILE_NOT_FOUND',
        message: 'File not found or is empty',
      });
    }

    const decoded = file.content; // getFileContentCached already decodes base64 to utf-8

    res.json({
      status: 'success',
      data: {
        path: filePath,
        content: decoded,
        encoding: 'utf-8',
        size: file.size,
        sha: file.sha,
      },
    });
  } catch (error) {
    // 403 rate limit: clear, actionable message
    if (error.status === 403 || error.isRateLimit) {
      return res.status(403).json({
        status: 'error',
        code: 'GITHUB_RATE_LIMIT',
        message: 'GitHub API hourly rate limit reached. Reconnect your GitHub account in Profile -> Accounts for 5,000 requests/hour, or try again shortly.',
      });
    }
    if (error.status === 404) {
      return res.status(404).json({
        status: 'error',
        code: 'FILE_NOT_FOUND',
        message: 'Repository not found or is Private on GitHub. Please reconnect your GitHub account in Profile -> Accounts to access private repositories.',
      });
    }
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'Repository not found or is Private on GitHub. Please reconnect your GitHub account in Profile -> Accounts to access private repositories.',
      });
    }
    next(error);
  }
}

/**
 * Run AI architecture audit on repository
 * @route POST /api/repos/:repoId/audit
 */
export async function auditRepository(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    const userWithToken = await User.findById(user._id).select('+githubAccessToken');

    if (!userWithToken?.githubAccessToken) {
      return res.status(400).json({
        status: 'error',
        code: 'NO_GITHUB_TOKEN',
        message: 'GitHub account not connected',
      });
    }

    // Create analysis job
    const analysisJob = await AnalysisJob.create({
      repository: repository._id,
      type: 'full_index', // Using full_index type for audit
      priority: 5,
      input: {
        branch: repository.defaultBranch,
      },
      status: 'processing',
    });

    // Fetch key files for audit
    const [owner, repo] = repository.fullName.split('/');
    const repoFiles = await githubService.getRepositoryContents(userWithToken.githubAccessToken, owner, repo, '');
    const keyFiles = repoFiles
      .filter(f => f.type === 'file' && ['package.json', 'README.md', 'tsconfig.json', 'docker-compose.yml', '.github'].some(key => f.name.includes(key)))
      .slice(0, 30);

    let keyFileContents = {};
    for (const file of keyFiles) {
      try {
        const content = await githubService.getFileContent(userWithToken.githubAccessToken, owner, repo, file.path);
        if (content.content) {
          keyFileContents[file.path] = Buffer.from(content.content, 'base64').toString('utf-8').slice(0, 5000);
        }
      } catch {}
    }

    // Also get a sample of source files
    const sourceFiles = repoFiles
      .filter(f => f.type === 'file' && ['.js', '.ts', '.py', '.java', '.go', '.rs', '.cpp', '.cs'].some(ext => f.name.endsWith(ext)))
      .slice(0, 20);

    for (const file of sourceFiles) {
      try {
        const content = await githubService.getFileContent(userWithToken.githubAccessToken, owner, repo, file.path);
        if (content.content) {
          keyFileContents[file.path] = Buffer.from(content.content, 'base64').toString('utf-8').slice(0, 3000);
        }
      } catch {}
    }

    // Build context for AI audit
    const contextText = Object.entries(keyFileContents)
      .slice(0, 15)
      .map(([path, content]) => `
--- File: ${path} ---
${content}
`).join('\n');

    // Generate audit using AI
    const audit = await aiReviewService.generateArchitectureAudit({
      repository,
      contextText,
      keyFiles: Object.keys(keyFileContents),
    });

    // Save audit to analysis job
    analysisJob.status = 'completed';
    analysisJob.output = {
      audit,
    };
    analysisJob.completedAt = new Date();
    await analysisJob.save();

    // Also store audit in repository metadata and dedicated fields
    repository.metadata = repository.metadata || {};
    repository.metadata.lastAudit = audit;
    repository.metadata.lastAuditAt = new Date();
    repository.latestAudit = audit;
    repository.latestAuditAt = new Date();
    await repository.save();

    res.json({
      status: 'success',
      data: {
        audit,
        jobId: analysisJob._id,
      },
    });
  } catch (error) {
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'GitHub access token expired. Please re-authenticate.',
      });
    }

    // Handle transient AI service errors (e.g., 503 Service Unavailable)
    if (error.isTransient || error.status === 503) {
      return res.status(503).json({
        status: 'error',
        code: 'AI_SERVICE_UNAVAILABLE',
        message: error.message || 'The AI service is temporarily overloaded. Please try again in a moment.',
        retryable: true,
      });
    }

    next(error);
  }
}

/**
 * Explain a specific file with AI
 * @route POST /api/repos/:repoId/explain-file
 */
export async function explainFile(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;
    const { filePath, content } = req.body;

    if (!filePath || !content) {
      return res.status(400).json({
        status: 'error',
        code: 'MISSING_PARAMETERS',
        message: 'filePath and content are required',
      });
    }

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    const explanation = await aiReviewService.explainFile({
      filePath,
      content,
      repository,
    });

    res.json({
      status: 'success',
      data: {
        filePath,
        explanation,
      },
    });
  } catch (error) {
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'GitHub access token expired. Please re-authenticate.',
      });
    }
    next(error);
  }
}

/**
 * Fix code using AI
 * @route POST /api/repos/:repoId/fix-code
 */
export async function fixCode(req, res, next) {
  try {
    const user = req.user;
    const { repoId } = req.params;
    const { filePath, content, issue } = req.body;

    if (!filePath || !content || !issue) {
      return res.status(400).json({
        status: 'error',
        code: 'MISSING_PARAMETERS',
        message: 'filePath, content, and issue are required',
      });
    }

    const repository = await Repository.findOne({ _id: repoId, owner: user._id });

    if (!repository) {
      return res.status(404).json({
        status: 'error',
        code: 'REPOSITORY_NOT_FOUND',
        message: 'Repository not found',
      });
    }

    const userWithToken = await User.findById(user._id).select('+githubAccessToken');

    if (!userWithToken?.githubAccessToken) {
      return res.status(400).json({
        status: 'error',
        code: 'NO_GITHUB_TOKEN',
        message: 'GitHub account not connected',
      });
    }

    const fix = await aiReviewService.fixCode({
      filePath,
      content,
      issue,
      repository,
      githubAccessToken: userWithToken.githubAccessToken,
    });

    res.json({
      status: 'success',
      data: {
        filePath,
        fixedCode: fix.fixedCode,
        explanation: fix.explanation,
      },
    });
  } catch (error) {
    if (error.status === 401) {
      return res.status(401).json({
        status: 'error',
        code: 'GITHUB_TOKEN_EXPIRED',
        message: 'GitHub access token expired. Please re-authenticate.',
      });
    }
    next(error);
  }
}

export default {
  getGitHubRepositories,
  connectRepository,
  getConnectedRepositories,
  getRepositoryById,
  disconnectRepository,
  updateRepository,
  triggerReindex,
  getChatHistory,
  clearChatHistory,
  getFileTree,
  getFileContent,
  auditRepository,
  explainFile,
  fixCode,
  getRepositoryPRs,
  reviewPR,
  getPRReview,
};