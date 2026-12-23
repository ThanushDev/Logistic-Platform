const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const ctrl = require('../controllers/authController');
const authenticate = require('../middleware/auth');

const router = Router();

const forgotPasswordLimiter = rateLimit({
  windowMs:
    (Number(process.env.PASSWORD_RESET_RATE_LIMIT_WINDOW_MINUTES) || 15) * 60 * 1000,
  limit: Number(process.env.PASSWORD_RESET_RATE_LIMIT_MAX) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many password reset requests. Please try again later.' },
});

// Rate-limit login attempts (covers admin and agency logins).
const loginLimiter = rateLimit({
  windowMs: (Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MINUTES) || 15) * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT_MAX) || 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Please try again later.' },
});

router.post('/register',         ctrl.register);
router.post('/login',            loginLimiter, ctrl.login);
router.post('/refresh',          ctrl.refresh);
router.get('/me',                authenticate, ctrl.getMe);
router.post('/change-password',  authenticate, ctrl.changePassword);
router.post('/forgot-password',  forgotPasswordLimiter, ctrl.forgotPassword);
router.post('/reset-password',   ctrl.resetPassword);

module.exports = router;
