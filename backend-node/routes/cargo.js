const { Router } = require('express');
const ctrl = require('../controllers/cargoController');
const authenticate = require('../middleware/auth');

const router = Router();

router.post('/',            authenticate, ctrl.createOrder);
router.get('/pending',      authenticate, ctrl.getPendingOrders);
router.put('/:id/status',   authenticate, ctrl.updateOrderStatus);

module.exports = router;
