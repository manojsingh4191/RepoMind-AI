import mongoose from 'mongoose';
import { z } from 'zod';

const repositorySchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Repository owner is required'],
      index: true,
    },
    githubRepoId: {
      type: Number,
      required: [true, 'GitHub repository ID is required'],
    },
    name: {
      type: String,
      required: [true, 'Repository name is required'],
      trim: true,
    },
    fullName: {
      type: String,
      required: [true, 'Repository full name is required'],
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    htmlUrl: {
      type: String,
      required: [true, 'Repository HTML URL is required'],
      trim: true,
    },
    defaultBranch: {
      type: String,
      default: 'main',
    },
    language: {
      type: String,
      default: '',
    },
    isPrivate: {
      type: Boolean,
      default: false,
    },
    indexingStatus: {
      type: String,
      enum: {
        values: ['pending', 'indexing', 'completed', 'failed'],
        message: 'Invalid indexing status',
      },
      default: 'pending',
    },
    lastIndexedAt: {
      type: Date,
    },
    totalFilesIndexed: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalChunksIndexed: {
      type: Number,
      default: 0,
      min: 0,
    },
    latestAudit: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    latestAuditAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Compound unique index: one repo per GitHub ID per user
repositorySchema.index({ owner: 1, githubRepoId: 1 }, { unique: true });

// Index for queries
repositorySchema.index({ owner: 1, indexingStatus: 1 });
repositorySchema.index({ owner: 1, createdAt: -1 });

// Virtual for pull requests (to be populated later)
repositorySchema.virtual('pullRequests', {
  ref: 'PullRequest',
  localField: '_id',
  foreignField: 'repository',
});

// Virtual for code analysis jobs
repositorySchema.virtual('analysisJobs', {
  ref: 'AnalysisJob',
  localField: '_id',
  foreignField: 'repository',
});

// Static method to find user's repositories
repositorySchema.statics.findByOwner = function (ownerId, options = {}) {
  const { status, limit = 50, skip = 0, sort = { createdAt: -1 } } = options;
  const query = { owner: ownerId };
  if (status) query.indexingStatus = status;
  return this.find(query).sort(sort).skip(skip).limit(limit);
};

// Static method to find by GitHub repo ID and owner
repositorySchema.statics.findByGithubId = function (ownerId, githubRepoId) {
  return this.findOne({ owner: ownerId, githubRepoId });
};

// Method to update indexing status
repositorySchema.methods.updateIndexingStatus = function (status, additionalData = {}) {
  this.indexingStatus = status;
  if (status === 'completed' || status === 'failed') {
    this.lastIndexedAt = new Date();
  }
  Object.assign(this, additionalData);
  return this.save();
};

// Method to get public-safe data
repositorySchema.methods.toPublicJSON = function () {
  return {
    id: this._id,
    githubRepoId: this.githubRepoId,
    name: this.name,
    fullName: this.fullName,
    description: this.description,
    htmlUrl: this.htmlUrl,
    defaultBranch: this.defaultBranch,
    language: this.language,
    isPrivate: this.isPrivate,
    indexingStatus: this.indexingStatus,
    lastIndexedAt: this.lastIndexedAt,
    totalFilesIndexed: this.totalFilesIndexed,
    totalChunksIndexed: this.totalChunksIndexed,
    latestAudit: this.latestAudit,
    latestAuditAt: this.latestAuditAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Repository = mongoose.model('Repository', repositorySchema);

// Zod validation schemas
export const connectRepoSchema = z.object({
  githubRepoId: z.number().int().positive('GitHub repository ID must be a positive integer'),
});

export const updateRepoSchema = z.object({
  description: z.string().optional(),
  defaultBranch: z.string().optional(),
  // Only allow status updates for internal use
});

export default Repository;