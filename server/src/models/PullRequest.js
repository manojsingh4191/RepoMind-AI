import mongoose from 'mongoose';
import { z } from 'zod';

const pullRequestSchema = new mongoose.Schema(
  {
    repository: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: [true, 'Repository is required'],
      index: true,
    },
    githubPrId: {
      type: Number,
      required: [true, 'GitHub PR ID is required'],
    },
    number: {
      type: Number,
      required: [true, 'PR number is required'],
    },
    title: {
      type: String,
      required: [true, 'PR title is required'],
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    state: {
      type: String,
      enum: ['open', 'closed', 'merged'],
      default: 'open',
    },
    isDraft: {
      type: Boolean,
      default: false,
    },
    baseBranch: {
      type: String,
      required: [true, 'Base branch is required'],
    },
    headBranch: {
      type: String,
      required: [true, 'Head branch is required'],
    },
    baseSha: {
      type: String,
      required: [true, 'Base SHA is required'],
    },
    headSha: {
      type: String,
      required: [true, 'Head SHA is required'],
    },
    author: {
      login: { type: String, required: true },
      id: { type: Number, required: true },
      avatarUrl: { type: String },
      type: { type: String },
    },
    htmlUrl: {
      type: String,
      required: [true, 'PR HTML URL is required'],
    },
    diffUrl: {
      type: String,
    },
    patchUrl: {
      type: String,
    },
    additions: {
      type: Number,
      default: 0,
    },
    deletions: {
      type: Number,
      default: 0,
    },
    changedFiles: {
      type: Number,
      default: 0,
    },
    reviewStatus: {
      type: String,
      enum: ['pending', 'reviewing', 'changes_requested', 'approved', 'merged', 'closed'],
      default: 'pending',
    },
    aiReviewStatus: {
      type: String,
      enum: ['pending', 'analyzing', 'completed', 'failed'],
      default: 'pending',
    },
    aiReviewSummary: {
      type: String,
    },
    aiReviewDetails: {
      type: mongoose.Schema.Types.Mixed,
    },
    lastAnalyzedAt: {
      type: Date,
    },
    webhookEvents: [{
      event: { type: String, required: true },
      deliveryId: { type: String, required: true },
      processedAt: { type: Date, default: Date.now },
      payload: { type: mongoose.Schema.Types.Mixed },
    }],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Compound unique index: one PR per GitHub PR ID per repository
pullRequestSchema.index({ repository: 1, githubPrId: 1 }, { unique: true });

// Indexes for queries
pullRequestSchema.index({ repository: 1, state: 1 });
pullRequestSchema.index({ repository: 1, number: 1 });
pullRequestSchema.index({ repository: 1, aiReviewStatus: 1 });
pullRequestSchema.index({ 'author.login': 1 });
pullRequestSchema.index({ createdAt: -1 });

// Virtual for reviews (to be populated later)
pullRequestSchema.virtual('reviews', {
  ref: 'Review',
  localField: '_id',
  foreignField: 'pullRequest',
});

// Virtual for analysis jobs
pullRequestSchema.virtual('analysisJobs', {
  ref: 'AnalysisJob',
  localField: '_id',
  foreignField: 'pullRequest',
});

// Static method to find by GitHub PR ID
pullRequestSchema.statics.findByGithubId = function (repositoryId, githubPrId) {
  return this.findOne({ repository: repositoryId, githubPrId });
};

// Static method to find open PRs for a repository
pullRequestSchema.statics.findOpenByRepository = function (repositoryId) {
  return this.find({ repository: repositoryId, state: 'open' }).sort({ createdAt: -1 });
};

// Method to add webhook event
pullRequestSchema.methods.addWebhookEvent = function (event, deliveryId, payload) {
  this.webhookEvents.push({ event, deliveryId, payload });
  return this.save();
};

// Method to update from GitHub payload
pullRequestSchema.methods.updateFromGithub = function (githubPr) {
  this.title = githubPr.title;
  this.description = githubPr.body || '';
  this.state = githubPr.state === 'closed' && githubPr.merged ? 'merged' : githubPr.state;
  this.isDraft = githubPr.draft;
  this.baseBranch = githubPr.base.ref;
  this.headBranch = githubPr.head.ref;
  this.baseSha = githubPr.base.sha;
  this.headSha = githubPr.head.sha;
  this.additions = githubPr.additions || 0;
  this.deletions = githubPr.deletions || 0;
  this.changedFiles = githubPr.changed_files || 0;
  this.author = {
    login: githubPr.user?.login,
    id: githubPr.user?.id,
    avatarUrl: githubPr.user?.avatar_url,
    type: githubPr.user?.type,
  };
  this.diffUrl = githubPr.diff_url;
  this.patchUrl = githubPr.patch_url;
  this.htmlUrl = githubPr.html_url;
  return this.save();
};

// Method to get public-safe data
pullRequestSchema.methods.toPublicJSON = function () {
  return {
    id: this._id,
    githubPrId: this.githubPrId,
    number: this.number,
    title: this.title,
    description: this.description,
    state: this.state,
    isDraft: this.isDraft,
    baseBranch: this.baseBranch,
    headBranch: this.headBranch,
    baseSha: this.baseSha,
    headSha: this.headSha,
    author: this.author,
    htmlUrl: this.htmlUrl,
    additions: this.additions,
    deletions: this.deletions,
    changedFiles: this.changedFiles,
    reviewStatus: this.reviewStatus,
    aiReviewStatus: this.aiReviewStatus,
    aiReviewSummary: this.aiReviewSummary,
    lastAnalyzedAt: this.lastAnalyzedAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const PullRequest = mongoose.model('PullRequest', pullRequestSchema);

// Zod validation schemas
export const createPullRequestSchema = z.object({
  githubPrId: z.number().int().positive(),
  number: z.number().int().positive(),
  title: z.string().min(1).max(500),
  description: z.string().optional(),
  state: z.enum(['open', 'closed', 'merged']).default('open'),
  isDraft: z.boolean().default(false),
  baseBranch: z.string().min(1),
  headBranch: z.string().min(1),
  baseSha: z.string().min(1),
  headSha: z.string().min(1),
  author: z.object({
    login: z.string(),
    id: z.number(),
    avatarUrl: z.string().url().optional(),
    type: z.string().optional(),
  }),
  htmlUrl: z.string().url(),
  additions: z.number().int().nonnegative().default(0),
  deletions: z.number().int().nonnegative().default(0),
  changedFiles: z.number().int().nonnegative().default(0),
});

export default PullRequest;