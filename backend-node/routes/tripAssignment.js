const { Router } = require('express');
const ctrl = require('../controllers/tripAssignmentController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

router.use(...agencyGuard);

router.post('/', authorize('agency_owner', 'dispatcher'), ctrl.createTripAssignment);
router.get('/', authorize('agency_owner', 'dispatcher', 'driver'), ctrl.listTripAssignments);
router.get('/available/lorries', authorize('agency_owner', 'dispatcher'), ctrl.getAvailableLorries);
router.get('/available/drivers', authorize('agency_owner', 'dispatcher'), ctrl.getAvailableDrivers);
router.get('/:id', authorize('agency_owner', 'dispatcher', 'driver'), ctrl.getTripAssignment);
router.patch('/:id', authorize('agency_owner', 'dispatcher'), ctrl.updateTripAssignment);
router.delete('/:id', authorize('agency_owner', 'dispatcher'), ctrl.deleteTripAssignment);

module.exports = router;
