import mongoose from 'mongoose';
import { z } from 'zod';
import bcrypt from 'bcryptjs';

const REFRESH_TOKEN_HASH_ROUNDS = 12;
const EMAIL_OTP_HASH_ROUNDS = 10;

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
    },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    avatar: {
      type: String,
      default: '',
    },
    password: {
      type: String,
      select: false, // Never return password by default
      minlength: [8, 'Password must be at least 8 characters'],
    },
    githubId: {
      type: String,
      unique: true,
      sparse: true, // Allow null/undefined values
    },
    githubUsername: {
      type: String,
      unique: true,
      sparse: true,
    },
    githubAccessToken: {
      type: String,
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    // Email OTP verification fields (hashed for security)
    emailOtp: {
      type: String,
      select: false, // Never return OTP by default
    },
    emailOtpExpiry: {
      type: Date,
      select: false,
    },
    emailOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    emailOtpLastSent: {
      type: Date,
      select: false,
    },
    lastLoginAt: {
      type: Date,
    },
    refreshToken: {
      type: String,
      select: false,
    },
    // Profile fields
    phone: {
      type: String,
      default: '',
    },
    bio: {
      type: String,
      default: '',
    },
    linkedinUrl: {
      type: String,
      default: '',
    },
    portfolioUrl: {
      type: String,
      default: '',
    },
    avatarUrl: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual for repositories (to be populated)
userSchema.virtual('repositories', {
  ref: 'Repository',
  localField: '_id',
  foreignField: 'owner',
});

// Pre-save middleware to update lastLoginAt
userSchema.pre('save', function (next) {
  if (this.isModified('password')) {
    // Password will be hashed in the controller before save
  }
  next();
});

// Static method to find by email
userSchema.statics.findByEmail = function (email) {
  return this.findOne({ email: email.toLowerCase() });
};

// Static method to find by GitHub ID
userSchema.statics.findByGitHubId = function (githubId) {
  return this.findOne({ githubId });
};

// Method to check if user has password (for OAuth users)
userSchema.methods.hasPassword = function () {
  return !!this.password;
};

// Hash a refresh token for storage
userSchema.methods.hashRefreshToken = async function (token) {
  return bcrypt.hash(token, REFRESH_TOKEN_HASH_ROUNDS);
};

// Verify a refresh token against the stored hash
userSchema.methods.verifyRefreshToken = async function (token) {
  if (!this.refreshToken) return false;
  return bcrypt.compare(token, this.refreshToken);
};

// Hash an email OTP for storage
userSchema.methods.hashEmailOtp = async function (otp) {
  return bcrypt.hash(otp, EMAIL_OTP_HASH_ROUNDS);
};

// Verify an email OTP against the stored hash
userSchema.methods.verifyEmailOtp = async function (otp) {
  if (!this.emailOtp) return false;
  return bcrypt.compare(otp, this.emailOtp);
};

// Method to get public profile
userSchema.methods.toPublicJSON = function () {
  return {
    id: this._id,
    email: this.email,
    name: this.name,
    avatar: this.avatar,
    avatarUrl: this.avatarUrl,
    phone: this.phone,
    bio: this.bio,
    linkedinUrl: this.linkedinUrl,
    portfolioUrl: this.portfolioUrl,
    githubUsername: this.githubUsername,
    role: this.role,
    isEmailVerified: this.isEmailVerified,
    createdAt: this.createdAt,
    lastLoginAt: this.lastLoginAt,
    hasPassword: this.hasPassword(),
    isGithubConnected: !!this.githubAccessToken,
  };
};

export const User = mongoose.model('User', userSchema);

// Zod validation schemas
export const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const updateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  avatar: z.string().url().optional().or(z.literal('')),
  phone: z.string().max(20).optional(),
  bio: z.string().max(500).optional(),
  linkedinUrl: z.string().url().optional().or(z.literal('')),
  portfolioUrl: z.string().url().optional().or(z.literal('')),
  avatarUrl: z.string().url().optional().or(z.literal('')),
});

export const setPasswordSchema = z.object({
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Password is required'),
});

// OTP verification schemas
export const verifyOtpSchema = z.object({
  email: z.string().email('Invalid email address'),
  otp: z.string().length(6, 'OTP must be 6 digits').regex(/^\d{6}$/, 'OTP must be numeric'),
});

export const resendOtpSchema = z.object({
  email: z.string().email('Invalid email address'),
});

export default User;