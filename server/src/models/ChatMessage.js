import mongoose from 'mongoose';
import { z } from 'zod';

const chatMessageSchema = new mongoose.Schema(
  {
    repository: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Repository',
      required: [true, 'Repository is required'],
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User is required'],
      index: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: [true, 'Role is required'],
    },
    content: {
      type: String,
      required: [true, 'Content is required'],
    },
    referencedFiles: [{
      filePath: { type: String, required: true },
      language: { type: String },
      relevance: { type: Number },
    }],
    metadata: {
      confidence: { type: Number },
      sources: [{ type: mongoose.Schema.Types.Mixed }],
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Indexes
chatMessageSchema.index({ repository: 1, createdAt: -1 });
chatMessageSchema.index({ user: 1, createdAt: -1 });
chatMessageSchema.index({ repository: 1, user: 1, createdAt: -1 });

// Static method to find messages for a repository
chatMessageSchema.statics.findByRepository = function (repositoryId, options = {}) {
  const { limit = 50, skip = 0, sort = { createdAt: -1 } } = options;
  return this.find({ repository: repositoryId }).sort(sort).skip(skip).limit(limit);
};

// Static method to find messages for a user in a repository
chatMessageSchema.statics.findByRepositoryAndUser = function (repositoryId, userId, options = {}) {
  const { limit = 50, skip = 0, sort = { createdAt: -1 } } = options;
  return this.find({ repository: repositoryId, user: userId }).sort(sort).skip(skip).limit(limit);
};

// Static method to save a conversation pair (user + assistant)
chatMessageSchema.statics.saveConversation = async function (repositoryId, userId, userContent, assistantContent, assistantMetadata = {}) {
  const userMessage = await this.create({
    repository: repositoryId,
    user: userId,
    role: 'user',
    content: userContent,
  });

  const assistantMessage = await this.create({
    repository: repositoryId,
    user: userId,
    role: 'assistant',
    content: assistantContent,
    referencedFiles: assistantMetadata.sources?.map(s => ({
      filePath: s.file,
      relevance: s.relevance,
    })) || [],
    metadata: {
      confidence: assistantMetadata.confidence,
      sources: assistantMetadata.sources,
    },
  });

  return { userMessage, assistantMessage };
};

// Method to get public-safe data
chatMessageSchema.methods.toPublicJSON = function () {
  return {
    id: this._id,
    role: this.role,
    content: this.content,
    referencedFiles: this.referencedFiles,
    metadata: this.metadata,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);

// Zod validation schemas
export const chatMessageZodSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1, 'Content is required'),
  referencedFiles: z.array(z.object({
    filePath: z.string(),
    language: z.string().optional(),
    relevance: z.number().optional(),
  })).optional(),
  metadata: z.object({
    confidence: z.number().optional(),
    sources: z.array(z.any()).optional(),
  }).optional(),
});

export default ChatMessage;