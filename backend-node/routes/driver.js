const { Router } = require('express');
const multer = require('multer');
const ctrl = require('../controllers/driverController');
const authorize = require('../middleware/rbac');
const { agencyGuard } = require('../middleware/licence');

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});

const licenceUpload = (req, res, next) =>
  upload.single('licence')(req, res, (err) =>
    err ? res.status(400).json({ message: 'Licence image must be a JPG, PNG or WEBP up to 5 MB.' }) : next(),
  );

router.use(...agencyGuard, authorize('agency_owner', 'dispatcher'));

router.post('/', licenceUpload, ctrl.createDriver);
router.get('/', ctrl.listDrivers);
router.get('/stats', ctrl.getDriverStats);
router.get('/:id', ctrl.getDriver);
router.patch('/:id', licenceUpload, ctrl.updateDriver);
router.delete('/:id', ctrl.deleteDriver);

module.exports = router;