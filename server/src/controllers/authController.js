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
  verifyOtpSchema,
  resendOtpSchema,
} from "../models/User.js";
import { env, isSmtpConfigured } from "../config/env.js";
import nodemailer from "nodemailer";
import { z } from "zod";
import crypto from "crypto";

/**
 * Create nodemailer transporter for OTP emails
 */
function createOtpTransporter() {
  if (!isSmtpConfigured()) {
    return null;
  }
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
    pool: true,
    maxConnections: 3,
    maxMessages: 50,
    rateDelta: 1000,
    rateLimit: 5,
  });
}

/**
 * Send OTP email
 */
async function sendOtpEmail(email, otp) {
  const transporter = createOtpTransporter();

  if (!transporter) {
    console.log('[Auth] SMTP not configured — OTP email not sent');
    return { success: true, logged: true };
  }

  const emailHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: #0d1117; color: #e6edf3; padding: 24px; border-radius: 8px 8px 0 0; text-align: center; }
    .content { background: #f6f8fa; padding: 32px; border: 1px solid #d0d7de; border-top: none; border-radius: 0 0 8px 8px; text-align: center; }
    .otp { font-size: 36px; font-weight: 700; letter-spacing: 8px; color: #0d1117; font-family: 'JetBrains Mono', monospace; background: #fff; padding: 16px 24px; border: 1px solid #d0d7de; border-radius: 8px; display: inline-block; margin: 16px 0; }
    .footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid #d0d7de; font-size: 12px; color: #656d76; }
    .warning { color: #da3633; font-size: 13px; margin-top: 16px; }
  </style>
</head>
<body>
  <div class="header">
    <h1 style="margin: 0;">🔐 Verify Your Email</h1>
  </div>
  <div class="content">
    <p style="font-size: 16px; color: #24292f; margin-bottom: 16px;">Welcome to RepoMind AI! Please use the OTP below to verify your email address.</p>
    <div class="otp">${otp}</div>
    <p style="font-size: 14px; color: #57606a;">This OTP is valid for <strong>10 minutes</strong>.</p>
    <p class="warning">If you didn't create an account, please ignore this email.</p>
  </div>
  <div class="footer">
    Sent from RepoMind AI at ${new Date().toISOString()}
  </div>
</body>
</html>
  `.trim();

  const emailText = `
Verify Your Email - RepoMind AI

Your OTP: ${otp}

This OTP is valid for 10 minutes.

If you didn't create an account, please ignore this email.
  `.trim();

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: email,
    subject: 'Your RepoMind AI Verification Code',
    text: emailText,
    html: emailHtml,
  });

  return { success: true, sent: true };
}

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
    const existingUser = await User.findByEmail(email).select("+emailOtp +emailOtpExpiry +emailOtpAttempts +emailOtpLastSent +isEmailVerified");
    if (existingUser) {
      // If user exists and is already verified, return error
      if (existingUser.isEmailVerified) {
        return res.status(409).json({
          status: "error",
          code: "EMAIL_EXISTS",
          message: "An account with this email already exists",
        });
      }
      // If user exists but is not verified, we can resend OTP (handled by resend-otp endpoint)
      // For register, we'll treat this as an attempt to re-register and return error
      return res.status(409).json({
        status: "error",
        code: "EMAIL_EXISTS",
        message: "An account with this email already exists. Please verify your email or request a new OTP.",
      });
    }

    // Hash password
    const hashedPassword = await hashPassword(password);

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Hash OTP before storing
    const hashedOtp = await User.prototype.hashEmailOtp(otp);

    // Create user with OTP
    const user = await User.create({
      email,
      name,
      password: hashedPassword,
      isEmailVerified: false,
      emailOtp: hashedOtp,
      emailOtpExpiry: otpExpiry,
      emailOtpAttempts: 0,
      emailOtpLastSent: new Date(),
    });

    // Send OTP email
    try {
      await sendOtpEmail(user.email, otp);
    } catch (emailError) {
      console.error('[Auth] Failed to send OTP email:', emailError);
      // Don't fail registration if email fails - user can request resend
    }

    const publicUser = user.toPublicJSON();

    res.status(201).json({
      status: "success",
      message: "Account created. Please verify your email with the OTP sent to your inbox.",
      requiresOtpVerification: true,
      user: publicUser,
      data: {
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
    const user = await User.findByEmail(email).select("+password +isEmailVerified");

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

    // Check if email is verified
    if (!user.isEmailVerified) {
      return res.status(401).json({
        status: "error",
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email address before signing in. Check your inbox for the OTP.",
        requiresOtpVerification: true,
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

    // Save hashed refresh token
    user.refreshToken = await user.hashRefreshToken(refreshToken);
    await user.save();

    // Set refresh token cookie — sameSite: 'strict' for same-site email/password login
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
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

    // Clear refresh token cookie — sameSite: 'strict' matches the set cookie
    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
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

    // Find user and verify refresh token matches (hashed)
    const user = await User.findById(decoded.userId).select('+refreshToken');

    if (!user || !(await user.verifyRefreshToken(refreshToken))) {
      return res.status(401).json({
        status: "error",
        code: "INVALID_REFRESH_TOKEN",
        message: "Invalid refresh token",
      });
    }

    // Generate new tokens
    const tokens = generateTokens(user);

    // Update refresh token (hashed)
    user.refreshToken = await user.hashRefreshToken(tokens.refreshToken);
    await user.save();

    // Set new refresh token cookie — sameSite: 'strict' for same-site token refresh
    res.cookie("refreshToken", tokens.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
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
 * Verify email OTP
 * @route POST /api/auth/verify-otp
 */
export async function verifyOtp(req, res, next) {
  try {
    const validatedData = verifyOtpSchema.parse(req.body);
    const { email, otp } = validatedData;

    // Find user with OTP fields
    const user = await User.findByEmail(email).select("+emailOtp +emailOtpExpiry +emailOtpAttempts +isEmailVerified");

    if (!user) {
      return res.status(404).json({
        status: "error",
        code: "USER_NOT_FOUND",
        message: "No account found with this email address",
      });
    }

    // Check if already verified
    if (user.isEmailVerified) {
      return res.status(400).json({
        status: "error",
        code: "ALREADY_VERIFIED",
        message: "Email is already verified. You can sign in now.",
      });
    }

    // Check if OTP exists
    if (!user.emailOtp || !user.emailOtpExpiry) {
      return res.status(400).json({
        status: "error",
        code: "OTP_NOT_FOUND",
        message: "No OTP found. Please request a new OTP.",
      });
    }

    // Check OTP expiry
    if (new Date() > user.emailOtpExpiry) {
      return res.status(400).json({
        status: "error",
        code: "OTP_EXPIRED",
        message: "OTP has expired. Please request a new OTP.",
      });
    }

    // Check OTP attempts (max 5 attempts)
    if (user.emailOtpAttempts >= 5) {
      return res.status(400).json({
        status: "error",
        code: "OTP_MAX_ATTEMPTS",
        message: "Too many failed attempts. Please request a new OTP.",
      });
    }

    // Verify OTP (hashed comparison)
    const isOtpValid = await user.verifyEmailOtp(otp);
    if (!isOtpValid) {
      // Increment attempts
      user.emailOtpAttempts += 1;
      await user.save();

      return res.status(400).json({
        status: "error",
        code: "INVALID_OTP",
        message: "Invalid OTP. Please try again.",
        attemptsRemaining: 5 - user.emailOtpAttempts,
      });
    }

    // OTP verified successfully
    user.isEmailVerified = true;
    user.emailOtp = undefined;
    user.emailOtpExpiry = undefined;
    user.emailOtpAttempts = 0;
    user.emailOtpLastSent = undefined;
    await user.save();

    // Generate tokens
    const { accessToken, refreshToken } = generateTokens(user);

    // Save hashed refresh token
    user.refreshToken = await user.hashRefreshToken(refreshToken);
    await user.save();

    // Set refresh token cookie — sameSite: 'strict' for same-site OTP verification
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const publicUser = user.toPublicJSON();

    res.json({
      status: "success",
      message: "Email verified successfully. You are now logged in.",
      token: accessToken,
      user: publicUser,
      data: {
        token: accessToken,
        accessToken,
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
 * Resend OTP email
 * @route POST /api/auth/resend-otp
 */
export async function resendOtp(req, res, next) {
  try {
    const validatedData = resendOtpSchema.parse(req.body);
    const { email } = validatedData;

    // Find user with OTP fields
    const user = await User.findByEmail(email).select("+emailOtp +emailOtpExpiry +emailOtpAttempts +emailOtpLastSent +isEmailVerified");

    if (!user) {
      // Don't reveal if email exists
      return res.json({
        status: "success",
        message: "If the email exists, a new OTP has been sent.",
      });
    }

    // Check if already verified
    if (user.isEmailVerified) {
      return res.status(400).json({
        status: "error",
        code: "ALREADY_VERIFIED",
        message: "Email is already verified. You can sign in now.",
      });
    }

    // Rate limiting: cooldown of 60 seconds between resends
    if (user.emailOtpLastSent) {
      const timeSinceLastSent = Date.now() - user.emailOtpLastSent.getTime();
      if (timeSinceLastSent < 60000) { // 60 seconds
        const waitTime = Math.ceil((60000 - timeSinceLastSent) / 1000);
        return res.status(429).json({
          status: "error",
          code: "OTP_RESEND_COOLDOWN",
          message: `Please wait ${waitTime} seconds before requesting a new OTP.`,
        });
      }
    }

    // Generate new OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Hash OTP before storing
    const hashedOtp = await User.prototype.hashEmailOtp(otp);

    // Update user with new OTP
    user.emailOtp = hashedOtp;
    user.emailOtpExpiry = otpExpiry;
    user.emailOtpAttempts = 0;
    user.emailOtpLastSent = new Date();
    await user.save();

    // Send OTP email
    try {
      await sendOtpEmail(user.email, otp);
    } catch (emailError) {
      console.error('[Auth] Failed to send OTP email:', emailError);
      return res.status(500).json({
        status: "error",
        code: "EMAIL_SEND_FAILED",
        message: "Failed to send OTP email. Please try again later.",
      });
    }

    res.json({
      status: "success",
      message: "A new OTP has been sent to your email.",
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
 * Start the GitHub OAuth flow
 * @route GET /api/auth/github
 *
 * Redirects the browser to GitHub's OAuth authorize page using
 * GITHUB_CLIENT_ID / GITHUB_CALLBACK_URL from the environment. If the OAuth
 * credentials are not configured, redirects back to the login page with a
 * clear error notification instead of rendering a blank JSON response.
 * Supports optional "link" mode for linking GitHub to an existing account.
 * Implements CSRF protection via signed state parameter.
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

  // Check if this is a linking request (user already authenticated)
  const isLinking = req.query.link === 'true' && req.isAuthenticated?.() && req.user;

  // Generate CSRF token for state parameter
  const csrfToken = crypto.randomBytes(32).toString('hex');
  const stateData = { link: false, userId: undefined, csrf: csrfToken };
  
  if (isLinking) {
    stateData.link = true;
    stateData.userId = req.user._id.toString();
  }

  // Store CSRF token in secure httpOnly cookie for validation on callback
  res.cookie('oauth_state', csrfToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: 'lax',
    maxAge: 10 * 60 * 1000, // 10 minutes
  });

  const params = new URLSearchParams({
    client_id: process.env.GITHUB_CLIENT_ID,
    redirect_uri: process.env.GITHUB_CALLBACK_URL || `${req.protocol}://${req.get("host")}/api/auth/github/callback`,
    scope: "user:email repo",
    allow_signup: "true",
    state: JSON.stringify(stateData),
  });

  return res.redirect(
    `https://github.com/login/oauth/authorize?${params.toString()}`,
  );
}

/**
 * GitHub OAuth callback handler
 * @route GET /api/auth/github/callback
 * Validates OAuth state parameter (CSRF protection) for both login and linking flows
 */
export async function githubCallback(req, res, next) {
  try {
    // Parse state to check if this is a linking flow and validate CSRF
    let state = { link: false, userId: null, csrf: null };
    try {
      state = JSON.parse(req.query.state || '{}');
    } catch {
      // Ignore state parse errors - will fail CSRF validation
    }

    // Validate CSRF token - required for both login and linking flows
    const cookieCsrf = req.cookies?.oauth_state;
    if (!state.csrf || !cookieCsrf || state.csrf !== cookieCsrf) {
      const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
      console.warn('⚠️ GitHub OAuth: Invalid or missing CSRF state parameter');
      return res.redirect(`${clientUrl}/login?error=invalid_state`);
    }

    // Clear the CSRF cookie
    res.clearCookie('oauth_state', {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: 'lax',
    });

    const isLinking = state.link === true;
    const linkingUserId = state.userId;
    const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";

    // This will be called after passport authentication
    // The user is attached by passport (from githubStrategyCallback)
    const user = req.user;

    if (!user) {
      return res.redirect(`${clientUrl}/login?error=oauth_failed`);
    }

    // Handle linking flow: user is already authenticated and wants to link GitHub
    if (isLinking && linkingUserId) {
      // Verify the user matches the linking user ID
      if (user._id.toString() !== linkingUserId) {
        return res.redirect(`${clientUrl}/account?tab=accounts&error=link_failed`);
      }

      // User is already linked in githubStrategyCallback if not already linked
      // Generate new tokens for the linked user
      const { accessToken, refreshToken } = generateTokens(user);

      // Save hashed refresh token
      user.refreshToken = await user.hashRefreshToken(refreshToken);
      user.lastLoginAt = new Date();
      await user.save();

      // Set refresh token cookie — sameSite: 'lax' required for cross-site GitHub OAuth redirect
      res.cookie("refreshToken", refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      // Redirect to frontend account page with success
      const frontendUrl = `${clientUrl}/account?tab=accounts&linked=github`;
      return res.redirect(frontendUrl);
    }

    // Standard login flow - redirect with token in URL (will be exchanged for cookie on frontend)
    const { accessToken, refreshToken } = generateTokens(user);

    // Save hashed refresh token
    user.refreshToken = await user.hashRefreshToken(refreshToken);
    user.lastLoginAt = new Date();
    await user.save();

    // Set refresh token cookie — sameSite: 'lax' required for cross-site GitHub OAuth redirect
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
    // Invalidate existing refresh tokens on password change
    user.refreshToken = undefined;
    await user.save();

    // Clear refresh token cookie — sameSite: 'strict' matches the set cookie
    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
    });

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

    // Clear cookies — sameSite: 'strict' matches the set cookie
    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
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
  disconnectGitHub,
  deleteAccount,
  verifyOtp,
  resendOtp,
};
