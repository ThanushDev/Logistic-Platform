const authenticate = require('./auth');
const {
  getAgencyCached,
  licenceErrorForAgency,
} = require('../services/licenceService');

function requirePasswordChanged(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }
  if (req.user.role === 'admin') return next();
  if (req.user.must_change_password) {
    return res.status(403).json({
      code: 'PASSWORD_CHANGE_REQUIRED',
      message: 'You must change your temporary password before continuing.',
    });
  }
  return next();
}

function requireLicence(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }
  if (req.user.role === 'admin') return next();
  if (!req.user.agency_id) {
    return res.status(403).json({
      code: 'LICENCE_NOT_ACTIVATED',
      message: 'No agency licence is linked to this account.',
    });
  }

  getAgencyCached(req.user.agency_id)
    .then((agency) => {
      const error = licenceErrorForAgency(agency);
      if (error) return res.status(403).json(error);
      req.agency = agency;
      return next();
    })
    .catch(next);
}

// Shared guard chain for every agency business route.
const agencyGuard = [authenticate, requirePasswordChanged, requireLicence];

module.exports = { requireLicence, requirePasswordChanged, agencyGuard };
