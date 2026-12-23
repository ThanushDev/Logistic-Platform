const { Router } = require('express');
const ctrl = require('../controllers/userController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

router.use(...agencyGuard);

router.get('/drivers', authorize('agency_owner', 'dispatcher'), ctrl.listMyDrivers);
router.get('/staff',   authorize('agency_owner', 'dispatcher'), ctrl.listStaff);
router.post('/staff',  authorize('agency_owner'),               ctrl.createStaff);

module.exports = router;
