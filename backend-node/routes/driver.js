const { Router } = require('express');
const ctrl = require('../controllers/driverController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

router.use(...agencyGuard, authorize('agency_owner', 'dispatcher'));

router.post('/', ctrl.createDriver);
router.get('/', ctrl.listDrivers);
router.get('/stats', ctrl.getDriverStats);
router.get('/:id', ctrl.getDriver);
router.patch('/:id', ctrl.updateDriver);
router.delete('/:id', ctrl.deleteDriver);

module.exports = router;
