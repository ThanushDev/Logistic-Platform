const { pool } = require('../config/db');

const VALID_DRIVER_STATUSES = ['active', 'on_leave', 'suspended', 'inactive'];

const DRIVER_COLUMNS = `
  d.id, d.agency_id, d.user_id, d.name, d.phone, d.driving_license_image_url,
  d.license_expiry, d.status, d.created_at, d.updated_at
`;

exports.createDriver = async (req, res, next) => {
  try {
    const {
      name,
      phone,
      driving_license_image_url,
      license_expiry,
      user_id,
    } = req.body || {};

    if (!name || !phone || !license_expiry) {
      return res.status(400).json({
        message: 'name, phone, and license_expiry are required',
      });
    }

    const agencyId = req.user.agency_id;
    if (!agencyId) {
      return res.status(403).json({ code: 'LICENCE_NOT_ACTIVATED', message: 'No agency linked to this account.' });
    }

    const maxDrivers = Number(req.agency?.max_drivers) || 10;
    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS count FROM drivers WHERE agency_id = $1',
      [agencyId],
    );
    if (countRes.rows[0].count >= maxDrivers) {
      return res.status(403).json({
        code: 'DRIVER_LIMIT_REACHED',
        message: `Driver limit reached (${maxDrivers}). Contact your administrator to raise the limit.`,
      });
    }

    if (user_id !== undefined && user_id !== null && user_id !== '') {
      const linked = await pool.query(
        "SELECT id FROM users WHERE id = $1 AND agency_id = $2 AND role IN ('driver', 'agency_owner', 'dispatcher')",
        [user_id, agencyId],
      );
      if (linked.rows.length === 0) {
        return res.status(400).json({ message: 'Linked user not found in this agency' });
      }
    }

    const result = await pool.query(
      `INSERT INTO drivers (agency_id, user_id, name, phone, driving_license_image_url, license_expiry)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, agency_id, user_id, name, phone, driving_license_image_url, license_expiry, status, created_at`,
      [agencyId, user_id || null, name, phone, driving_license_image_url || null, license_expiry],
    );

    res.status(201).json({ driver: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.listDrivers = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT ${DRIVER_COLUMNS}, a.name AS agency_name
       FROM drivers d
       LEFT JOIN agencies a ON a.id = d.agency_id
       WHERE d.agency_id = $1
       ORDER BY d.created_at DESC`,
      [req.user.agency_id],
    );
    res.json({ drivers: result.rows || [] });
  } catch (err) {
    console.error('[DRIVERS] listDrivers error:', err.message);
    next(err);
  }
};

exports.getDriver = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `SELECT ${DRIVER_COLUMNS}, a.name AS agency_name
       FROM drivers d
       LEFT JOIN agencies a ON a.id = d.agency_id
       WHERE d.id = $1 AND d.agency_id = $2`,
      [id, req.user.agency_id],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Driver not found' });
    }

    res.json({ driver: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.updateDriver = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      name,
      phone,
      driving_license_image_url,
      license_expiry,
      status,
      user_id,
    } = req.body || {};

    const updates = [];
    const params = [id, req.user.agency_id];
    let paramIndex = 3;

    if (name !== undefined) {
      updates.push(`name = $${paramIndex++}`);
      params.push(name);
    }
    if (phone !== undefined) {
      updates.push(`phone = $${paramIndex++}`);
      params.push(phone);
    }
    if (driving_license_image_url !== undefined) {
      updates.push(`driving_license_image_url = $${paramIndex++}`);
      params.push(driving_license_image_url);
    }
    if (license_expiry !== undefined) {
      updates.push(`license_expiry = $${paramIndex++}`);
      params.push(license_expiry);
    }
    if (status !== undefined) {
      if (!VALID_DRIVER_STATUSES.includes(status)) {
        return res.status(400).json({ message: `Invalid status. Must be one of: ${VALID_DRIVER_STATUSES.join(', ')}` });
      }
      updates.push(`status = $${paramIndex++}`);
      params.push(status);
    }
    if (user_id !== undefined) {
      if (user_id !== null && user_id !== '') {
        const linked = await pool.query(
          "SELECT id FROM users WHERE id = $1 AND agency_id = $2 AND role IN ('driver', 'agency_owner', 'dispatcher')",
          [user_id, req.user.agency_id],
        );
        if (linked.rows.length === 0) {
          return res.status(400).json({ message: 'Linked user not found in this agency' });
        }
      }
      updates.push(`user_id = $${paramIndex++}`);
      params.push(user_id || null);
    }

    if (updates.length === 0) {
      return res.status(400).json({ message: 'No fields to update' });
    }

    const result = await pool.query(
      `UPDATE drivers SET ${updates.join(', ')}
       WHERE id = $1 AND agency_id = $2
       RETURNING id, agency_id, user_id, name, phone, driving_license_image_url, license_expiry, status, created_at`,
      params,
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Driver not found or not authorized' });
    }

    res.json({ driver: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.deleteDriver = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'DELETE FROM drivers WHERE id = $1 AND agency_id = $2',
      [id, req.user.agency_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Driver not found or not authorized' });
    }

    res.json({ message: 'Driver deleted successfully' });
  } catch (err) {
    next(err);
  }
};

exports.getDriverStats = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE status = 'active') AS active_count,
        COUNT(*) FILTER (WHERE status = 'on_leave') AS on_leave_count,
        COUNT(*) FILTER (WHERE status = 'suspended') AS suspended_count,
        COUNT(*) FILTER (WHERE status = 'inactive') AS inactive_count,
        COUNT(*) AS total_count,
        COUNT(*) FILTER (WHERE license_expiry <= CURRENT_DATE + INTERVAL '30 days' AND status = 'active') AS license_expiring_soon
      FROM drivers
      WHERE agency_id = $1`,
      [req.user.agency_id],
    );
    res.json({ stats: result.rows[0] });
  } catch (err) {
    next(err);
  }
};
