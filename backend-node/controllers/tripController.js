const axios = require('axios');
const { pool } = require('../config/db');

function parseGeoJson(value) {
  if (!value) return null;
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed?.coordinates?.length >= 2 ? parsed : null;
  } catch {
    return null;
  }
}

exports.generateOptimizedTrip = async (req, res, next) => {
  let client;
  try {
    const { truck_id, driver_id, cargo_order_ids } = req.body || {};
    const agencyId = req.user.agency_id;

    if (!truck_id || !driver_id || !Array.isArray(cargo_order_ids) || !cargo_order_ids.length) {
      return res.status(400).json({ message: 'truck_id, driver_id, and cargo_order_ids[] are required' });
    }

    const truckRes = await pool.query(
      `SELECT id, carrier_id, agency_id, max_weight_kg, max_volume_cbm,
              ST_AsGeoJSON(current_location) AS location_geojson,
              status
       FROM trucks WHERE id = $1 AND agency_id = $2`,
      [truck_id, agencyId],
    );
    if (truckRes.rows.length === 0) {
      return res.status(404).json({ message: 'Truck not found' });
    }
    const truck = truckRes.rows[0];
    if (truck.status !== 'available') {
      return res.status(400).json({ message: `Truck is ${truck.status}, not available` });
    }

    const driverRes = await pool.query(
      `SELECT id FROM users WHERE id = $1 AND agency_id = $2 AND role = 'driver'`,
      [driver_id, agencyId],
    );
    if (driverRes.rows.length === 0) {
      return res.status(404).json({ message: 'Driver not found' });
    }

    const truckLoc = parseGeoJson(truck.location_geojson);
    if (!truckLoc || truckLoc.coordinates.length < 2) {
      return res.status(400).json({ message: 'Truck has no current location' });
    }

    const ordersRes = await pool.query(
      `SELECT id, weight_kg, volume_cbm,
              ST_AsGeoJSON(pickup_location) AS pickup_geojson,
              ST_AsGeoJSON(dropoff_location) AS dropoff_geojson,
              pickup_address, dropoff_address, status
       FROM cargo_orders
       WHERE id = ANY($1::int[]) AND agency_id = $2
       ORDER BY created_at`,
      [cargo_order_ids, agencyId],
    );

    if (ordersRes.rows.length !== cargo_order_ids.length) {
      return res.status(400).json({ message: 'One or more cargo orders not found' });
    }

    const nonPending = ordersRes.rows.find((o) => o.status !== 'pending');
    if (nonPending) {
      return res.status(400).json({ message: `Order ${nonPending.id} is already ${nonPending.status}` });
    }

    const ordersPayload = [];
    for (const o of ordersRes.rows) {
      const pickup = parseGeoJson(o.pickup_geojson);
      const dropoff = parseGeoJson(o.dropoff_geojson);
      if (!pickup || !dropoff) {
        return res.status(400).json({ message: `Order ${o.id} is missing pickup or dropoff coordinates` });
      }
      ordersPayload.push({
        order_id: o.id,
        pickup_lat: pickup.coordinates[1],
        pickup_lng: pickup.coordinates[0],
        dropoff_lat: dropoff.coordinates[1],
        dropoff_lng: dropoff.coordinates[0],
        weight_kg: parseFloat(o.weight_kg),
      });
    }

    const pythonPayload = {
      truck_location: { lat: truckLoc.coordinates[1], lng: truckLoc.coordinates[0] },
      truck_capacity_kg: parseFloat(truck.max_weight_kg),
      orders: ordersPayload,
    };

    let optimized;
    try {
      const pyRes = await axios.post(
        `${process.env.PYTHON_ENGINE_URL}/api/optimize-route`,
        pythonPayload,
        { timeout: 30000 },
      );
      optimized = pyRes.data;
    } catch (pyErr) {
      const detail = pyErr.response?.data?.detail || pyErr.message;
      return res.status(502).json({ message: `Optimization engine error: ${detail}` });
    }

    if (optimized?.status !== 'ok') {
      return res.status(502).json({ message: 'Optimization engine returned an error' });
    }

    const routeGeoJSON = optimized.route_geometry
      ? JSON.stringify(optimized.route_geometry)
      : null;

    client = await pool.connect();
    await client.query('BEGIN');

    const tripRes = await client.query(
      `INSERT INTO trips (truck_id, driver_id, agency_id, route_line, status)
       VALUES ($1, $2, $3,
               CASE WHEN $4::text IS NOT NULL THEN ST_SetSRID(ST_GeomFromGeoJSON($4), 4326) ELSE NULL END,
               'planned')
       RETURNING id, truck_id, driver_id, agency_id, status, created_at`,
      [truck_id, driver_id, agencyId, routeGeoJSON],
    );
    const trip = tripRes.rows[0];

    const orderMap = new Map();
    for (const stop of optimized.optimized_stops || []) {
      if (!orderMap.has(stop.order_id)) {
        orderMap.set(stop.order_id, stop.sequence);
      }
    }
    const orderIdsAffected = [...orderMap.keys()];

    for (const [oid, seq] of orderMap) {
      await client.query(
        `INSERT INTO trip_cargo_mapping (trip_id, cargo_order_id, delivery_sequence)
         VALUES ($1, $2, $3)
         ON CONFLICT (trip_id, cargo_order_id) DO NOTHING`,
        [trip.id, oid, seq],
      );
    }

    if (orderIdsAffected.length > 0) {
      await client.query(
        `UPDATE cargo_orders SET status = 'assigned'
         WHERE id = ANY($1::int[]) AND agency_id = $2`,
        [orderIdsAffected, agencyId],
      );
    }

    await client.query(
      `UPDATE trucks SET status = 'on_trip' WHERE id = $1 AND agency_id = $2`,
      [truck_id, agencyId],
    );

    await client.query('COMMIT');

    res.status(201).json({
      trip: {
        id: trip.id,
        truck_id: trip.truck_id,
        driver_id: trip.driver_id,
        status: trip.status,
        created_at: trip.created_at,
      },
      optimized_stops: optimized.optimized_stops || [],
      total_distance_m: optimized.total_distance_m,
      total_duration_s: optimized.total_duration_s,
      route_geometry: optimized.route_geometry,
    });
  } catch (err) {
    if (client) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    }
    next(err);
  } finally {
    if (client) client.release();
  }
};

exports.listTrips = async (req, res, next) => {
  try {
    const params = [req.user.agency_id];
    let query;

    if (req.user.role === 'driver') {
      params.push(req.user.id);
      query = `SELECT id, truck_id, driver_id, agency_id, status, start_time, end_time, created_at
               FROM trips
               WHERE agency_id = $1 AND driver_id = $2
               ORDER BY created_at DESC`;
    } else {
      query = `SELECT t.id, t.truck_id, t.driver_id, t.agency_id, t.status, t.start_time, t.end_time, t.created_at
               FROM trips t
               WHERE t.agency_id = $1
               ORDER BY t.created_at DESC`;
    }

    const result = await pool.query(query, params);
    res.json({ trips: result.rows || [] });
  } catch (err) {
    next(err);
  }
};
