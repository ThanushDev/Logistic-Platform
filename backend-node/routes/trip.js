const { Router } = require('express');
const ctrl = require('../controllers/tripController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

router.post('/optimize', ...agencyGuard, authorize('agency_owner', 'dispatcher'), ctrl.generateOptimizedTrip);
router.get('/', ...agencyGuard, authorize('agency_owner', 'dispatcher', 'driver'), ctrl.listTrips);

module.exports = router;
