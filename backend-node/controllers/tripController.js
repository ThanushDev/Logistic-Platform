const axios = require('axios');
const { pool } = require('../config/db');

exports.generateOptimizedTrip = async (req, res, next) => {
  try {
    const { truck_id, driver_id, cargo_order_ids } = req.body;

    if (!truck_id || !driver_id || !cargo_order_ids?.length) {
      return res.status(400).json({ error: 'truck_id, driver_id, and cargo_order_ids[] are required' });
    }

    // ── Fetch truck ──────────────────────────────────────────
    const truckRes = await pool.query(
      `SELECT id, carrier_id, max_weight_kg, max_volume_cbm,
              ST_AsGeoJSON(current_location) AS location_geojson,
              status
       FROM trucks WHERE id = $1`,
      [truck_id],
    );
    if (truckRes.rows.length === 0) {
      return res.status(404).json({ error: 'Truck not found' });
    }
    const truck = truckRes.rows[0];
    if (truck.status !== 'available') {
      return res.status(400).json({ error: `Truck is ${truck.status}, not available` });
    }

    const truckLoc = JSON.parse(truck.location_geojson);

    // ── Fetch cargo orders ───────────────────────────────────
    const ordersRes = await pool.query(
      `SELECT id, weight_kg, volume_cbm,
              ST_AsGeoJSON(pickup_location) AS pickup_geojson,
              ST_AsGeoJSON(dropoff_location) AS dropoff_geojson,
              pickup_address, dropoff_address, status
       FROM cargo_orders
       WHERE id = ANY($1::uuid[])
       ORDER BY created_at`,
      [cargo_order_ids],
    );

    if (ordersRes.rows.length !== cargo_order_ids.length) {
      return res.status(400).json({ error: 'One or more cargo orders not found' });
    }

    const nonPending = ordersRes.rows.find((o) => o.status !== 'pending');
    if (nonPending) {
      return res.status(400).json({ error: `Order ${nonPending.id} is already ${nonPending.status}` });
    }

    // ── Build payload for Python engine ───────────────────────
    const ordersPayload = ordersRes.rows.map((o) => {
      const p = JSON.parse(o.pickup_geojson);
      const d = JSON.parse(o.dropoff_geojson);
      return {
        order_id: o.id,
        pickup_lat: p.coordinates[1],
        pickup_lng: p.coordinates[0],
        dropoff_lat: d.coordinates[1],
        dropoff_lng: d.coordinates[0],
        weight_kg: parseFloat(o.weight_kg),
      };
    });

    const pythonPayload = {
      truck_location: { lat: truckLoc.coordinates[1], lng: truckLoc.coordinates[0] },
      truck_capacity_kg: parseFloat(truck.max_weight_kg),
      orders: ordersPayload,
    };

    // ── Call Python optimization engine ──────────────────────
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
      return res.status(502).json({ error: `Optimization engine error: ${detail}` });
    }

    if (optimized.status !== 'ok') {
      return res.status(502).json({ error: 'Optimization engine returned an error' });
    }

    // ── Create Trip ──────────────────────────────────────────
    const routeGeoJSON = optimized.route_geometry
      ? JSON.stringify(optimized.route_geometry)
      : null;

    const tripRes = await pool.query(
      `INSERT INTO trips (truck_id, driver_id, route_line, status)
       VALUES ($1, $2,
               CASE WHEN $3::text IS NOT NULL THEN ST_SetSRID(ST_GeomFromGeoJSON($3), 4326) ELSE NULL END,
               'planned')
       RETURNING id, truck_id, driver_id, status, created_at`,
      [truck_id, driver_id, routeGeoJSON],
    );
    const trip = tripRes.rows[0];

    // ── Insert Trip_Cargo_Mapping & update order statuses ────
    const orderMap = new Map();

    for (const stop of optimized.optimized_stops) {
      if (!orderMap.has(stop.order_id)) {
        orderMap.set(stop.order_id, stop.sequence);
      }
    }

    const orderIdsAffected = [...orderMap.keys()];

    for (const [oid, seq] of orderMap) {
      await pool.query(
        `INSERT INTO trip_cargo_mapping (trip_id, cargo_order_id, delivery_sequence)
         VALUES ($1, $2, $3)
         ON CONFLICT (trip_id, cargo_order_id) DO NOTHING`,
        [trip.id, oid, seq],
      );
    }

    await pool.query(
      `UPDATE cargo_orders SET status = 'assigned' WHERE id = ANY($1::uuid[])`,
      [orderIdsAffected],
    );

    // Mark truck as on_trip
    await pool.query(
      `UPDATE trucks SET status = 'on_trip' WHERE id = $1`,
      [truck_id],
    );

    // ── Build response ───────────────────────────────────────
    res.status(201).json({
      trip: {
        id: trip.id,
        truck_id: trip.truck_id,
        driver_id: trip.driver_id,
        status: trip.status,
        created_at: trip.created_at,
      },
      optimized_stops: optimized.optimized_stops,
      total_distance_m: optimized.total_distance_m,
      total_duration_s: optimized.total_duration_s,
      route_geometry: optimized.route_geometry,
    });
  } catch (err) {
    next(err);
  }
};
