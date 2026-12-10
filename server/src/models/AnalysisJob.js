import mongoose from 'mongoose';
import { z } from 'zod';

const analysisJobSchema = new mongoose.Schema(
  {
    repository: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: [true, 'Repository is required'],
      index: true,
    },
    pullRequest: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PullRequest',
      index: true,
    },
    type: {
      type: String,
      enum: ['full_index', 'incremental_index', 'pr_analysis', 'pr_review'],
      required: [true, 'Job type is required'],
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'failed', 'cancelled'],
      default: 'queued',
      index: true,
    },
    priority: {
      type: Number,
      default: 0, // Higher = more priority
    },
    input: {
      // For PR analysis
      baseSha: { type: String },
      headSha: { type: String },
      prNumber: { type: Number },
      // For repo indexing
      branch: { type: String, default: 'main' },
      commitSha: { type: String },
    },
    output: {
      filesAnalyzed: { type: Number, default: 0 },
      chunksCreated: { type: Number, default: 0 },
      embeddingsGenerated: { type: Number, default: 0 },
      issuesFound: { type: Number, default: 0 },
      reviewSummary: { type: String },
      reviewDetails: { type: mongoose.Schema.Types.Mixed },
    },
    error: {
      message: { type: String },
      stack: { type: String },
      code: { type: String },
    },
    progress: {
      currentStep: { type: String },
      stepsCompleted: { type: Number, default: 0 },
      totalSteps: { type: Number, default: 0 },
      percentage: { type: Number, default: 0, min: 0, max: 100 },
    },
    startedAt: {
      type: Date,
    },
    completedAt: {
      type: Date,
    },
    duration: {
      type: Number, // in milliseconds
    },
    bullJobId: {
      type: String,
      index: true,
    },
    retries: {
      type: Number,
      default: 0,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Indexes
analysisJobSchema.index({ repository: 1, status: 1 });
analysisJobSchema.index({ pullRequest: 1, status: 1 });
analysisJobSchema.index({ repository: 1, createdAt: -1 });
analysisJobSchema.index({ status: 1, priority: -1, createdAt: 1 });

// Virtual for related pull request
analysisJobSchema.virtual('pullRequestDetails', {
  ref: 'PullRequest',
  localField: 'pullRequest',
  foreignField: '_id',
  justOne: true,
});

// Virtual for repository
analysisJobSchema.virtual('repositoryDetails', {
  ref: 'Repository',
  localField: 'repository',
  foreignField: '_id',
  justOne: true,
});

// Static method to find jobs by repository
analysisJobSchema.statics.findByRepository = function (repositoryId, options = {}) {
  const { status, type, limit = 50, skip = 0, sort = { createdAt: -1 } } = options;
  const query = { repository: repositoryId };
  if (status) query.status = status;
  if (type) query.type = type;
  return this.find(query).sort(sort).skip(skip).limit(limit);
};

// Static method to find pending/processing jobs for a repository
analysisJobSchema.statics.findActiveByRepository = function (repositoryId) {
  return this.find({
    repository: repositoryId,
    status: { $in: ['queued', 'processing'] },
  }).sort({ priority: -1, createdAt: 1 });
};

// Static method to find job by Bull job ID
analysisJobSchema.statics.findByBullJobId = function (bullJobId) {
  return this.findOne({ bullJobId });
};

// Method to mark as processing
analysisJobSchema.methods.markProcessing = function () {
  this.status = 'processing';
  this.startedAt = new Date();
  this.progress = {
    currentStep: 'starting',
    stepsCompleted: 0,
    totalSteps: 0,
    percentage: 0,
  };
  return this.save();
};

// Method to update progress
analysisJobSchema.methods.updateProgress = function (step, stepsCompleted, totalSteps) {
  this.progress = {
    currentStep: step,
    stepsCompleted,
    totalSteps,
    percentage: totalSteps > 0 ? Math.round((stepsCompleted / totalSteps) * 100) : 0,
  };
  return this.save();
};

// Method to mark as completed
analysisJobSchema.methods.markCompleted = function (output = {}) {
  this.status = 'completed';
  this.completedAt = new Date();
  this.duration = this.completedAt - this.startedAt;
  this.output = { ...this.output, ...output };
  this.progress.percentage = 100;
  return this.save();
};

// Method to mark as failed
analysisJobSchema.methods.markFailed = function (error) {
  this.status = 'failed';
  this.completedAt = new Date();
  this.duration = this.completedAt - this.startedAt;
  this.error = {
    message: error.message,
    stack: error.stack,
    code: error.code,
  };
  return this.save();
};

// Method to increment retry
analysisJobSchema.methods.incrementRetry = function () {
  this.retries += 1;
  this.status = 'queued';
  this.error = undefined;
  return this.save();
};

// Method to get public-safe data
analysisJobSchema.methods.toPublicJSON = function () {
  return {
    id: this._id,
    type: this.type,
    status: this.status,
    priority: this.priority,
    input: this.input,
    output: this.output,
    error: this.error,
    progress: this.progress,
    startedAt: this.startedAt,
    completedAt: this.completedAt,
    duration: this.duration,
    retries: this.retries,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const AnalysisJob = mongoose.model('AnalysisJob', analysisJobSchema);

// Zod validation schemas
export const createAnalysisJobSchema = z.object({
  repository: z.string().min(1), // ObjectId as string
  pullRequest: z.string().min(1).optional(),
  type: z.enum(['full_index', 'incremental_index', 'pr_analysis', 'pr_review']),
  priority: z.number().int().default(0),
  input: z.object({
    baseSha: z.string().optional(),
    headSha: z.string().optional(),
    prNumber: z.number().int().positive().optional(),
    branch: z.string().optional(),
    commitSha: z.string().optional(),
  }).optional(),
});

export default AnalysisJob;