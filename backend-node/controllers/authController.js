const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { sendPasswordResetEmail } = require('../services/emailService');
const { normalizeRole } = require('../services/agencyService');
const { loadAgencyFresh, agencyForClient, invalidateAgency } = require('../services/licenceService');

const SALT_ROUNDS = 12;
// Roles accepted at login. Legacy carrier/company rows are migrated to
// agency_owner, and shipper accounts are no longer supported.
const ALLOWED_LOGIN_ROLES = ['admin', 'agency_owner', 'dispatcher', 'driver'];
// TTLs are env-configurable so expiry can be tested (e.g. 10s) without a code change.
const ACCESS_TOKEN_TTL = process.env.JWT_EXPIRES_IN || '7d';
const REFRESH_TOKEN_TTL = process.env.JWT_REFRESH_EXPIRES_IN || '30d';

function refreshSecret() {
  return process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;
}

function publicUser(user) {
  if (!user) return user;
  const {
    password_hash: _passwordHash,
    reset_token_hash: _resetTokenHash,
    reset_token_expires: _resetTokenExpires,
    licence_key_hash: _licenceKeyHash,
    ...safe
  } = user;
  return {
    ...safe,
    role: normalizeRole(user.role),
    must_change_password: Boolean(user.must_change_password),
  };
}

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: normalizeRole(user.role),
      agency_id: user.agency_id ?? null,
    },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_TTL },
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    { id: user.id, type: 'refresh' },
    refreshSecret(),
    { expiresIn: REFRESH_TOKEN_TTL },
  );
}

function issueTokens(user) {
  return { token: signToken(user), refreshToken: signRefreshToken(user) };
}

const USER_COLUMNS = `
  id, name, email, password_hash, role, phone, avatar_url, agency_id,
  must_change_password, last_login_at, created_at
`;

async function loadAgencyForUser(user) {
  if (!user?.agency_id) return null;
  const agency = await loadAgencyFresh(user.agency_id);
  return agencyForClient(agency);
}

// Self-registration is disabled. Admins create agencies (and their owner
// accounts) through /api/admin/agencies; agency owners create staff accounts.
exports.register = async (_req, res) => {
  return res.status(403).json({
    message: 'Self-registration is disabled. Contact your administrator.',
  });
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({ message: 'email and password are required' });
    }

    const result = await pool.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1)`,
      [String(email).trim()],
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const user = result.rows[0];
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const role = normalizeRole(user.role);
    if (!ALLOWED_LOGIN_ROLES.includes(role)) {
      return res.status(403).json({ message: 'This account type is no longer supported.' });
    }

    const loginAt = new Date();
    await pool.query('UPDATE users SET last_login_at = $1 WHERE id = $2', [loginAt, user.id]);
    user.last_login_at = loginAt;

    const agency = await loadAgencyForUser(user);
    const tokens = issueTokens(user);

    res.json({
      user: publicUser(user),
      agency,
      must_change_password: Boolean(user.must_change_password),
      ...tokens,
    });
  } catch (err) {
    next(err);
  }
};

// Exchanges a valid refresh token for a fresh access + refresh token pair.
// Keeping refresh stateless avoids a schema change; expired/rejected refresh
// tokens return 401 so the client signs out instead of retrying forever.
exports.refresh = async (req, res, next) => {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken) {
      return res.status(400).json({ message: 'refreshToken is required' });
    }

    let payload;
    try {
      payload = jwt.verify(refreshToken, refreshSecret());
    } catch {
      return res.status(401).json({ message: 'Invalid or expired refresh token' });
    }

    if (payload.type !== 'refresh') {
      return res.status(401).json({ message: 'Invalid token type' });
    }

    const result = await pool.query(
      `SELECT id, name, email, role, phone, avatar_url, agency_id,
              must_change_password, last_login_at, created_at
       FROM users WHERE id = $1`,
      [payload.id],
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ message: 'User not found' });
    }

    const user = result.rows[0];
    const role = normalizeRole(user.role);
    if (!ALLOWED_LOGIN_ROLES.includes(role)) {
      return res.status(401).json({ message: 'This account type is no longer supported.' });
    }

    const agency = await loadAgencyForUser(user);
    res.json({
      user: publicUser(user),
      agency,
      must_change_password: Boolean(user.must_change_password),
      ...issueTokens(user),
    });
  } catch (err) {
    next(err);
  }
};

// Forced / voluntary password change while signed in.
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({ message: 'Current password is required' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters' });
    }
    if (newPassword.length > 72) {
      return res.status(400).json({ message: 'New password must be 72 characters or fewer' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ message: 'New password must be different from the current password' });
    }

    const result = await pool.query(
      `SELECT id, name, email, password_hash, role, phone, avatar_url, agency_id,
              must_change_password, last_login_at, created_at
       FROM users WHERE id = $1`,
      [req.user.id],
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    const user = result.rows[0];
    const match = await bcrypt.compare(currentPassword, user.password_hash);
    if (!match) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    const password_hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    const updated = await pool.query(
      `UPDATE users
       SET password_hash = $1, must_change_password = FALSE
       WHERE id = $2
       RETURNING id, name, email, role, phone, avatar_url, agency_id,
                 must_change_password, last_login_at, created_at`,
      [password_hash, user.id],
    );

    const fresh = updated.rows[0];
    const agency = await loadAgencyForUser(fresh);
    res.json({
      message: 'Password updated successfully',
      user: publicUser(fresh),
      agency,
      must_change_password: false,
      ...issueTokens(fresh),
    });
  } catch (err) {
    next(err);
  }
};

// Password reset settings. Tokens are stored hashed, never in plaintext.
const PASSWORD_RESET_TTL_MINUTES = (() => {
  const value = Number(process.env.PASSWORD_RESET_TTL_MINUTES);
  return Number.isFinite(value) && value > 0 ? value : 30;
})();
const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');

function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

exports.forgotPassword = async (req, res) => {
  const genericMessage =
    'If an account with that email exists, a password reset link has been sent.';

  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) {
      return res.status(400).json({ message: 'A valid email address is required' });
    }

    const result = await pool.query(
      'SELECT id, email, role FROM users WHERE lower(email) = $1',
      [email],
    );

    // Return the same response for unknown accounts so this endpoint cannot be
    // used to enumerate registered email addresses.
    if (result.rows.length === 0) {
      return res.status(200).json({ message: genericMessage });
    }

    const user = result.rows[0];
    if (!ALLOWED_LOGIN_ROLES.includes(normalizeRole(user.role))) {
      return res.status(200).json({ message: genericMessage });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashResetToken(token);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

    await pool.query(
      'UPDATE users SET reset_token_hash = $1, reset_token_expires = $2 WHERE id = $3',
      [tokenHash, expiresAt, user.id],
    );

    const resetUrl = `${FRONTEND_URL}/reset-password?token=${encodeURIComponent(token)}`;
    await sendPasswordResetEmail({
      to: user.email,
      resetUrl,
      expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
    });

    return res.status(200).json({ message: genericMessage });
  } catch (err) {
    // Log only the server-side failure; never log the reset token or password.
    console.error('[AUTH] forgot-password failed:', err.stack || err.message);
    return res.status(500).json({
      message: 'Unable to process password reset right now. Please try again later.',
    });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};

    if (typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({ message: 'Reset token is required' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters' });
    }
    if (newPassword.length > 72) {
      return res.status(400).json({ message: 'Password must be 72 characters or fewer' });
    }

    const tokenHash = hashResetToken(token.trim());
    const password_hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    // Atomically validate the token hash + expiry and consume it in one query so
    // a reset token can only ever be used once.
    const result = await pool.query(
      `UPDATE users
       SET password_hash = $1,
           reset_token_hash = NULL,
           reset_token_expires = NULL,
           must_change_password = FALSE
       WHERE reset_token_hash = $2
         AND reset_token_expires IS NOT NULL
         AND reset_token_expires > NOW()
       RETURNING id, agency_id`,
      [password_hash, tokenHash],
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ message: 'Invalid or expired reset token' });
    }

    return res.status(200).json({ message: 'Password reset successful' });
  } catch (err) {
    console.error('[AUTH] reset-password failed:', err.stack || err.message);
    return res.status(500).json({
      message: 'Unable to reset password right now. Please try again later.',
    });
  }
};

exports.getMe = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, role, phone, avatar_url, agency_id,
              must_change_password, last_login_at, created_at
       FROM users WHERE id = $1`,
      [req.user.id],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    const user = result.rows[0];
    const agency = await loadAgencyForUser(user);
    res.json({
      user: publicUser(user),
      agency,
      must_change_password: Boolean(user.must_change_password),
    });
  } catch (err) {
    next(err);
  }
};

exports.invalidateAgency = invalidateAgency;
