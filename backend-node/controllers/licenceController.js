const { pool } = require('../config/db');
const { verifyLicenceKey, licenceDaysForPlan } = require('../services/agencyService');
const {
  invalidateAgency,
  agencyForClient,
} = require('../services/licenceService');

const AGENCY_COLUMNS = `
  id, name, contact_email, phone, plan, status,
  licence_activated_at, licence_expires_at,
  max_drivers, max_vehicles, notes, created_at, updated_at
`;

exports.activate = async (req, res, next) => {
  let client;
  try {
    if (req.user.role !== 'agency_owner') {
      return res.status(403).json({
        message: 'Only the agency owner can activate the licence.',
      });
    }
    if (!req.user.agency_id) {
      return res.status(403).json({
        code: 'LICENCE_NOT_ACTIVATED',
        message: 'No agency licence is linked to this account.',
      });
    }

    const { key } = req.body || {};
    if (typeof key !== 'string' || !key.trim()) {
      return res.status(400).json({ message: 'Licence key is required' });
    }

    const agencyId = req.user.agency_id;
    const currentRes = await pool.query(
      `SELECT id, plan, status, licence_key_hash, licence_expires_at
       FROM agencies WHERE id = $1`,
      [agencyId],
    );
    if (currentRes.rows.length === 0) {
      return res.status(403).json({
        code: 'LICENCE_NOT_ACTIVATED',
        message: 'No agency licence is linked to this account.',
      });
    }

    const current = currentRes.rows[0];
    if (current.status === 'active') {
      return res.status(409).json({
        code: 'LICENCE_ALREADY_ACTIVATED',
        message: 'This licence has already been activated.',
      });
    }
    if (current.status === 'suspended') {
      return res.status(403).json({
        code: 'LICENCE_SUSPENDED',
        message: 'Your agency licence has been suspended. Contact your administrator.',
      });
    }
    if (current.status === 'expired') {
      return res.status(403).json({
        code: 'LICENCE_EXPIRED',
        message: 'Your agency licence has expired. Contact your administrator to renew it.',
      });
    }
    if (current.status !== 'pending_activation') {
      return res.status(403).json({
        code: 'LICENCE_NOT_ACTIVATED',
        message: 'Your agency licence is not active.',
      });
    }

    if (!verifyLicenceKey(key, current.licence_key_hash)) {
      return res.status(400).json({ message: 'Invalid licence key' });
    }

    const deviceLabelRaw =
      (typeof req.body?.device_label === 'string' && req.body.device_label.trim()) ||
      (typeof req.headers['user-agent'] === 'string' && req.headers['user-agent'].trim()) ||
      'Web dashboard';
    const deviceLabel = deviceLabelRaw.slice(0, 255);

    client = await pool.connect();
    await client.query('BEGIN');

    // Lock the row and re-check status so two concurrent activation attempts
    // can only ever succeed once.
    const lockedRes = await client.query(
      `SELECT id, plan, status, licence_expires_at
       FROM agencies WHERE id = $1 FOR UPDATE`,
      [agencyId],
    );
    const locked = lockedRes.rows[0];
    if (!locked || locked.status !== 'pending_activation') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        code: 'LICENCE_ALREADY_ACTIVATED',
        message: 'This licence has already been activated.',
      });
    }

    const now = new Date();
    let expiresAt = locked.licence_expires_at ? new Date(locked.licence_expires_at) : null;
    if (!expiresAt || Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= now.getTime()) {
      const days = licenceDaysForPlan(locked.plan);
      expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    }

    const updatedRes = await client.query(
      `UPDATE agencies
       SET status = 'active',
           licence_activated_at = $1,
           licence_expires_at = $2
       WHERE id = $3
       RETURNING ${AGENCY_COLUMNS}`,
      [now, expiresAt, agencyId],
    );

    await client.query(
      `INSERT INTO licence_activations (agency_id, device_label, activated_at)
       VALUES ($1, $2, $3)`,
      [agencyId, deviceLabel, now],
    );

    await client.query('COMMIT');
    invalidateAgency(agencyId);

    res.json({
      message: 'Licence activated successfully',
      agency: agencyForClient(updatedRes.rows[0]),
    });
  } catch (err) {
    if (client) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    }
    next(err);
  } finally {
    if (client) client.release();
  }
};
