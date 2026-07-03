const { pool } = require('../config/db');

exports.createOrder = async (req, res, next) => {
  try {
    const {
      pickup_lat, pickup_lng,
      dropoff_lat, dropoff_lng,
      pickup_address, dropoff_address,
      weight_kg, volume_cbm,
    } = req.body;

    if (!pickup_lat || !pickup_lng || !dropoff_lat || !dropoff_lng || !pickup_address || !dropoff_address || !weight_kg) {
      return res.status(400).json({ error: 'pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, pickup_address, dropoff_address, and weight_kg are required' });
    }

    const result = await pool.query(
      `INSERT INTO cargo_orders
         (shipper_id, pickup_location, dropoff_location, pickup_address, dropoff_address, weight_kg, volume_cbm, status)
       VALUES ($1,
               ST_SetSRID(ST_MakePoint($2, $3), 4326),
               ST_SetSRID(ST_MakePoint($4, $5), 4326),
               $6, $7, $8, $9, 'pending')
       RETURNING id, shipper_id, pickup_address, dropoff_address,
                 ST_AsText(pickup_location) AS pickup_location_wkt,
                 ST_AsText(dropoff_location) AS dropoff_location_wkt,
                 weight_kg, volume_cbm, status, created_at`,
      [req.user.id, pickup_lng, pickup_lat, dropoff_lng, dropoff_lat,
       pickup_address, dropoff_address, weight_kg, volume_cbm || 0],
    );

    res.status(201).json({ cargo: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.getPendingOrders = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, shipper_id, pickup_address, dropoff_address,
              ST_AsGeoJSON(pickup_location)::jsonb AS pickup_location,
              ST_AsGeoJSON(dropoff_location)::jsonb AS dropoff_location,
              weight_kg, volume_cbm, status, created_at, updated_at
       FROM cargo_orders
       WHERE status = 'pending'
       ORDER BY created_at DESC`,
    );

    res.json({ cargo: result.rows });
  } catch (err) {
    next(err);
  }
};

exports.updateOrderStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['pending', 'assigned', 'in_transit', 'delivered', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    const order = await pool.query('SELECT shipper_id, status FROM cargo_orders WHERE id = $1', [id]);
    if (order.rows.length === 0) {
      return res.status(404).json({ error: 'Cargo order not found' });
    }

    const result = await pool.query(
      `UPDATE cargo_orders SET status = $1 WHERE id = $2
       RETURNING id, shipper_id, pickup_address, dropoff_address,
                 ST_AsGeoJSON(pickup_location)::jsonb AS pickup_location,
                 ST_AsGeoJSON(dropoff_location)::jsonb AS dropoff_location,
                 weight_kg, volume_cbm, status, created_at, updated_at`,
      [status, id],
    );

    res.json({ cargo: result.rows[0] });
  } catch (err) {
    next(err);
  }
};
