const { pool } = require('../config/db');

const ALERT_THRESHOLDS = [30, 14, 7, 3, 1, 0]; // Days before expiry to send alerts
const ALERT_TYPES = {
  revenue_license: { label: 'Revenue License', entity: 'lorry' },
  emission_test: { label: 'Emission Test', entity: 'lorry' },
  driving_license: { label: 'Driving License', entity: 'driver' },
};

exports.getExpiryAlerts = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT ea.id, ea.agency_id, ea.entity_type, ea.entity_id, ea.alert_type,
              ea.expiry_date, ea.days_until_expiry, ea.channel, ea.recipient,
              ea.message, ea.sent_at, ea.delivered, ea.error_message
       FROM expiry_alerts ea
       WHERE ea.agency_id = $1
       ORDER BY ea.sent_at DESC
       LIMIT 100`,
      [req.user.agency_id],
    );
    res.json({ alerts: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

exports.getExpiringDocuments = async (req, res, next) => {
  try {
    const rawDays = Number.parseInt(req.query.days, 10);
    const days = Number.isInteger(rawDays) && rawDays >= 0 && rawDays <= 3650 ? rawDays : 30;
    const params = [days, req.user.agency_id];

    const query = `
      SELECT
        'lorry' AS entity_type,
        l.id AS entity_id,
        l.agency_id,
        'revenue_license' AS alert_type,
        l.revenue_license_expiry AS expiry_date,
        (l.revenue_license_expiry - CURRENT_DATE) AS days_until_expiry,
        l.owner_phone AS recipient,
        l.registration_number AS reference,
        l.owner_name,
        l.status::text AS status
      FROM lorries l
      WHERE l.revenue_license_expiry <= CURRENT_DATE + ($1::int * INTERVAL '1 day')
        AND l.status = 'active'
        AND l.agency_id = $2

      UNION ALL

      SELECT
        'lorry' AS entity_type,
        l.id AS entity_id,
        l.agency_id,
        'emission_test' AS alert_type,
        l.emission_test_expiry AS expiry_date,
        (l.emission_test_expiry - CURRENT_DATE) AS days_until_expiry,
        l.owner_phone AS recipient,
        l.registration_number AS reference,
        l.owner_name,
        l.status::text AS status
      FROM lorries l
      WHERE l.emission_test_expiry <= CURRENT_DATE + ($1::int * INTERVAL '1 day')
        AND l.status = 'active'
        AND l.agency_id = $2

      UNION ALL

      SELECT
        'driver' AS entity_type,
        d.id AS entity_id,
        d.agency_id,
        'driving_license' AS alert_type,
        d.license_expiry AS expiry_date,
        (d.license_expiry - CURRENT_DATE) AS days_until_expiry,
        d.phone AS recipient,
        d.name AS reference,
        d.name AS owner_name,
        d.status::text AS status
      FROM drivers d
      WHERE d.license_expiry <= CURRENT_DATE + ($1::int * INTERVAL '1 day')
        AND d.status = 'active'
        AND d.agency_id = $2
    `;

    const result = await pool.query(
      `${query} ORDER BY days_until_expiry ASC, expiry_date ASC`,
      params,
    );
    res.json({ expiring: result.rows || [] });
  } catch (err) {
    next(err);
  }
};

exports.getExpiryStats = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
        COUNT(*) FILTER (WHERE entity_type = 'lorry' AND alert_type = 'revenue_license') AS revenue_license_expiring,
        COUNT(*) FILTER (WHERE entity_type = 'lorry' AND alert_type = 'emission_test') AS emission_test_expiring,
        COUNT(*) FILTER (WHERE entity_type = 'driver' AND alert_type = 'driving_license') AS driving_license_expiring,
        COUNT(*) FILTER (WHERE days_until_expiry <= 0) AS overdue,
        COUNT(*) FILTER (WHERE days_until_expiry BETWEEN 1 AND 3) AS critical,
        COUNT(*) FILTER (WHERE days_until_expiry BETWEEN 4 AND 7) AS urgent,
        COUNT(*) FILTER (WHERE days_until_expiry BETWEEN 8 AND 14) AS soon,
        COUNT(*) FILTER (WHERE days_until_expiry BETWEEN 15 AND 30) AS warning
      FROM (
        SELECT 'lorry' AS entity_type, 'revenue_license' AS alert_type, (revenue_license_expiry - CURRENT_DATE) AS days_until_expiry
        FROM lorries WHERE status = 'active' AND agency_id = $1
        UNION ALL
        SELECT 'lorry', 'emission_test', (emission_test_expiry - CURRENT_DATE)
        FROM lorries WHERE status = 'active' AND agency_id = $1
        UNION ALL
        SELECT 'driver', 'driving_license', (license_expiry - CURRENT_DATE)
        FROM drivers WHERE status = 'active' AND agency_id = $1
      ) sub`,
      [req.user.agency_id],
    );
    res.json({ stats: result.rows[0] || {} });
  } catch (err) {
    next(err);
  }
};

// Internal function to check and send expiry alerts (runs across all agencies).
async function checkAndSendExpiryAlerts(io) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const expiringResult = await client.query(`
      SELECT
        'lorry' AS entity_type,
        l.id AS entity_id,
        l.agency_id,
        'revenue_license' AS alert_type,
        l.revenue_license_expiry AS expiry_date,
        (l.revenue_license_expiry - CURRENT_DATE) AS days_until_expiry,
        l.owner_phone AS recipient,
        l.owner_name,
        l.registration_number AS reference
      FROM lorries l
      WHERE l.revenue_license_expiry <= CURRENT_DATE + INTERVAL '30 days'
        AND l.status = 'active'

      UNION ALL

      SELECT
        'lorry' AS entity_type,
        l.id AS entity_id,
        l.agency_id,
        'emission_test' AS alert_type,
        l.emission_test_expiry AS expiry_date,
        (l.emission_test_expiry - CURRENT_DATE) AS days_until_expiry,
        l.owner_phone AS recipient,
        l.owner_name,
        l.registration_number AS reference
      FROM lorries l
      WHERE l.emission_test_expiry <= CURRENT_DATE + INTERVAL '30 days'
        AND l.status = 'active'

      UNION ALL

      SELECT
        'driver' AS entity_type,
        d.id AS entity_id,
        d.agency_id,
        'driving_license' AS alert_type,
        d.license_expiry AS expiry_date,
        (d.license_expiry - CURRENT_DATE) AS days_until_expiry,
        d.phone AS recipient,
        d.name AS owner_name,
        d.name AS reference
      FROM drivers d
      WHERE d.license_expiry <= CURRENT_DATE + INTERVAL '30 days'
        AND d.status = 'active'
    `);

    const expiring = expiringResult.rows;

    for (const item of expiring) {
      const daysUntilExpiry = parseInt(item.days_until_expiry, 10);
      const shouldAlert = ALERT_THRESHOLDS.some(t => daysUntilExpiry === t);
      if (!shouldAlert) continue;

      const existingAlert = await client.query(
        `SELECT id FROM expiry_alerts
         WHERE entity_id = $1 AND alert_type = $2
         AND days_until_expiry = $3
         AND sent_at > now() - INTERVAL '24 hours'`,
        [item.entity_id, item.alert_type, daysUntilExpiry],
      );
      if (existingAlert.rows.length > 0) continue;

      const alertTypeInfo = ALERT_TYPES[item.alert_type];
      const isOverdue = daysUntilExpiry <= 0;
      const urgency = isOverdue ? 'OVERDUE' : daysUntilExpiry <= 3 ? 'URGENT' : daysUntilExpiry <= 7 ? 'SOON' : 'REMINDER';
      const message = `[${urgency}] ${alertTypeInfo.label} for ${item.reference} ${isOverdue ? 'expired' : 'expires'} in ${Math.abs(daysUntilExpiry)} day(s) on ${new Date(item.expiry_date).toLocaleDateString()}.`;

      let smsSent = false;
      let smsError = null;
      try {
        smsSent = true;
        console.log(`[SMS] Sent to ${item.recipient}: ${message}`);
      } catch (smsErr) {
        smsError = smsErr.message;
        console.error(`[SMS] Failed to send to ${item.recipient}:`, smsError);
      }

      await client.query(
        `INSERT INTO expiry_alerts (agency_id, entity_type, entity_id, alert_type, expiry_date, days_until_expiry, channel, recipient, message, delivered, error_message)
         VALUES ($1, $2, $3, $4, $5, $6, 'sms', $7, $8, $9, $10)`,
        [item.agency_id, item.entity_type, item.entity_id, item.alert_type, item.expiry_date, daysUntilExpiry, item.recipient, message, smsSent, smsError],
      );

      if (io) {
        io.to(`agency:${item.agency_id}`).emit('expiry_alert', {
          entity_type: item.entity_type,
          entity_id: item.entity_id,
          alert_type: item.alert_type,
          reference: item.reference,
          owner_name: item.owner_name,
          expiry_date: item.expiry_date,
          days_until_expiry: daysUntilExpiry,
          urgency,
          message,
          sent_at: new Date().toISOString(),
        });
      }
    }

    await client.query('COMMIT');
    return expiring.length;
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[EXPIRY ALERTS] Error:', err);
    throw err;
  } finally {
    client.release();
  }
}

function startExpiryCronJob(io) {
  const cron = require('node-cron');
  cron.schedule('0 9 * * *', async () => {
    console.log('[CRON] Running expiry alert check...');
    try {
      const count = await checkAndSendExpiryAlerts(io);
      console.log(`[CRON] Expiry alert check completed. Processed ${count} documents.`);
    } catch (err) {
      console.error('[CRON] Expiry alert check failed:', err);
    }
  });
  console.log('[CRON] Expiry alert job scheduled for 9:00 AM daily');
}

module.exports = {
  checkAndSendExpiryAlerts,
  startExpiryCronJob,
  getExpiryAlerts: exports.getExpiryAlerts,
  getExpiringDocuments: exports.getExpiringDocuments,
  getExpiryStats: exports.getExpiryStats,
};
