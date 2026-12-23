const { pool } = require('../config/db');

const VALID_ASSIGNMENT_STATUSES = ['planned', 'active', 'completed', 'cancelled'];

exports.createTripAssignment = async (req, res, next) => {
  let client;
  try {
    const { trip_id, lorry_id, driver_id, notes } = req.body || {};

    if (!trip_id || !lorry_id || !driver_id) {
      return res.status(400).json({
        message: 'trip_id, lorry_id, and driver_id are required',
      });
    }

    const agencyId = req.user.agency_id;
    if (!agencyId) {
      return res.status(403).json({ code: 'LICENCE_NOT_ACTIVATED', message: 'No agency linked to this account.' });
    }

    client = await pool.connect();
    await client.query('BEGIN');

    // Trip must belong to this agency.
    const tripRes = await client.query(
      `SELECT id, truck_id, driver_id, status FROM trips WHERE id = $1 AND agency_id = $2`,
      [trip_id, agencyId],
    );
    if (tripRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Trip not found' });
    }
    const trip = tripRes.rows[0];

    // Lorry must belong to this agency.
    const lorryRes = await client.query(
      `SELECT id, agency_id, status, registration_number FROM lorries WHERE id = $1 AND agency_id = $2`,
      [lorry_id, agencyId],
    );
    if (lorryRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Lorry not found or not authorized' });
    }
    const lorry = lorryRes.rows[0];
    if (lorry.status !== 'active') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: `Lorry is ${lorry.status}, cannot be assigned` });
    }

    // Driver must belong to this agency.
    const driverRes = await client.query(
      `SELECT id, agency_id, user_id, status, name FROM drivers WHERE id = $1 AND agency_id = $2`,
      [driver_id, agencyId],
    );
    if (driverRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Driver not found or not authorized' });
    }
    const driver = driverRes.rows[0];
    if (driver.status !== 'active') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: `Driver is ${driver.status}, cannot be assigned` });
    }

    // Conflict checks within this agency.
    const lorryConflict = await client.query(
      `SELECT id FROM trip_assignments
       WHERE lorry_id = $1 AND agency_id = $2 AND status IN ('planned', 'active')`,
      [lorry_id, agencyId],
    );
    const driverConflict = await client.query(
      `SELECT id FROM trip_assignments
       WHERE driver_id = $1 AND agency_id = $2 AND status IN ('planned', 'active')`,
      [driver_id, agencyId],
    );

    if (lorryConflict.rows.length > 0 && driverConflict.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'Both lorry and driver have active assignments' });
    }
    if (lorryConflict.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: `Lorry ${lorry.registration_number} already has an active assignment` });
    }
    if (driverConflict.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: `Driver ${driver.name} already has an active assignment` });
    }

    const result = await client.query(
      `INSERT INTO trip_assignments (trip_id, lorry_id, driver_id, agency_id, assigned_by, notes, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'planned')
       RETURNING id, trip_id, lorry_id, driver_id, agency_id, assigned_by, notes, status, start_time, end_time, created_at`,
      [trip_id, lorry_id, driver_id, agencyId, req.user.id, notes || null],
    );
    const assignment = result.rows[0];

    await client.query(
      `UPDATE lorries SET status = 'in_transit' WHERE id = $1 AND agency_id = $2`,
      [lorry_id, agencyId],
    );

    if (driver.user_id) {
      await client.query(
        `UPDATE trips SET driver_id = $1 WHERE id = $2 AND agency_id = $3`,
        [driver.user_id, trip_id, agencyId],
      );
    }

    if (trip.truck_id) {
      await client.query(
        `UPDATE trucks SET status = 'on_trip' WHERE id = $1 AND agency_id = $2`,
        [trip.truck_id, agencyId],
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ trip_assignment: assignment });
  } catch (err) {
    if (client) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    }
    if (err.code === '23505') {
      if (err.constraint?.includes('trip_assignments_lorry_id_status_key')) {
        return res.status(409).json({ message: 'Lorry already has an active assignment' });
      }
      if (err.constraint?.includes('trip_assignments_driver_id_status_key')) {
        return res.status(409).json({ message: 'Driver already has an active assignment' });
      }
      return res.status(409).json({ message: 'Assignment conflict: lorry or driver already assigned' });
    }
    next(err);
  } finally {
    if (client) client.release();
  }
};

exports.listTripAssignments = async (req, res, next) => {
  try {
    const agencyId = req.user.agency_id;
    const params = [agencyId];
    let where = 'WHERE ta.agency_id = $1';

    if (req.user.role === 'driver') {
      params.push(req.user.id);
      where += ' AND d.user_id = $2';
    }

    const result = await pool.query(
      `SELECT ta.id, ta.trip_id, ta.lorry_id, ta.driver_id, ta.agency_id, ta.assigned_by,
              ta.notes, ta.status, ta.start_time, ta.end_time, ta.created_at, ta.updated_at,
              l.registration_number AS lorry_reg_no, l.chassis_number, l.trailer_size,
              d.name AS driver_name, d.phone AS driver_phone,
              t.status AS trip_status
       FROM trip_assignments ta
       JOIN lorries l ON l.id = ta.lorry_id
       JOIN drivers d ON d.id = ta.driver_id
       JOIN trips t ON t.id = ta.trip_id
       ${where}
       ORDER BY ta.created_at DESC`,
      params,
    );
    res.json({ trip_assignments: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

exports.getTripAssignment = async (req, res, next) => {
  try {
    const { id } = req.params;
    const params = [id, req.user.agency_id];
    let where = 'WHERE ta.id = $1 AND ta.agency_id = $2';

    if (req.user.role === 'driver') {
      params.push(req.user.id);
      where += ' AND d.user_id = $3';
    }

    const result = await pool.query(
      `SELECT ta.id, ta.trip_id, ta.lorry_id, ta.driver_id, ta.agency_id, ta.assigned_by,
              ta.notes, ta.status, ta.start_time, ta.end_time, ta.created_at, ta.updated_at,
              l.registration_number AS lorry_reg_no, l.chassis_number, l.trailer_size,
              l.owner_name AS lorry_owner_name, l.owner_phone AS lorry_owner_phone,
              d.name AS driver_name, d.phone AS driver_phone, d.license_expiry,
              t.status AS trip_status
       FROM trip_assignments ta
       JOIN lorries l ON l.id = ta.lorry_id
       JOIN drivers d ON d.id = ta.driver_id
       JOIN trips t ON t.id = ta.trip_id
       ${where}`,
      params,
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Trip assignment not found' });
    }

    res.json({ trip_assignment: result.rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.updateTripAssignment = async (req, res, next) => {
  let client;
  try {
    const { id } = req.params;
    const { status, start_time, end_time, notes } = req.body || {};

    const updates = [];
    const params = [id, req.user.agency_id];
    let paramIndex = 3;

    if (status !== undefined) {
      if (!VALID_ASSIGNMENT_STATUSES.includes(status)) {
        return res.status(400).json({ message: `Invalid status. Must be one of: ${VALID_ASSIGNMENT_STATUSES.join(', ')}` });
      }
      updates.push(`status = $${paramIndex++}`);
      params.push(status);

      if (status === 'active' && !start_time) {
        updates.push('start_time = now()');
      }
      if (status === 'completed' && !end_time) {
        updates.push('end_time = now()');
      }
    }
    if (start_time !== undefined) {
      updates.push(`start_time = $${paramIndex++}`);
      params.push(start_time);
    }
    if (end_time !== undefined) {
      updates.push(`end_time = $${paramIndex++}`);
      params.push(end_time);
    }
    if (notes !== undefined) {
      updates.push(`notes = $${paramIndex++}`);
      params.push(notes);
    }

    if (updates.length === 0) {
      return res.status(400).json({ message: 'No fields to update' });
    }

    client = await pool.connect();
    await client.query('BEGIN');

    const result = await client.query(
      `UPDATE trip_assignments SET ${updates.join(', ')}
       WHERE id = $1 AND agency_id = $2
       RETURNING id, trip_id, lorry_id, driver_id, agency_id, assigned_by, notes, status, start_time, end_time, created_at`,
      params,
    );

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Trip assignment not found or not authorized' });
    }

    const assignment = result.rows[0];

    if (status === 'completed') {
      await client.query(
        `UPDATE lorries SET status = 'active' WHERE id = $1 AND agency_id = $2`,
        [assignment.lorry_id, req.user.agency_id],
      );
      await client.query(
        `UPDATE trucks t SET status = 'available'
         FROM trips tr
         WHERE tr.id = $1 AND tr.agency_id = $2 AND t.id = tr.truck_id AND t.agency_id = $2`,
        [assignment.trip_id, req.user.agency_id],
      );
    }

    await client.query('COMMIT');
    res.json({ trip_assignment: assignment });
  } catch (err) {
    if (client) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    }
    next(err);
  } finally {
    if (client) client.release();
  }
};

exports.deleteTripAssignment = async (req, res, next) => {
  let client;
  try {
    const { id } = req.params;

    client = await pool.connect();
    await client.query('BEGIN');

    const checkRes = await client.query(
      `SELECT lorry_id FROM trip_assignments WHERE id = $1 AND agency_id = $2`,
      [id, req.user.agency_id],
    );
    if (checkRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Trip assignment not found or not authorized' });
    }
    const { lorry_id } = checkRes.rows[0];

    const result = await client.query(
      `DELETE FROM trip_assignments WHERE id = $1 AND agency_id = $2`,
      [id, req.user.agency_id],
    );
    if (result.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Trip assignment not found or not authorized' });
    }

    await client.query(
      `UPDATE lorries SET status = 'active' WHERE id = $1 AND agency_id = $2`,
      [lorry_id, req.user.agency_id],
    );

    await client.query('COMMIT');
    res.json({ message: 'Trip assignment deleted successfully' });
  } catch (err) {
    if (client) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    }
    next(err);
  } finally {
    if (client) client.release();
  }
};

exports.getAvailableLorries = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT l.id, l.registration_number, l.chassis_number, l.trailer_size,
              l.owner_name, l.owner_phone, l.lorry_model, l.status
       FROM lorries l
       WHERE l.agency_id = $1
         AND l.status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM trip_assignments ta
           WHERE ta.lorry_id = l.id AND ta.status IN ('planned', 'active')
         )
       ORDER BY l.registration_number`,
      [req.user.agency_id],
    );
    res.json({ lorries: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

exports.getAvailableDrivers = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT d.id, d.name, d.phone, d.license_expiry, d.status
       FROM drivers d
       WHERE d.agency_id = $1
         AND d.status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM trip_assignments ta
           WHERE ta.driver_id = d.id AND ta.status IN ('planned', 'active')
         )
       ORDER BY d.name`,
      [req.user.agency_id],
    );
    res.json({ drivers: result.rows || [] });
  } catch (err) {
    next(err);
  }
};
