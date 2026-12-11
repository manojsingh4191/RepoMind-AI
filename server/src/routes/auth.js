import express from 'express';
import passport from 'passport';
import { protect } from '../middleware/auth.js';
import { githubOAuthConfigured } from '../config/passport.js';
import {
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
} from '../controllers/authController.js';

const router = express.Router();

// Public routes
router.post('/register', register);
router.post('/login', login);
router.post('/refresh', refreshAccessToken);
router.post('/verify-otp', verifyOtp);
router.post('/resend-otp', resendOtp);

// GitHub OAuth routes
// Explicit redirect to https://github.com/login/oauth/authorize?... using
// GITHUB_CLIENT_ID. If credentials are missing, the handler redirects to
// /login?error=oauth_not_configured so the UI shows a clear notification
// instead of a blank {"data":{}} JSON screen.
router.get('/github', githubOAuthStart);

router.get('/github/callback', (req, res, next) => {
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

  if (!githubOAuthConfigured) {
    return res.redirect(`${clientUrl}/login?error=oauth_not_configured`);
  }

  // Custom callback so any OAuth failure redirects to the login page with a
  // clear error instead of falling through to the JSON error handler.
  passport.authenticate('github', { session: false }, (err, user) => {
    if (err || !user) {
      return res.redirect(`${clientUrl}/login?error=oauth_failed`);
    }
    req.user = user;
    next();
  })(req, res, next);
}, githubCallback);

// Protected routes (require authentication)
router.use(protect);

router.get('/me', getMe);
router.put('/profile', updateProfile);
router.put('/password', changePassword);
router.post('/password', setPassword);
router.post('/logout', logout);
router.post('/disconnect-github', disconnectGitHub);
router.delete('/account', deleteAccount);

export default router;