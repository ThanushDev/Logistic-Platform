const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { normalizeRole } = require('../services/agencyService');

const USER_SAFE_COLUMNS = `
  id, name, email, role, phone, avatar_url, agency_id,
  must_change_password, last_login_at, created_at
`;

// Verifies the JWT and loads the current user row so role / agency_id /
// must_change_password are always fresh (no stale privileges in old tokens).
async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Missing or invalid authorization header' });
  }

  const token = header.split(' ')[1];

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }

  try {
    const result = await pool.query(
      `SELECT ${USER_SAFE_COLUMNS} FROM users WHERE id = $1`,
      [decoded.id],
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ message: 'Invalid or expired token' });
    }

    const row = result.rows[0];
    req.user = {
      ...row,
      role: normalizeRole(row.role),
      must_change_password: Boolean(row.must_change_password),
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

authenticate.USER_SAFE_COLUMNS = USER_SAFE_COLUMNS;

module.exports = authenticate;
