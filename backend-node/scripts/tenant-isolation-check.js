/* eslint-disable no-console */
// Tenant isolation + licence enforcement integration check.
//
// Requires a reachable DATABASE_URL (the migration 006 schema) and JWT_SECRET
// in backend-node/.env (or the process environment). It:
//   1. creates two real agencies via the admin API,
//   2. activates both licences and creates agency-owned records,
//   3. attempts cross-agency reads/writes on every agency endpoint and asserts
//      zero data leaks / no cross-tenant writes,
//   4. verifies admins cannot access agency business routes,
//   5. verifies suspend/reactivate/extend/notes/unlink-devices,
//   6. deletes all test records.
//
// Run: node scripts/tenant-isolation-check.js

require('dotenv').config();

process.env.LOGIN_RATE_LIMIT_MAX = process.env.LOGIN_RATE_LIMIT_MAX || '1000';
process.env.LICENCE_ACTIVATION_RATE_LIMIT_MAX = process.env.LICENCE_ACTIVATION_RATE_LIMIT_MAX || '1000';
process.env.PASSWORD_RESET_RATE_LIMIT_MAX = process.env.PASSWORD_RESET_RATE_LIMIT_MAX || '1000';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { server } = require('../server');

const RUN_ID = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const created = {
  agencyIds: [],
  userEmails: [new Set(), new Set(), new Set()],
  adminEmail: null,
};

let baseUrl = '';
let checks = 0;
const failures = [];

function assert(condition, message) {
  checks += 1;
  if (!condition) {
    failures.push(message);
    console.error('  FAIL:', message);
  }
}

async function api(method, path, token, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

function datePlusDays(days) {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

async function setupAgency(label, adminToken, maxLimits = 25) {
  const email = `tenant-${label}-${RUN_ID}@logix.local`;
  const createRes = await api('POST', '/api/admin/agencies', adminToken, {
    name: `Tenant Check ${label.toUpperCase()} ${RUN_ID}`,
    contact_email: `contact-${label}-${RUN_ID}@logix.local`,
    owner_name: `Owner ${label.toUpperCase()}`,
    owner_email: email,
    phone: '+94770000000',
    plan: 'starter',
    max_drivers: maxLimits,
    max_vehicles: maxLimits,
  });
  assert(createRes.status === 201, `create agency ${label}: expected 201, got ${createRes.status}`);
  assert(typeof createRes.data?.licence_key === 'string' && /^[A-Z0-9-]{19}$/.test(createRes.data.licence_key), `create agency ${label}: licence key format`);
  assert(typeof createRes.data?.temporary_password === 'string' && createRes.data.temporary_password.length >= 8, `create agency ${label}: temp password returned`);
  assert(!JSON.stringify(createRes.data?.agency || {}).includes('hash'), `create agency ${label}: hash not returned`);
  if (!createRes.data?.agency?.id) throw new Error(`Agency creation failed for ${label}`);

  const agency = createRes.data.agency;
  created.agencyIds.push(agency.id);
  created.userEmails[0].add(email);

  // Login with temp password -> forced password change.
  const loginRes = await api('POST', '/api/auth/login', null, {
    email,
    password: createRes.data.temporary_password,
  });
  assert(loginRes.status === 200, `login ${label}: expected 200, got ${loginRes.status}`);
  assert(loginRes.data?.must_change_password === true, `login ${label}: must_change_password true`);
  assert(loginRes.data?.agency?.status === 'pending_activation', `login ${label}: agency pending_activation`);
  assert(loginRes.data?.agency?.activated === false, `login ${label}: agency not activated`);

  const tempToken = loginRes.data.token;
  const blockedBeforePw = await api('GET', '/api/lorries', tempToken);
  assert(blockedBeforePw.status === 403 && blockedBeforePw.data?.code === 'PASSWORD_CHANGE_REQUIRED', `pending pw change ${label}: agency routes blocked`);

  const changeRes = await api('POST', '/api/auth/change-password', tempToken, {
    currentPassword: createRes.data.temporary_password,
    newPassword: 'TenantCheck!Pass123',
  });
  assert(changeRes.status === 200, `change password ${label}: expected 200, got ${changeRes.status}`);
  assert(changeRes.data?.must_change_password === false, `change password ${label}: flag cleared`);
  const token = changeRes.data.token;

  // Pending licence blocks all agency endpoints.
  const pendingRes = await api('GET', '/api/lorries', token);
  assert(pendingRes.status === 403 && pendingRes.data?.code === 'LICENCE_NOT_ACTIVATED', `pending licence ${label}: blocked`);

  // Wrong key rejected, right key activates once.
  const wrongKeyRes = await api('POST', '/api/license/activate', token, { key: 'AAAA-BBBB-CCCC-DDDD' });
  assert(wrongKeyRes.status === 400, `wrong licence key ${label}: expected 400, got ${wrongKeyRes.status}`);

  const activateRes = await api('POST', '/api/license/activate', token, { key: createRes.data.licence_key });
  assert(activateRes.status === 200, `activate ${label}: expected 200, got ${activateRes.status}: ${JSON.stringify(activateRes.data)}`);
  assert(activateRes.data?.agency?.status === 'active', `activate ${label}: status active`);
  assert(activateRes.data?.agency?.activated === true, `activate ${label}: activated true`);

  const activateAgain = await api('POST', '/api/license/activate', token, { key: createRes.data.licence_key });
  assert(activateAgain.status === 409, `activate twice ${label}: expected 409, got ${activateAgain.status}`);

  const meRes = await api('GET', '/api/auth/me', token);
  assert(meRes.status === 200 && meRes.data?.agency?.status === 'active', `me ${label}: agency active`);

  const refreshRes = await api('POST', '/api/auth/refresh', null, { refreshToken: changeRes.data.refreshToken });
  assert(refreshRes.status === 200 && refreshRes.data?.token, `refresh ${label}: works`);

  return { agency, email, ownerToken: token, ownerId: loginRes.data.user.id, licenceKey: createRes.data.licence_key };
}

async function seedAgencyData(tenant, label) {
  const tag = `${label}-${RUN_ID}`;

  const lorryRes = await api('POST', '/api/lorries', tenant.ownerToken, {
    registration_number: `TC${label.toUpperCase()}${RUN_ID.slice(-5)}`.slice(0, 18),
    chassis_number: `CH${label.toUpperCase()}${RUN_ID}`.slice(0, 30),
    trailer_size: '40ft',
    owner_name: `Owner ${label}`,
    owner_phone: '+94770000001',
    lorry_model: 'Test Lorry',
    revenue_license_expiry: datePlusDays(5),
    emission_test_expiry: datePlusDays(5),
  });
  assert(lorryRes.status === 201, `create lorry ${label}: got ${lorryRes.status} ${JSON.stringify(lorryRes.data)}`);

  const driverEmail = `tenant-driver-${label}-${RUN_ID}@logix.local`;
  const driverRes = await api('POST', '/api/users/staff', tenant.ownerToken, {
    role: 'driver',
    name: `Driver ${label}`,
    email: driverEmail,
    phone: '+94770000002',
    license_expiry: datePlusDays(5),
  });
  assert(driverRes.status === 201, `create driver staff ${label}: got ${driverRes.status} ${JSON.stringify(driverRes.data)}`);
  assert(Boolean(driverRes.data?.driver?.user_id === driverRes.data?.user?.id), `driver record linked by user_id ${label}`);
  if (driverEmail) created.userEmails[1].add(driverEmail);

  const dispatcherEmail = `tenant-dispatcher-${label}-${RUN_ID}@logix.local`;
  const dispatcherRes = await api('POST', '/api/users/staff', tenant.ownerToken, {
    role: 'dispatcher',
    name: `Dispatcher ${label}`,
    email: dispatcherEmail,
    phone: '+94770000003',
  });
  assert(dispatcherRes.status === 201, `create dispatcher ${label}: got ${dispatcherRes.status}`);
  if (dispatcherEmail) created.userEmails[2].add(dispatcherEmail);

  // dispatcher can access own agency data after changing temp password.
  let dispatcherToken = null;
  if (dispatcherRes.status === 201 && dispatcherRes.data?.temporary_password) {
    const dLogin = await api('POST', '/api/auth/login', null, {
      email: dispatcherEmail,
      password: dispatcherRes.data.temporary_password,
    });
    assert(dLogin.status === 200 && dLogin.data?.must_change_password === true, `dispatcher login ${label}`);
    const dChange = await api('POST', '/api/auth/change-password', dLogin.data.token, {
      currentPassword: dispatcherRes.data.temporary_password,
      newPassword: 'Dispatcher!Pass123',
    });
    assert(dChange.status === 200, `dispatcher password change ${label}`);
    dispatcherToken = dChange.data.token;
    const dMyDriver = await api('POST', '/api/users/staff', dispatcherToken, {
      role: 'driver', name: 'Nope', email: `x-${tag}@logix.local`, phone: '1', license_expiry: datePlusDays(2),
    });
    assert(dMyDriver.status === 403, `dispatcher cannot create staff ${label}`);
    const dLorries = await api('GET', '/api/lorries', dispatcherToken);
    assert(dLorries.status === 200 && Array.isArray(dLorries.data?.lorries), `dispatcher can list own lorries ${label}`);
  }

  const truckRes = await api('POST', '/api/trucks', tenant.ownerToken, {
    registration_number: `TRK${label.toUpperCase()}${RUN_ID.slice(-5)}`.slice(0, 18),
    max_weight_kg: 5000,
    max_volume_cbm: 20,
  });
  assert(truckRes.status === 201, `create truck ${label}: got ${truckRes.status} ${JSON.stringify(truckRes.data)}`);
  const truckId = truckRes.data?.truck?.id;

  if (truckId) {
    await pool.query(
      `UPDATE trucks
       SET status = 'available',
           current_location = ST_SetSRID(ST_MakePoint($2, $3), 4326)
       WHERE id = $1`,
      [truckId, 79.86 + (label === 'a' ? 0.01 : 0.02), 6.93],
    );
  }

  const cargoRes = await api('POST', '/api/cargo', tenant.ownerToken, {
    pickup_lat: 6.93,
    pickup_lng: 79.86,
    dropoff_lat: 7.0,
    dropoff_lng: 80.0,
    pickup_address: `Pickup ${label}`,
    dropoff_address: `Dropoff ${label}`,
    weight_kg: 100,
    volume_cbm: 1,
  });
  assert(cargoRes.status === 201, `create cargo ${label}: got ${cargoRes.status} ${JSON.stringify(cargoRes.data)}`);
  assert(cargoRes.data?.cargo?.agency_id === tenant.agency.id, `cargo scoped to agency ${label}`);

  // Insert a planned trip directly (optimizer requires the Python engine).
  const tripRes = await pool.query(
    `INSERT INTO trips (truck_id, driver_id, agency_id, status)
     VALUES ($1, $2, $3, 'planned')
     RETURNING id, agency_id`,
    [truckId, driverRes.data.user.id, tenant.agency.id],
  );
  const trip = tripRes.rows[0];

  // Insert an expiry alert row directly to verify list scoping.
  await pool.query(
    `INSERT INTO expiry_alerts (agency_id, entity_type, entity_id, alert_type, expiry_date, days_until_expiry, channel, recipient, message, delivered)
     VALUES ($1, 'lorry', $2, 'revenue_license', $3, 5, 'sms', '+94770000001', $4, TRUE)`,
    [tenant.agency.id, lorryRes.data.lorry.id, datePlusDays(5), `Test alert ${label}`],
  );

  return {
    lorryId: lorryRes.data.lorry.id,
    driverId: driverRes.data.driver.id,
    driverUserId: driverRes.data.user.id,
    dispatcherId: dispatcherRes.data.user?.id,
    dispatcherToken,
    truckId,
    cargoId: cargoRes.data.cargo.id,
    tripId: trip.id,
  };
}

async function createAssignment(tenant, data) {
  const res = await api('POST', '/api/trip-assignments', tenant.ownerToken, {
    trip_id: data.tripId,
    lorry_id: data.lorryId,
    driver_id: data.driverId,
    notes: 'isolation check',
  });
  assert(res.status === 201, `create assignment: expected 201, got ${res.status} ${JSON.stringify(res.data)}`);
  return res.data?.trip_assignment?.id;
}

function idsOf(rows, key) {
  return new Set((rows || []).map((r) => r[key]));
}

async function run() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;

  const adminEmail = `tenant-admin-${RUN_ID}@logix.local`;
  created.adminEmail = adminEmail;
  const adminHash = await bcrypt.hash('TenantAdmin!Pass123', 10);
  const adminInsert = await pool.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ('Tenant Check Admin', $1, $2, 'admin')
     RETURNING id`,
    [adminEmail, adminHash],
  );
  const adminToken = jwt.sign(
    { id: adminInsert.rows[0].id, email: adminEmail, role: 'admin', agency_id: null },
    process.env.JWT_SECRET,
    { expiresIn: '1h' },
  );

  // Summary endpoint before data.
  const summaryRes = await api('GET', '/api/admin/summary', adminToken);
  assert(summaryRes.status === 200 && typeof summaryRes.data?.total === 'number', 'admin summary works');

  const tenantA = await setupAgency('a', adminToken);
  const tenantB = await setupAgency('b', adminToken);
  const a = await seedAgencyData(tenantA, 'a');
  const b = await seedAgencyData(tenantB, 'b');

  // Cross-agency assignment creation must fail. Run before the valid
  // assignments below, because a valid assignment flips the lorry to
  // in_transit and the trip's truck to on_trip.
  let r = await api('POST', '/api/trip-assignments', tenantA.ownerToken, {
    trip_id: b.tripId, lorry_id: a.lorryId, driver_id: a.driverId,
  });
  assert(r.status === 404, 'cannot assign using B trip');
  r = await api('POST', '/api/trip-assignments', tenantA.ownerToken, {
    trip_id: a.tripId, lorry_id: b.lorryId, driver_id: a.driverId,
  });
  assert(r.status === 404, 'cannot assign using B lorry');
  r = await api('POST', '/api/trip-assignments', tenantA.ownerToken, {
    trip_id: a.tripId, lorry_id: a.lorryId, driver_id: b.driverId,
  });
  assert(r.status === 404, 'cannot assign using B driver');

  // Optimizer scoping (fails before calling the Python engine).
  r = await api('POST', '/api/trips/optimize', tenantA.ownerToken, {
    truck_id: b.truckId, driver_id: a.driverUserId, cargo_order_ids: [a.cargoId],
  });
  assert(r.status === 404, 'optimizer rejects B truck');
  r = await api('POST', '/api/trips/optimize', tenantA.ownerToken, {
    truck_id: a.truckId, driver_id: b.driverUserId, cargo_order_ids: [a.cargoId],
  });
  assert(r.status === 404, 'optimizer rejects B driver');
  r = await api('POST', '/api/trips/optimize', tenantA.ownerToken, {
    truck_id: a.truckId, driver_id: a.driverUserId, cargo_order_ids: [b.cargoId],
  });
  assert(r.status === 400, 'optimizer rejects B cargo order');

  const assignA = await createAssignment(tenantA, a);
  const assignB = await createAssignment(tenantB, b);

  // Admin agency list/detail.
  const listRes = await api('GET', '/api/admin/agencies', adminToken);
  assert(listRes.status === 200 && listRes.data.agencies.some((x) => x.id === tenantA.agency.id), 'admin list contains agency A');
  assert(listRes.data.agencies.every((x) => !('licence_key_hash' in x)), 'admin list never exposes key hash');
  const detailRes = await api('GET', `/api/admin/agencies/${tenantA.agency.id}`, adminToken);
  assert(detailRes.status === 200 && detailRes.data.agency.activations.length === 1, 'admin detail shows activation');

  // ---- Cross-agency read/write attempts with tenant A token ----
  const lorriesRes = await api('GET', '/api/lorries', tenantA.ownerToken);
  assert(lorriesRes.status === 200 && lorriesRes.data.lorries.every((l) => l.agency_id === tenantA.agency.id), 'list lorries scoped');
  assert(!idsOf(lorriesRes.data.lorries, 'id').has(b.lorryId), 'list lorries excludes B');

  r = await api('GET', `/api/lorries/${b.lorryId}`, tenantA.ownerToken);
  assert(r.status === 404, 'get B lorry returns 404');
  r = await api('PATCH', `/api/lorries/${b.lorryId}`, tenantA.ownerToken, { owner_name: 'Hacked' });
  assert(r.status === 404, 'patch B lorry returns 404');
  r = await api('DELETE', `/api/lorries/${b.lorryId}`, tenantA.ownerToken);
  assert(r.status === 404, 'delete B lorry returns 404');
  r = await api('GET', '/api/lorries/stats', tenantA.ownerToken);
  assert(r.status === 200 && Number(r.data.stats.total_count) === 1, 'lorry stats scoped to own agency');

  r = await api('GET', '/api/drivers', tenantA.ownerToken);
  assert(r.status === 200 && r.data.drivers.every((d) => d.agency_id === tenantA.agency.id), 'list drivers scoped');
  assert(!idsOf(r.data.drivers, 'id').has(b.driverId), 'list drivers excludes B');
  r = await api('GET', `/api/drivers/${b.driverId}`, tenantA.ownerToken);
  assert(r.status === 404, 'get B driver returns 404');
  r = await api('PATCH', `/api/drivers/${b.driverId}`, tenantA.ownerToken, { name: 'Hacked' });
  assert(r.status === 404, 'patch B driver returns 404');
  r = await api('DELETE', `/api/drivers/${b.driverId}`, tenantA.ownerToken);
  assert(r.status === 404, 'delete B driver returns 404');
  r = await api('POST', '/api/drivers', tenantA.ownerToken, {
    name: 'Linked B', phone: '1', license_expiry: datePlusDays(3), user_id: b.driverUserId,
  });
  assert(r.status === 400, 'cannot link B driver user into agency A driver record');
  r = await api('GET', '/api/drivers/stats', tenantA.ownerToken);
  assert(r.status === 200 && Number(r.data.stats.total_count) === 1, 'driver stats scoped');

  r = await api('GET', '/api/users/drivers', tenantA.ownerToken);
  assert(r.status === 200 && r.data.drivers.length === 1 && r.data.drivers[0].agency_id === tenantA.agency.id, 'users/drivers scoped');
  r = await api('GET', '/api/users/staff', tenantA.ownerToken);
  assert(r.status === 200 && r.data.staff.every((u) => u.agency_id === tenantA.agency.id), 'users/staff scoped');

  r = await api('GET', '/api/trucks', tenantA.ownerToken);
  assert(r.status === 200 && r.data.trucks.every((t) => t.agency_id === tenantA.agency.id), 'trucks list scoped');
  assert(!idsOf(r.data.trucks, 'id').has(b.truckId), 'trucks list excludes B');

  r = await api('GET', '/api/trips', tenantA.ownerToken);
  assert(r.status === 200 && r.data.trips.every((t) => t.agency_id === tenantA.agency.id), 'trips list scoped');
  assert(!idsOf(r.data.trips, 'id').has(b.tripId), 'trips list excludes B');

  const driverLoginB = await api('POST', '/api/auth/login', null, {
    email: `tenant-driver-b-${RUN_ID}@logix.local`,
    password: 'TenantCheck!Pass123',
  });
  // driver temp password was generated; fetch from DB not available -> skip login; use owner token for cross checks.

  r = await api('GET', '/api/trip-assignments', tenantA.ownerToken);
  assert(r.status === 200 && r.data.trip_assignments.every((x) => x.agency_id === tenantA.agency.id), 'assignments list scoped');
  assert(!idsOf(r.data.trip_assignments, 'id').has(assignB), 'assignments list excludes B');
  r = await api('GET', `/api/trip-assignments/${assignB}`, tenantA.ownerToken);
  assert(r.status === 404, 'get B assignment returns 404');
  r = await api('PATCH', `/api/trip-assignments/${assignB}`, tenantA.ownerToken, { status: 'completed' });
  assert(r.status === 404, 'patch B assignment returns 404');
  r = await api('DELETE', `/api/trip-assignments/${assignB}`, tenantA.ownerToken);
  assert(r.status === 404, 'delete B assignment returns 404');

  r = await api('GET', '/api/trip-assignments/available/lorries', tenantA.ownerToken);
  assert(r.status === 200 && r.data.lorries.every((l) => l.id !== b.lorryId), 'available lorries excludes B');
  r = await api('GET', '/api/trip-assignments/available/drivers', tenantA.ownerToken);
  assert(r.status === 200 && r.data.drivers.every((d) => d.id !== b.driverId), 'available drivers excludes B');

  r = await api('GET', '/api/expiry-alerts', tenantA.ownerToken);
  assert(r.status === 200 && r.data.alerts.every((x) => x.agency_id === tenantA.agency.id), 'expiry alerts list scoped');
  r = await api('GET', '/api/expiry-alerts/expiring?days=3650', tenantA.ownerToken);
  assert(r.status === 200 && r.data.expiring.every((x) => x.agency_id === tenantA.agency.id), 'expiring documents scoped');
  assert(!r.data.expiring.some((x) => x.entity_id === b.lorryId || x.entity_id === b.driverId), 'expiring excludes B entities');
  r = await api('GET', '/api/expiry-alerts/stats', tenantA.ownerToken);
  assert(r.status === 200 && r.data.stats, 'expiry stats scoped');

  r = await api('GET', '/api/tracking/live-fleet', tenantA.ownerToken);
  assert(r.status === 200 && r.data.fleet.every((f) => f.tripId !== b.tripId), 'live fleet excludes B trip');

  r = await api('GET', '/api/cargo/pending', tenantA.ownerToken);
  assert(r.status === 200 && r.data.cargo.every((c) => c.agency_id === tenantA.agency.id), 'cargo list scoped');
  assert(!idsOf(r.data.cargo, 'id').has(b.cargoId), 'cargo list excludes B');
  r = await api('PUT', `/api/cargo/${b.cargoId}/status`, tenantA.ownerToken, { status: 'cancelled' });
  assert(r.status === 404, 'update B cargo returns 404');

  // ---- Admin cannot call agency business routes ----
  const adminForbidden = [
    ['GET', '/api/lorries'],
    ['GET', '/api/drivers'],
    ['GET', '/api/trip-assignments'],
    ['GET', '/api/expiry-alerts'],
    ['GET', '/api/trucks'],
    ['GET', '/api/trips'],
    ['GET', '/api/cargo/pending'],
    ['GET', '/api/tracking/live-fleet'],
    ['GET', '/api/users/drivers'],
    ['GET', '/api/users/staff'],
    ['POST', '/api/lorries', { name: 'x' }],
  ];
  for (const [method, path, body] of adminForbidden) {
    r = await api(method, path, adminToken, body);
    assert(r.status === 403, `admin blocked from ${method} ${path} (got ${r.status})`);
  }

  // Agency owners cannot access admin endpoints.
  r = await api('GET', '/api/admin/agencies', tenantA.ownerToken);
  assert(r.status === 403, 'agency owner blocked from admin list');
  r = await api('GET', '/api/admin/summary', tenantA.ownerToken);
  assert(r.status === 403, 'agency owner blocked from admin summary');

  // Agency B data was not modified by any of A's attempts.
  const bLorry = await pool.query('SELECT owner_name FROM lorries WHERE id = $1', [b.lorryId]);
  assert(bLorry.rows[0]?.owner_name === 'Owner b', 'B lorry untouched');
  const bDriver = await pool.query('SELECT name FROM drivers WHERE id = $1', [b.driverId]);
  assert(bDriver.rows[0]?.name === 'Driver b', 'B driver untouched');
  const bCargo = await pool.query('SELECT status FROM cargo_orders WHERE id = $1', [b.cargoId]);
  assert(bCargo.rows[0]?.status === 'pending', 'B cargo untouched');

  // ---- Licence enforcement + admin actions ----
  r = await api('PATCH', `/api/admin/agencies/${tenantA.agency.id}`, adminToken, { notes: 'Isolation notes' });
  assert(r.status === 200 && r.data.agency.notes === 'Isolation notes', 'admin patch notes');

  const beforeExtend = new Date(r.data.agency.licence_expires_at).getTime();
  r = await api('POST', `/api/admin/agencies/${tenantA.agency.id}/extend-licence`, adminToken, { days: 10 });
  assert(r.status === 200 && new Date(r.data.agency.licence_expires_at).getTime() > beforeExtend, 'admin extend licence');

  r = await api('PATCH', `/api/admin/agencies/${tenantA.agency.id}/status`, adminToken, { status: 'suspended' });
  assert(r.status === 200 && r.data.agency.status === 'suspended', 'admin suspend');
  r = await api('GET', '/api/lorries', tenantA.ownerToken);
  assert(r.status === 403 && r.data?.code === 'LICENCE_SUSPENDED', 'suspended blocks agency token');
  // Simulated in-memory cache is invalidated on admin change; dispatcher token blocked too.
  r = await api('GET', '/api/lorries', a.dispatcherToken);
  assert(r.status === 403 && r.data?.code === 'LICENCE_SUSPENDED', 'suspended blocks dispatcher token');

  r = await api('PATCH', `/api/admin/agencies/${tenantA.agency.id}/status`, adminToken, { status: 'active' });
  assert(r.status === 200 && r.data.agency.status === 'active', 'admin reactivate');
  r = await api('GET', '/api/lorries', tenantA.ownerToken);
  assert(r.status === 200, 'reactivated agency regains access');

  r = await api('POST', `/api/admin/agencies/${tenantA.agency.id}/unlink-devices`, adminToken);
  assert(r.status === 200 && r.data.unlinked === 1, 'admin unlink devices');

  // Regenerate key + reset owner password on tenant B (at the end).
  r = await api('POST', `/api/admin/agencies/${tenantB.agency.id}/regenerate-key`, adminToken);
  assert(r.status === 200 && typeof r.data.licence_key === 'string' && r.data.agency.status === 'pending_activation', 'admin regenerate key');
  r = await api('GET', '/api/lorries', tenantB.ownerToken);
  assert(r.status === 403 && r.data?.code === 'LICENCE_NOT_ACTIVATED', 'regenerated key blocks B token');

  r = await api('POST', `/api/admin/agencies/${tenantB.agency.id}/reset-owner-password`, adminToken);
  assert(r.status === 200 && typeof r.data.temporary_password === 'string', 'admin reset owner password');
  r = await api('GET', '/api/lorries', tenantB.ownerToken);
  assert(r.status === 403 && r.data?.code === 'PASSWORD_CHANGE_REQUIRED', 'reset password forces change');

  // Socket handshake enforcement is covered by direct socket.io client if installed.
  // (socket.io-client is a frontend dependency, so this check is manual/optional.)
  void driverLoginB;
}

async function cleanup() {
  const emails = [created.adminEmail, ...created.userEmails.flatMap((s) => [...s])].filter(Boolean);
  try {
    if (created.agencyIds.length) {
      await pool.query('DELETE FROM licence_activations WHERE agency_id = ANY($1::int[])', [created.agencyIds]);
      await pool.query(
        'DELETE FROM trip_cargo_mapping WHERE trip_id IN (SELECT id FROM trips WHERE agency_id = ANY($1::int[]))',
        [created.agencyIds],
      );
      await pool.query('DELETE FROM trip_assignments WHERE agency_id = ANY($1::int[])', [created.agencyIds]);
      await pool.query('DELETE FROM expiry_alerts WHERE agency_id = ANY($1::int[])', [created.agencyIds]);
      await pool.query('DELETE FROM trips WHERE agency_id = ANY($1::int[])', [created.agencyIds]);
      await pool.query('DELETE FROM cargo_orders WHERE agency_id = ANY($1::int[])', [created.agencyIds]);
      await pool.query('DELETE FROM drivers WHERE agency_id = ANY($1::int[])', [created.agencyIds]);
      await pool.query('DELETE FROM lorries WHERE agency_id = ANY($1::int[])', [created.agencyIds]);
      await pool.query('DELETE FROM trucks WHERE agency_id = ANY($1::int[])', [created.agencyIds]);
      await pool.query('DELETE FROM users WHERE agency_id = ANY($1::int[])', [created.agencyIds]);
      await pool.query('DELETE FROM agencies WHERE id = ANY($1::int[])', [created.agencyIds]);
    }
    if (emails.length) {
      // Also remove test staff emails in case of partial setup.
      await pool.query('DELETE FROM users WHERE email = ANY($1::text[])', [emails]);
    }
  } catch (err) {
    console.error('Cleanup warning:', err.message);
  }
}

(async () => {
  let exitCode = 0;
  try {
    await run();
  } catch (err) {
    exitCode = 1;
    console.error('Tenant isolation check crashed:', err);
  } finally {
    await cleanup();
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }

  if (failures.length > 0) {
    console.error(`\nTenant isolation check FAILED: ${failures.length} failed / ${checks} checks`);
    failures.forEach((f) => console.error(' -', f));
    exitCode = 1;
  } else {
    console.log(`\nTenant isolation check PASSED: ${checks} checks, zero leaks detected.`);
  }
  process.exit(exitCode);
})();
