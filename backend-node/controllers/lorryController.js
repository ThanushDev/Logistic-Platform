const { pool } = require('../config/db');

const VALID_LORRY_STATUSES = ['active', 'maintenance', 'retired', 'in_transit'];
const VALID_TRAILER_SIZES = ['20ft', '40ft', '40ft HC', '45ft', 'Other'];

const LORRY_COLUMNS = `
  l.id, l.agency_id, l.registration_number, l.chassis_number, l.trailer_size,
  l.owner_name, l.owner_phone, l.lorry_model, l.revenue_license_expiry,
  l.emission_test_expiry, l.status, l.current_location, l.created_at, l.updated_at
`;

exports.createLorry = async (req, res, next) => {
  try {
    const {
      registration_number,
      chassis_number,
      trailer_size,
      owner_name,
      owner_phone,
      lorry_model,
      revenue_license_expiry,
      emission_test_expiry,
    } = req.body || {};

    if (!registration_number || !chassis_number || !owner_name || !owner_phone || !revenue_license_expiry || !emission_test_expiry) {
      return res.status(400).json({
        message: 'registration_number, chassis_number, owner_name, owner_phone, revenue_license_expiry, and emission_test_expiry are required',
      });
    }

    if (trailer_size && !VALID_TRAILER_SIZES.includes(trailer_size)) {
      return res.status(400).json({
        message: `Invalid trailer_size. Must be one of: ${VALID_TRAILER_SIZES.join(', ')}`,
      });
    }

    const agencyId = req.user.agency_id;
    if (!agencyId) {
      return res.status(403).json({ code: 'LICENCE_NOT_ACTIVATED', message: 'No agency linked to this account.' });
    }

    const maxVehicles = Number(req.agency?.max_vehicles) || 10;
    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS count FROM lorries WHERE agency_id = $1',
      [agencyId],
    );
    if (countRes.rows[0].count >= maxVehicles) {
      return res.status(403).json({
        code: 'VEHICLE_LIMIT_REACHED',
        message: `Vehicle limit reached (${maxVehicles}). Contact your administrator to raise the limit.`,
      });
    }

    const result = await pool.query(
      `INSERT INTO lorries (agency_id, registration_number, chassis_number, trailer_size, owner_name, owner_phone, lorry_model, revenue_license_expiry, emission_test_expiry)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, agency_id, registration_number, chassis_number, trailer_size, owner_name, owner_phone, lorry_model, revenue_license_expiry, emission_test_expiry, status, created_at`,
      [agencyId, String(registration_number).trim().toUpperCase(), String(chassis_number).trim().toUpperCase(), trailer_size || null, owner_name, owner_phone, lorry_model || null, revenue_license_expiry, emission_test_expiry],
    );

    res.status(201).json({ lorry: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      if (err.constraint?.includes('registration_number')) {
        return res.status(409).json({ message: 'A lorry with this registration number already exists' });
      }
      if (err.constraint?.includes('chassis_number')) {
        return res.status(409).json({ message: 'A lorry with this chassis number already exists' });
      }
      return res.status(409).json({ message: 'Duplicate entry' });
    }
    next(err);
  }
};

exports.listLorries = async (req, res, next) => {
  try {
    const agencyId = req.user.agency_id;
    const result = await pool.query(
      `SELECT ${LORRY_COLUMNS}, a.name AS agency_name
       FROM lorries l
       LEFT JOIN agencies a ON a.id = l.agency_id
       WHERE l.agency_id = $1
       ORDER BY l.created_at DESC`,
      [agencyId],
    );
    res.json({ lorries: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

exports.getLorry = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      `SELECT ${LORRY_COLUMNS}, a.name AS agency_name
       FROM lorries l
       LEFT JOIN agencies a ON a.id = l.agency_id
       WHERE l.id = $1 AND l.agency_id = $2`,
      [id, req.user.agency_id],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Lorry not found' });
    }

    res.json({ lorry: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.updateLorry = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      trailer_size,
      owner_name,
      owner_phone,
      lorry_model,
      revenue_license_expiry,
      emission_test_expiry,
      status,
    } = req.body || {};

    const updates = [];
    const params = [id, req.user.agency_id];
    let paramIndex = 3;

    if (trailer_size !== undefined) {
      if (trailer_size && !VALID_TRAILER_SIZES.includes(trailer_size)) {
        return res.status(400).json({ message: `Invalid trailer_size. Must be one of: ${VALID_TRAILER_SIZES.join(', ')}` });
      }
      updates.push(`trailer_size = $${paramIndex++}`);
      params.push(trailer_size);
    }
    if (owner_name !== undefined) {
      updates.push(`owner_name = $${paramIndex++}`);
      params.push(owner_name);
    }
    if (owner_phone !== undefined) {
      updates.push(`owner_phone = $${paramIndex++}`);
      params.push(owner_phone);
    }
    if (lorry_model !== undefined) {
      updates.push(`lorry_model = $${paramIndex++}`);
      params.push(lorry_model);
    }
    if (revenue_license_expiry !== undefined) {
      updates.push(`revenue_license_expiry = $${paramIndex++}`);
      params.push(revenue_license_expiry);
    }
    if (emission_test_expiry !== undefined) {
      updates.push(`emission_test_expiry = $${paramIndex++}`);
      params.push(emission_test_expiry);
    }
    if (status !== undefined) {
      if (!VALID_LORRY_STATUSES.includes(status)) {
        return res.status(400).json({ message: `Invalid status. Must be one of: ${VALID_LORRY_STATUSES.join(', ')}` });
      }
      updates.push(`status = $${paramIndex++}`);
      params.push(status);
    }

    if (updates.length === 0) {
      return res.status(400).json({ message: 'No fields to update' });
    }

    const result = await pool.query(
      `UPDATE lorries SET ${updates.join(', ')}
       WHERE id = $1 AND agency_id = $2
       RETURNING id, agency_id, registration_number, chassis_number, trailer_size, owner_name, owner_phone, lorry_model, revenue_license_expiry, emission_test_expiry, status, created_at`,
      params,
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Lorry not found or not authorized' });
    }

    res.json({ lorry: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.deleteLorry = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'DELETE FROM lorries WHERE id = $1 AND agency_id = $2',
      [id, req.user.agency_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Lorry not found or not authorized' });
    }

    res.json({ message: 'Lorry deleted successfully' });
  } catch (err) {
    next(err);
  }
};

exports.getLorryStats = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE status = 'active') AS active_count,
        COUNT(*) FILTER (WHERE status = 'maintenance') AS maintenance_count,
        COUNT(*) FILTER (WHERE status = 'retired') AS retired_count,
        COUNT(*) FILTER (WHERE status = 'in_transit') AS in_transit_count,
        COUNT(*) AS total_count,
        COUNT(*) FILTER (WHERE revenue_license_expiry <= CURRENT_DATE + INTERVAL '30 days' AND status = 'active') AS revenue_expiring_soon,
        COUNT(*) FILTER (WHERE emission_test_expiry <= CURRENT_DATE + INTERVAL '30 days' AND status = 'active') AS emission_expiring_soon
      FROM lorries
      WHERE agency_id = $1`,
      [req.user.agency_id],
    );
    res.json({ stats: result.rows[0] });
  } catch (err) {
    next(err);
  }
};
