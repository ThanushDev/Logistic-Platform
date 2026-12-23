require('dotenv').config();

const express = require('express');
const cors = require('cors');
const http = require('http');
const { testConnection } = require('./config/db');
const initSocket = require('./config/socket');
const errorHandler = require('./middleware/errorHandler');
const { getHttpCorsOrigin } = require('./config/cors');

const app = express();
const server = http.createServer(app);
const io = initSocket(server);

const PORT = process.env.PORT || 4000;

app.use(cors({ origin: getHttpCorsOrigin() }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/license', require('./routes/license'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/cargo', require('./routes/cargo'));
app.use('/api/trips', require('./routes/trip'));
app.use('/api/trucks', require('./routes/truck'));
app.use('/api/users', require('./routes/user'));
app.use('/api/tracking', require('./routes/tracking'));
app.use('/api/lorries', require('./routes/lorry'));
app.use('/api/drivers', require('./routes/driver'));
app.use('/api/trip-assignments', require('./routes/tripAssignment'));
app.use('/api/expiry-alerts', require('./routes/expiryAlert'));

app.set('io', io);

// Unknown API routes return JSON instead of Express' default HTML page.
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

app.use(errorHandler);

async function start() {
  if (process.env.NODE_ENV === 'production' && !process.env.LICENCE_PEPPER) {
    console.error('[SERVER] LICENCE_PEPPER is required in production. Refusing to start.');
    process.exit(1);
  }

  const dbOk = await testConnection();
  if (!dbOk) {
    console.warn('[SERVER] Starting without database - some features will be unavailable');
  }

  // Start background expiry alert cron job (daily at 9:00 AM)
  const { startExpiryCronJob } = require('./controllers/expiryAlertController');
  startExpiryCronJob(io);

  server.listen(PORT, () => {
    console.log(`[SERVER] Listening on http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  start();
}

module.exports = { app, server, io, start };
