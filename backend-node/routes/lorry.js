const { Router } = require('express');
const ctrl = require('../controllers/lorryController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

// Agency staff manage only their own agency's lorries. Admins have no access.
router.use(...agencyGuard, authorize('agency_owner', 'dispatcher'));

router.post('/', ctrl.createLorry);
router.get('/', ctrl.listLorries);
router.get('/stats', ctrl.getLorryStats);
router.get('/:id', ctrl.getLorry);
router.patch('/:id', ctrl.updateLorry);
router.delete('/:id', ctrl.deleteLorry);

module.exports = router;
