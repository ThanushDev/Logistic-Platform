const { pool } = require('../config/db');

exports.createTruck = async (req, res, next) => {
  try {
    const { registration_number, make, model, year, max_weight_kg, max_volume_cbm } = req.body || {};
    if (typeof registration_number !== 'string' || !registration_number.trim() || !max_weight_kg) {
      return res.status(400).json({ success: false, message: 'registration_number and max_weight_kg are required' });
    }

    const agencyId = req.user.agency_id;
    if (!agencyId) {
      return res.status(403).json({ code: 'LICENCE_NOT_ACTIVATED', message: 'No agency linked to this account.' });
    }

    const maxVehicles = Number(req.agency?.max_vehicles) || 10;
    const countRes = await pool.query(
      'SELECT COUNT(*)::int AS count FROM trucks WHERE agency_id = $1',
      [agencyId],
    );
    if (countRes.rows[0].count >= maxVehicles) {
      return res.status(403).json({
        code: 'VEHICLE_LIMIT_REACHED',
        message: `Vehicle limit reached (${maxVehicles}). Contact your administrator to raise the limit.`,
      });
    }

    const result = await pool.query(
      `INSERT INTO trucks (carrier_id, agency_id, registration_number, make, model, year, max_weight_kg, max_volume_cbm)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, carrier_id, agency_id, registration_number, make, model, year, max_weight_kg, max_volume_cbm, status, created_at`,
      [req.user.id, agencyId, registration_number.trim().toUpperCase(), make || null, model || null, year || null, max_weight_kg, max_volume_cbm || 0],
    );

    res.status(201).json({ success: true, truck: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ success: false, message: 'A truck with this registration number already exists' });
    }
    next(error);
  }
};

exports.listMyTrucks = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, carrier_id, agency_id, registration_number, make, model, year, max_weight_kg, max_volume_cbm,
              ST_AsGeoJSON(current_location)::jsonb AS current_location, status, created_at, updated_at
       FROM trucks
       WHERE agency_id = $1
       ORDER BY created_at DESC`,
      [req.user.agency_id],
    );

    res.json({ success: true, trucks: result.rows || [] });
  } catch (error) {
    next(error);
  }
};
