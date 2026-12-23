const { Router } = require('express');
const ctrl = require('../controllers/expiryAlertController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

router.use(...agencyGuard, authorize('agency_owner', 'dispatcher'));

router.get('/', ctrl.getExpiryAlerts);
router.get('/expiring', ctrl.getExpiringDocuments);
router.get('/stats', ctrl.getExpiryStats);

module.exports = router;
