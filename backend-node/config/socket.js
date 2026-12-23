const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { pool } = require('./db');
const { getSocketCorsOrigin } = require('./cors');
const {
  upsertLocation,
  persistLocation,
} = require('../services/socketService');
const { normalizeRole } = require('../services/agencyService');
const {
  getAgencyCached,
  licenceErrorForAgency,
} = require('../services/licenceService');

// Accept the token from the same places Socket.IO clients commonly send it,
// including the REST-style "Authorization: Bearer <token>" header.
function extractToken(handshake) {
  const raw =
    handshake.auth?.token ||
    handshake.query?.token ||
    handshake.headers?.authorization ||
    '';
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return trimmed.startsWith('Bearer ') ? trimmed.slice(7).trim() : trimmed;
}

function authError(code, message) {
  const err = new Error(message);
  err.data = { code };
  return err;
}

function initSocket(server) {
  const io = new Server(server, {
    cors: { origin: getSocketCorsOrigin(), methods: ['GET', 'POST'] },
  });

  io.use((socket, next) => {
    const token = extractToken(socket.handshake);
    if (!token) {
      return next(authError('TOKEN_MISSING', 'Authentication required'));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      if (err && err.name === 'TokenExpiredError') {
        return next(authError('TOKEN_EXPIRED', 'Token expired'));
      }
      return next(authError('TOKEN_INVALID', 'Invalid token'));
    }

    (async () => {
      const result = await pool.query(
        `SELECT id, email, role, agency_id, must_change_password
         FROM users WHERE id = $1`,
        [decoded.id],
      );
      if (result.rows.length === 0) {
        return next(authError('TOKEN_INVALID', 'Invalid token'));
      }

      const row = result.rows[0];
      const role = normalizeRole(row.role);
      if (!['admin', 'agency_owner', 'dispatcher', 'driver'].includes(role)) {
        return next(authError('TOKEN_INVALID', 'Account type is not supported'));
      }

      if (role !== 'admin') {
        if (row.must_change_password) {
          return next(authError('PASSWORD_CHANGE_REQUIRED', 'You must change your temporary password before continuing.'));
        }
        if (!row.agency_id) {
          return next(authError('LICENCE_NOT_ACTIVATED', 'No agency licence is linked to this account.'));
        }
        const agency = await getAgencyCached(row.agency_id);
        const licenceError = licenceErrorForAgency(agency);
        if (licenceError) {
          return next(authError(licenceError.code, licenceError.message));
        }
        socket.agency = agency;
      }

      socket.user = { ...row, role };
      return next();
    })().catch((err) => {
      console.error('[WS] Handshake verification failed:', err?.message || err);
      return next(authError('SERVER_UNAVAILABLE', 'Unable to verify session'));
    });
  });

  io.on('connection', (socket) => {
    console.log(`[WS] User connected: ${socket.id} (user=${String(socket.user?.id || '').slice(0, 8)}, role=${socket.user?.role})`);

    // Agency users join only their own agency room. Admins do not join agency
    // rooms so admin sockets cannot receive agency business data.
    if (socket.user?.role !== 'admin' && socket.user?.agency_id) {
      socket.join(`agency:${socket.user.agency_id}`);
    }

    // Join a trip room only when the trip belongs to the user's agency.
    socket.on('join_trip', async (tripId) => {
      if (!tripId || socket.user?.role === 'admin' || !socket.user?.agency_id) return;
      try {
        const result = await pool.query(
          'SELECT id FROM trips WHERE id = $1 AND agency_id = $2',
          [tripId, socket.user.agency_id],
        );
        if (result.rows.length > 0) socket.join(`trip:${tripId}`);
      } catch (err) {
        console.error('[WS] join_trip failed:', err.message);
      }
    });

    socket.on('join_agency', (agencyId) => {
      if (!agencyId) return;
      if (
        socket.user?.role !== 'admin' &&
        socket.user?.agency_id &&
        Number(socket.user.agency_id) === Number(agencyId)
      ) {
        socket.join(`agency:${agencyId}`);
      }
    });

    socket.on('driver_location_update', (data) => {
      const { driverId, tripId, latitude, longitude, speed, heading } =
        data || {};
      if (!tripId || latitude == null || longitude == null) return;
      if (!socket.user?.agency_id) return;
      if (
        socket.user.role === 'driver' &&
        driverId != null &&
        Number(driverId) !== Number(socket.user.id)
      ) {
        return;
      }

      const entry = upsertLocation({
        driverId,
        tripId,
        latitude,
        longitude,
        speed,
        heading,
      });
      io.to(`agency:${socket.user.agency_id}`).emit('fleet_location_update', entry);

      persistLocation({ latitude, longitude, tripId });
    });

    socket.on('update_location', async (data) => {
      const { trip_id, lat, lng } = data || {};
      if (!trip_id || lat == null || lng == null) return;
      if (!socket.user?.agency_id) return;

      const payload = { trip_id, lat, lng, timestamp: new Date().toISOString() };
      socket.to(`trip:${trip_id}`).emit('location_changed', payload);

      try {
        await pool.query(
          `UPDATE trips t
           SET route_line = ST_AddPoint(
                 COALESCE(route_line, ST_MakeLine(ARRAY[ST_SetSRID(ST_MakePoint($2, $1), 4326)])),
                 ST_SetSRID(ST_MakePoint($2, $1), 4326)
               )
           WHERE t.id = $3 AND t.agency_id = $4`,
          [lat, lng, trip_id, socket.user.agency_id],
        );
        await pool.query(
          `UPDATE trucks
           SET current_location = ST_SetSRID(ST_MakePoint($2, $1), 4326)
           WHERE id = (SELECT truck_id FROM trips WHERE id = $3 AND agency_id = $4)
             AND agency_id = $4`,
          [lat, lng, trip_id, socket.user.agency_id],
        );
      } catch (err) {
        console.error(`[WS] DB update failed for trip ${trip_id}:`, err.message);
      }
    });

    socket.on('disconnect', () => {
      console.log(`[WS] User disconnected: ${socket.id}`);
    });
  });

  return io;
}

module.exports = initSocket;
