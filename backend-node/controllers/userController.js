const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const {
  generateTempPassword,
  normaliseEmail,
  parsePositiveInt,
} = require('../services/agencyService');

const SALT_ROUNDS = 12;

function cleanText(value, max = 255) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function parseDate(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

exports.listMyDrivers = async (req, res, next) => {
  try {
    const agencyId = req.user.agency_id;
    if (!agencyId) return res.json({ drivers: [] });

    const result = await pool.query(
      `SELECT d.id, d.agency_id, d.user_id, d.name, d.phone,
              d.driving_license_image_url, d.license_expiry, d.status,
              d.created_at, d.updated_at,
              u.email, u.must_change_password, u.last_login_at
       FROM drivers d
       LEFT JOIN users u ON u.id = d.user_id
       WHERE d.agency_id = $1
       ORDER BY d.created_at DESC`,
      [agencyId],
    );
    res.json({ drivers: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

exports.listStaff = async (req, res, next) => {
  try {
    const agencyId = req.user.agency_id;
    if (!agencyId) return res.json({ staff: [] });

    const result = await pool.query(
      `SELECT id, name, email, phone, role, agency_id, must_change_password,
              last_login_at, created_at
       FROM users
       WHERE agency_id = $1 AND role IN ('agency_owner', 'dispatcher', 'driver')
       ORDER BY created_at DESC`,
      [agencyId],
    );
    res.json({ staff: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

// Agency owner creates a dispatcher or driver account. For drivers the login
// account and the drivers record are created in one transaction and linked by
// user_id; the agency's max_drivers limit is enforced.
exports.createStaff = async (req, res, next) => {
  let client;
  try {
    const body = req.body || {};
    const role = body.role;
    if (!['dispatcher', 'driver'].includes(role)) {
      return res.status(400).json({ message: "role must be 'dispatcher' or 'driver'" });
    }

    const agencyId = req.user.agency_id;
    if (!agencyId) {
      return res.status(403).json({ code: 'LICENCE_NOT_ACTIVATED', message: 'No agency linked to this account.' });
    }

    const name = cleanText(body.name, 200);
    const email = normaliseEmail(body.email);
    const phone = cleanText(body.phone, 50);
    if (!name) return res.status(400).json({ message: 'Name is required' });
    if (!email) return res.status(400).json({ message: 'A valid email is required' });

    let licenseExpiry = null;
    let licenseImageUrl = null;
    if (role === 'driver') {
      licenseExpiry = parseDate(body.license_expiry);
      if (!phone) return res.status(400).json({ message: 'Phone is required for driver accounts' });
      if (!licenseExpiry) return res.status(400).json({ message: 'A valid license_expiry is required for driver accounts' });
      licenseImageUrl = cleanText(body.driving_license_image_url, 1000);
    }

    const existing = await pool.query(
      'SELECT id FROM users WHERE lower(email) = lower($1)',
      [email],
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'A user with this email already exists' });
    }

    let password = typeof body.password === 'string' ? body.password : '';
    let generated = false;
    if (!password) {
      password = generateTempPassword();
      generated = true;
    } else if (password.length < 8 || password.length > 72) {
      return res.status(400).json({ message: 'Password must be between 8 and 72 characters' });
    }
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    client = await pool.connect();
    await client.query('BEGIN');

    // Lock the agency row while checking the driver limit so two concurrent
    // requests cannot both slip past the plan limit.
    if (role === 'driver') {
      const agencyRes = await client.query(
        'SELECT max_drivers FROM agencies WHERE id = $1 FOR UPDATE',
        [agencyId],
      );
      if (agencyRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(403).json({ code: 'LICENCE_NOT_ACTIVATED', message: 'No agency linked to this account.' });
      }
      const maxDrivers = parsePositiveInt(agencyRes.rows[0].max_drivers, 10);
      const countRes = await client.query(
        'SELECT COUNT(*)::int AS count FROM drivers WHERE agency_id = $1',
        [agencyId],
      );
      if (countRes.rows[0].count >= maxDrivers) {
        await client.query('ROLLBACK');
        return res.status(403).json({
          code: 'DRIVER_LIMIT_REACHED',
          message: `Driver limit reached (${maxDrivers}). Contact your administrator to raise the limit.`,
        });
      }
    }

    const userResult = await client.query(
      `INSERT INTO users (
         name, email, password_hash, role, phone, agency_id, must_change_password
       )
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       RETURNING id, name, email, role, phone, agency_id, must_change_password, created_at`,
      [name, email, passwordHash, role, phone, agencyId],
    );
    const user = userResult.rows[0];

    let driver = null;
    if (role === 'driver') {
      const driverResult = await client.query(
        `INSERT INTO drivers (
           agency_id, user_id, name, phone, driving_license_image_url, license_expiry
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, agency_id, user_id, name, phone, driving_license_image_url,
                   license_expiry, status, created_at`,
        [agencyId, user.id, name, phone, licenseImageUrl, licenseExpiry],
      );
      driver = driverResult.rows[0];
    }

    await client.query('COMMIT');

    res.status(201).json({
      user,
      driver,
      ...(generated ? { temporary_password: password } : {}),
    });
  } catch (err) {
    if (client) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    }
    if (err.code === '23505') {
      return res.status(409).json({ message: 'A user with this email already exists' });
    }
    next(err);
  } finally {
    if (client) client.release();
  }
};
