const { Pool } = require('pg');

// Parse numeric env values without falling back on invalid/empty strings.
function envInt(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: envInt('DB_POOL_MAX', 10),
  // Fail fast instead of hanging requests when the database is unreachable.
  connectionTimeoutMillis: envInt('DB_CONNECTION_TIMEOUT_MS', 10000),
  idleTimeoutMillis: envInt('DB_IDLE_TIMEOUT_MS', 30000),
  statement_timeout: envInt('DB_STATEMENT_TIMEOUT_MS', 15000),
  query_timeout: envInt('DB_QUERY_TIMEOUT_MS', 15000),
});

// A dropped idle client must never take the API process down. The pool will
// discard the broken client and create a fresh one for the next query.
pool.on('error', (err) => {
  console.error('[DB] Unexpected error on idle database client:', {
    message: err?.message,
    code: err?.code,
    stack: err?.stack,
  });
});

async function testConnection() {
  let client;
  try {
    client = await pool.connect();
    const res = await client.query('SELECT NOW() AS current_time');
    console.log(`[DB] Connected — server time: ${res.rows[0].current_time}`);
    return true;
  } catch (err) {
    console.error('[DB] Connection failed:', {
      message: err?.message,
      code: err?.code,
    });
    return false;
  } finally {
    if (client) client.release();
  }
}

module.exports = { pool, testConnection };
