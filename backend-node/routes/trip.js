const { Router } = require('express');
const ctrl = require('../controllers/tripController');
const authenticate = require('../middleware/auth');

const router = Router();

router.post('/optimize', authenticate, ctrl.generateOptimizedTrip);

module.exports = router;
