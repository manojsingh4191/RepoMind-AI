import { User } from "../models/User.js";
import {
  hashPassword,
  comparePassword,
  validatePasswordStrength,
} from "../utils/password.js";
import { generateTokens, verifyRefreshToken } from "../utils/jwt.js";
import {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  setPasswordSchema,
  changePasswordSchema,
  deleteAccountSchema,
} from "../models/User.js";
import { z } from "zod";

/**
 * Register a new user
 * @route POST /api/auth/register
 */
export async function register(req, res, next) {
  try {
    // Validate request body
    const validatedData = registerSchema.parse(req.body);
    const { email, name, password } = validatedData;

    // Check password strength
    const passwordValidation = validatePasswordStrength(password);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        status: "error",
        code: "WEAK_PASSWORD",
        message: "Password does not meet requirements",
        details: passwordValidation.errors,
      });
    }

    // Check if user already exists
    const existingUser = await User.findByEmail(email);
    if (existingUser) {
      return res.status(409).json({
        status: "error",
        code: "EMAIL_EXISTS",
        message: "An account with this email already exists",
      });
    }

    // Hash password
    const hashedPassword = await hashPassword(password);

    // Create user
    const user = await User.create({
      email,
      name,
      password: hashedPassword,
      isEmailVerified: false, // In production, send verification email
    });

    // Generate tokens
    const { accessToken, refreshToken } = generateTokens(user);

    // Save refresh token to user (hashed in production)
    user.refreshToken = refreshToken;
    await user.save();

    // Set refresh token as httpOnly cookie
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    const publicUser = user.toPublicJSON();

    // Consistent { token, user } payload (flat + nested envelope for
    // compatibility with clients reading either shape)
    res.status(201).json({
      status: "success",
      message: "Account created successfully",
      token: accessToken,
      user: publicUser,
      data: {
        token: accessToken,
        accessToken, // legacy alias
        user: publicUser,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: "error",
        code: "VALIDATION_ERROR",
        message: "Invalid input data",
        details: error.errors.map((e) => `${e.path.join(".")}: ${e.message}`),
      });
    }
    next(error);
  }
}

/**
 * Login user
 * @route POST /api/auth/login
 */
export async function login(req, res, next) {
  try {
    const validatedData = loginSchema.parse(req.body);
    const { email, password } = validatedData;

    // Find user with password field
    const user = await User.findByEmail(email).select("+password");

    if (!user) {
      return res.status(401).json({
        status: "error",
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
      });
    }

    // Check if user has password (OAuth users might not)
    if (!user.hasPassword()) {
      return res.status(401).json({
        status: "error",
        code: "OAUTH_ACCOUNT",
        message: "This account uses OAuth. Please sign in with GitHub.",
      });
    }

    // Verify password
    const isPasswordValid = await comparePassword(password, user.password);

    if (!isPasswordValid) {
      return res.status(401).json({
        status: "error",
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
      });
    }

    // Update last login
    user.lastLoginAt = new Date();
    await user.save();

    // Generate tokens
    const { accessToken, refreshToken } = generateTokens(user);

    // Save refresh token
    user.refreshToken = refreshToken;
    await user.save();

    // Set refresh token cookie
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const publicUser = user.toPublicJSON();

    // Consistent { token, user } payload (flat + nested envelope for
    // compatibility with clients reading either shape)
    res.json({
      status: "success",
      message: "Logged in successfully",
      token: accessToken,
      user: publicUser,
      data: {
        token: accessToken,
        accessToken, // legacy alias
        user: publicUser,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: "error",
        code: "VALIDATION_ERROR",
        message: "Invalid input data",
        details: error.errors.map((e) => `${e.path.join(".")}: ${e.message}`),
      });
    }
    next(error);
  }
}

/**
 * Logout user
 * @route POST /api/auth/logout
 */
export async function logout(req, res, next) {
  try {
    // Clear refresh token from user
    if (req.user) {
      req.user.refreshToken = undefined;
      await req.user.save();
    }

    // Clear refresh token cookie
    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    });

    res.json({
      status: "success",
      message: "Logged out successfully",
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Refresh access token
 * @route POST /api/auth/refresh
 */
export async function refreshAccessToken(req, res, next) {
  try {
    const refreshToken = req.cookies?.refreshToken || req.body.refreshToken;

    if (!refreshToken) {
      return res.status(401).json({
        status: "error",
        code: "NO_REFRESH_TOKEN",
        message: "Refresh token required",
      });
    }

    // Verify refresh token
    const decoded = verifyRefreshToken(refreshToken);

    if (!decoded) {
      return res.status(401).json({
        status: "error",
        code: "INVALID_REFRESH_TOKEN",
        message: "Invalid or expired refresh token",
      });
    }

    // Find user and verify refresh token matches
    const user = await User.findById(decoded.userId);

    if (!user || user.refreshToken !== refreshToken) {
      return res.status(401).json({
        status: "error",
        code: "INVALID_REFRESH_TOKEN",
        message: "Invalid refresh token",
      });
    }

    // Generate new tokens
    const tokens = generateTokens(user);

    // Update refresh token
    user.refreshToken = tokens.refreshToken;
    await user.save();

    // Set new refresh token cookie
    res.cookie("refreshToken", tokens.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      status: "success",
      data: {
        token: tokens.accessToken,
        accessToken: tokens.accessToken, // legacy alias
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Start the GitHub OAuth flow
 * @route GET /api/auth/github
 *
 * Redirects the browser to GitHub's OAuth authorize page using
 * GITHUB_CLIENT_ID / GITHUB_CALLBACK_URL from the environment. If the OAuth
 * credentials are not configured, redirects back to the login page with a
 * clear error notification instead of rendering a blank JSON response.
 */
export function githubOAuthStart(req, res) {
  const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
  const clientId = process.env.GITHUB_CLIENT_ID;
  const callbackUrl =
    process.env.GITHUB_CALLBACK_URL ||
    `${req.protocol}://${req.get("host")}/api/auth/github/callback`;

  if (!clientId) {
    return res.redirect(`${clientUrl}/login?error=oauth_not_configured`);
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    scope: "user:email repo",
    allow_signup: "true",
  });

  return res.redirect(
    `https://github.com/login/oauth/authorize?${params.toString()}`,
  );
}

/**
 * GitHub OAuth callback handler
 * @route GET /api/auth/github/callback
 */
export async function githubCallback(req, res, next) {
  try {
    // This will be called after passport authentication
    // The user is attached by passport
    const user = req.user;
    const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";

    if (!user) {
      return res.redirect(`${clientUrl}/login?error=oauth_failed`);
    }

    // Generate tokens
    const { accessToken, refreshToken } = generateTokens(user);

    // Save refresh token
    user.refreshToken = refreshToken;
    user.lastLoginAt = new Date();
    await user.save();

    // Set refresh token cookie
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    // Redirect to frontend with access token
    const frontendUrl = `${clientUrl}/auth/callback?token=${accessToken}`;
    res.redirect(frontendUrl);
  } catch (error) {
    next(error);
  }
}

/**
 * GitHub OAuth strategy callback for passport
 * This handles both new and existing users
 */
export async function githubStrategyCallback(
  accessToken,
  refreshToken,
  profile,
  done,
) {
  try {
    // Find or create user
    let user = await User.findByGitHubId(profile.id);

    if (!user) {
      // Check if user exists with same email
      const email = profile.emails?.[0]?.value;
      if (email) {
        user = await User.findByEmail(email);
      }
    }

    if (user) {
      // Update GitHub info if not already linked
      if (!user.githubId) {
        user.githubId = profile.id;
        user.githubUsername = profile.username;
        user.githubAccessToken = accessToken;
        if (!user.avatar && profile.photos?.[0]?.value) {
          user.avatar = profile.photos[0].value;
        }
        await user.save();
      }
      return done(null, user);
    }

    // Create new user
    const username = profile.username || `user_${profile.id}`;
    const email = profile.emails?.[0]?.value || `${username}@github.local`;
    const name = profile.displayName || username;

    // Generate a random password for OAuth users (they won't use it)
    const randomPassword = await hashPassword(
      `oauth_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    );

    user = await User.create({
      email: email.toLowerCase(),
      name,
      password: randomPassword,
      githubId: profile.id,
      githubUsername: profile.username,
      githubAccessToken: accessToken,
      avatar: profile.photos?.[0]?.value || "",
      isEmailVerified: true, // GitHub emails are verified
    });

    return done(null, user);
  } catch (error) {
    return done(error, null);
  }
}

/**
 * Link GitHub account to existing user
 * @route POST /api/auth/link-github
 */
export async function linkGitHub(req, res, next) {
  try {
    // Requires authentication
    const user = req.user;

    if (user.githubId) {
      return res.status(400).json({
        status: "error",
        code: "ALREADY_LINKED",
        message: "GitHub account already linked",
      });
    }

    // GitHub profile should be available from passport session
    // This would be called after GitHub OAuth flow for logged-in users
    const githubProfile = req.session?.githubProfile;

    if (!githubProfile) {
      return res.status(400).json({
        status: "error",
        code: "NO_GITHUB_PROFILE",
        message:
          "GitHub profile not found. Please authenticate with GitHub first.",
      });
    }

    // Check if GitHub account is already linked to another user
    const existingUser = await User.findByGitHubId(githubProfile.id);
    if (existingUser && existingUser._id.toString() !== user._id.toString()) {
      return res.status(409).json({
        status: "error",
        code: "GITHUB_LINKED",
        message: "This GitHub account is already linked to another user",
      });
    }

    // Link GitHub account
    user.githubId = githubProfile.id;
    user.githubUsername = githubProfile.username;
    user.githubAccessToken = githubProfile.accessToken;
    if (!user.avatar && githubProfile.photos?.[0]?.value) {
      user.avatar = githubProfile.photos[0].value;
    }
    await user.save();

    res.json({
      status: "success",
      message: "GitHub account linked successfully",
      data: {
        user: user.toPublicJSON(),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get current user profile with full info
 * @route GET /api/auth/me
 */
export async function getMe(req, res, next) {
  try {
    // User is attached by protect middleware
    const user = req.user;

    res.json({
      status: "success",
      data: {
        user: user.toPublicJSON(),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Update user profile
 * @route PATCH /api/auth/me
 */
export async function updateProfile(req, res, next) {
  try {
    const validatedData = updateProfileSchema.parse(req.body);
    const user = req.user;

    // Update allowed fields
    if (validatedData.name) user.name = validatedData.name;
    if (validatedData.avatar !== undefined) user.avatar = validatedData.avatar;
    if (validatedData.phone !== undefined) user.phone = validatedData.phone;
    if (validatedData.bio !== undefined) user.bio = validatedData.bio;
    if (validatedData.linkedinUrl !== undefined)
      user.linkedinUrl = validatedData.linkedinUrl;
    if (validatedData.portfolioUrl !== undefined)
      user.portfolioUrl = validatedData.portfolioUrl;
    if (validatedData.avatarUrl !== undefined)
      user.avatarUrl = validatedData.avatarUrl;

    await user.save();

    res.json({
      status: "success",
      message: "Profile updated successfully",
      data: {
        user: user.toPublicJSON(),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: "error",
        code: "VALIDATION_ERROR",
        message: "Invalid input data",
        details: error.errors.map((e) => `${e.path.join(".")}: ${e.message}`),
      });
    }
    next(error);
  }
}

/**
 * Set password for OAuth users (first time)
 * @route POST /api/auth/password
 */
export async function setPassword(req, res, next) {
  try {
    const validatedData = setPasswordSchema.parse(req.body);
    const { newPassword } = validatedData;

    // Validate new password strength
    const passwordValidation = validatePasswordStrength(newPassword);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        status: "error",
        code: "WEAK_PASSWORD",
        message: "New password does not meet requirements",
        details: passwordValidation.errors,
      });
    }

    const user = req.user;

    // Only allow setting password if user doesn't have one (OAuth-only users)
    if (user.hasPassword()) {
      return res.status(400).json({
        status: "error",
        code: "PASSWORD_EXISTS",
        message:
          "User already has a password. Use change-password endpoint instead.",
      });
    }

    user.password = await hashPassword(newPassword);
    await user.save();

    res.json({
      status: "success",
      message: "Password set successfully",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: "error",
        code: "VALIDATION_ERROR",
        message: "Invalid input data",
        details: error.errors.map((e) => `${e.path.join(".")}: ${e.message}`),
      });
    }
    next(error);
  }
}

/**
 * Change password
 * @route POST /api/auth/change-password
 */
export async function changePassword(req, res, next) {
  try {
    const validatedData = changePasswordSchema.parse(req.body);
    const { currentPassword, newPassword } = validatedData;

    // Validate new password strength
    const passwordValidation = validatePasswordStrength(newPassword);
    if (!passwordValidation.isValid) {
      return res.status(400).json({
        status: "error",
        code: "WEAK_PASSWORD",
        message: "New password does not meet requirements",
        details: passwordValidation.errors,
      });
    }

    // Get user with password
    const user = await User.findById(req.user._id).select("+password");

    if (!user.hasPassword()) {
      return res.status(400).json({
        status: "error",
        code: "OAUTH_ACCOUNT",
        message:
          "Cannot change password for OAuth account. Use set-password instead.",
      });
    }

    // Verify current password
    const isValid = await comparePassword(currentPassword, user.password);
    if (!isValid) {
      return res.status(401).json({
        status: "error",
        code: "INVALID_PASSWORD",
        message: "Current password is incorrect",
      });
    }

    // Hash and update password
    user.password = await hashPassword(newPassword);
    await user.save();

    res.json({
      status: "success",
      message: "Password changed successfully",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: "error",
        code: "VALIDATION_ERROR",
        message: "Invalid input data",
        details: error.errors.map((e) => `${e.path.join(".")}: ${e.message}`),
      });
    }
    next(error);
  }
}

/**
 * Disconnect GitHub account
 * @route POST /api/auth/disconnect-github
 */
export async function disconnectGitHub(req, res, next) {
  try {
    const user = req.user;

    if (!user.githubId) {
      return res.status(400).json({
        status: "error",
        code: "NOT_LINKED",
        message: "No GitHub account linked",
      });
    }

    // Ensure user has password before unlinking
    if (!user.hasPassword()) {
      return res.status(400).json({
        status: "error",
        code: "PASSWORD_REQUIRED",
        message: "Set a password before unlinking GitHub account",
      });
    }

    user.githubId = undefined;
    user.githubUsername = undefined;
    user.githubAccessToken = undefined;
    await user.save();

    res.json({
      status: "success",
      message: "GitHub account unlinked successfully",
      data: {
        user: user.toPublicJSON(),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Delete user account
 * @route DELETE /api/auth/account
 */
export async function deleteAccount(req, res, next) {
  try {
    const validatedData = deleteAccountSchema.parse(req.body);
    const { password } = validatedData;

    // Get user with password
    const user = await User.findById(req.user._id).select("+password");

    if (!user.hasPassword()) {
      return res.status(400).json({
        status: "error",
        code: "NO_PASSWORD",
        message: "Cannot delete OAuth-only account. Contact support.",
      });
    }

    // Verify password
    const isValid = await comparePassword(password, user.password);
    if (!isValid) {
      return res.status(401).json({
        status: "error",
        code: "INVALID_PASSWORD",
        message: "Invalid password",
      });
    }

    // Delete associated data
    const { ChatMessage } = await import("../models/ChatMessage.js");
    const { Repository } = await import("../models/Repository.js");

    // Delete chat messages
    await ChatMessage.deleteMany({ user: user._id });

    // Delete repositories (and associated PRs, analysis jobs)
    const repositories = await Repository.find({ owner: user._id });
    const repoIds = repositories.map((r) => r._id);

    const { PullRequest } = await import("../models/PullRequest.js");
    const { AnalysisJob } = await import("../models/AnalysisJob.js");

    await PullRequest.deleteMany({ repository: { $in: repoIds } });
    await AnalysisJob.deleteMany({ repository: { $in: repoIds } });
    await Repository.deleteMany({ owner: user._id });

    // Delete user
    await User.findByIdAndDelete(user._id);

    // Clear cookies
    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    });

    res.json({
      status: "success",
      message: "Account deleted successfully",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        status: "error",
        code: "VALIDATION_ERROR",
        message: "Invalid input data",
        details: error.errors.map((e) => `${e.path.join(".")}: ${e.message}`),
      });
    }
    next(error);
  }
}

export default {
  register,
  login,
  getMe,
  updateProfile,
  changePassword,
  setPassword,
  logout,
  refreshAccessToken,
  githubOAuthStart,
  githubCallback,
  githubStrategyCallback,
  linkGitHub,
  disconnectGitHub,
  deleteAccount,
};
