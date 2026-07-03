# Smart Logistics & Route Optimization System

Intelligent National Freight & Multi-Modal Supply Chain Harmonization Network.

## System Overview

A full-stack logistics platform connecting shippers, carriers, and drivers through real-time route optimization, GPS tracking, and cargo management. The system uses a greedy Nearest-Neighbor VRP solver powered by OSRM road-network data to minimize travel distance across multi-stop trips.

### Core Structural Pillars

| Pillar | Description |
|---|---|
| **Consolidation & Pooling** | Cargo orders are pooled from multiple shippers and intelligently batched onto single truck trips to maximize utilization. |
| **AI Route Optimization** | A Python microservice computes the optimal stop sequence using real OSRM road distances, respecting pickup-before-dropoff constraints. |
| **Spatio-Temporal Tracking** | All locations are stored as PostGIS geometry points; real-time GPS is streamed from the driver's mobile app to the web dashboard via Socket.IO. |

## Tech Stack

| Layer | Technology |
|---|---|
| **Backend API** | Node.js, Express.js, PostgreSQL (pg) |
| **Optimization Engine** | Python, FastAPI, NumPy, OSRM |
| **Web Dashboard** | React (Vite), Tailwind CSS, Leaflet, Socket.IO Client |
| **Mobile App** | React Native (Expo), Socket.IO Client, Expo Location |
| **Database** | PostgreSQL + PostGIS (Supabase) |
| **Maps** | OpenStreetMap (free tiles), OSRM (free routing) |

## Project Structure

```
Smart-Logistics-Platform/
├── backend-node/           # Express API Gateway (port 4000)
│   ├── config/             # DB pool, Socket.IO init
│   ├── controllers/        # auth, cargo, trip business logic
│   ├── middleware/          # JWT auth, error handler
│   ├── routes/             # Express route definitions
│   ├── migrations/         # SQL schema migrations
│   ├── server.js           # Entry point
│   └── Dockerfile
│
├── engine-python/          # FastAI Optimization Engine (port 8000)
│   ├── app/
│   │   ├── api/routes.py   # /api/optimize-route endpoint
│   │   ├── core/config.py  # Env-based settings
│   │   └── services/       # VRP optimizer (nearest-neighbor + OSRM)
│   ├── main.py             # Entry point
│   ├── Dockerfile
│   └── render.yaml
│
├── frontend-web/           # React Dashboard (port 5173)
│   ├── src/
│   │   ├── components/     # Sidebar, OptimizationMap
│   │   ├── pages/          # Dashboard, LiveTracking
│   │   ├── context/        # AuthContext
│   │   └── services/       # Axios api.js
│   ├── vercel.json
│   └── Dockerfile          # (optional: static build via Nginx)
│
└── driver-app/             # React Native (Expo)
    ├── src/
    │   ├── screens/        # LoginScreen, DriverDashboardScreen
    │   ├── services/       # api.js, socket.js, trackingService.js
    │   └── utils/          # location.js (Expo Location helpers)
    └── App.js
```

## Local Development

### Prerequisites

- Node.js 20+
- Python 3.11+
- A Supabase project with PostGIS enabled

### 1. Database

Run `backend-node/migrations/001_schema.sql` and `002_add_password_hash.sql` in the Supabase SQL Editor.

### 2. Backend API

```bash
cd backend-node
cp .env.example .env          # Edit with your Supabase credentials
npm install
npm run dev                   # http://localhost:4000
```

### 3. Python Engine

```bash
cd engine-python
cp .env.example .env
pip install -r requirements.txt
python main.py                # http://localhost:8000
```

### 4. Web Dashboard

```bash
cd frontend-web
cp .env.example .env
npm install
npm run dev                   # http://localhost:5173
```

### 5. Driver App (optional)

```bash
cd driver-app
npm install
npx expo start                # Scan QR with Expo Go
```

## Deployment

### Database — Supabase (Free Tier)

1. Create a project at [supabase.com](https://supabase.com).
2. Enable **PostGIS** in the Database > Extensions panel.
3. Open the SQL Editor and run `backend-node/migrations/001_schema.sql` then `002_add_password_hash.sql`.
4. Copy your connection string (`Project Settings > Database > Connection string`) into the `DATABASE_URL` env var.

### Python Engine — Render (Free Tier)

| Step | Action |
|---|---|
| 1 | Push the repo to GitHub. |
| 2 | In Render Dashboard, create a **New Web Service**. |
| 3 | Point to `engine-python/` as the root directory. |
| 4 | Set **Build Command**: `pip install -r requirements.txt` |
| 5 | Set **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT` |
| 6 | Add environment variable `PORT` = `8000`. |
| 7 | Deploy. Copy the public URL (e.g., `https://logistics-engine.onrender.com`). |

Alternatively, use the provided `render.yaml` with Render Blueprints.

### Node.js API — Render (Free Tier)

| Step | Action |
|---|---|
| 1 | Create a **New Web Service** pointing to `backend-node/`. |
| 2 | **Build Command**: `npm ci --omit=dev` |
| 3 | **Start Command**: `node server.js` |
| 4 | Add env vars: `DATABASE_URL`, `JWT_SECRET`, `PYTHON_ENGINE_URL` (the Python Render URL). |

### Web Dashboard — Vercel (Free Tier)

| Step | Action |
|---|---|
| 1 | Install Vercel CLI or connect GitHub repo. |
| 2 | Set **Root Directory** to `frontend-web`. |
| 3 | **Build Command**: `npm run build` |
| 4 | **Output Directory**: `dist` |
| 5 | Add env vars: `VITE_API_URL` and `VITE_SOCKET_URL` pointing to the Node.js Render URL. |
| 6 | The `vercel.json` file handles SPA routing automatically. |

## API Reference

### Node.js Backend (`/api`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | No | Register a new user |
| POST | `/api/auth/login` | No | Login, returns JWT |
| GET | `/api/auth/me` | Yes | Current user profile |
| POST | `/api/cargo` | Yes | Create a cargo order |
| GET | `/api/cargo/pending` | Yes | List pending orders |
| PUT | `/api/cargo/:id/status` | Yes | Update order status |
| POST | `/api/trips/optimize` | Yes | Generate optimized trip |

### Python Engine (`/api`)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Engine health check |
| POST | `/api/optimize-route` | Route optimization (Nearest-Neighbor + OSRM) |

### WebSocket Events

| Event | Direction | Payload | Description |
|---|---|---|---|
| `join_trip` | Client → Server | `trip_id: string` | Driver joins trip room |
| `update_location` | Client → Server | `{ trip_id, lat, lng }` | Driver sends GPS |
| `location_changed` | Server → Client | `{ trip_id, lat, lng, timestamp }` | Broadcast to dashboard |

## Environment Variables

### Backend Node (`backend-node/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `4000` | Server port |
| `DATABASE_URL` | Yes | — | Supabase PostgreSQL connection string |
| `JWT_SECRET` | Yes | — | Secret key for signing JWTs |
| `PYTHON_ENGINE_URL` | Yes | — | URL of the deployed Python engine |

### Python Engine (`engine-python/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | No | `8000` | Server port |
| `HOST` | No | `0.0.0.0` | Bind address |

### Web Dashboard (`frontend-web/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_API_URL` | No | `http://localhost:4000/api` | Node.js API base URL |
| `VITE_SOCKET_URL` | No | `http://localhost:4000` | Socket.IO server URL |

## License

MIT
