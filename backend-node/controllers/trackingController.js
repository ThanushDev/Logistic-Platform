const { pool } = require('../config/db');
const { getLiveSnapshot } = require('../services/socketService');

// Initial map load: all planned/in-progress trips with the freshest known
// position (live socket cache overrides last persisted PostGIS position).
exports.liveFleet = async (req, res, next) => {
  try {
    const params = [req.user.agency_id];
    let where = `WHERE trk.agency_id = $1 AND t.status IN ('planned', 'in_progress', 'scheduled', 'active')`;

    if (req.user.role === 'driver') {
      params.push(req.user.id);
      where += ' AND t.driver_id = $2';
    }

    const result = await pool.query(
      `SELECT t.id AS trip_id, t.status AS trip_status, t.driver_id,
              u.name AS driver_name,
              trk.id AS truck_id, trk.registration_number,
              ST_Y(trk.current_location) AS lat,
              ST_X(trk.current_location) AS lng
       FROM trips t
       JOIN users u ON u.id = t.driver_id
       JOIN trucks trk ON trk.id = t.truck_id
       ${where}
       ORDER BY t.created_at DESC`,
      params,
    );

    const liveByTrip = new Map(
      getLiveSnapshot().map((e) => [String(e.tripId), e]),
    );

    const fleet = result.rows.map((r) => {
      const cached = liveByTrip.get(String(r.trip_id));
      return {
        tripId: r.trip_id,
        tripStatus: r.trip_status,
        driverId: r.driver_id,
        driverName: r.driver_name,
        truckId: r.truck_id,
        registrationNumber: r.registration_number,
        latitude: cached ? cached.latitude : r.lat,
        longitude: cached ? cached.longitude : r.lng,
        speed: cached ? cached.speed : null,
        heading: cached ? cached.heading : null,
        lastUpdated: cached ? cached.updatedAt : null,
        source: cached ? 'live' : r.lat != null ? 'db' : 'unknown',
      };
    });

    res.json({ fleet });
  } catch (error) {
    next(error);
  }
};
