const { pool } = require('../config/db');
const cloudinary = require('cloudinary').v2;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

// Licences are stored as private ("authenticated") images. The database keeps
// "cld:<version>:<format>:<public_id>" and the API returns a signed link.
function uploadLicence(file, agencyId) {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        { folder: `logix/licences/agency_${agencyId}`, type: 'authenticated', resource_type: 'image' },
        (err, r) => (err ? reject(err) : resolve(`cld:${r.version}:${r.format}:${r.public_id}`)),
      )
      .end(file.buffer);
  });
}

function parseRef(ref) {
  if (!ref || !ref.startsWith('cld:')) return null;
  const [, version, format, ...id] = ref.split(':');
  return { version, format, publicId: id.join(':') };
}

function withLicenceUrl(driver) {
  const ref = parseRef(driver.driving_license_image_url);
  if (!ref) return driver;
  return {
    ...driver,
    driving_license_image_url: cloudinary.url(ref.publicId, {
      type: 'authenticated',
      sign_url: true,
      version: ref.version,
      format: ref.format,
    }),
  };
}

async function removeLicence(stored) {
  const ref = parseRef(stored);
  if (!ref) return;
  try {
    await cloudinary.uploader.destroy(ref.publicId, { type: 'authenticated', invalidate: true });
  } catch (err) {
    console.error('[DRIVERS] licence delete failed:', err.message);
  }
}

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

    const licenceRef = req.file ? await uploadLicence(req.file, agencyId) : null;

    const result = await pool.query(
      `INSERT INTO drivers (agency_id, user_id, name, phone, driving_license_image_url, license_expiry)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, agency_id, user_id, name, phone, driving_license_image_url, license_expiry, status, created_at`,
      [agencyId, user_id || null, name, phone, licenceRef, license_expiry],
    );

    res.status(201).json({ driver: withLicenceUrl(result.rows[0]) });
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
    res.json({ drivers: result.rows.map(withLicenceUrl) });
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

    res.json({ driver: withLicenceUrl(result.rows[0]) });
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

    let oldLicence = null;
    if (req.file) {
      const existing = await pool.query(
        'SELECT driving_license_image_url FROM drivers WHERE id = $1 AND agency_id = $2',
        [id, req.user.agency_id],
      );
      if (existing.rows.length === 0) {
        return res.status(404).json({ message: 'Driver not found or not authorized' });
      }
      oldLicence = existing.rows[0].driving_license_image_url;
      updates.push(`driving_license_image_url = $${paramIndex++}`);
      params.push(await uploadLicence(req.file, req.user.agency_id));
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

    await removeLicence(oldLicence);
    res.json({ driver: withLicenceUrl(result.rows[0]) });
  } catch (err) {
    next(err);
  }
};

exports.deleteDriver = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'DELETE FROM drivers WHERE id = $1 AND agency_id = $2 RETURNING driving_license_image_url',
      [id, req.user.agency_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Driver not found or not authorized' });
    }

    await removeLicence(result.rows[0].driving_license_image_url);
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