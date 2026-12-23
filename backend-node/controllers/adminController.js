const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const {
  generateLicenceKey,
  hashLicenceKey,
  generateTempPassword,
  normaliseEmail,
  normalisePlan,
  parsePositiveInt,
  licenceDaysForPlan,
  safeAgency,
} = require('../services/agencyService');
const { invalidateAgency, clearAgencyCache } = require('../services/licenceService');

const SALT_ROUNDS = 12;
const AGENCY_STATUSES = ['pending_activation', 'active', 'suspended', 'expired'];

const AGENCY_COLUMNS = `
  id, name, contact_email, phone, plan, status,
  licence_activated_at, licence_expires_at,
  max_drivers, max_vehicles, notes, created_at, updated_at
`;

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function parseDate(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function cleanText(value, max = 255) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

exports.createAgency = async (req, res, next) => {
  let client;
  try {
    const body = req.body || {};
    const name = cleanText(body.name, 200);
    const contactEmail = normaliseEmail(body.contact_email);
    const phone = cleanText(body.phone, 50);
    const ownerName = cleanText(body.owner_name, 200) || name;
    const ownerEmail = normaliseEmail(body.owner_email || body.contact_email);
    const plan = normalisePlan(body.plan);
    const maxDrivers = parsePositiveInt(body.max_drivers, 10);
    const maxVehicles = parsePositiveInt(body.max_vehicles, 10);
    const notes = cleanText(body.notes, 2000);

    if (!name) {
      return res.status(400).json({ message: 'Agency name is required' });
    }
    if (!contactEmail) {
      return res.status(400).json({ message: 'A valid contact email is required' });
    }
    if (!ownerEmail) {
      return res.status(400).json({ message: 'A valid owner email is required' });
    }
    if (maxDrivers === null || maxVehicles === null) {
      return res.status(400).json({ message: 'Driver and vehicle limits must be positive integers' });
    }

    const existing = await pool.query(
      'SELECT id FROM users WHERE lower(email) = lower($1)',
      [ownerEmail],
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'A user with this email already exists' });
    }

    const licenceKey = generateLicenceKey();
    const licenceHash = hashLicenceKey(licenceKey);
    const tempPassword = generateTempPassword();
    const passwordHash = await bcrypt.hash(tempPassword, SALT_ROUNDS);

    client = await pool.connect();
    await client.query('BEGIN');

    const agencyResult = await client.query(
      `INSERT INTO agencies (
         name, contact_email, phone, plan, status, licence_key_hash,
         max_drivers, max_vehicles, notes
       )
       VALUES ($1, $2, $3, $4, 'pending_activation', $5, $6, $7, $8)
       RETURNING ${AGENCY_COLUMNS}`,
      [name, contactEmail, phone, plan, licenceHash, maxDrivers, maxVehicles, notes],
    );
    const agency = agencyResult.rows[0];

    const ownerResult = await client.query(
      `INSERT INTO users (
         name, email, password_hash, role, phone, agency_id, must_change_password
       )
       VALUES ($1, $2, $3, 'agency_owner', $4, $5, TRUE)
       RETURNING id, name, email, role, phone, agency_id, must_change_password, created_at`,
      [ownerName, ownerEmail, passwordHash, phone, agency.id],
    );

    await client.query('COMMIT');

    res.status(201).json({
      agency: safeAgency(agency),
      owner: ownerResult.rows[0],
      licence_key: licenceKey,
      temporary_password: tempPassword,
    });
  } catch (err) {
    if (client) {
      try { await client.query('ROLLBACK'); } catch { /* ignore rollback failure */ }
    }
    if (err.code === '23505') {
      return res.status(409).json({ message: 'A user with this email already exists' });
    }
    next(err);
  } finally {
    if (client) client.release();
  }
};

exports.listAgencies = async (req, res, next) => {
  try {
    const params = [];
    const where = [];
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    if (status) {
      if (!AGENCY_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'Invalid status filter' });
      }
      params.push(status);
      where.push(`a.status = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      where.push(`(a.name ILIKE $${params.length} OR a.contact_email ILIKE $${params.length})`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT a.id, a.name, a.contact_email, a.phone, a.plan, a.status,
              a.licence_activated_at, a.licence_expires_at,
              a.max_drivers, a.max_vehicles, a.notes, a.created_at, a.updated_at,
              COALESCE((SELECT COUNT(*) FROM drivers d WHERE d.agency_id = a.id), 0)::int AS driver_count,
              COALESCE((SELECT COUNT(*) FROM lorries l WHERE l.agency_id = a.id), 0)::int AS vehicle_count,
              owner.name AS owner_name,
              owner.email AS owner_email,
              owner.last_login_at
       FROM agencies a
       LEFT JOIN LATERAL (
         SELECT u.name, u.email, u.last_login_at
         FROM users u
         WHERE u.agency_id = a.id AND u.role = 'agency_owner'
         ORDER BY u.id
         LIMIT 1
       ) owner ON TRUE
       ${whereSql}
       ORDER BY a.created_at DESC`,
      params,
    );

    res.json({ agencies: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

exports.getAgency = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(404).json({ message: 'Agency not found' });

    const result = await pool.query(
      `SELECT a.id, a.name, a.contact_email, a.phone, a.plan, a.status,
              a.licence_activated_at, a.licence_expires_at,
              a.max_drivers, a.max_vehicles, a.notes, a.created_at, a.updated_at,
              COALESCE((SELECT COUNT(*) FROM drivers d WHERE d.agency_id = a.id), 0)::int AS driver_count,
              COALESCE((SELECT COUNT(*) FROM lorries l WHERE l.agency_id = a.id), 0)::int AS vehicle_count,
              owner.id AS owner_id,
              owner.name AS owner_name,
              owner.email AS owner_email,
              owner.phone AS owner_phone,
              owner.last_login_at
       FROM agencies a
       LEFT JOIN LATERAL (
         SELECT u.id, u.name, u.email, u.phone, u.last_login_at
         FROM users u
         WHERE u.agency_id = a.id AND u.role = 'agency_owner'
         ORDER BY u.id
         LIMIT 1
       ) owner ON TRUE
       WHERE a.id = $1`,
      [id],
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Agency not found' });
    }

    const activations = await pool.query(
      `SELECT id, device_label, activated_at
       FROM licence_activations
       WHERE agency_id = $1
       ORDER BY activated_at DESC`,
      [id],
    );

    res.json({
      agency: {
        ...result.rows[0],
        activations: activations.rows || [],
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.summary = async (_req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT status, COUNT(*)::int AS count FROM agencies GROUP BY status',
    );
    const byStatus = {
      pending_activation: 0,
      active: 0,
      suspended: 0,
      expired: 0,
    };
    result.rows.forEach((row) => {
      if (Object.prototype.hasOwnProperty.call(byStatus, row.status)) {
        byStatus[row.status] = row.count;
      }
    });
    const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
    res.json({ ...byStatus, total });
  } catch (err) {
    next(err);
  }
};

exports.patchAgency = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(404).json({ message: 'Agency not found' });

    const body = req.body || {};
    const updates = [];
    const params = [id];
    let idx = 2;

    if (body.name !== undefined) {
      const name = cleanText(body.name, 200);
      if (!name) return res.status(400).json({ message: 'Agency name cannot be empty' });
      updates.push(`name = $${idx++}`);
      params.push(name);
    }
    if (body.contact_email !== undefined) {
      const email = normaliseEmail(body.contact_email);
      if (!email) return res.status(400).json({ message: 'A valid contact email is required' });
      updates.push(`contact_email = $${idx++}`);
      params.push(email);
    }
    if (body.phone !== undefined) {
      updates.push(`phone = $${idx++}`);
      params.push(cleanText(body.phone, 50));
    }
    if (body.plan !== undefined) {
      updates.push(`plan = $${idx++}`);
      params.push(normalisePlan(body.plan));
    }
    if (body.max_drivers !== undefined) {
      const value = parsePositiveInt(body.max_drivers, null);
      if (value === null) return res.status(400).json({ message: 'max_drivers must be a positive integer' });
      updates.push(`max_drivers = $${idx++}`);
      params.push(value);
    }
    if (body.max_vehicles !== undefined) {
      const value = parsePositiveInt(body.max_vehicles, null);
      if (value === null) return res.status(400).json({ message: 'max_vehicles must be a positive integer' });
      updates.push(`max_vehicles = $${idx++}`);
      params.push(value);
    }
    if (body.notes !== undefined) {
      updates.push(`notes = $${idx++}`);
      params.push(cleanText(body.notes, 2000));
    }

    if (updates.length === 0) {
      return res.status(400).json({ message: 'No fields to update' });
    }

    const result = await pool.query(
      `UPDATE agencies SET ${updates.join(', ')}
       WHERE id = $1
       RETURNING ${AGENCY_COLUMNS}`,
      params,
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Agency not found' });
    }

    invalidateAgency(id);
    res.json({ agency: safeAgency(result.rows[0]) });
  } catch (err) {
    next(err);
  }
};

exports.updateStatus = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(404).json({ message: 'Agency not found' });

    const { status } = req.body || {};
    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ message: "status must be 'active' or 'suspended'" });
    }

    const result = await pool.query(
      `UPDATE agencies SET status = $1
       WHERE id = $2
       RETURNING ${AGENCY_COLUMNS}`,
      [status, id],
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Agency not found' });
    }

    invalidateAgency(id);
    res.json({ agency: safeAgency(result.rows[0]) });
  } catch (err) {
    next(err);
  }
};

exports.extendLicence = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(404).json({ message: 'Agency not found' });

    const currentRes = await pool.query(
      'SELECT id, plan, status, licence_expires_at FROM agencies WHERE id = $1',
      [id],
    );
    if (currentRes.rows.length === 0) {
      return res.status(404).json({ message: 'Agency not found' });
    }
    const current = currentRes.rows[0];
    const now = new Date();
    const body = req.body || {};

    let newExpiry;
    if (body.expires_at !== undefined && body.expires_at !== null && body.expires_at !== '') {
      const parsed = parseDate(body.expires_at);
      if (!parsed) return res.status(400).json({ message: 'Invalid expires_at date' });
      newExpiry = parsed;
    } else {
      let days;
      if (body.days !== undefined && body.days !== null && body.days !== '') {
        days = parsePositiveInt(body.days, null);
        if (days === null || days > 3650) {
          return res.status(400).json({ message: 'days must be a positive integer (max 3650)' });
        }
      } else {
        days = licenceDaysForPlan(current.plan);
      }
      const currentExpiry = current.licence_expires_at ? new Date(current.licence_expires_at) : null;
      const base = currentExpiry && currentExpiry.getTime() > now.getTime() ? currentExpiry : now;
      newExpiry = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
    }

    const result = await pool.query(
      `UPDATE agencies
       SET licence_expires_at = $1,
           status = CASE WHEN status = 'expired' THEN 'active' ELSE status END
       WHERE id = $2
       RETURNING ${AGENCY_COLUMNS}`,
      [newExpiry, id],
    );

    invalidateAgency(id);
    res.json({ agency: safeAgency(result.rows[0]) });
  } catch (err) {
    next(err);
  }
};

exports.regenerateKey = async (req, res, next) => {
  let client;
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(404).json({ message: 'Agency not found' });

    const licenceKey = generateLicenceKey();
    const licenceHash = hashLicenceKey(licenceKey);

    client = await pool.connect();
    await client.query('BEGIN');

    const result = await client.query(
      `UPDATE agencies
       SET licence_key_hash = $1,
           licence_activated_at = NULL,
           licence_expires_at = NULL,
           status = 'pending_activation'
       WHERE id = $2
       RETURNING ${AGENCY_COLUMNS}`,
      [licenceHash, id],
    );
    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Agency not found' });
    }

    await client.query('DELETE FROM licence_activations WHERE agency_id = $1', [id]);
    await client.query('COMMIT');

    invalidateAgency(id);
    res.json({
      agency: safeAgency(result.rows[0]),
      licence_key: licenceKey,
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

exports.resetOwnerPassword = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(404).json({ message: 'Agency not found' });

    const ownerRes = await pool.query(
      `SELECT id, name, email
       FROM users
       WHERE agency_id = $1 AND role = 'agency_owner'
       ORDER BY id
       LIMIT 1`,
      [id],
    );
    if (ownerRes.rows.length === 0) {
      return res.status(404).json({ message: 'Agency owner account not found' });
    }

    const owner = ownerRes.rows[0];
    const temporaryPassword = generateTempPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, SALT_ROUNDS);

    await pool.query(
      `UPDATE users
       SET password_hash = $1, must_change_password = TRUE
       WHERE id = $2`,
      [passwordHash, owner.id],
    );

    res.json({
      message: 'Owner password reset. Share the temporary password securely.',
      owner,
      temporary_password: temporaryPassword,
    });
  } catch (err) {
    next(err);
  }
};

exports.unlinkDevices = async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(404).json({ message: 'Agency not found' });

    const exists = await pool.query('SELECT id FROM agencies WHERE id = $1', [id]);
    if (exists.rows.length === 0) {
      return res.status(404).json({ message: 'Agency not found' });
    }

    const result = await pool.query(
      'DELETE FROM licence_activations WHERE agency_id = $1',
      [id],
    );

    res.json({
      message: 'Devices unlinked',
      unlinked: result.rowCount || 0,
    });
  } catch (err) {
    next(err);
  }
};

// Exposed for completeness; never called from client routes.
exports.clearAgencyCache = clearAgencyCache;
