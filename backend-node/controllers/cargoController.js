const { pool } = require('../config/db');

function toFiniteNumber(value) {
  if (value === '' || value === null || value === undefined) return NaN;
  return Number(value);
}

exports.createOrder = async (req, res, next) => {
  try {
    const {
      pickup_lat, pickup_lng,
      dropoff_lat, dropoff_lng,
      pickup_address, dropoff_address,
      weight_kg, volume_cbm,
    } = req.body || {};

    const pickupLat = toFiniteNumber(pickup_lat);
    const pickupLng = toFiniteNumber(pickup_lng);
    const dropoffLat = toFiniteNumber(dropoff_lat);
    const dropoffLng = toFiniteNumber(dropoff_lng);
    const weightKg = toFiniteNumber(weight_kg);
    const volumeCbm = toFiniteNumber(volume_cbm);

    if (
      !Number.isFinite(pickupLat) || !Number.isFinite(pickupLng) ||
      !Number.isFinite(dropoffLat) || !Number.isFinite(dropoffLng) ||
      !pickup_address || !dropoff_address ||
      !Number.isFinite(weightKg) || weightKg <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, pickup_address, dropoff_address, and weight_kg are required',
      });
    }

    const result = await pool.query(
      `INSERT INTO cargo_orders
         (shipper_id, agency_id, pickup_location, dropoff_location, pickup_address, dropoff_address, weight_kg, volume_cbm, status)
       VALUES ($1, $2,
               ST_SetSRID(ST_MakePoint($3, $4), 4326),
               ST_SetSRID(ST_MakePoint($5, $6), 4326),
               $7, $8, $9, $10, 'pending')
       RETURNING id, shipper_id, agency_id, pickup_address, dropoff_address,
                ST_AsText(pickup_location) AS pickup_location_wkt,
                ST_AsText(dropoff_location) AS dropoff_location_wkt,
                weight_kg, volume_cbm, status, created_at`,
      [
        req.user.id, req.user.agency_id, pickupLng, pickupLat, dropoffLng, dropoffLat,
        pickup_address, dropoff_address, weightKg,
        Number.isFinite(volumeCbm) && volumeCbm >= 0 ? volumeCbm : 0,
      ],
    );

    res.status(201).json({ success: true, cargo: result.rows[0] });
  } catch (error) {
    next(error);
  }
};

exports.getPendingOrders = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, shipper_id, agency_id, pickup_address, dropoff_address,
              ST_AsGeoJSON(pickup_location)::jsonb AS pickup_location,
              ST_AsGeoJSON(dropoff_location)::jsonb AS dropoff_location,
              weight_kg, volume_cbm, status, created_at, updated_at
       FROM cargo_orders
       WHERE status = 'pending' AND agency_id = $1
       ORDER BY created_at DESC`,
      [req.user.agency_id],
    );

    res.json({ success: true, cargo: result.rows || [] });
  } catch (error) {
    next(error);
  }
};

exports.updateOrderStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};

    const validStatuses = ['pending', 'assigned', 'in_transit', 'delivered', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    const order = await pool.query(
      'SELECT shipper_id, status FROM cargo_orders WHERE id = $1 AND agency_id = $2',
      [id, req.user.agency_id],
    );
    if (order.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Cargo order not found' });
    }

    const result = await pool.query(
      `UPDATE cargo_orders SET status = $1
       WHERE id = $2 AND agency_id = $3
       RETURNING id, shipper_id, agency_id, pickup_address, dropoff_address,
                ST_AsGeoJSON(pickup_location)::jsonb AS pickup_location,
                ST_AsGeoJSON(dropoff_location)::jsonb AS dropoff_location,
                weight_kg, volume_cbm, status, created_at, updated_at`,
      [status, id, req.user.agency_id],
    );

    res.json({ success: true, cargo: result.rows[0] });
  } catch (error) {
    next(error);
  }
};
