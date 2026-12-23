const { Router } = require('express');
const ctrl = require('../controllers/adminController');
const authenticate = require('../middleware/auth');
const authorize = require('../middleware/rbac');

const router = Router();

// Every admin route requires an authenticated admin. Admins cannot call any
// agency business route (enforced by RBAC on those routers).
router.use(authenticate, authorize('admin'));

router.get('/summary', ctrl.summary);

router.post('/agencies', ctrl.createAgency);
router.get('/agencies', ctrl.listAgencies);
router.get('/agencies/:id', ctrl.getAgency);
router.patch('/agencies/:id', ctrl.patchAgency);
router.patch('/agencies/:id/notes', ctrl.patchAgency);
router.patch('/agencies/:id/status', ctrl.updateStatus);
router.post('/agencies/:id/extend-licence', ctrl.extendLicence);
router.post('/agencies/:id/regenerate-key', ctrl.regenerateKey);
router.post('/agencies/:id/reset-owner-password', ctrl.resetOwnerPassword);
router.post('/agencies/:id/unlink-devices', ctrl.unlinkDevices);

module.exports = router;
