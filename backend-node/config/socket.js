const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { pool } = require('./db');

function initSocket(server) {
  const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
    if (!token) return next(new Error('Authentication required'));
    try {
      socket.user = jwt.verify(token, process.env.JWT_SECRET);
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[WS] Driver connected: ${socket.id} (user=${socket.user?.id?.slice(0, 8)})`);

    socket.on('join_trip', (tripId) => {
      if (!tripId) return;
      const room = `trip:${tripId}`;
      socket.join(room);
      console.log(`[WS] ${socket.id} joined room ${room}`);
    });

    socket.on('update_location', async (data) => {
      const { trip_id, lat, lng } = data || {};
      if (!trip_id || lat == null || lng == null) return;

      const payload = { trip_id, lat, lng, timestamp: new Date().toISOString() };
      socket.to(`trip:${trip_id}`).emit('location_changed', payload);

      try {
        await pool.query(
          `UPDATE trips t
           SET route_line = ST_AddPoint(
                 COALESCE(route_line, ST_MakeLine(ARRAY[ST_SetSRID(ST_MakePoint($2, $1), 4326)])),
                 ST_SetSRID(ST_MakePoint($2, $1), 4326)
               )
           WHERE t.id = $3`,
          [lat, lng, trip_id],
        );
        await pool.query(
          `UPDATE trucks
           SET current_location = ST_SetSRID(ST_MakePoint($2, $1), 4326)
           WHERE id = (SELECT truck_id FROM trips WHERE id = $3)`,
          [lat, lng, trip_id],
        );
      } catch (err) {
        console.error(`[WS] DB update failed for trip ${trip_id}:`, err.message);
      }
    });

    socket.on('disconnect', () => {
      console.log(`[WS] Driver disconnected: ${socket.id}`);
    });
  });

  return io;
}

module.exports = initSocket;
