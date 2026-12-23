const { pool } = require('../config/db');
const { safeAgency } = require('./agencyService');

const CACHE_TTL_MS = (() => {
  const value = Number(process.env.LICENCE_CACHE_TTL_MS);
  return Number.isFinite(value) && value > 0 ? value : 15000;
})();

const cache = new Map();

const AGENCY_SAFE_COLUMNS = `
  id, name, contact_email, phone, plan, status,
  licence_activated_at, licence_expires_at,
  max_drivers, max_vehicles, notes, created_at, updated_at
`;

function invalidateAgency(agencyId) {
  const id = Number(agencyId);
  if (Number.isFinite(id)) cache.delete(id);
}

function clearAgencyCache() {
  cache.clear();
}

async function loadAgencyFresh(agencyId) {
  const id = Number(agencyId);
  if (!Number.isFinite(id)) return null;

  let result = await pool.query(
    `SELECT ${AGENCY_SAFE_COLUMNS} FROM agencies WHERE id = $1`,
    [id],
  );
  if (result.rows.length === 0) return null;

  let agency = result.rows[0];

  // Cheap on-request expiration check. The UPDATE is atomic in case two
  // requests race when the expiry moment passes.
  if (
    agency.status === 'active' &&
    agency.licence_expires_at &&
    new Date(agency.licence_expires_at).getTime() <= Date.now()
  ) {
    const updated = await pool.query(
      `UPDATE agencies
       SET status = 'expired'
       WHERE id = $1 AND status = 'active'
         AND licence_expires_at IS NOT NULL
         AND licence_expires_at <= NOW()
       RETURNING ${AGENCY_SAFE_COLUMNS}`,
      [id],
    );
    agency = updated.rows[0] || { ...agency, status: 'expired' };
  }

  return safeAgency(agency);
}

async function getAgencyCached(agencyId, { bypassCache = false } = {}) {
  const id = Number(agencyId);
  if (!Number.isFinite(id)) return null;

  const now = Date.now();
  if (!bypassCache) {
    const cached = cache.get(id);
    if (cached && cached.expiresAt > now) {
      const cachedAgency = cached.agency;
      const cacheExpired =
        cachedAgency?.status === 'active' &&
        cachedAgency.licence_expires_at &&
        new Date(cachedAgency.licence_expires_at).getTime() <= now;
      // Never serve an expired active licence from cache: fall through to the
      // fresh load, which atomically marks the agency expired in the database.
      if (!cacheExpired) return cachedAgency;
    }
  }

  const agency = await loadAgencyFresh(id);
  cache.set(id, { agency, expiresAt: Date.now() + CACHE_TTL_MS });
  return agency;
}

function licenceErrorForAgency(agency) {
  if (!agency) {
    return {
      code: 'LICENCE_NOT_ACTIVATED',
      message: 'No agency licence is linked to this account.',
    };
  }
  if (agency.status === 'pending_activation') {
    return {
      code: 'LICENCE_NOT_ACTIVATED',
      message: 'Your agency licence has not been activated yet.',
    };
  }
  if (agency.status === 'suspended') {
    return {
      code: 'LICENCE_SUSPENDED',
      message: 'Your agency licence has been suspended. Contact your administrator.',
    };
  }
  if (agency.status === 'expired') {
    return {
      code: 'LICENCE_EXPIRED',
      message: 'Your agency licence has expired. Contact your administrator to renew it.',
    };
  }
  if (agency.status !== 'active') {
    return {
      code: 'LICENCE_NOT_ACTIVATED',
      message: 'Your agency licence is not active.',
    };
  }
  return null;
}

function agencyForClient(agency) {
  if (!agency) return null;
  return {
    id: agency.id,
    name: agency.name,
    contact_email: agency.contact_email || null,
    phone: agency.phone || null,
    status: agency.status,
    plan: agency.plan,
    licence_activated_at: agency.licence_activated_at || null,
    licence_expires_at: agency.licence_expires_at || null,
    max_drivers: agency.max_drivers,
    max_vehicles: agency.max_vehicles,
    activated: Boolean(agency.licence_activated_at),
  };
}

module.exports = {
  AGENCY_SAFE_COLUMNS,
  invalidateAgency,
  clearAgencyCache,
  loadAgencyFresh,
  getAgencyCached,
  licenceErrorForAgency,
  agencyForClient,
};
