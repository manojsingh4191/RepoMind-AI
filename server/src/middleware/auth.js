import { User } from '../models/User.js';
import { verifyAccessToken, extractTokenFromHeader } from '../utils/jwt.js';

/**
 * Authentication middleware - protects routes requiring valid access token
 * Attaches `req.user` with user document (excluding password)
 */
export async function protect(req, _res, next) {
  try {
    const token = extractTokenFromHeader(req.headers.authorization);

    if (!token) {
      const error = new Error('Authentication required');
      error.statusCode = 401;
      error.code = 'UNAUTHORIZED';
      return next(error);
    }

    const decoded = verifyAccessToken(token);

    if (!decoded) {
      const error = new Error('Invalid or expired token');
      error.statusCode = 401;
      error.code = 'INVALID_TOKEN';
      return next(error);
    }

    // Find user and attach to request (password is not selected by default)
    const user = await User.findById(decoded.userId);

    if (!user) {
      const error = new Error('User no longer exists');
      error.statusCode = 401;
      error.code = 'USER_NOT_FOUND';
      return next(error);
    }

    req.user = user;
    req.token = token;
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Optional authentication middleware - attaches user if token is valid
 * Does not throw error if no token or invalid token
 */
export async function optionalAuth(req, _res, next) {
  try {
    const token = extractTokenFromHeader(req.headers.authorization);

    if (!token) {
      return next();
    }

    const decoded = verifyAccessToken(token);

    if (!decoded) {
      return next();
    }

    const user = await User.findById(decoded.userId);

    if (user) {
      req.user = user;
      req.token = token;
    }

    next();
  } catch {
    // Silently ignore errors for optional auth
    next();
  }
}

/**
 * Role-based authorization middleware
 * @param {...string} roles - Allowed roles
 * @returns Middleware function
 */
export function authorize(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      const error = new Error('Authentication required');
      error.statusCode = 401;
      error.code = 'UNAUTHORIZED';
      return next(error);
    }

    if (!roles.includes(req.user.role)) {
      const error = new Error('Insufficient permissions');
      error.statusCode = 403;
      error.code = 'FORBIDDEN';
      return next(error);
    }

    next();
  };
}

/**
 * Check if user owns resource or is admin
 * @param {string} resourceUserIdField - Field on req.params or req.body containing resource owner ID
 * @returns Middleware function
 */
export function authorizeOwnerOrAdmin(resourceUserIdField = 'userId') {
  return (req, _res, next) => {
    if (!req.user) {
      const error = new Error('Authentication required');
      error.statusCode = 401;
      error.code = 'UNAUTHORIZED';
      return next(error);
    }

    const resourceUserId = req.params[resourceUserIdField] || req.body[resourceUserIdField];

    if (!resourceUserId) {
      const error = new Error('Resource owner not specified');
      error.statusCode = 400;
      error.code = 'BAD_REQUEST';
      return next(error);
    }

    const isOwner = req.user._id.toString() === resourceUserId.toString();
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      const error = new Error('Access denied: not the resource owner');
      error.statusCode = 403;
      error.code = 'FORBIDDEN';
      return next(error);
    }

    next();
  };
}

export default { protect, optionalAuth, authorize, authorizeOwnerOrAdmin };