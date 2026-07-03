require('dotenv').config();

const express = require('express');
const cors = require('cors');
const http = require('http');
const { testConnection } = require('./config/db');
const initSocket = require('./config/socket');
const errorHandler = require('./middleware/errorHandler');

const app = express();
const server = http.createServer(app);
const io = initSocket(server);

const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

app.use('/api/auth',   require('./routes/auth'));
app.use('/api/cargo',  require('./routes/cargo'));
app.use('/api/trips',  require('./routes/trip'));

app.set('io', io);

app.use(errorHandler);

async function start() {
  const dbOk = await testConnection();
  if (!dbOk) {
    console.warn('[SERVER] Starting without database — some features will be unavailable');
  }

  server.listen(PORT, () => {
    console.log(`[SERVER] Listening on http://localhost:${PORT}`);
  });
}

start();
