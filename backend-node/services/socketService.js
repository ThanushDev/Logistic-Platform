const { pool } = require('../config/db');

// In-memory live fleet state: tripId (string) -> latest position snapshot.
// Acts as a hot cache between DB writes so the map always has fresh data.
const fleetState = new Map();

function upsertLocation({ driverId, tripId, latitude, longitude, speed, heading }) {
  const entry = {
    driverId: driverId || null,
    tripId,
    latitude,
    longitude,
    speed: typeof speed === 'number' ? speed : null,
    heading: typeof heading === 'number' ? heading : null,
    updatedAt: new Date().toISOString(),
  };
  fleetState.set(String(tripId), entry);
  return entry;
}

function getLiveSnapshot() {
  return Array.from(fleetState.values());
}

// Fire-and-forget persistence of the truck's PostGIS position
async function persistLocation({ latitude, longitude, tripId }) {
  try {
    await pool.query(
      `UPDATE trucks
       SET current_location = ST_SetSRID(ST_MakePoint($2, $1), 4326)
       WHERE id = (SELECT truck_id FROM trips WHERE id = $3)`,
      [latitude, longitude, tripId],
    );
  } catch (err) {
    console.error(`[SOCKET] DB persist failed for trip ${tripId}:`, err.message);
  }
}

module.exports = { fleetState, upsertLocation, getLiveSnapshot, persistLocation };
