const { Router } = require('express');
const ctrl = require('../controllers/trackingController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

router.get(
  '/live-fleet',
  ...agencyGuard,
  authorize('agency_owner', 'dispatcher'),
  ctrl.liveFleet,
);

module.exports = router;
