import passport from 'passport';
import { Strategy as GitHubStrategy } from 'passport-github2';
import { env } from './env.js';
import { githubStrategyCallback } from '../controllers/authController.js';

/**
 * Whether GitHub OAuth credentials are configured. When false, the strategy
 * is NOT registered (passport-github2 throws if constructed without a
 * clientID) and /api/auth/github redirects to /login with a clear error.
 */
export const githubOAuthConfigured = Boolean(
  env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
);

/**
 * Configure Passport with GitHub OAuth 2.0 strategy
 */
if (githubOAuthConfigured) {
  passport.use(
    new GitHubStrategy(
      {
        clientID: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
        callbackURL: env.GITHUB_CALLBACK_URL,
        scope: ['user:email', 'repo'],
      },
      githubStrategyCallback
    )
  );
}

// Serialize user for session (if using sessions)
passport.serializeUser((user, done) => {
  done(null, user._id.toString());
});

passport.deserializeUser(async (id, done) => {
  try {
    const { User } = await import('../models/User.js');
    const user = await User.findById(id);
    done(null, user);
  } catch (error) {
    done(error, null);
  }
});

export default passport;