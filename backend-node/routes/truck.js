const { Router } = require('express');
const ctrl = require('../controllers/truckController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

router.use(...agencyGuard, authorize('agency_owner', 'dispatcher'));

router.post('/', ctrl.createTruck);
router.get('/', ctrl.listMyTrucks);

module.exports = router;
