const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const ctrl = require('../controllers/licenceController');
const authenticate = require('../middleware/auth');
const authorize = require('../middleware/rbac');
const { requirePasswordChanged } = require('../middleware/licence');

const router = Router();

const activationLimiter = rateLimit({
  windowMs: (Number(process.env.LICENCE_ACTIVATION_RATE_LIMIT_WINDOW_MINUTES) || 15) * 60 * 1000,
  limit: Number(process.env.LICENCE_ACTIVATION_RATE_LIMIT_MAX) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many licence activation attempts. Please try again later.' },
});

router.post(
  '/activate',
  activationLimiter,
  authenticate,
  requirePasswordChanged,
  authorize('agency_owner'),
  ctrl.activate,
);

module.exports = router;
