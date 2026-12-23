const { Router } = require('express');
const ctrl = require('../controllers/cargoController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

router.use(...agencyGuard, authorize('agency_owner', 'dispatcher'));

router.post('/', ctrl.createOrder);
router.get('/pending', ctrl.getPendingOrders);
router.put('/:id/status', ctrl.updateOrderStatus);

module.exports = router;
