const crypto = require('crypto');

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PLAN_DURATIONS_DAYS = { starter: 30, growth: 90, enterprise: 365, legacy: 365 };
const DEFAULT_PLAN = 'starter';
const DEFAULT_LICENCE_DAYS = 30;

function licencePepper() {
  if (process.env.LICENCE_PEPPER) return process.env.LICENCE_PEPPER;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('LICENCE_PEPPER is required in production');
  }
  return 'logix-dev-licence-pepper-change-me';
}

function normaliseLicenceKey(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toUpperCase().replace(/\s+/g, '');
}

function hashLicenceKey(key) {
  return crypto
    .createHmac('sha256', licencePepper())
    .update(normaliseLicenceKey(key))
    .digest('hex');
}

function randomKeyChunk(length) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  }
  return out;
}

function generateLicenceKey() {
  const chars = randomKeyChunk(16);
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
}

function verifyLicenceKey(key, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const normalised = normaliseLicenceKey(key);
  if (!normalised) return false;
  let expected;
  let actual;
  try {
    expected = Buffer.from(String(storedHash), 'hex');
    actual = Buffer.from(hashLicenceKey(normalised), 'hex');
  } catch {
    return false;
  }
  if (expected.length === 0 || expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function generateTempPassword() {
  const chars = randomKeyChunk(12);
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

function normalisePlan(plan) {
  const value = String(plan || DEFAULT_PLAN).trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PLAN_DURATIONS_DAYS, value)
    ? value
    : DEFAULT_PLAN;
}

function licenceDaysForPlan(plan) {
  const normalised = normalisePlan(plan);
  if (normalised === DEFAULT_PLAN) {
    const envDays = Number(process.env.DEFAULT_LICENCE_DAYS);
    if (Number.isFinite(envDays) && envDays > 0) return Math.floor(envDays);
  }
  return PLAN_DURATIONS_DAYS[normalised] || DEFAULT_LICENCE_DAYS;
}

function normaliseEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function parsePositiveInt(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 1000000) return null;
  return num;
}

const LEGACY_ROLE_MAP = {
  company: 'agency_owner',
  carrier: 'agency_owner',
};

function normalizeRole(role) {
  return LEGACY_ROLE_MAP[role] || role;
}

function safeAgency(row) {
  if (!row) return row;
  const {
    licence_key_hash: _hash,
    password_hash: _passwordHash,
    ...safe
  } = row;
  return safe;
}

module.exports = {
  PLAN_DURATIONS_DAYS,
  DEFAULT_PLAN,
  DEFAULT_LICENCE_DAYS,
  licencePepper,
  normaliseLicenceKey,
  hashLicenceKey,
  generateLicenceKey,
  verifyLicenceKey,
  generateTempPassword,
  normalisePlan,
  licenceDaysForPlan,
  normaliseEmail,
  parsePositiveInt,
  normalizeRole,
  safeAgency,
};
