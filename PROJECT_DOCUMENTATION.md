# Smart Logistics Platform ("LogiX") — Complete Project Documentation

> **Current status (2026-12-23): B2B SaaS licence platform.** The authoritative, up-to-date overview is [`README.md`](README.md). The platform now hosts two web targets from `frontend-web/` (`VITE_APP_TARGET=admin|agency`) plus a Windows Electron app for agencies, with agency licence keys, tenant isolation, forced password changes and role-based access (`admin`, `agency_owner`, `dispatcher`, `driver`). Shipper, port and gate-pass APIs/UI were removed; the `gate_passes` database table and legacy data remain untouched. Migration `006_agencies_licence.sql` adds agencies/licence enforcement. Sections below that mention shippers, port operations, gate passes, Recharts analytics or the old single frontend are historical and superseded by `README.md`.

> **Scope:** reverse-engineered from the source tree at `C:\Users\My Plus Computers\Documents\Transport\Smart-Logistics-Platform` on **2026-12-09**.
> **Audience:** an engineer or AI with **no access** to this repository.
> **Method:** every application source file was opened and read. Versions were read from the installed `package-lock.json` files, not from semver ranges. Anything that can only be known by running the system is marked **UNVERIFIED**.
> **Change policy:** this document is the only file that was created. No application code, configuration, database, or dependency was modified.
> **Secret policy:** no secret value is reproduced. Only variable names and their purpose appear.

### Status legend used throughout

| Label | Meaning |
|---|---|
| **DONE** | Implemented in code and wired end-to-end (runtime still **UNVERIFIED** unless tested). |
| **PARTIAL** | Some layers exist, but a required piece (UI, API, validation, persistence) is missing or only works in one narrow case. |
| **NOT STARTED** | No implementation found. |
| **BROKEN** | Code exists but contains a defect that stops the feature from working. |

---

## 1. Overview

### 1.1 What the product is

"LogiX" is a **full-stack freight / logistics platform** for the Sri Lankan market (default map centre `[7.8731, 80.7718]` — Sri Lanka — in `frontend-web/src/pages/LiveFleetMap.jsx`). It connects four roles:

| Role (API value) | Human meaning | Primary job in the product |
|---|---|---|
| `admin` | Platform operator / port authority / back office | Create carrier companies, oversee every order/trip, run gate operations, view all analytics. |
| `shipper` | Cargo owner / customer | Create cargo orders, see their own orders, track delivery. |
| `carrier` | Transport company / fleet agency | Register trucks & drivers, create trips, pool cargo, optimize routes, issue gate passes. |
| `driver` | Individual driver | See assigned trips, stream GPS from a phone, show a QR gate pass at the port. |

Two extra domain entities — `lorries` and `drivers` — are **not** user roles. They are fleet assets/records owned by a carrier and optionally linked to a `users` row (`backend-node/migrations/003_port_operations_extended.sql`).

### 1.2 The five capability pillars

1. **Cargo consolidation / pooling** — many shipper orders can be batched onto one trip (`trip_cargo_mapping` table, `backend-node/migrations/001_schema.sql`).
2. **Route optimization** — a separate Python service orders multi-stop pickups/drop-offs with a greedy nearest-neighbour solver over OSRM road-distance matrices, with a haversine fallback (`engine-python/app/services/optimizer.py`).
3. **Live tracking** — Socket.IO streams driver GPS to all connected dashboards and to a Leaflet fleet map (`backend-node/config/socket.js`, `frontend-web/src/pages/LiveFleetMap.jsx`).
4. **Port / gate operations** — gate passes with a QR code and a lifecycle `issued → gate_in → gate_out → completed` (`backend-node/controllers/portController.js`, `backend-node/db/port_module.sql`).
5. **Fleet compliance** — lorries, drivers, licence/emission/revenue-licence expiry dates and a daily 09:00 expiry-alert cron job (`backend-node/controllers/expiryAlertController.js`).

### 1.3 Four deployable artifacts

| Artifact | Folder | Runtime | Purpose |
|---|---|---|---|
| REST + Socket.IO API | `backend-node/` | Node.js / Express 5 | Auth, cargo, trips, trucks, users, gate passes, tracking, lorries, drivers, assignments, expiry alerts, analytics. |
| Optimization micro-service | `engine-python/` | Python / FastAPI | One endpoint: `POST /api/optimize-route`. |
| Web dashboard | `frontend-web/` | React 19 / Vite 8 | All role dashboards, gate scanner, fleet map, admin CRUD. |
| Mobile driver app | `driver-app/` | Expo / React Native 0.86 | Login, assigned trips, GPS streaming, QR gate pass, camera scanner. |

### 1.4 Overall maturity (summary)

The **schema and API surface are broad and coherent**, but the **UI is uneven**: some screens are fully wired, some display hard-coded numbers, and at least one screen crashes on render (see §14). There are no automated tests, no CI, no input-validation library, and several concrete security defects. See §14–§16.

---

## 2. Tech stack (exact installed versions)

Versions below come from the resolved `package-lock.json` files (exact installed version, not the declared range).

### 2.1 Backend — `backend-node/package.json`

| Package | Installed | Declared | Role |
|---|---|---|---|
| `express` | **5.2.1** | `^5.2.1` | HTTP framework (Express 5 semantics: async errors are *not* auto-caught). |
| `pg` | **8.22.0** | `^8.22.0` | PostgreSQL driver, `Pool`. |
| `socket.io` | **4.8.3** | `^4.8.3` | Realtime server, mounted on the same HTTP server. |
| `axios` | **1.18.1** | `^1.18.1` | Calls the Python optimizer. |
| `bcryptjs` | **3.0.3** | `^3.0.3` | Password hashing, 12 salt rounds. |
| `cors` | **2.8.6** | `^2.8.6` | CORS middleware (registered with no options). |
| `dotenv` | **17.4.2** | `^17.4.2` | `.env` loading. |
| `jsonwebtoken` | **9.0.3** | `^9.0.3` | JWT sign/verify, 7-day expiry. |
| `node-cron` | **4.6.0** | `^4.6.0` | Daily 09:00 expiry-alert job. |

- **Node runtime:** `node:20-alpine` (`backend-node/Dockerfile`).
- **`npm` scripts:** `start` → `node server.js`; `dev` → `node --watch server.js`.
- **No dev dependencies.** No linter, no test runner, no TypeScript.

### 2.2 Web — `frontend-web/package.json`

| Package | Installed | Role |
|---|---|---|
| `react`, `react-dom` | **19.2.7** | UI runtime. |
| `vite` | **8.1.3** | Dev server / bundler. |
| `@vitejs/plugin-react` | **6.0.3** | React fast-refresh/JSX. |
| `tailwindcss`, `@tailwindcss/vite` | **4.3.2** | Styling (Tailwind v4 CSS-first config, no `tailwind.config.js`). |
| `axios` | **1.18.1** | REST client with interceptors. |
| `html5-qrcode` | **2.3.8** | Camera QR scanning in the browser (`GateScanner.jsx`). |
| `leaflet` | **1.9.4** | Map engine. |
| `react-leaflet` | **5.0.0** | React bindings for Leaflet. |
| `lucide-react` | **1.23.0** | Icon set. |
| `qrcode.react` | **4.2.0** | Renders gate-pass QR codes. |
| `recharts` | **3.10.1** | Analytics bar/donut charts. |
| `socket.io-client` | **4.8.3** | Realtime client. |
| `oxlint` | **1.72.0** | Linter (dev dependency, `.oxlintrc.json`). |

- **Scripts:** `dev` → `vite`, `build` → `vite build`, `preview` → `vite preview`, `lint` → `oxlint`.
- **No router library**: routing is a hand-rolled hash router inside `App.jsx`.
- **No state library**: React Context (`AuthContext`) + local `useState`/`useCallback`.

### 2.3 Mobile driver app — `driver-app/package.json`

| Package | Installed | Role |
|---|---|---|
| `expo` | **57.0.2** | Expo SDK / dev client. |
| `expo-camera` | **57.0.4** | Camera + QR scanning (`GateScannerScreen.jsx`). |
| `expo-location` | **57.0.2** | Foreground GPS (`ActiveTripScreen.jsx`). |
| `expo-status-bar` | **57.0.0** | Status bar. |
| `react`, `react-dom` | **19.2.3** | UI runtime (RN + web). |
| `react-native` | **0.86.0** | Native runtime. |
| `react-native-qrcode-svg` | **6.3.21** | Renders the gate-pass QR. |
| `react-native-svg` | **15.15.4** | SVG primitive for the QR lib. |
| `react-native-web` | **0.21.2** | Web target (`npm run web`). |
| `socket.io-client` | **4.8.3** | Realtime client, connected in `App.js` and used by `ActiveTripScreen` (GPS) / `GatePassScreen` (refresh). |
| `axios` | **1.18.1** | REST client. |

- **No navigation library** (no React Navigation / Expo Router). `App.js` switches screens with a single `screen` state variable.
- **No secure storage**: auth is held in memory + a `globalThis.__authToken` global.

### 2.4 Python engine — `engine-python/requirements.txt`

Dependencies are declared as **floors only**; there is **no lock file**, so installed versions are **UNVERIFIED**.

| Package | Declared floor | Purpose |
|---|---|---|
| `fastapi` | `>=0.115.0` | ASGI web framework, Pydantic models. |
| `uvicorn` | `>=0.34.0` | ASGI server. |
| `pydantic` | `>=2.0.0` | Request/response schemas. |
| `requests` | `>=2.32.0` | Calls OSRM. |
| `python-dotenv` | `>=1.0.0` | `.env` loading. |
| `numpy` | `>=2.0.0` | Distance-matrix math. |

- **Python runtime:** `python:3.11-slim` (`engine-python/Dockerfile`).
- **No test framework** (`pytest`, etc.) declared.

### 2.5 Database

- **PostgreSQL** with the **PostGIS** extension (`CREATE EXTENSION IF NOT EXISTS postgis;` in `backend-node/migrations/001_schema.sql`).
- Hosted on **Supabase** per `README.md`, root `.env.example`, and the committed `backend-node/.env` (its URL points at a Supabase host; the value itself is not reproduced here).
- The Node app connects with `pg` directly over `DATABASE_URL` (no Supabase SDK in code).
- Exact server version **UNVERIFIED**.

### 2.6 Tooling / hosting

| Concern | Tool |
|---|---|
| Lint (web) | `oxlint` with `frontend-web/.oxlintrc.json` |
| Container (backend) | `backend-node/Dockerfile` |
| Container (engine) | `engine-python/Dockerfile` |
| Container (web) | **None** (despite a README claim — see §12) |
| Backend hosting | Render (configured manually; there is **no** `render.yaml` for the Node service) |
| Engine hosting | Render (`engine-python/render.yaml`) |
| Web hosting | Vercel (`frontend-web/vercel.json`) |
| Local toolchain observed on the author machine | Node **24.13.0**, npm **11.6.2**, Python **3.14.2**, git **2.53.0** |

---

## 3. Architecture

### 3.1 Shape of the system

The platform is a **three-tier system with one satellite micro-service**:

- **Clients** — a React SPA, an Expo/React Native app, and any HTTP client.
- **API tier** — one Express service that is both REST API and Socket.IO server. It owns all writes and all authorization decisions.
- **Optimization tier** — one stateless FastAPI service reached only by the Express service (`PYTHON_ENGINE_URL`). It has **no database access** and no auth of its own.
- **Data tier** — a single PostgreSQL + PostGIS database (Supabase-hosted).

There is **no message broker, no external cache, no job queue, and no object storage** in code. The only in-process state is the live-fleet position cache (§3.5). The only background job is an in-process `node-cron` task.

### 3.2 Architecture diagram

```mermaid
flowchart LR
  subgraph Clients
    WEB["React SPA<br/>frontend-web<br/>Vite + Tailwind v4"]
    MOB["Expo driver app<br/>driver-app<br/>React Native 0.86"]
  end

  subgraph API["Express API — backend-node (port 4000)"]
    REST["REST routers<br/>auth · cargo · trips · trucks<br/>users · port · tracking<br/>lorries · drivers · assignments · expiry"]
    AUTH["middleware/auth.js<br/>JWT verify"]
    RBAC["middleware/rbac.js<br/>role allow-list"]
    SOCK["Socket.IO server<br/>config/socket.js"]
    CRON["node-cron 09:00<br/>expiryAlertController"]
  end

  subgraph ENGINE["FastAPI optimizer — engine-python (port 8000)"]
    OPT["optimizer.py<br/>nearest-neighbour + OSRM"]
  end

  DB[("PostgreSQL + PostGIS<br/>Supabase")]
  OSRM["OSRM public router<br/>router.project-osrm.org"]

  WEB -->|"REST /api/* · Bearer JWT"| REST
  WEB <-->|"WebSocket"| SOCK
  MOB -->|"REST /api/* · Bearer JWT"| REST
  MOB -->|"WebSocket · GPS stream"| SOCK

  REST --> AUTH
  AUTH --> RBAC
  REST -->|"POST /api/optimize-route"| OPT
  REST -->|"pg Pool"| DB
  SOCK -->|"SQL on location update"| DB
  CRON -->|"SQL"| DB

  OPT -->|"GET /table, /route"| OSRM
```

### 3.3 Runtime topology and ports

| Component | Default port | Source of truth |
|---|---|---|
| Express API + Socket.IO | **4000** | `PORT` in `backend-node/.env.example`; also hard-coded fallback in `server.js` |
| FastAPI optimizer | **8000** | `PORT`/`HOST` in `engine-python/.env.example`; Docker `EXPOSE`/uvicorn command |
| Vite dev server | **5173** (Vite default) | `frontend-web/vite.config.js` sets no custom port |
| Expo dev server | **8081** (Expo default) | `driver-app/package.json` scripts |

Cross-service URLs:

- Express → Python: `PYTHON_ENGINE_URL` (used directly in `backend-node/controllers/tripController.js`; **no fallback**, so it must be set).
- SPA → Express: `VITE_API_URL` (fallback `http://localhost:4000/api`) and `VITE_SOCKET_URL` (fallback `http://localhost:4000`) in `frontend-web/src/services/{api,websocket}.js`.
- Driver app → Express: `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SOCKET_URL` in `driver-app/src/services/{api,socket}.js`.

### 3.4 Request lifecycle (typical authenticated write)

1. Client sends `Authorization: Bearer <jwt>`.
2. `middleware/auth.js` verifies the JWT with `JWT_SECRET`, loads the payload onto `req.user` (`id`, `role`, `email`), and rejects with 401 on failure.
3. `middleware/rbac.js` (`authorize('carrier','admin')`) rejects with 403 if `req.user.role` is not in the allow-list.
4. Controller runs one or more `pool.query(...)` calls against PostgreSQL using **parameterised** queries (most controllers do; `expiryAlertController.js` does not — §15).
5. If realtime clients must be notified, the controller reads the Socket.IO instance from the Express app (`req.app.get('io')`, set in `server.js` via `app.set('io', io)`) and emits; `services/socketService.js` holds the live-fleet cache and position-persistence helper.
6. Errors are forwarded to `next(err)` and shaped by `middleware/errorHandler.js` into `{ error: "..." }`.

### 3.5 Realtime architecture

- Socket.IO is attached to the **same** HTTP server in `server.js` and configured in `config/socket.js`.
- **Rooms:** `trip:<tripId>` (joined via `join_trip`) and `agency:<agencyId>` (joined via `join_agency`).
- **Handshake authentication is enforced** by `io.use(...)` in `config/socket.js`: it reads `socket.handshake.auth.token` (or `?token=`), verifies it with `JWT_SECRET`, and rejects with `Authentication required` / `Invalid or expired token`. The verified identity is stored on `socket.user`.
- **Authorisation is partial.** Any authenticated socket may `join_trip` any trip id, `driver_location_update` trusts the client-supplied `driverId`, and `update_location` trusts the client-supplied `trip_id`.
- Carriers/admins are auto-joined to `agency:<ownUserId>`; `join_agency` allows admins or the owner only.
- **Server → client events:** `fleet_location_update` (broadcast to everyone, `io.emit`), `location_changed` (room `trip:<id>` only), `gate_pass_updated` (broadcast), `expiry_alert` (broadcast).
- **Client → server events:** `join_trip`, `join_agency`, `driver_location_update` (in-memory fleet snapshot + broadcast), `update_location` (persists truck/trip position + emits `location_changed`).
- An **in-memory object** in `config/socket.js` holds the latest position per driver. It is lost on restart and is **not shared across instances**, so the feature breaks if the API is horizontally scaled.

---

## 4. Full folder tree and purpose of each part

Generated from disk, excluding `node_modules/`, `dist/`, `.expo/`, `.git/`, and `__pycache__/` (which are not authored source). "Purpose" describes what the folder/file actually does in this codebase.

```
Smart-Logistics-Platform/
├── README.md                     Setup + architecture narrative, role list, deployment notes.
├── BLUEPRINT.md                  Stub: 26 bytes, only the heading "# LogiX Project Blueprint".
├── .env.example                  Root-level example for Supabase/Postgres, backend, engine, JWT.
│                                 (Contains mojibake box-drawing characters from a bad save, cosmetic only.)
│
├── backend-node/                 Express REST + Socket.IO API.
│   ├── server.js                 Boot: dotenv, Express app, CORS, JSON body, health route,
│   │                             route mounts, HTTP server + Socket.IO, cron start, listen.
│   ├── package.json              Dependencies + scripts (start/dev).
│   ├── package-lock.json         Resolved versions (see §2.1).
│   ├── Dockerfile                node:20-alpine, npm ci --omit=dev, node server.js.
│   ├── .env.example              PORT, DATABASE_URL, JWT_SECRET, PYTHON_ENGINE_URL.
│   ├── .env                      REAL local secrets (present in HEAD/origin; staged for deletion
│                             locally but still on disk and ignored; see §15.1).
│   ├── .gitignore                node_modules, .env (added after .env was already committed).
│   ├── config/
│   │   ├── db.js                 `pg.Pool` from DATABASE_URL; exports pool + query helper.
│   │   └── socket.js             Socket.IO server setup, rooms, GPS handlers, in-memory fleet map.
│   ├── middleware/
│   │   ├── auth.js               JWT Bearer verification → req.user.
│   │   ├── rbac.js               `authorize(...roles)` role gate.
│   │   └── errorHandler.js       Terminal error middleware → JSON `{ error }`.
│   ├── controllers/              One module per domain (12 files):
│   │   ├── authController.js            register/login/me/forgot-password/reset-password.
│   │   ├── cargoController.js           create/list pending/list mine/update status/assign.
│   │   ├── tripController.js            create/list/get/optimize/status/pool/unpool.
│   │   ├── truckController.js           carrier truck CRUD.
│   │   ├── userController.js            user listing, driver creation/listing by carrier.
│   │   ├── portController.js            gate-pass issue/list/get/scan/status transitions.
│   │   ├── trackingController.js        live fleet snapshot + trip history.
│   │   ├── lorryController.js           lorry records + status + expiry fields.
│   │   ├── driverController.js          driver records + status + licence fields.
│   │   ├── tripAssignmentController.js  assign lorry+driver to trip, unassign, list.
│   │   ├── expiryAlertController.js     expiring-document scans, stats, daily cron + (stub) SMS.
│   │   └── analyticsController.js       gate-pass/fleet/trip aggregates for charts.
│   ├── routes/                   One router per domain (11 files), mounted in server.js:
│   │   ├── auth.js, cargo.js, trip.js, truck.js, user.js,
│   │   ├── portRoutes.js         (gate passes **and** /analytics/summary),
│   │   ├── tracking.js, lorry.js, driver.js, tripAssignment.js, expiryAlert.js.
│   ├── services/
│   │   └── socketService.js      In-memory live-fleet cache + fire-and-forget position persistence.
│   ├── migrations/               Ordered SQL (apply with psql):
│   │   ├── 001_schema.sql                    users, trucks, cargo_orders, trips, trip_cargo_mapping,
│   │   │                                     enums, indexes, RLS, v_active_trips.
│   │   ├── 002_add_password_hash.sql         users.password_hash for custom auth.
│   │   └── 003_port_operations_extended.sql  lorries, drivers, trip_assignments, expiry_alerts,
│   │                                         views v_active_trip_assignments, v_expiring_documents.
│   ├── db/
│   │   └── port_module.sql       gate_passes table, pass enums, indexes, RLS. (Name is a module,
│   │                             not a migration number; README applies it *between* 002 and 003.)
│   └── node_modules/             Committed to git (~1,462 tracked files).
│
├── engine-python/                FastAPI route optimizer.
│   ├── main.py                   FastAPI app, CORS allow-all, includes /api router, /health.
│   ├── requirements.txt          Unpinned floors (see §2.4).
│   ├── render.yaml               Render blueprint: build/start commands, env vars, health check.
│   ├── Dockerfile                python:3.11-slim, pip install, uvicorn.
│   ├── .env.example              PORT, HOST.
│   ├── .gitignore                __pycache__, .venv, .env.
│   └── app/
│       ├── __init__.py           Empty package marker.
│       ├── api/
│       │   ├── __init__.py       Empty package marker.
│       │   └── routes.py         POST /optimize-route: Pydantic in/out, calls optimizer.
│       ├── core/
│       │   ├── __init__.py       Empty package marker.
│       │   └── config.py         dotenv + PORT/HOST/OSRM settings object.
│       └── services/
│           ├── __init__.py       Empty package marker.
│           └── optimizer.py      OSRM table/route calls, haversine fallback, nearest-neighbour VRP.
│
├── frontend-web/                 React SPA dashboard.
│   ├── index.html                Vite entry, title, root div.
│   ├── package.json              Deps + scripts (dev/build/preview/lint).
│   ├── package-lock.json         Resolved versions (see §2.2).
│   ├── vite.config.js            React + Tailwind v4 plugins only.
│   ├── vercel.json               SPA rewrite: all paths → /index.html.
│   ├── .oxlintrc.json            Oxlint rule config.
│   ├── .env.example              VITE_API_URL, VITE_SOCKET_URL.
│   ├── .gitignore                node_modules, dist, .env.
│   ├── README.md                 Template-ish Vite notes.
│   ├── public/
│   │   ├── favicon.svg           Site icon.
│   │   └── icons.svg             Sprite of icons (purpose partly UNVERIFIED).
│   └── src/
│       ├── main.jsx              React root, ErrorBoundary + AuthProvider + App.
│       ├── App.jsx               Hand-rolled hash router + role-based dashboard selection.
│       ├── index.css             Tailwind v4 import, base styles, scrollbar, Leaflet overrides.
│       ├── context/
│       │   └── AuthContext.jsx   login/logout, token+user persistence in localStorage, `useAuth`.
│       ├── hooks/
│       │   └── useAnalytics.js   Fetches /port/analytics/summary, exposes refetch.
│       ├── services/
│       │   ├── api.js            Axios instance, baseURL, Bearer interceptor, 401 handling.
│       │   └── websocket.js      Lazily-created socket.io-client singleton.
│       ├── components/
│       │   ├── Sidebar.jsx       Role-aware navigation (hash links), mobile drawer.
│       │   ├── ErrorBoundary.jsx Class component catching render errors.
│       │   ├── OptimizationMap.jsx Leaflet polyline + numbered stop markers.
│       │   ├── ui/
│       │   │   ├── Button.jsx    Variant/size button.
│       │   │   └── Card.jsx      Surface container.
│       │   └── charts/
│       │       ├── FleetStatusBarChart.jsx  Recharts bar: fleet by status.
│       │       ├── PassStatusDonut.jsx      Recharts donut: gate passes by status.
│       │       └── PassTypeBarChart.jsx     Recharts bar: gate passes by type.
│       └── pages/                16 route-level screens (roles in §6):
│           ├── LoginPage.jsx            Email/password sign-in.
│           ├── ForgotPasswordPage.jsx   Two-step reset (request token, then set password).
│           ├── AdminDashboard.jsx       Admin overview + company creation + KPI cards.
│           ├── CompanyDashboard.jsx     Carrier overview, create driver/truck, analytics.
│           ├── CustomerDashboard.jsx    Shipper overview: own pending orders.
│           ├── DriverDashboard.jsx      Web driver view of assigned trips.
│           ├── Dashboard.jsx            Generic placeholder dashboard (hard-coded numbers).
│           ├── CargoOrdersPage.jsx      All pending orders + "create order" modal.
│           ├── TripAssignment.jsx       Assign lorry + driver to trips.
│           ├── Lorries.jsx              Lorry CRUD + expiry dates.
│           ├── Drivers.jsx              Driver CRUD + licence expiry.
│           ├── ExpiryAlerts.jsx         Expiring documents + alert list + stats.
│           ├── GatePassManagement.jsx   Issue passes, show QR, advance status live.
│           ├── GateScanner.jsx          Camera QR scanner for gate in/out.
│           ├── LiveTracking.jsx         Trip picker + live position on a map.
│           └── LiveFleetMap.jsx         All active vehicles on one Leaflet map.
│
└── driver-app/                   Expo React Native app (nested git repo / gitlink).
    ├── App.js                    Screen switcher + in-memory auth state.
    ├── index.js                  registerRootComponent.
    ├── app.json                  Expo config (name, slug, permissions, plugins).
    ├── package.json              Expo deps + start/android/ios/web scripts.
    ├── package-lock.json         Resolved versions (see §2.3).
    ├── .gitignore                node_modules, .expo, build outputs.
    ├── AGENTS.md / CLAUDE.md        Author/AI notes: "Expo HAS CHANGED — read the exact
│                                v57 docs at docs.expo.dev/versions/v57.0.0 before
│                                writing any code"; CLAUDE.md only contains "@AGENTS.md".
    ├── assets/                   App icon / splash / favicon images.
    ├── .expo/                    Local Expo cache (not source).
    ├── node_modules/             Local install (not tracked by the parent repo).
    └── src/
        ├── screens/
        │   ├── LoginScreen.js         Driver login against /auth/login.
        │   ├── DriverDashboardScreen.js Assigned trips list.
        │   ├── ActiveTripScreen.jsx   Trip detail + GPS streaming every 5 s.
        │   ├── GatePassScreen.jsx     QR code for the driver's gate pass.
        │   └── GateScannerScreen.jsx  expo-camera QR scanner → /port/gate-passes/scan.
        ├── services/
        │   ├── api.js                 Axios instance with EXPO_PUBLIC_API_URL + token header.
        │   ├── socket.js              socket.io-client factory (connected by App.js; used by GPS/scanner screens).
        │   └── trackingService.js     Alternative GPS streaming (unused; emits `update_location`).
        └── utils/
            └── location.js            Permission helpers + `location:update` emitter (unused).
```

---

## 5. Features by role — status matrix

The platform is **not role-symmetric**: the API is considerably richer than the UI. A feature can be **DONE** at the API level and **NOT STARTED** in the UI; that is called out explicitly below.

### 5.1 Shared / cross-cutting features

| # | Feature | Status | Evidence / limitation |
|---|---|---|---|
| S1 | Email + password login | **DONE** | `frontend-web/src/pages/LoginPage.jsx`, `driver-app/src/screens/LoginScreen.js`, `POST /api/auth/login` (`backend-node/controllers/authController.js`). |
| S2 | JWT session (7-day) | **DONE** | `signToken` with `expiresIn: '7d'`; `middleware/auth.js` verifies. |
| S3 | Self-registration | **PARTIAL** | `POST /api/auth/register` exists; no registration screen in any client, so only API clients can register. |
| S4 | Forgot / reset password | **PARTIAL** | `ForgotPasswordPage.jsx` + `/auth/forgot-password` + `/auth/reset-password`. Reset token is returned in the JSON response and logged to console; tokens live in a process-local `Map`. |
| S5 | Role-based access control | **PARTIAL** | `middleware/rbac.js` guards most routes, but several data endpoints are under-scoped (see §9.3). |
| S6 | Live GPS tracking | **PARTIAL** | Driver app emits `driver_location_update` every 5 s; API caches in memory and broadcasts; fleet map consumes it. Requires the phone app to be open on the trip screen. |
| S7 | Route optimization | **PARTIAL** | Full backend + Python service; **no UI calls `/api/trips/optimize`**, so optimization cannot be triggered from any shipped client. |
| S8 | Gate-pass QR lifecycle | **PARTIAL** | Backend lifecycle is complete; web scanner crashes (§14.1); mobile scanner works in principle. |
| S9 | Expiry alerting | **PARTIAL** | Daily cron + list/stats endpoints + UI; SMS is a `TODO` placeholder (`expiryAlertController.js`). |
| S10 | Analytics dashboards | **DONE** | `/port/analytics/summary`, `useAnalytics`, three Recharts components. |
| S11 | Push / email / SMS notifications | **NOT STARTED** | No notification service, no email client, no push tokens. |
| S12 | File / document upload | **NOT STARTED** | `users.avatar_url` exists but nothing writes it; no multipart handling, no storage bucket. |
| S13 | Pagination, server-side search, sorting | **NOT STARTED** | Lists are returned in full; filtering is client-side. |
| S14 | Audit log / activity feed | **NOT STARTED** | No audit table; dashboards show static text ("No recent activity"). |
| S15 | Automated tests, CI, lint in CI | **NOT STARTED** | No test files, no `.github/workflows`, no test runner. |
| S16 | Internationalisation / dark mode | **NOT STARTED** | Hard-coded English strings and a light Tailwind palette. |

### 5.2 Admin (`role = 'admin'`)

| # | Feature | Status | Evidence / limitation |
|---|---|---|---|
| A1 | Login and land on admin dashboard | **DONE** | `App.jsx` selects `AdminDashboard` for `role === 'admin'`. |
| A2 | Create carrier/company accounts | **DONE** | `AdminDashboard.jsx` L77 posts `/auth/register` with `role: 'carrier'`; the route gates privileged registration behind admin auth (`routes/auth.js`). |
| A3 | List companies | **DONE** | `GET /api/users/companies`; rendered in `AdminDashboard.jsx`. |
| A4 | Platform KPI + charts | **DONE** | `useAnalytics()` → `/port/analytics/summary`; `FleetStatusBarChart`, `PassStatusDonut`, `PassTypeBarChart`. |
| A5 | View pending cargo orders | **PARTIAL** | `CargoOrdersPage` lists `/cargo/pending` for every role, but admins cannot create orders (`/cargo` requires `shipper`/`admin`, yet no admin UI form). Stat tiles compute only statuses present in the pending list. |
| A6 | View / manage all trips | **PARTIAL** | `GET /api/trips` returns everything to admins; `TripAssignment.jsx` is the only trip list, and it is oriented at dispatch, not fleet history. |
| A7 | Gate pass oversight | **DONE** | `GatePassManagement.jsx` (admin allowed by `GET/POST/PATCH /port/gate-passes*`). |
| A8 | Gate scanning from the web | **BROKEN** | `GateScanner.jsx` throws a TDZ `ReferenceError` before first paint (§14.1). |
| A9 | Lorry master data (CRUD, expiry dates) | **DONE** | `Lorries.jsx` ↔ `/api/lorries*`. |
| A10 | Driver master data (CRUD, licence expiry) | **DONE** | `Drivers.jsx` ↔ `/api/drivers*`. |
| A11 | Assign lorry + driver to a trip | **BROKEN** | `TripAssignment.jsx` ↔ `/api/trip-assignments*`, but creation writes `lorries.id`/`drivers.id` into `trips.truck_id`/`trips.driver_id` (FKs to `trucks`/`users`) and returns 500 after a partial write (§8.5). |
| A12 | Expiry alert review | **DONE** (read-only) | `ExpiryAlerts.jsx` ↔ `/api/expiry-alerts`, `/expiring`, `/stats`. |
| A13 | Trigger route optimization | **PARTIAL** | `POST /api/trips/optimize` exists; no UI. |
| A14 | User administration (edit, disable, change role, delete) | **NOT STARTED** | `userController.js` exposes only `listCompanies` and `listMyDrivers`; no user detail/update endpoints. |
| A15 | Manual gate pass creation on behalf of a carrier | **PARTIAL** | `GatePassManagement.jsx` form; admin may pass `carrier_id`, but the truck dropdown comes from `/trucks`, which is empty for admins. |

### 5.3 Shipper (`role = 'shipper'`)

| # | Feature | Status | Evidence / limitation |
|---|---|---|---|
| H1 | Register a shipper account | **PARTIAL** | Public `/auth/register` defaults `role` to `driver`; a shipper account requires an explicit `role: 'shipper'` in the body. No UI does this. |
| H2 | Create a cargo order | **DONE** | `CustomerDashboard.jsx` L37 → `POST /api/cargo`; form captures pick/drop lat/lng, addresses, weight, volume. |
| H3 | See *my* orders | **BROKEN (scoping)** | `CustomerDashboard.jsx` L21 calls `/cargo/pending`, which returns **every** shipper's pending orders (`cargoController.getPendingOrders` has no `shipper_id` filter). There is no `GET /cargo/mine`. |
| H4 | Order history (assigned / in-transit / delivered) | **NOT STARTED** | The only list endpoint filters `status = 'pending'`; delivered orders become invisible to their owner. |
| H5 | Track my shipment | **BROKEN (scoping)** | `LiveTracking.jsx` loads `GET /trips`; `tripController.listTrips` returns **all** trips for any role that is not `driver`/`carrier`, so a shipper sees the whole fleet. |
| H6 | Cancel / edit an order | **NOT STARTED** | `PUT /cargo/:id/status` is `carrier`/`admin` only; the shipper has no cancel endpoint. |
| H7 | Invoices, pricing, payments | **NOT STARTED** | No price field on `cargo_orders`, no payment integration. |
| H8 | Delivery proof (signature/photo) | **NOT STARTED** | No endpoint or storage. |

### 5.4 Carrier (`role = 'carrier'` — transport company / agency)

| # | Feature | Status | Evidence / limitation |
|---|---|---|---|
| C1 | Carrier dashboard with KPIs and charts | **DONE** | `CompanyDashboard.jsx` + `useAnalytics`. |
| C2 | Create driver **login account** | **DONE** | `CompanyDashboard.jsx` L96 → `POST /auth/register` (role `driver`). |
| C3 | Maintain driver **master record** (licence, expiry, status) | **DONE but disconnected** | `Drivers.jsx` writes the `drivers` table via `/api/drivers`; the dashboard's create-driver form writes the `users` table via `/auth/register`. The two records are not linked, so drivers created from the dashboard never appear in `Drivers.jsx` and vice-versa. |
| C4 | Create truck | **DONE** | `POST /api/trucks` from `CompanyDashboard.jsx` L124. |
| C5 | List owned trucks | **DONE** | `GET /api/trucks` (`listMyTrucks` filters by `carrier_id`). |
| C6 | Maintain lorries (the port/fleet entity) | **DONE** | `Lorries.jsx` ↔ `/api/lorries`. |
| C7 | Create a trip + optimized multi-stop route | **PARTIAL** | Backend `POST /api/trips/optimize` + Python engine are complete; **no client calls it**. |
| C8 | Pool several orders onto one trip | **PARTIAL** | Achieved implicitly by passing several `cargo_order_ids` to `/trips/optimize`; no pooling UI, no capacity validation. |
| C9 | Assign lorry + driver to a trip | **BROKEN** | `TripAssignment.jsx` works at the UI level, but `POST /api/trip-assignments` overwrites `trips.truck_id/driver_id` with lorry/driver record IDs, violating the `trucks`/`users` FKs; the request returns 500 after inserting the assignment and marking the lorry `in_transit`. |
| C10 | Start / complete an assignment | **PARTIAL** | `PATCH /api/trip-assignments/:id` works on existing rows, but the create path is broken; `completed` releases the lorry and truck, `cancelled` releases nothing. |
| C11 | Issue a gate pass + display QR | **DONE** | `GatePassManagement.jsx`; QR rendered by `qrcode.react`. |
| C12 | Advance a gate pass status manually | **DONE** | `PATCH /port/gate-passes/:id/status`, guarded by a transition map. |
| C13 | Scan a gate pass at the gate | **BROKEN (web)** / **DONE (mobile)** | Web `GateScanner.jsx` crashes; `driver-app/src/screens/GateScannerScreen.jsx` calls the same endpoint correctly. |
| C14 | Live fleet map | **DONE** | `LiveFleetMap.jsx` ↔ `/tracking/live-fleet` + `fleet_location_update`. |
| C15 | Expiry alert review | **DONE** (read-only) | `ExpiryAlerts.jsx`. |
| C16 | Fleet utilisation / per-truck analytics | **NOT STARTED** | `/analytics/summary` aggregates gate passes, fleet status, trips — not per-truck revenue or utilisation. |
| C17 | Maintenance scheduling | **NOT STARTED** | `lorries.status` has `maintenance` but nothing schedules it. |

### 5.5 Driver (`role = 'driver'`) — web client

| # | Feature | Status | Evidence / limitation |
|---|---|---|---|
| W1 | Login | **DONE** | `LoginPage.jsx`. |
| W2 | See assigned trips | **DONE** | `DriverDashboard.jsx` → `GET /trips` filtered by `driver_id`. |
| W3 | Open trip detail / navigation | **NOT STARTED** | The web dashboard lists trips only. |
| W4 | Start / finish a trip | **NOT STARTED** | No trip-status endpoint is mounted (`tripController` exports only `generateOptimizedTrip` and `listTrips`). |
| W5 | View my gate passes | **BROKEN** | `GET /port/gate-passes` is `carrier`/`admin` only, so a driver gets 403; the driver-specific `GET /port/gate-passes/driver/:id` exists but no web page calls it. |
| W6 | Stream GPS from the browser | **NOT STARTED** | Only the mobile app emits locations. |

### 5.6 Driver — mobile app (`driver-app/`)

| # | Feature | Status | Evidence / limitation |
|---|---|---|---|
| M1 | Login | **DONE** | `LoginScreen.js` → `/auth/login`; `App.js` stores token in memory + `globalThis.__authToken`. |
| M2 | Session persistence | **NOT STARTED** | No `AsyncStorage`/`SecureStore`; killing the app logs the driver out. |
| M3 | Assigned-trip list | **DONE** | `DriverDashboardScreen.js` → `/trips`. |
| M4 | Active-trip detail | **DONE** | `ActiveTripScreen.jsx`; finds its trip in `/trips`. |
| M5 | GPS streaming to the API | **DONE** | `expo-location` watch, `driver_location_update` every 5 s with `{driverId, tripId, latitude, longitude, speed, heading}`. |
| M6 | Background / killed-app tracking | **NOT STARTED** | Foreground watch only; no `TaskManager`, no background permission rationale. |
| M7 | Show gate-pass QR | **DONE** | `GatePassScreen.jsx` → `GET /port/gate-passes/driver/:id`; `react-native-qrcode-svg`. |
| M8 | Scan QR at gate | **DONE** | `GateScannerScreen.jsx` → `POST /port/gate-passes/scan`; uses `expo-camera` permission hooks. |
| M9 | Logout | **DONE** (in-memory) | `App.js` clears token and disconnects the socket. |
| M10 | In-app navigation / deep links | **PARTIAL** | Screen switching is a `useState` string in `App.js`; no back-stack, no deep links. |
| M11 | Push notifications | **NOT STARTED** | `expo-notifications` is not a dependency. |
| M12 | Offline queue for locations | **NOT STARTED** | Failed emits are dropped. |

---

## 6. Pages, components, routes and state

### 6.1 Routing model (web)

There is **no React Router**. `frontend-web/src/App.jsx` implements a 70-line hash router:

- `useHash()` subscribes to `hashchange` and defaults to `#dashboard`.
- If `user` is `null` (no `user` key in `localStorage`), only two screens exist: `LoginPage` and, for `#forgot-password`, `ForgotPasswordPage`. **Any other hash also shows the login page.**
- When a user exists, the hash is matched against a fixed list; anything unmatched falls through to the role dashboard.
- `withLayout(page)` wraps every authenticated page in a fixed-height flex layout with `Sidebar` + scrollable `<main>`.
- Each page is individually wrapped in `ErrorBoundary`, so a render crash is contained to the content pane (the sidebar survives).

### 6.2 Route table

| Hash | Component | Guard in UI | Backend roles that actually succeed | Notes |
|---|---|---|---|---|
| `#forgot-password` | `ForgotPasswordPage` | only when logged **out** | public | Returns the reset token to the browser (dev mode). |
| `#dashboard` (default) | `AdminDashboard` / `CompanyDashboard` / `CustomerDashboard` / `DriverDashboard` by `user.role` | login required | role-specific | **No per-route role guards** — only the dashboard is role-selected. |
| `#orders` | `CargoOrdersPage` | login required | any authenticated (GET) | Read-only list of all pending orders for every role. |
| `#tracking` | `LiveTracking` | login required | any authenticated (GET `/trips`) | Shows every trip to shippers (scoping defect). |
| `#fleet-map` | `LiveFleetMap` | login required | `admin`, `carrier` | Driver/shipper reach it by URL → 403. |
| `#gate-passes` | `GatePassManagement` | login required | `carrier`, `admin` | Driver/shipper reach it by URL → 403. |
| `#gate-scanner` | `GateScanner` | login required | `driver`, `carrier`, `admin` | **Crashes on render** for everyone (§14.1). |
| `#lorries` | `Lorries` | login required | `carrier`, `admin` | |
| `#drivers` | `Drivers` | login required | `carrier`, `admin` | |
| `#trip-assignments` | `TripAssignment` | login required | `admin`, `carrier` (write), `driver` (read) | |
| `#expiry-alerts` | `ExpiryAlerts` | login required | `carrier`, `admin` | |
| `#add-company`, `#add-driver`, `#add-vehicle` | role dashboard | login required | n/a | Intended Quick Actions, but they render the dashboard **without opening/focusing the create form**. They are effectively dead links. |
| anything else | role dashboard | login required | n/a | Silent fallback, no 404. |

Consequences worth knowing:

- Any logged-in role can navigate to any hash by typing it; the UI does not hide routes, and the API is the only real gate.
- Deep links are shareable but always re-enter at `#dashboard` after login because `LoginPage` never restores the previous hash.
- `frontend-web/src/pages/Dashboard.jsx` is **imported nowhere** and shows hard-coded numbers; it is dead code.

### 6.3 Page inventory (16 files in `frontend-web/src/pages/`)

| Page | Purpose | Data sources | Local state highlights |
|---|---|---|---|
| `LoginPage.jsx` | Email/password login, show/hide password, role hint text. | `POST /auth/login` via `useAuth().login`. | `email`, `password`, `showPw`, `error`, `busy`. |
| `ForgotPasswordPage.jsx` | Two-phase reset: request token, then set a new password. | `POST /auth/forgot-password`, `POST /auth/reset-password`. | `step` (`email`/`reset`/`done`), `email`, `token`, `newPassword`, `confirmPw`. |
| `AdminDashboard.jsx` | Company list + create-company form + KPI cards + charts + quick links. | `GET /users/companies`, `POST /auth/register`, `useAnalytics()`. | company form fields, `showPw`, `busy`, error strings. |
| `CompanyDashboard.jsx` | Carrier overview: create driver login, create truck, KPI cards, charts, quick links. | `GET /trucks`, `GET /users/drivers`, `POST /auth/register`, `POST /trucks`, `useAnalytics()`. | ~20 form fields for driver/truck, `refetchAnalytics`. |
| `CustomerDashboard.jsx` | Shipper overview + create-cargo-order form + "pending orders" list. | `GET /cargo/pending`, `POST /cargo`. | order form fields, `orders`. **Contains a `useState(() => { fetchOrders(); }, [])` call** (side effect in a state initialiser) instead of `useEffect`. |
| `DriverDashboard.jsx` | Web driver's trip list. | `GET /trips`. | `trips`. |
| `Dashboard.jsx` | Orphaned static dashboard (128 trips, 24 trucks, 47 pending, 19 in transit). | none | none. **Not imported.** |
| `CargoOrdersPage.jsx` | Searchable list of pending orders, abortable fetch, stat tiles. | `GET /cargo/pending`. | `orders`, `filter`, `error`, `abortControllerRef`. |
| `TripAssignment.jsx` | Create/advance/delete lorry+driver assignments; lists trips. | `GET /trip-assignments`, `/available/lorries`, `/available/drivers`, `/trips`; `POST`, `PATCH`, `DELETE`. | form state, `currentAssignment`, `busy`, modal flags. |
| `Lorries.jsx` | Lorry CRUD incl. revenue licence + emission expiry dates. | `GET/POST/PATCH/DELETE /lorries`. | form fields, `editing`, `openForm`, `currentLorry`, `loading`, `error`. |
| `Drivers.jsx` | Driver-record CRUD incl. licence expiry and status. | `GET/POST/PATCH/DELETE /drivers`. | same pattern as `Lorries`. |
| `ExpiryAlerts.jsx` | Alerts list, expiring-document table, summary stats. | `GET /expiry-alerts`, `/expiring?days=30`, `/stats`. | three data arrays + loading/error. |
| `GatePassManagement.jsx` | Issue pass, list active passes, render QR, advance status, live updates. | `GET/POST /port/gate-passes`, `PATCH /port/gate-passes/:id/status`, `GET /users/drivers`, `GET /trucks`; socket `gate_pass_updated`. | form fields, `passes`, `showQr`, `busy`. |
| `GateScanner.jsx` | Camera QR scan → gate transition. | `POST /port/gate-passes/scan`; `html5-qrcode`. | **BROKEN** — `useEffect` dependency array references `startScanner`/`stopScanner` before their `const` declarations (temporal dead zone). |
| `LiveTracking.jsx` | Trip selector + Leaflet map + direct socket subscription. | `GET /trips`; own `io()` connection; event `location_changed`. | `trips`, `selectedTrip`, `truckLocation`. Passes `optimizedStops={[]}` so no stops are ever drawn. |
| `LiveFleetMap.jsx` | All active vehicles on one Leaflet map, Sri Lanka centred. | `GET /tracking/live-fleet`; socket `fleet_location_update`. | `fleet`, `loading`, `error`, abort controller. |

### 6.4 Component inventory

| Component | Role | Props / behaviour |
|---|---|---|
| `components/Sidebar.jsx` | Primary navigation. | Role-aware item lists; a "Port Operations" block rendered only for `admin`/`carrier`; Quick Actions for `admin` (Add Company) and `carrier` (Add Driver, Add Vehicle); collapse toggle; logout. **No active-link highlighting**; Quick Action hashes do not open forms. |
| `components/ErrorBoundary.jsx` | Class component with `getDerivedStateFromError`. | Renders a fallback panel with the error message and a reload button. |
| `components/OptimizationMap.jsx` | Leaflet map for a route. | Props `truckLocation`, `optimizedStops`, `routeGeometry`. Draws a polyline, divIcon numbered markers, `BoundsFitter` that fits all points. |
| `components/ui/Button.jsx` | Shared button. | Variant/size → Tailwind classes; forwards props. |
| `components/ui/Card.jsx` | Surface container. | Title/action slot wrapper. |
| `components/charts/FleetStatusBarChart.jsx` | Fleet-by-status bar chart. | Recharts `BarChart`; takes analytics `fleetStatus`. |
| `components/charts/PassStatusDonut.jsx` | Gate passes by status donut. | Recharts `PieChart`. |
| `components/charts/PassTypeBarChart.jsx` | Gate passes by type bar chart. | Recharts `BarChart`. |

### 6.5 State management

| Concern | Mechanism | Where |
|---|---|---|
| Auth session | React Context; token + user mirrored into `localStorage` under the keys `token` and `user`. | `context/AuthContext.jsx` |
| Server data | Plain `useState` + `useEffect`/`useCallback` per page; no React Query/SWR, no global cache. | all pages |
| Request cancellation | `AbortController` in list pages that were hardened (`CargoOrdersPage`, `LiveFleetMap`, `GatePassManagement`). | pages |
| Realtime | Module-level singleton socket in `services/websocket.js`; pages attach/detach listeners in `useEffect`. | `LiveFleetMap`, `GatePassManagement`; `LiveTracking` creates its own unmanaged connection. |
| Route state | URL hash only. | `App.jsx` |
| Form state | Local `useState` per field (no form library, no schema validation). | all forms |
| Server error display | Local `error` string, rendered as an inline alert. | all pages |

**Auth restore:** on boot `AuthContext` reads only `user` from `localStorage`; it never calls `/auth/me` and never checks token expiry. A stale/expired token therefore keeps the user "logged in" until the first API call returns 401 — which `api.js` logs but does **not** auto-logout.

### 6.6 Mobile app screens (`driver-app/`)

| Screen | File | Behaviour |
|---|---|---|
| Login | `src/screens/LoginScreen.js` | Posts `/auth/login`; `App.js` then stores `globalThis.__authToken`, calls `connectSocket(jwt)`, and switches screen. |
| Dashboard | `src/screens/DriverDashboardScreen.js` | Loads `/trips`, renders cards, exposes callbacks to open active trip / gate passes / scanner. |
| Active trip | `src/screens/ActiveTripScreen.jsx` | Finds the trip in `/trips`, requests foreground location permission, watches position, emits `driver_location_update` every 5 s, shows live coordinates. |
| Gate pass | `src/screens/GatePassScreen.jsx` | `GET /port/gate-passes/driver/:id`, renders `QRCode` from `react-native-qrcode-svg`; refresh control. |
| Gate scanner | `src/screens/GateScannerScreen.jsx` | `expo-camera` permission hook, torch toggle, scans QR → `POST /port/gate-passes/scan`, shows returned next status. |

Navigation is a single `screen` string in `App.js` (`dashboard`, `active-trip`, `gate-passes`, `gate-scanner`); every child receives an `onBack` callback. There is no route stack, so Android hardware-back is **UNVERIFIED**.

### 6.7 Styling and design conventions (web)

- **Tailwind v4** via `@tailwindcss/vite`; `src/index.css` begins with `@import "tailwindcss";` and contains custom base rules, a slim scrollbar, and Leaflet container/z-index overrides.
- Palette: slate neutrals, white cards, `rounded-xl`, `border-slate-200`, `shadow-sm`; status colours are fixed maps (`blue` issued, `amber` gate-in/maintenance, `violet` gate-out, `emerald` completed/active, `red` error).
- Repeated class string for inputs is copy-pasted per page as `inputCls` rather than a shared component.
- Icons come only from `lucide-react`; no icon fonts.
- No dark mode, no design tokens file, no component library.

---

## 7. API reference

Base URL: `http://<host>:4000/api` (Express). All bodies are JSON. All protected routes require `Authorization: Bearer <JWT>`. Error shape is inconsistent by design: `auth`, `trips`, `lorries`, `drivers`, `trip-assignments`, `users`, `expiry-alerts`, `tracking` and `analytics` return `{ error }`; `cargo`, `trucks`, `port` and the tracking error path return `{ success: false, message }`.

Legend: **Public** = no token; **Any** = any authenticated role; role names in parentheses.

### 7.1 Health

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/api/health` | Public | `{ status: "ok", uptime: <seconds> }` |

### 7.2 Auth — `/api/auth` (`routes/auth.js`)

| Method | Path | Auth | Request body | Success response |
|---|---|---|---|---|
| POST | `/register` | Public for `shipper`/`driver`; **admin token required** for `role: "carrier"` or `"admin"` | `{ name, email, password, role?, phone? }` (role defaults to `driver`) | `201 { user: { id, name, email, role, phone, created_at }, token }` |
| POST | `/login` | Public | `{ email, password }` | `200 { user: { id, name, email, role, phone, created_at }, token }` |
| GET | `/me` | Any | — | `200 { user: { id, name, email, role, phone, avatar_url, created_at } }` |
| POST | `/forgot-password` | Public | `{ email }` | `200 { message, resetToken }` — **token leakage, see §15**; `404` if the email is unknown |
| POST | `/reset-password` | Public (token in body) | `{ token, newPassword }` | `200 { message }`; `401` for expired/reused/wrong-purpose token |

Notes:
- Login is case-sensitive on email; there is no trimming/normalisation.
- Password rules: only "present" is checked. No minimum length, no complexity, no confirmation.
- `getMe` returns a user even if the JWT was signed for a since-deleted account? It 404s in that case.

### 7.3 Cargo — `/api/cargo` (`routes/cargo.js`)

| Method | Path | Auth | Request body | Response |
|---|---|---|---|---|
| POST | `/` | (`shipper`, `admin`) | `{ pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, pickup_address, dropoff_address, weight_kg, volume_cbm? }` | `201 { success: true, cargo: {...} }` with WKT geometry |
| GET | `/pending` | **Any** | — | `200 { success: true, cargo: [...] }` — **all** pending orders, GeoJSON locations, for every role |
| PUT | `/:id/status` | (`carrier`, `admin`) | `{ status }` ∈ `pending｜assigned｜in_transit｜delivered｜cancelled` | `200 { success: true, cargo: {...} }` |

There is **no** `GET /cargo/:id`, no `GET /cargo/mine`, no delete, no pagination, and no ownership check on `PUT /:id/status` (any carrier may move any order).

### 7.4 Trips — `/api/trips` (`routes/trip.js`)

| Method | Path | Auth | Request body | Response |
|---|---|---|---|---|
| POST | `/optimize` | (`carrier`, `admin`) | `{ truck_id, driver_id, cargo_order_ids: [uuid] }` | `201 { trip, optimized_stops, total_distance_m, total_duration_s, route_geometry }` |
| GET | `/` | **Any** | — | `200 { trips: [...] }` filtered: driver → own trips; carrier → trips whose truck belongs to them; **everyone else (incl. shipper) → all trips** |

`POST /optimize` behaviour:
1. Loads the truck and rejects unless `status = 'available'`.
2. Loads the orders and rejects if any is not `pending`.
3. Posts `{ truck_location, truck_capacity_kg, orders }` to `${PYTHON_ENGINE_URL}/api/optimize-route` with a 30 s timeout; engine failures become `502`.
4. Inserts `trips` (status `planned`, optional `route_line` geometry from the engine).
5. Inserts `trip_cargo_mapping` and sets each order to `assigned`.
6. Sets `trucks.status = 'on_trip'`.

There is **no** `GET /trips/:id`, **no** status transition endpoint, and **no** un-pool endpoint, even though pooling is model-level supported.

### 7.5 Trucks — `/api/trucks` (`routes/truck.js`)

| Method | Path | Auth | Request body | Response |
|---|---|---|---|---|
| POST | `/` | (`carrier`) | `{ registration_number, make?, model?, year?, max_weight_kg, max_volume_cbm? }` | `201 { success: true, truck }`; `409` on duplicate registration |
| GET | `/` | **Any** | — | `200 { success: true, trucks }` — implementation filters by `carrier_id = req.user.id`; for an admin this returns **an empty list** |

Only `registration_number` and `max_weight_kg` are required. No update or delete endpoint.

### 7.6 Users — `/api/users` (`routes/user.js`)

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/companies` | (`admin`) | `{ companies: [{ id, name, email, phone, created_at }] }` |
| GET | `/drivers` | (`carrier`, `admin`) | `{ drivers: [...] }` — carrier version only returns drivers **already linked to a trip on that carrier's trucks**; newly created drivers are absent |

### 7.7 Port — `/api/port` (`routes/portRoutes.js`)

| Method | Path | Auth | Request body | Response |
|---|---|---|---|---|
| POST | `/gate-passes` | (`carrier`, `admin`) | `{ container_no, pass_type, driver_id, truck_id, carrier_id? (admin only) }`; `pass_type` ∈ `import｜export｜empty_return` | `201 { success: true, gate_pass }` incl. `qr_code_ref` (32-char hex) |
| GET | `/gate-passes` | (`carrier`, `admin`) | — | `{ success: true, passes }` — carrier sees own; admin sees all; excludes `completed` |
| GET | `/gate-passes/driver/:id` | (`driver`, `carrier`, `admin`) | — | `{ success: true, passes }` for that driver, excluding `completed`; a driver always gets only their own passes regardless of `:id` |
| POST | `/gate-passes/scan` | (`driver`, `carrier`, `admin`) | `{ qr_code_ref }` | `{ success: true, gate_pass, previous_status }`; `404` unknown QR; `409` if already `completed` |
| PATCH | `/gate-passes/:id/status` | (`admin`, `carrier`) | `{ status }` | `{ success: true, gate_pass }`; `409` on illegal transition |
| GET | `/analytics/summary` | (`admin`, `carrier`) | — | See below |

Transition map (`portController.js`): `issued → gate_in → gate_out → completed`; scanning applies the **next** state automatically and broadcasts `gate_pass_updated` with `io.emit`.

`/analytics/summary` response:

```json
{
  "gate_passes": {
    "by_status": { "issued": 0, "gate_in": 0, "gate_out": 0, "completed": 0 },
    "by_type":   { "import": 0, "export": 0, "empty_return": 0 },
    "total": 0
  },
  "active_trips": 0,
  "fleet": { "by_status": { "available": 0, "in_transit": 0, "on_trip": 0, "maintenance": 0 }, "total": 0 },
  "today_completed": 0
}
```

### 7.8 Tracking — `/api/tracking` (`routes/tracking.js`)

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/live-fleet` | (`admin`, `carrier`) | `{ fleet: [{ tripId, tripStatus, driverId, driverName, truckId, registrationNumber, containerNo, latitude, longitude, speed, heading, lastUpdated, source: "live"｜"db"｜"unknown" }] }` |

Query joins `trips` (`planned`/`in_progress`) → `users` (driver) → `trucks`; the freshest in-memory socket position overrides the persisted PostGIS truck location. There is **no** per-trip history endpoint.

### 7.9 Lorries — `/api/lorries` (`routes/lorry.js`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/` | (`admin`, `carrier`) | Requires `registration_number, chassis_number, owner_name, owner_phone, revenue_license_expiry, emission_test_expiry`; optional `trailer_size` ∈ `20ft｜40ft｜40ft HC｜45ft｜Other`, `lorry_model`; registration/chassis are upper-cased; admin may pass `agency_id`. Returns `{ lorry }`. |
| GET | `/` | (`admin`, `carrier`) | `{ lorries }` — carrier scoped by `agency_id` |
| GET | `/stats` | (`admin`, `carrier`) | `{ stats }` counts by status/expiry |
| GET | `/:id` | (`admin`, `carrier`) | `{ lorry }` |
| PATCH | `/:id` | (`admin`, `carrier`) | Partial update; validates `status` ∈ `active｜maintenance｜retired｜in_transit` and `trailer_size` |
| DELETE | `/:id` | (`admin`, `carrier`) | Own-agency only |

### 7.10 Drivers — `/api/drivers` (`routes/driver.js`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/` | (`admin`, `carrier`) | Requires `name, phone, license_expiry`; optional `driving_license_image_url`, `user_id` (link to a login), `agency_id` (admin) |
| GET | `/` | (`admin`, `carrier`) | `{ drivers }` |
| GET | `/stats` | (`admin`, `carrier`) | `{ stats }` |
| GET | `/:id` | (`admin`, `carrier`) | `{ driver }` |
| PATCH | `/:id` | (`admin`, `carrier`) | Validates `status` ∈ `active｜on_leave｜suspended｜inactive` |
| DELETE | `/:id` | (`admin`, `carrier`) | Own-agency only |

Note: route order in `routes/driver.js` declares `GET /stats` before `GET /:id`, so `stats` is not swallowed by the param route. The same is true for lorries.

### 7.11 Trip assignments — `/api/trip-assignments` (`routes/tripAssignment.js`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/` | (`admin`, `carrier`) | `{ trip_id, lorry_id, driver_id, notes? }`; validates lorry/driver ownership and status `active`, and that neither already has a `planned`/`active` assignment. **Does not verify that the trip belongs to the caller's agency.** Side effects: lorry → `in_transit`, the trip's existing truck → `on_trip`, `trips.truck_id/driver_id` overwritten with **lorry/driver record IDs** (see §8.4). |
| GET | `/` | (`admin`, `carrier`, `driver`) | Scoped lists (`{ trip_assignments }`) |
| GET | `/available/lorries` | (`admin`, `carrier`) | `{ lorries }` — `active` lorries with no planned/active assignment |
| GET | `/available/drivers` | (`admin`, `carrier`) | `{ drivers }` — `active` drivers with no planned/active assignment |
| GET | `/:id` | (`admin`, `carrier`, `driver`) | `{ trip_assignment }` |
| PATCH | `/:id` | (`admin`, `carrier`) | `{ status?, start_time?, end_time?, notes? }`; status ∈ `planned｜active｜completed｜cancelled`; `completed` releases the lorry to `active` and the trip's truck to `available`; `cancelled` releases nothing |
| DELETE | `/:id` | (`admin`, `carrier`) | Deletes the row, then sets the lorry back to `active` (the truck is not reset) |

### 7.12 Expiry alerts — `/api/expiry-alerts` (`routes/expiryAlert.js`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/` | (`admin`, `carrier`) | Recent `expiry_alerts` rows (`{ alerts }`), joined to lorry/driver names; carrier scoped |
| GET | `/expiring?days=30` | (`admin`, `carrier`) | Three UNION branches over lorry revenue licence, lorry emission test, driver licence (`{ expiring }`) |
| GET | `/stats` | (`admin`, `carrier`) | `{ stats }`: counts by urgency band |

`days` is interpolated into SQL via `parseInt(days)` (`INTERVAL '${...} days'`), and the carrier clause is string-spliced (`agency_id = '${req.user.id}'`) — see §15.

### 7.13 Optimizer — `engine-python`

| Method | Path | Auth | Request | Response |
|---|---|---|---|---|
| GET | `/health` | Public | — | `{ "status": "healthy" }` (defined in `main.py`) |
| POST | `/api/optimize-route` | **None** (open service; only reachable if exposed) | `{ truck_location: {lat,lng}, truck_capacity_kg, orders: [{ order_id, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, weight_kg }] }` | `200 { status: "ok", optimized_stops: [{ order_id, sequence, type, lat, lng, ... }], total_distance_m, total_duration_s, route_geometry }` or `{ status: "error", detail }` |

### 7.14 Socket.IO contract (`backend-node/config/socket.js`)

| Direction | Event | Payload | Handler behaviour |
|---|---|---|---|
| client → server | `join_trip` | `tripId` | `socket.join('trip:' + tripId)` |
| client → server | `join_agency` | `agencyId` | `socket.join('agency:' + agencyId)` |
| client → server | `driver_location_update` | `{ driverId, tripId, latitude, longitude, speed?, heading? }` | Stores in in-memory map, `io.emit('fleet_location_update', entry)` |
| client → server | `update_location` | `{ trip_id, truck_id, latitude, longitude }` | Updates `trucks.current_location` and (if present) `trips` route start; emits `location_changed` to `trip:<trip_id>` |
| server → client | `fleet_location_update` | one fleet entry | Broadcast to all sockets |
| server → client | `location_changed` | location payload | Room `trip:<id>` |
| server → client | `gate_pass_updated` | `{ passId, status, driverId, containerNo }` | Broadcast to all (scan endpoint only; manual `PATCH` does not broadcast) |
| server → client | `expiry_alert` | alert rows | Broadcast (cron) |

Handshake JWT authentication is enforced (`io.use` in `config/socket.js`), but room/event authorisation is partial: any authenticated socket may join any `trip:*` room, and `driver_location_update` trusts the client's `driverId`. **UNVERIFIED:** whether a reverse proxy preserves the Socket.IO upgrade path in production.

---

## 8. Database

### 8.1 Engine and extensions

- **PostgreSQL** with **PostGIS** and **uuid-ossp** (`backend-node/migrations/001_schema.sql`).
- Geometry columns are `GEOMETRY(Point, 4326)` (and `LineString` for a trip route), i.e. WGS-84 lon/lat.
- UUID primary keys everywhere, generated by `uuid_generate_v4()`.
- `updated_at` is maintained by the shared `set_updated_at()` trigger function.
- Migrations are **plain SQL applied manually** (Supabase SQL editor or `psql`). There is **no migration runner, no version table, and no seed file**.

### 8.2 Migration order (as required by the SQL comments and README)

| Order | File | Creates |
|---|---|---|
| 1 | `backend-node/migrations/001_schema.sql` | `user_role`, `truck_status`, `cargo_status`, `trip_status` enums; `users`, `trucks`, `cargo_orders`, `trips`, `trip_cargo_mapping`; indexes; triggers; RLS; view `v_active_trips`. |
| 2 | `backend-node/migrations/002_add_password_hash.sql` | `users.password_hash TEXT NOT NULL DEFAULT ''`. |
| 3 | `backend-node/db/port_module.sql` | `pass_type`, `pass_status` enums; `gate_passes`; indexes; trigger; RLS. |
| 4 | `backend-node/migrations/003_port_operations_extended.sql` | `lorry_status`, `driver_status`, `trip_assignment_status`, `expiry_alert_type`, `expiry_alert_channel` enums; `users.agency_id`, `users.is_agency_admin`, `users.license_image_url`; `lorries`, `drivers`, `trip_assignments`, `expiry_alerts`; indexes; triggers; RLS; views `v_active_trip_assignments`, `v_expiring_documents`. |

### 8.3 Entity–relationship diagram

```mermaid
erDiagram
  USERS {
    uuid id PK
    text name
    text email UK
    user_role role
    text phone
    text avatar_url
    text password_hash
    uuid agency_id FK "self-ref, added in 003"
    bool is_agency_admin
    text license_image_url
    timestamptz created_at
    timestamptz updated_at
  }

  TRUCKS {
    uuid id PK
    uuid carrier_id FK
    text registration_number UK
    text make
    text model
    int year
    numeric max_weight_kg
    numeric max_volume_cbm
    geometry current_location
    truck_status status
  }

  CARGO_ORDERS {
    uuid id PK
    uuid shipper_id FK
    geometry pickup_location
    geometry dropoff_location
    text pickup_address
    text dropoff_address
    numeric weight_kg
    numeric volume_cbm
    cargo_status status
    timestamptz scheduled_pickup
    text notes
  }

  TRIPS {
    uuid id PK
    uuid truck_id FK
    uuid driver_id FK "references USERS, not DRIVERS"
    timestamptz start_time
    timestamptz end_time
    geometry route_line
    trip_status status
  }

  TRIP_CARGO_MAPPING {
    uuid id PK
    uuid trip_id FK
    uuid cargo_order_id FK
    int delivery_sequence
  }

  GATE_PASSES {
    uuid id PK
    varchar container_no
    pass_type pass_type
    pass_status status
    uuid carrier_id FK
    uuid driver_id FK
    uuid truck_id FK
    varchar qr_code_ref UK
  }

  LORRIES {
    uuid id PK
    uuid agency_id FK
    varchar registration_number UK
    varchar chassis_number UK
    varchar trailer_size
    text owner_name
    text owner_phone
    text lorry_model
    date revenue_license_expiry
    date emission_test_expiry
    lorry_status status
    geometry current_location
  }

  DRIVERS {
    uuid id PK
    uuid agency_id FK
    uuid user_id FK "optional login link"
    text name
    text phone
    text driving_license_image_url
    date license_expiry
    driver_status status
  }

  TRIP_ASSIGNMENTS {
    uuid id PK
    uuid trip_id FK
    uuid lorry_id FK
    uuid driver_id FK "references DRIVERS"
    uuid agency_id FK
    uuid assigned_by FK
    trip_assignment_status status
    timestamptz start_time
    timestamptz end_time
    text notes
  }

  EXPIRY_ALERTS {
    uuid id PK
    uuid agency_id FK
    text entity_type
    uuid entity_id
    expiry_alert_type alert_type
    date expiry_date
    int days_until_expiry
    expiry_alert_channel channel
    text recipient
    text message
    timestamptz sent_at
    bool delivered
    text error_message
  }

  USERS ||--o{ TRUCKS : "carrier owns"
  USERS ||--o{ CARGO_ORDERS : "shipper places"
  USERS ||--o{ TRIPS : "driver drives"
  USERS ||--o{ USERS : "agency_id (agency staff)"
  TRUCKS ||--o{ TRIPS : "assigned truck"
  TRIPS ||--o{ TRIP_CARGO_MAPPING : "carries"
  CARGO_ORDERS ||--o{ TRIP_CARGO_MAPPING : "pooled into"
  USERS ||--o{ GATE_PASSES : "carrier_id"
  USERS ||--o{ GATE_PASSES : "driver_id"
  TRUCKS ||--o{ GATE_PASSES : "truck_id"
  USERS ||--o{ LORRIES : "agency owns"
  USERS ||--o{ DRIVERS : "agency owns"
  USERS |o--o{ DRIVERS : "user_id login link"
  TRIPS ||--o{ TRIP_ASSIGNMENTS : "dispatched as"
  LORRIES ||--o{ TRIP_ASSIGNMENTS : "lorry"
  DRIVERS ||--o{ TRIP_ASSIGNMENTS : "driver"
  USERS ||--o{ EXPIRY_ALERTS : "agency"
```

### 8.4 Column-level notes that matter

| Table | Field | Why it matters |
|---|---|---|
| `users` | `password_hash` | Added in `002`, `NOT NULL DEFAULT ''`. Any user row inserted outside `authController` will have an empty hash and can never log in. |
| `users` | `agency_id`, `is_agency_admin` | Added in `003` to model "driver/staff belongs to an agency". **No controller writes these fields**, so the agency sub-account model is unused. |
| `trips` | `driver_id` | FK to **`users`**. |
| `trip_assignments` | `driver_id` | FK to **`drivers`**. |
| `trip_assignments` | `assigned_by ... NOT NULL ... ON DELETE SET NULL` | Contradictory: deleting the assigning user will violate NOT NULL. |
| `trip_assignments` | constraints | `UNIQUE (lorry_id, status) WHERE status IN ('planned','active')` and the same for `driver_id` are written as **inline table constraints**. PostgreSQL does **not** allow a `WHERE` clause on a table constraint — it must be a separate `CREATE UNIQUE INDEX ... WHERE ...`. As written, migration `003` is expected to fail. **UNVERIFIED** only in the sense that no live database was inspected; the SQL grammar is invalid by definition. |
| `gate_passes` | `container_no VARCHAR(11)` | ISO container numbers are 11 characters, but inland/other references may be longer and are rejected by the API only via DB error. |
| `cargo_orders` | `volume_cbm` | Defaulted to `0` in SQL and in the controller when omitted. |
| `expiry_alerts` | `entity_id` | Polymorphic reference (`entity_type` = `lorry`/`driver`), **no FK**. |

### 8.5 Critical modelling inconsistency: two parallel driver fleets

There are two independent notions of "driver":

1. **`users` with `role = 'driver'`** — the login identity used by `trips.driver_id`, `gate_passes.driver_id`, and the mobile app.
2. **`drivers`** — the HR/compliance record used by `trip_assignments.driver_id`, `/api/drivers`, and the licence-expiry feature.

They are linked only by the optional `drivers.user_id`. Neither `CompanyDashboard` nor `AdminDashboard` sets `user_id` when creating a driver login, and `Drivers.jsx` does not set it either. `tripAssignmentController.create` then writes the **`drivers.id`** value into `trips.driver_id`:

```sql
UPDATE trips SET truck_id = $1, driver_id = $2 WHERE id = $3
```

Because `trips.driver_id` references `users(id)`, a normal assignment will raise a foreign-key violation (`23503`) unless the IDs happen to coincide. The assignment insert itself succeeds first, so the operation is **not atomic** (no transaction is used) and can leave a half-written assignment with the lorry marked `in_transit`. This is the single most important schema-level defect in the project.

### 8.6 Row-Level Security

- Every table has RLS enabled and policies written against **Supabase's `auth.uid()`**.
- The Node app authenticates with its **own JWT** and connects through `pg.Pool` with `DATABASE_URL` (normally the `postgres` superuser). `auth.uid()` is therefore `NULL`, and superuser connections bypass RLS entirely.
- Net effect: **RLS is decorative in this architecture**. All real authorisation happens in Express controllers. If the database were queried directly with the Supabase anon key, the policies would apply — but no code does that.

### 8.7 Views

| View | Purpose | Used by code? |
|---|---|---|
| `v_active_trips` | Active/planned trips with a JSON cargo manifest ordered by delivery sequence. | **No** reference found in Node controllers. |
| `v_active_trip_assignments` | Planned/active assignments joined to lorry, driver, trip. | **No** reference found. |
| `v_expiring_documents` | UNION of lorry revenue licence, emission test, driver licence within 30 days. | **No** reference found; `expiryAlertController` re-implements the UNION inline (and parameterises it unsafely). |

### 8.8 Data lifecycle / retention

- Deletes cascade from `users` → `trucks`, `cargo_orders`, `trips`, `lorries`, `drivers`, `trip_assignments`; gate passes and `trips.driver_id` are `SET NULL`.
- There is no soft-delete, no archive table, and no retention policy.
- `expiry_alerts` grows unbounded; there is no cleanup job.

---

## 9. Authentication and authorisation

### 9.1 Authentication mechanism

| Aspect | Implementation |
|---|---|
| Scheme | Stateless JWT bearer token, `Authorization: Bearer <token>`. |
| Signing | HS256 with `process.env.JWT_SECRET` (`backend-node/controllers/authController.js`). |
| Payload | `{ id, email, role, iat, exp }` — role is copied into the token; changing a user's role in the DB does not invalidate existing tokens. |
| Lifetime | **7 days**; no refresh token, no sliding expiry, no logout/revocation list. |
| Password storage | `bcryptjs`, **12** salt rounds (`SALT_ROUNDS = 12`). |
| Verification | `backend-node/middleware/auth.js`: rejects missing/malformed header (401), verifies signature/expiry (401), then sets `req.user = decoded`. No DB lookup, so a deleted user still passes authentication. |
| Login errors | Same generic message for unknown email and wrong password (good), but `/forgot-password` leaks whether an email exists (404 vs 200). |
| Rate limiting | **None** on login, register, or reset. |

### 9.2 Registration rules (`routes/auth.js` + `authController.js`)

- `role` defaults to `driver`.
- `shipper` and `driver` can self-register with **no token**.
- `carrier` and `admin` require a **valid admin token**; a `gatePrivilegedRegistration` wrapper calls `authenticate` then `authorize('admin')` before the controller runs.
- The controller re-checks privileged roles defensively (`PRIVILEGED_ROLES`), so a bypass of the wrapper would still be rejected.
- Password policy: presence only. No length/complexity/reuse checks; no email verification.
- Email uniqueness is enforced by DB constraint and pre-checked with a `409`.

### 9.3 Authorisation matrix (enforced in Express)

| Resource / action | admin | shipper | carrier | driver | Unauthenticated |
|---|---|---|---|---|---|
| `POST /auth/register` (`shipper`/`driver`) | ✅ | ✅ | ✅ | ✅ | ✅ |
| `POST /auth/register` (`carrier`/`admin`) | ✅ | ❌ | ❌ | ❌ | ❌ |
| `GET /auth/me` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `POST /cargo` | ✅ | ✅ | ❌ | ❌ | ❌ |
| `GET /cargo/pending` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `PUT /cargo/:id/status` | ✅ | ❌ | ✅ | ❌ | ❌ |
| `POST /trips/optimize` | ✅ | ❌ | ✅ | ❌ | ❌ |
| `GET /trips` | ✅ (all) | ✅ (**all**) | ✅ (own) | ✅ (own) | ❌ |
| `POST /trucks` | ❌ | ❌ | ✅ | ❌ | ❌ |
| `GET /trucks` | ✅ (**empty**) | ✅ (**empty**) | ✅ (own) | ✅ (**empty**) | ❌ |
| `GET /users/companies` | ✅ | ❌ | ❌ | ❌ | ❌ |
| `GET /users/drivers` | ✅ | ❌ | ✅ (trip-linked only) | ❌ | ❌ |
| Gate pass issue/list | ✅ | ❌ | ✅ | ❌ | ❌ |
| Gate pass by driver / scan | ✅ | ❌ | ✅ | ✅ | ❌ |
| Gate pass manual status | ✅ | ❌ | ✅ | ❌ | ❌ |
| `GET /tracking/live-fleet` | ✅ | ❌ | ✅ | ❌ | ❌ |
| Lorries / drivers CRUD | ✅ | ❌ | ✅ | ❌ | ❌ |
| Trip assignments read | ✅ | ❌ | ✅ | ✅ | ❌ |
| Trip assignments write | ✅ | ❌ | ✅ | ❌ | ❌ |
| Expiry alerts | ✅ | ❌ | ✅ | ❌ | ❌ |
| Analytics summary | ✅ | ❌ | ✅ | ❌ | ❌ |
| Socket.IO | ✅ | ✅ | ✅ | ✅ | ❌ (JWT handshake required) |

"✅ (empty)" means the route passes RBAC but the SQL is hard-coded to `carrier_id = req.user.id`, so an admin gets no rows (and a driver/shipper gets none either). This is an authorisation **logic** bug, not a privilege escalation.

### 9.4 Authorisation gaps (defects, not just omissions)

1. **Global cargo visibility.** `getPendingOrders` has no `shipper_id`/`carrier_id` filter; any authenticated user sees every pending order with addresses and coordinates.
2. **Global trip visibility for shippers.** `listTrips` falls through to `SELECT ... FROM trips` for roles other than `driver`/`carrier`.
3. **Cross-tenant cargo mutation.** `updateOrderStatus` checks only the status enum, not that the order belongs to the caller's fleet.
4. **Cross-tenant gate-pass scan.** Any `driver`, `carrier`, or `admin` can scan any valid QR and advance it; there is no check that the pass belongs to the caller's agency.
5. **Socket authorisation is too coarse.** The handshake verifies the JWT, but any authenticated user can join any `trip:*` room and emit `driver_location_update` with an arbitrary `driverId`/`tripId`, so positions can be spoofed fleet-wide. Room membership is never checked against the user's role or agency.
6. **Driver cannot read own passes via the list endpoint.** `GET /port/gate-passes` excludes `driver`, while the UI nav hides the page; the driver-specific endpoint exists but is only used by the mobile app.
7. **Admin fleet visibility is empty.** `GET /api/trucks` filters by `carrier_id = caller`, so an admin cannot list carrier trucks; this also leaves the admin's gate-pass truck dropdown empty even though the admin is allowed to issue passes.
8. **Assignment does not check trip ownership.** A carrier can attach its own lorry/driver to any trip ID it knows; the trip is fetched by ID with no carrier join.

### 9.5 Password reset (implementation detail and risk)

1. `POST /auth/forgot-password` looks up the user, signs a 15-minute JWT with `purpose: 'password_reset'`, stores it in a module-level `Map<userId, token>`, logs it to the console, and returns it in the response body as `resetToken`.
2. `ForgotPasswordPage.jsx` auto-fills the token field from the response, so the flow "works" without email.
3. `POST /auth/reset-password` verifies the JWT, requires `purpose === 'password_reset'`, compares the token against the stored value (single-use), hashes the new password, updates the row, and deletes the map entry.

Risks: token exposed to any caller who knows an email; tokens live in one process (multi-instance deployments break); server restart invalidates outstanding resets; no email verification; the "no account found" 404 enables account enumeration.

### 9.6 Client-side session handling

| Client | Storage | Expiry handling | Logout |
|---|---|---|---|
| Web | `localStorage.token` + `localStorage.user` (`context/AuthContext.jsx`). Token is attached by an Axios request interceptor (`services/api.js`). | None. `/auth/me` is never called on boot; a 401 is only logged. The user remains "logged in" with a dead token until they clear storage. | `logout()` removes both keys and resets context; the socket singleton is **not** disconnected. |
| Mobile | In-memory React state + `globalThis.__authToken` (`driver-app/App.js`); the Axios interceptor reads that global. | None; app restart loses session. | Clears global, calls `disconnectSocket()`, returns to dashboard. |

### 9.7 Supabase RLS vs custom auth (summary)

RLS policies reference `auth.uid()`, which is populated only for Supabase-authenticated connections. The backend uses `pg` with a privileged connection string, so **RLS never runs in the application path**. See §8.6.

---

## 10. Business logic

### 10.1 Cargo order lifecycle

```
pending ──(trip optimization)──► assigned ──(manual PUT status)──► in_transit
   │                                  │                              │
   └──────────(manual PUT)────────────┴──────────► cancelled          └──► delivered
```

- Creation always sets `status = 'pending'`; `shipper_id` is taken from the JWT.
- The **only automatic** transition is `pending → assigned`, performed inside `POST /trips/optimize` after a successful engine call.
- `in_transit` and `delivered` are only reachable through `PUT /cargo/:id/status` by a carrier/admin. No UI exposes these buttons, so in practice orders stay `assigned`.
- No cancellation path for shippers; no reason/audit fields; no `updated_by`.
- Weight/volume are stored but **not validated against truck capacity**.

### 10.2 Trip creation and route optimization (end-to-end)

Trigger: `POST /api/trips/optimize` (`backend-node/controllers/tripController.js`).

1. **Validate input:** `truck_id`, `driver_id`, non-empty `cargo_order_ids`.
2. **Truck gate:** truck must exist and be `status = 'available'`.
3. **Order gate:** all IDs must exist and all must be `pending`.
4. **Geometry decode:** `ST_AsGeoJSON` → `JSON.parse`, coordinates are `[lng, lat]`; the payload converts back to `{lat, lng}`.
5. **Call the engine** (`POST {PYTHON_ENGINE_URL}/api/optimize-route`, 30 s timeout). Any non-2xx → `502` with the engine detail.
6. **Insert trip** with status `planned` and, if the engine returned a geometry, `route_line` via `ST_GeomFromGeoJSON`.
7. **Map orders:** for each optimized stop, remember the **first** sequence seen per order; insert `trip_cargo_mapping(trip_id, cargo_order_id, delivery_sequence)` with `ON CONFLICT DO NOTHING`.
8. **Mark orders** `assigned`, **mark truck** `on_trip`.
9. **Respond** with the trip, the stop list, totals, and geometry.

Optimizer internals (`engine-python/app/services/optimizer.py`):

- Builds two stops per order (`pickup`, `dropoff`) and prepends the truck location for the distance matrix.
- Tries OSRM `GET /table/v1/driving/...?annotations=distance,duration` (10 s timeout, **hard-coded public server** `https://router.project-osrm.org`, no env override, no API key).
- On any `requests.RequestException` or non-`Ok` code, falls back to a **haversine** matrix.
- Runs a greedy **nearest-neighbour** tour where a `dropoff` stop is skipped until its `pickup` has been visited.
- Asks OSRM `GET /route/v1/driving/...` for the final geometry/distance/duration; on fallback, builds a straight-line `LineString` and estimates duration at **13.9 m/s (≈50 km/h)**.
- Returns `sequence` as a 0-based enumeration of visited stops.

Known algorithmic defects:

| Defect | Effect |
|---|---|
| `truck_capacity_kg` is in the Pydantic model and persisted payload but **never read** | Overloaded plans are silently accepted; `orders` are never split into multiple trips. |
| `_nearest_neighbor(dist_matrix[1:, 1:], stops)` drops the truck row/column | The first leg (truck → first stop) is excluded from the greedy cost, so the chosen tour can be sub-optimal. If OSRM's `route` call fails after a successful `table` call, the reported `total_distance_m` also omits that leg (it falls back to the greedy `raw_dist`). |
| OSRM `table` can succeed while OSRM `route` fails | Then `total_distance_m = raw_dist`, `total_duration_s = 0`, `route_geometry = null`; the trip is stored without a route line but still created. |
| No time windows, no vehicle count, no capacity, no traffic | It is a demo-grade VRP, not a production router. |
| Public OSRM | Rate-limited, no SLA, no privacy for shipment coordinates. |
| `optimized_stops` repeats `order_id` (pickup + dropoff) | Mapping keeps the **pickup** sequence as `delivery_sequence`, so the manifest order reflects pickup order, not delivery order. |
| No transaction around steps 6–8 | A failure after trip insert leaves an orphan `planned` trip or partially updated statuses. |

### 10.3 Pooling / consolidation

- Pooling is expressed purely as "pass several `cargo_order_ids` to one optimize call".
- The junction table enforces one row per (trip, order) and one row per (trip, sequence).
- There is no UI for choosing multiple orders, no capacity check, no splitting, and no way to remove an order from a trip after creation (no unpool endpoint).
- `v_active_trips` can render a manifest, but nothing in Node calls it.

### 10.4 Trip assignment (dispatch) rules

`POST /api/trip-assignments` (`tripAssignmentController.js`):

1. Requires `trip_id`, `lorry_id`, `driver_id`.
2. Verifies the trip exists (there is **no check** that the trip's truck belongs to the caller's agency).
3. Verifies lorry ownership and `status = 'active'`.
4. Verifies driver ownership and `status = 'active'`.
5. Checks for existing `planned`/`active` assignments for either resource; returns a specific `409`.
6. Inserts the assignment (status `planned`), then:
   - `lorries.status = 'in_transit'`
   - `trips.truck_id = lorry_id`, `trips.driver_id = driver_id` ← **type/identity mismatch, see §8.5**
   - the trip's original `trucks.status = 'on_trip'`
   - the `drivers` record's status is **not** changed (it stays `active`, yet the availability query excludes it while the assignment is planned/active)
7. Unique partial indexes are intended to be the last line of defence, but they are declared with invalid SQL (§8.4).

`PATCH /:id` with `status = 'completed'` releases the lorry to `active` and the trip's truck to `available`; `'cancelled'` does **not** release either resource. `DELETE` releases the lorry, then removes the row. All of this is multi-statement and non-transactional.

### 10.5 Gate pass lifecycle (state machine)

```
issued ──scan/manual──► gate_in ──scan/manual──► gate_out ──scan/manual──► completed
   │                     │                     │
   └─────────────────────┴─────────────────────┴──► (no reverse transitions)
```

- `POST /port/gate-passes` generates `qr_code_ref = crypto.randomBytes(16).toString('hex')` (32 hex chars) and stores `status='issued'`.
- `pass_type` ∈ `import`, `export`, `empty_return`.
- **Scan** resolves the pass by QR, computes `nextStatus = NEXT_SCAN_STATUS[current]`, updates, and emits `gate_pass_updated` to **all** sockets. Re-scanning a `completed` pass returns `409`.
- **Manual PATCH** accepts only a status in `STATUS_TRANSITIONS[current]`, otherwise `409`.
- No duplicate-active-pass check per container; multiple passes can exist for the same `container_no`.
- `listActivePasses` excludes `completed` and scopes by `carrier_id`; admins see all.
- Deleting a user sets `gate_passes.driver_id`/`carrier_id` to `NULL`, leaving orphan passes that the carrier-scoped list can no longer see.

### 10.6 Expiry alerts (compliance)

- Definitions of "expiring": `revenue_license_expiry`, `emission_test_expiry` (lorries) and `license_expiry` (drivers) within `N` days (default 30), including already-expired items (negative days).
- `GET /expiry-alerts/expiring?days=N` runs a three-branch `UNION ALL` over active lorries/drivers, then filters by agency for carriers.
- Cron: `startExpiryCronJob()` is called at boot; `node-cron` expression `0 9 * * *` (09:00 server time). It:
  1. Finds documents expiring within 30 days.
  2. Inserts an `expiry_alerts` row per item with `channel = 'sms'` even though **no SMS is sent** (the send call is commented out and `smsSent` is set to `true`, so `delivered` is recorded as true).
  3. Emits `expiry_alert` over Socket.IO.
  4. `TODO: Integrate with actual SMS provider (Twilio, etc.)` — SMS sending is a placeholder; `delivered` stays `false`.
- Deduplication: the job checks for an alert for the same entity/type within the last 24 hours before inserting.
- `getExpiryStats` returns counts by urgency band (expired / ≤7 / ≤30 / total).

### 10.7 Analytics definitions (`analyticsController.getSummary`)

| Metric | Definition |
|---|---|
| `gate_passes.by_status` / `by_type` | Counts grouped by `status` / `pass_type`, scoped to `carrier_id` for carriers, all rows for admin. |
| `gate_passes.total` | Sum of the four status counts (not a separate SQL count). |
| `active_trips` | `COUNT(*)` of trips with `status = 'in_progress'` whose truck belongs to the carrier. |
| `fleet.by_status` | `COUNT(*)` of trucks grouped by `status` (only `available/in_transit/on_trip/maintenance` are kept). |
| `today_completed` | Gate passes with `status='completed'` and `DATE(updated_at) = CURRENT_DATE`. |

Note: `trucks` has no `in_transit` enum value (it is `available/on_trip/maintenance`), so `fleetCounts.in_transit` is always 0; and the analytics key `in_transit` is misleading.

### 10.8 Location tracking pipeline

1. Mobile `ActiveTripScreen` requests foreground permission, watches position, and every **5 s** emits `driver_location_update` with `driverId`, `tripId`, `latitude`, `longitude`, `speed`, `heading`.
2. `config/socket.js` stores the latest entry in an **in-memory object**, then `io.emit('fleet_location_update', entry)` to every connected socket.
3. `GET /tracking/live-fleet` merges the in-memory snapshot over the persisted `trucks.current_location` and returns `source: live|db|unknown`.
4. The alternate `update_location` event persists `trucks.current_location` and appends the point to `trips.route_line`, and emits `location_changed` only to the trip room.
5. The web `LiveTracking` page connects **directly** with its own `io()` instance, joins nothing, and only listens to `location_changed` — so it never receives the `fleet_location_update` broadcasts that the driver app produces. `LiveFleetMap` is the page that actually consumes live data.

### 10.9 Consistency and transactions

- **Almost no transaction boundaries.** The expiry cron wraps its reads/inserts in `BEGIN/COMMIT` (`expiryAlertController.checkAndSendExpiryAlerts`). Everything else — trip creation, trip assignment, gate-pass transitions, password reset — is multi-statement and non-transactional, so it can partially apply.
- Foreign-key violations are surfaced as generic 500s except where explicitly coded (`cargo` logs detail and returns the DB message, which leaks schema names).
- No optimistic locking; concurrent assignment requests rely on unique indexes that are not validly declared.
- Timezone: all timestamps are `TIMESTAMPTZ`; the cron runs in the server's local timezone (Render default is UTC), while the UI displays browser-local time.

---

## 11. Third-party integrations

| Integration | Where | Purpose | Configuration | Notes / risks |
|---|---|---|---|---|
| **Supabase (PostgreSQL)** | `backend-node/config/db.js` | Primary database, PostGIS. | `DATABASE_URL` | Uses plain `pg`; no Supabase JS SDK, no Storage, no Supabase Auth. Committed `.env` contains a real connection string (§15.1). |
| **OSRM public demo server** | `engine-python/app/services/optimizer.py` | Road distance matrix + route geometry. | **Hard-coded** `https://router.project-osrm.org`; the `OSRM_BASE_URL` entry in root `.env.example` is **not read**. | Public demo: rate-limited, no API key, no SLA, no PII protection. Fallback is haversine. |
| **OpenStreetMap tiles** | `LiveFleetMap.jsx`, `OptimizationMap.jsx` | Base map tiles. | `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png` with attribution. | Subject to OSM tile usage policy; no cache/proxy. |
| **Google Fonts (Inter)** | `frontend-web/index.html` | Typography. | `<link>` to `fonts.googleapis.com`. | External dependency at page load; no self-hosting. |
| **Render** | `engine-python/render.yaml`, README | Hosts the API and the engine. | Build/start commands; env vars. | No `render.yaml` for the Node backend — it is configured manually in the dashboard. |
| **Vercel** | `frontend-web/vercel.json` | Hosts the SPA. | SPA rewrite to `/index.html`. | Env vars must be set in Vercel. |
| **Expo** | `driver-app/app.json` | Mobile build/dev tooling. | Expo SDK 57. | No EAS build config committed; distribution method **UNVERIFIED**. |
| **device camera** | `expo-camera` (mobile), `html5-qrcode` (web) | QR scanning. | Runtime permission prompts. | Web scanner is broken by a React bug (§14.1). |
| **device GPS** | `expo-location` | Driver position. | Foreground permission. | No background permission; tracking stops when the screen is backgrounded. |
| **bcryptjs** | `authController.js` | Password hashing. | 12 rounds. | Pure JS, CPU-bound; a login flood can block the event loop. |
| **node-cron** | `expiryAlertController.js` / `server.js` | Daily 09:00 compliance scan. | In-process scheduler. | Runs per instance; multiple API replicas would duplicate alerts. |
| **SMS / email / payments / push** | — | — | — | **Not integrated.** SMS is a `TODO`; there is no email provider, payment gateway, or push service. |

### 11.1 External endpoints contacted at runtime

| Caller | Destination | Protocol | Timeout |
|---|---|---|---|
| Express | `${PYTHON_ENGINE_URL}/api/optimize-route` | HTTP POST | 30 s (`tripController.js`) |
| Python | `router.project-osrm.org/table/v1/driving/...` | HTTPS GET | 10 s |
| Python | `router.project-osrm.org/route/v1/driving/...` | HTTPS GET | 10 s |
| Browser | `VITE_API_URL` + `/api/*` | HTTPS | Axios default (none) |
| Browser | `VITE_SOCKET_URL` | WebSocket (forced) | Socket.IO reconnection: 5 attempts, 1 s delay |
| Browser | OSM tile servers, Google Fonts | HTTPS | n/a |
| Mobile | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SOCKET_URL` | HTTPS/WS | Axios 10 s timeout (`driver-app/src/services/api.js`) |

---

## 12. Setup, environment variables and commands

### 12.1 Prerequisites

| Requirement | Version used by this project | Notes |
|---|---|---|
| Node.js | **20** in Docker; author machine **24.13.0** | Express 5 and Vite 8 need a modern Node. |
| npm | **11.6.2** on the author machine | `npm ci` is used in Docker/Render. |
| Python | **3.11** in Docker; author machine **3.14.2** | Some dependencies may not yet publish wheels for 3.14; use 3.11/3.12 for safety. |
| PostgreSQL + PostGIS | **UNVERIFIED** version | Supabase free tier assumed. |
| Expo Go / dev client | Expo SDK **57** | Required to run `driver-app`. |
| Git | 2.53.0 | `driver-app` is a nested git repo (gitlink). |

### 12.2 Environment variables

**`backend-node/.env`** (template is currently **missing from the working tree** — `backend-node/.env.example` was deleted, although it exists in git history)

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `PORT` | no | `4000` | HTTP + Socket.IO port. |
| `DATABASE_URL` | **yes** | — | PostgreSQL connection string (Supabase). |
| `JWT_SECRET` | **yes** | — | HS256 signing secret for access and reset tokens. |
| `PYTHON_ENGINE_URL` | **yes** | — (no fallback; an unset value produces an invalid `undefined/api/...` URL) | Base URL of the FastAPI engine, without a trailing slash. |
| `NODE_ENV` | no | — | Present in root `.env.example`; not read by code. |

**`engine-python/.env`**

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `PORT` | no | `8000` | uvicorn port (used by `python main.py`). |
| `HOST` | no | `0.0.0.0` | Bind address. |

**`frontend-web/.env`**

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `VITE_API_URL` | no | `http://localhost:4000/api` | Axios base URL. **Must include `/api`.** |
| `VITE_SOCKET_URL` | no | `http://localhost:4000` | Socket.IO origin. |

**`driver-app`** (no `.env.example` committed)

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `EXPO_PUBLIC_API_URL` | yes for device testing | `http://localhost:4000/api` (per `src/services/api.js`) | API base URL reachable from the phone (use the LAN IP, not `localhost`). |
| `EXPO_PUBLIC_SOCKET_URL` | yes for device testing | `http://localhost:4000` | Socket.IO origin. |

**Root `.env.example`** additionally lists, but no code reads: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OSRM_BASE_URL`, `PYTHON_PORT`, `NODE_ENV`. Treat these as documentation-only.

### 12.3 Database setup

```bash
# Order matters. 002 adds password_hash; port_module.sql adds gate_passes;
# 003 adds lorries/drivers/assignments/expiry.
psql "$DATABASE_URL" -f backend-node/migrations/001_schema.sql
psql "$DATABASE_URL" -f backend-node/migrations/002_add_password_hash.sql
psql "$DATABASE_URL" -f backend-node/db/port_module.sql
psql "$DATABASE_URL" -f backend-node/migrations/003_port_operations_extended.sql
```

- On Supabase, paste the same files into the SQL editor in that order.
- **Migration 003 is expected to fail** at the `UNIQUE (...) WHERE ...` table constraints (§8.4). Workaround: replace those two lines with:

```sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_lorry
  ON trip_assignments(lorry_id) WHERE status IN ('planned','active');
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_driver
  ON trip_assignments(driver_id) WHERE status IN ('planned','active');
```

- **There is no seed script and no bootstrap admin.** Because `carrier`/`admin` registration requires an existing admin token, the first admin must be created out-of-band, for example: register a normal account through the API, then `UPDATE users SET role = 'admin' WHERE email = '...'`, then log in again (the JWT copies the role at login).

### 12.4 Backend commands

```bash
cd backend-node
# Create .env first (the example file is currently absent; recreate it from §12.2)
npm ci
npm run dev        # node --watch server.js  → http://localhost:4000
# or
npm start          # node server.js
```

Health check: `GET http://localhost:4000/api/health`.

### 12.5 Python engine commands

```bash
cd engine-python
python -m venv .venv
# Windows: .venv\Scripts\activate ; macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python main.py
# equivalent: uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Health check: `GET http://localhost:8000/health`.

### 12.6 Web commands

```bash
cd frontend-web
npm ci
npm run dev        # Vite → http://localhost:5173
npm run build      # production bundle → dist/
npm run preview    # serve the built bundle
npm run lint       # oxlint
```

### 12.7 Driver app commands

```bash
cd driver-app
npm install        # npm ci also works
npx expo start     # then press a / i / w, or scan the QR with Expo Go
npm run android
npm run ios
npm run web
```

Set `EXPO_PUBLIC_API_URL` to `http://<LAN-IP>:4000/api` when testing on a physical device.

### 12.8 Docker

```bash
# API
docker build -t logix-api ./backend-node
docker run --env-file ./backend-node/.env -p 4000:4000 logix-api

# Engine
docker build -t logix-engine ./engine-python
docker run -p 8000:8000 logix-engine
```

`frontend-web` has **no Dockerfile**, despite the README tree implying one. The only supported web deployment is Vercel (`vercel.json`).

### 12.9 Deployment recipes (from README, verified against config files)

| Target | Root | Build | Start / output | Env |
|---|---|---|---|---|
| API on Render | `backend-node/` | `npm ci --omit=dev` | `node server.js` | `DATABASE_URL`, `JWT_SECRET`, `PYTHON_ENGINE_URL`, optional `PORT` |
| Engine on Render | `engine-python/` | `pip install -r requirements.txt` | `uvicorn main:app --host 0.0.0.0 --port $PORT` | `PORT` (render.yaml sets 8000), `HOST` |
| Web on Vercel | `frontend-web/` | `npm run build` | output `dist`, SPA rewrite | `VITE_API_URL`, `VITE_SOCKET_URL` |
| Mobile | `driver-app/` | Expo/EAS (not configured) | **UNVERIFIED** | `EXPO_PUBLIC_*` |

### 12.10 Local-vs-deployed URL pitfalls

- `VITE_API_URL` must include `/api`; the code appends paths like `/auth/login`.
- If the API is on Render and the web app on Vercel, `CORS` is currently wide open (`cors()` with defaults → `Access-Control-Allow-Origin: *`), so cross-origin requests succeed, but they will also succeed from any other site.
- Socket.IO is configured with `transports: ["websocket"]` only; a proxy that strips WebSocket upgrades breaks realtime entirely.
- The mobile app cannot use `localhost` on a physical device.

---

## 13. UI and coding conventions

### 13.1 Backend (`backend-node`)

| Convention | Detail |
|---|---|
| Module system | CommonJS (`require` / `module.exports`), no ESM, no TypeScript. |
| File layout | `config/`, `middleware/`, `controllers/`, `routes/`, `services/`, `migrations/`, `db/`. One file per domain; controller file names are camelCase (`portController.js`), route files are mostly singular (`trip.js`, `lorry.js`) with two exceptions (`portRoutes.js`, `tripAssignment.js`). |
| Exports | `exports.name = async (req, res, next) => {}` per handler; routes import the whole module as `ctrl`. |
| Async/errors | `try { ... } catch (err) { next(err) }` in most controllers; `cargoController` and `truckController`/`trackingController` instead return `res.status(500).json(...)` and log the raw PG error. |
| Status codes | 201 for creates, 400 validation, 401 auth, 403 role, 404 missing, 409 conflict, 502 upstream engine. Used fairly consistently. |
| Response shapes | Mixed: `{ error }` for auth/port-adjacent modules vs `{ success, message }` for cargo/trucks/port; list responses are wrapped under a domain key (`{ trips }`, `{ lorries }`, `{ drivers }`, `{ alerts }`, `{ fleet }`). |
| SQL | Parameterised `$1..$n` almost everywhere; `pool.query` directly, no ORM/query builder. String interpolation is used instead of parameters in `expiryAlertController.js` (the `days` interval in three branches and the carrier `agency_id` clause). |
| Validation | Hand-written `if (!field)` checks per handler; no schema library, no shared validator, no sanitisation. |
| Comments | Section banners made of long box-drawing characters; many have been corrupted into mojibake (see §13.5). |
| Formatting | 2-space indent, single quotes, semicolons, trailing commas in calls. No Prettier/ESLint config in the backend. |
| Logging | `console.log` / `console.error` with `[TAG]` prefixes (`[SERVER]`, `[WS]`, `[CRON]`, `[ERROR]`); no structured logger. |
| Env access | `process.env.X` read inline at call time; only `PORT` has a default, and a missing `JWT_SECRET` surfaces as a verification failure rather than a startup error. |

### 13.2 Web (`frontend-web`)

| Convention | Detail |
|---|---|
| Components | Function components, `export default function Name()`, one component per file, PascalCase filenames. |
| Hooks | `useState` + `useEffect` + `useCallback`; custom hook `useAnalytics`; refs for mutable singletons and AbortControllers. |
| Styling | Tailwind utility classes inline; repeated long class strings (`inputCls`) per page; no CSS modules, no styled-components, no `cn()` helper. |
| Icons | `lucide-react` only, sized via props (`size={18}`). |
| Data access | `import api from "../services/api"`; no fetch wrapper beyond Axios. |
| Realtime | `getSocket()` singleton from `services/websocket.js` (except `LiveTracking`, which creates its own). |
| Routing | Hash strings and `window.location.hash = "#..."`; no `<Link>`/router. |
| Error containment | Each page wrapped in `<ErrorBoundary>` in `App.jsx`; local inline error banners for API failures. |
| Loading UX | Text ("Loading...") or spinner icons; no skeletons; no optimistic updates. |
| Accessibility | Semantic `<button>`/`<a>` used; some icon-only buttons lack `aria-label`; modals are plain absolutely-positioned divs without focus traps. |
| Formatting | 2-space, double quotes, semicolons; enforced only by `oxlint` (which is primarily a correctness linter, not a formatter). |
| Naming | `snake_case` for API fields (matching the DB), camelCase for local state; constants SCREAMING_SNAKE. |

### 13.3 Mobile (`driver-app`)

| Convention | Detail |
|---|---|
| Components | Function components; screens take `onBack`/`onOpen*` callbacks; no navigation library. |
| Styling | `StyleSheet.create` per screen; a dark slate/navy palette with rounded cards; no theme provider. |
| State | `useState` in `App.js` for the whole navigation stack; auth passed through props + `globalThis`. |
| API | `src/services/api.js` Axios instance; Bearer token pulled from `globalThis.__authToken`. |
| Error handling | `Alert.alert` / inline error text; no global error boundary (React Native red screen in dev). |
| Permissions | `expo-camera` hooks and `expo-location` permission helpers, requested at screen mount. |
| Formatting | Mixed `.js` and `.jsx` extensions for files that both contain JSX; 2-space, double quotes. |

### 13.4 Python (`engine-python`)

| Convention | Detail |
|---|---|
| Style | PEP 8-ish, 4-space indent, type hints on public functions, `__slots__` on the `Stop` class. |
| Privacy | Helpers prefixed `_` (`_haversine`, `_osrm_table`, `_nearest_neighbor`). |
| Models | Pydantic v2 `BaseModel` request/response classes in `app/api/routes.py`; `model_dump()`. |
| Config | `python-dotenv` + module-level constants in `app/core/config.py`; OSRM URL is a hard-coded module constant, not config. |
| Errors | Broad `except Exception` in the route, re-raised as `HTTPException(502)`. |
| Logging | None (no logger configured); failures are silent except the HTTP status. |

### 13.5 Encoding defect (affects the whole repo)

Many files contain literal U+FFFD replacement characters (often followed by `?`) where an em dash or box-drawing character should be. This is visible in:
- SQL comments in all migrations,
- JS comments in `authController.js`, `tripController.js`, `socket.js`,
- JSX/HTML text such as the browser title (`frontend-web/index.html`), the `GateScanner` "QR Reference" ellipsis, and instruction bullets,
- the root `README.md` tree diagram and `.env.example` separators.

The files are valid UTF-8 containing the replacement character U+FFFD, so the original characters are unrecoverable from the current bytes. It is cosmetic but makes grep/search and code review harder, and some user-visible strings render as `—`.

### 13.6 Naming and domain vocabulary

| Term | Meaning in this codebase |
|---|---|
| carrier / agency | Same thing: a transport company user (`role='carrier'`), owner of `trucks`, `lorries`, `drivers`. |
| truck | Core fleet vehicle (`trucks`), used by trips and gate passes. |
| lorry | Extended port/fleet record (`lorries`), used by assignments and expiry alerts. A truck and a lorry are **not** linked. |
| driver | Either a login user (`users.role='driver'`) or an HR record (`drivers`). |
| trip | A planned route with one truck and one driver, carrying N cargo orders. |
| trip assignment | A dispatch record linking a trip to a lorry + driver record. |
| gate pass / EIR | Port entry document with QR code and a four-state lifecycle. |
| pooling | Putting multiple cargo orders on one trip. |

---

## 14. Current state: bugs, TODOs, mocks and half-finished work

### 14.1 Confirmed defects (reproducible from source)

| # | Severity | Area | Defect | Evidence |
|---|---|---|---|---|
| 1 | **Blocker** | Web | `GateScanner` throws `ReferenceError: Cannot access 'startScanner' before initialization` on every render. The `useEffect` dependency array at the top of the component reads `startScanner`/`stopScanner` before their `const` declarations lower in the function body. The `ErrorBoundary` catches it, so users see an error panel instead of the scanner. | `frontend-web/src/pages/GateScanner.jsx` — effect at lines 25–30, declarations at lines 88+ |
| 2 | **High** | DB / dispatch | Migration `003` is invalid SQL: `UNIQUE (lorry_id, status) WHERE status IN (...)` cannot be a table constraint. Migration fails, so `trip_assignments` and the expiry tables may not exist. | `backend-node/migrations/003_port_operations_extended.sql` lines 116–117 |
| 3 | **High** | Dispatch | Assignment writes `lorries.id`/`drivers.id` into `trips.truck_id`/`trips.driver_id`, which reference `trucks`/`users`. FK violation (or silent corruption if IDs collide). Leaves lorry marked `in_transit`. | `backend-node/controllers/tripAssignmentController.js` line 112 |
| 4 | **High** | Privacy | Any authenticated user can read all pending cargo orders (addresses + coordinates), and shippers can read **all** trips. | `cargoController.getPendingOrders`; `tripController.listTrips` else-branch |
| 5 | **High** | Security | Real `DATABASE_URL` and `JWT_SECRET` are in `backend-node/.env` in `HEAD` and `origin/main` (and in history). | `backend-node/.env`; `git cat-file -e HEAD:backend-node/.env` |
| 6 | **Medium** | Auth | Password-reset token is returned in the API response and logged to the console; reset state is an in-process `Map`. | `authController.forgotPassword` |
| 7 | **Medium** | Expiry | Carrier filter is appended only to the **last** `UNION ALL` branch, so carriers see other agencies' **lorry** expiries. | `expiryAlertController.getExpiringDocuments` (string append after UNION) |
| 8 | **Medium** | Shipper UX | `CustomerDashboard` calls `fetchOrders()` inside a `useState` initialiser (`useState(() => { fetchOrders(); }, [])`) instead of `useEffect`; the second argument is ignored and the side effect runs during render. | `frontend-web/src/pages/CustomerDashboard.jsx` line 26 |
| 9 | **Medium** | Fleet list | `GET /api/trucks` hard-filters `carrier_id = req.user.id`, so admins (and non-carriers) always get an empty list. | `truckController.listMyTrucks` |
| 10 | **Medium** | Drivers list | Carrier's `GET /api/users/drivers` only returns drivers already attached to a trip, so newly created drivers never appear. | `userController.listMyDrivers` |
| 11 | **Medium** | Live tracking | `LiveTracking` listens only to `location_changed` (emitted by the unused `update_location` event), while the mobile app emits `driver_location_update` → `fleet_location_update`. The page therefore never updates from the real driver app. | `LiveTracking.jsx` vs `ActiveTripScreen.jsx` / `config/socket.js` |
| 12 | **Medium** | Live tracking | `LiveTracking` passes `optimizedStops={[]}` and `routeGeometry={null}`, so the map has no stops or route even when the trip has them. | `LiveTracking.jsx` line 192–196 |
| 13 | **Medium** | Analytics | `fleet.by_status.in_transit` is always 0 because `truck_status` has no `in_transit` value (it is `on_trip`). | `analyticsController.js` + `001_schema.sql` |
| 14 | **Low** | Navigation | Quick Actions (`#add-company`, `#add-driver`, `#add-vehicle`) render the dashboard but never open or scroll to the create form. | `App.jsx` lines 59–61 |
| 15 | **Low** | Navigation | Sidebar has no active-route highlighting, and the Port Operations block is hidden for drivers/shippers even though direct hashes are reachable. | `Sidebar.jsx` |
| 16 | **Low** | UX | Driver web role cannot view gate passes (list endpoint 403; no page calls the driver-specific endpoint). | `routes/portRoutes.js`; no `DriverGatePasses` page |
| 17 | **Low** | Auth UX | Expired token is not detected: `api.js` logs 401s but never clears storage or redirects to login. | `services/api.js` |
| 18 | **Low** | Analytics | `today_completed` uses `updated_at`, so a pass completed earlier but touched today is counted. | `analyticsController.js` |
| 19 | **Low** | Data | `GET /cargo/pending` only ever returns `pending`; shippers cannot see assigned/in-transit/delivered orders. | `cargoController.js` |
| 20 | **Low** | Cron | Alerts are only generated on exact thresholds (`30,14,7,3,1,0` days). A missed run skips that threshold entirely. | `expiryAlertController.ALERT_THRESHOLDS` |
| 21 | **Low** | Cron | `smsSent = true` even though the SMS call is commented out; `expiry_alerts.delivered` is therefore false-positive. | `expiryAlertController` |
| 22 | **Low** | Realtime | `update_location` builds a `LineString` via `ST_AddPoint`/`ST_MakeLine(ARRAY[point])`; the single-point case is fragile and may raise in PostGIS on first update. **UNVERIFIED** at runtime. | `config/socket.js` |
| 23 | **Low** | Realtime | `fleet_location_update` is broadcast with `io.emit` to every socket, regardless of role/agency. | `config/socket.js` |
| 24 | **Low** | UI | `Dashboard.jsx` is dead code with hard-coded metrics (128 trips, 24 trucks, 47 pending, 19 in transit). | `frontend-web/src/pages/Dashboard.jsx` |
| 25 | **Low** | Mobile | Unused/misleading code: `trackingService.js` fabricates GPS coordinates with `Math.sin`/`Math.cos` when no getter is supplied and emits `update_location`; `utils/location.js` emits the non-existent `location:update` event with `watchPositionAsync` used incorrectly (promise not awaited). | `driver-app/src/services/trackingService.js`, `src/utils/location.js` |
| 26 | **Low** | Mobile | Session is not persisted; a cold start logs the driver out. | `driver-app/App.js` |
| 27 | **Low** | Docs | README's WebSocket payloads (`{trip_id, lat, lng}`) and endpoint list are incomplete/outdated relative to the code. | `README.md` |
| 28 | **Low** | Repo | `driver-app` is a nested git repository (gitlink) with no `.gitmodules`, so a fresh clone does not populate it. | `git ls-files --stage` |
| 29 | **Low** | Repo | `backend-node/node_modules` is committed (~1,462 files). | `git ls-files` |
| 30 | **Info** | Repo | `BLUEPRINT.md` is a 26-byte stub (heading only). | file size |

### 14.2 Incomplete / stubbed work

| Item | State | Detail |
|---|---|---|
| SMS notifications | **TODO** | `// TODO: Integrate with actual SMS provider (Twilio, etc.)` in `expiryAlertController.js`. |
| Email notifications | **NOT STARTED** | `expiry_alert_channel` includes `email`, but no email sender exists. |
| Route optimization UI | **Backend only** | No page calls `POST /trips/optimize`; `OptimizationMap` is mounted with empty stops. |
| Cargo pooling UI | **Backend only** | No multi-select order → trip flow. |
| Trip start/complete | **Missing API** | No trip status endpoint exists despite the `trip_status` enum and assignment completion. |
| Driver gate-pass page (web) | **Missing** | Driver-specific endpoint exists but is unused on web. |
| User administration | **Missing** | No list/update/disable user endpoints or screens. |
| Vehicle/lorry ↔ truck link | **Missing** | Two fleet models with no FK; assignments and trips use different tables. |
| File uploads | **Missing** | `driving_license_image_url`, `license_image_url`, `avatar_url` are plain text fields with no upload path. |
| Payments / pricing | **Missing** | No price fields at all. |
| Background GPS | **Missing** | Foreground watch only. |
| Push notifications | **Missing** | No `expo-notifications`. |
| Tests | **Missing** | No test files or runner in any artifact. |
| CI/CD | **Missing** | No `.github/workflows`, no pipeline config. |
| Seed data / admin bootstrap | **Missing** | No seed script; first admin must be created manually (chicken-and-egg with privileged registration). |

### 14.3 Mock, placeholder and demo artefacts

| Artefact | Location | Note |
|---|---|---|
| Static KPI dashboard | `frontend-web/src/pages/Dashboard.jsx` | Hard-coded 128/24/47/19. Not imported. |
| Simulated GPS | `driver-app/src/services/trackingService.js` | Generates sine/cosine positions if no position provider is passed. Not imported by screens. |
| Reset-token-in-response | `authController.forgotPassword` | Explicitly "for demo"; console log + JSON field. |
| SMS "sent" flag | `expiryAlertController` | Logs to console and marks delivered. |
| Placeholder ports/URLs | `.env.example` files | Supabase/JWT example values. |
| Empty blueprint | `BLUEPRINT.md` | Only a heading. |

### 14.4 Repository state

- Git history: one real commit `984b682 "Initial commit: Complete smart logistics framework setup"`, followed by remote commits `b940176 "Update .env"` and `24adf4a "Update DATABASE_URL in .env file"`. Local `main` is **behind origin/main by 2**.
- The working tree contains **many uncommitted modifications and untracked files** (all port/lorry/driver/assignment/expiry controllers and routes, analytics controller, `BLUEPRINT.md`, the backend `.gitignore`). In other words, a large part of the documented feature set exists only in the working tree, not in the last local commit.
- `backend-node/.env` is present in `HEAD` and `origin/main`; the local index stages its deletion, but the file still exists on disk (ignored). The secrets remain in remote history.
- `backend-node/.env.example` is **deleted in the working tree** even though README instructions tell you to `cp` it.
- `driver-app` shows as `m` (modified submodule/gitlink) with no `.gitmodules`.
- No branches other than `main`; no tags; no CI config.

### 14.5 Things that cannot be verified from source

- Whether the deployed database has migrations 001–003 applied and in what form.
- Whether `003` was hand-patched before being run.
- Whether any real user data exists.
- Actual Render/Vercel deployment health and env values.
- Expo build/distribution status.
- Browser/mobile runtime behaviour of camera, GPS, and maps on real devices.
- Performance under load (no benchmarks, no profiling artefacts).

---

## 15. Security and performance concerns

### 15.1 Secrets and credentials — **critical**

| Finding | Detail |
|---|---|
| Committed `.env` | `backend-node/.env` exists in the last local commit **and in `origin/main`** (remote commits named `Update .env` / `Update DATABASE_URL in .env file`). Locally its deletion is staged and the file is now `.gitignore`d, but it remains on disk and, more importantly, in remote history. It contains a live Supabase-style `DATABASE_URL` and a real-looking `JWT_SECRET` (values deliberately not reproduced here). |
| Committed in history | Remote commits are literally named `Update .env` and `Update DATABASE_URL in .env file`, so secrets are in the remote history, not just the working tree. |
| `.env.example` missing locally | The template was deleted from the working tree, while `.gitignore` still lists `.env` (added too late). |
| Consequence | Anyone with repository access can mint valid JWTs (7-day, any role) and connect directly to the database. |
| Action | Rotate the JWT secret and DB password immediately; treat existing tokens as compromised; purge `.env` from history (`git filter-repo` / BFG); add a clean `.env.example`; enable secret scanning. |

### 15.2 Authentication weaknesses

- No login/registration/reset **rate limiting** → credential stuffing and account-enumeration attempts are unthrottled (though messages are generic on login).
- No password policy (length/complexity/breach check) and no confirmation field server-side.
- No email verification; a typo'd email still creates an account.
- JWT is not revocable; role changes and password changes do not invalidate existing tokens for up to 7 days.
- No refresh-token rotation, no token binding, no `iss`/`aud` claims, no clock-skew handling.
- Reset tokens are returned over the API and logged; reset state is per-process.
- `bcryptjs` at 12 rounds is CPU-heavy on the single Node event loop; a burst of login attempts can degrade all endpoints (DoS amplifier combined with no rate limit).
- Web stores the JWT in `localStorage`, so any XSS (e.g. a future dependency compromise) can exfiltrate it; there is no CSP header.

### 15.3 Authorisation weaknesses (cross-tenant data access)

1. **Cargo**: `GET /cargo/pending` returns every shipper's orders to any role; `PUT /cargo/:id/status` has no ownership/link check.
2. **Trips**: shippers (and any future role) receive every trip via `GET /trips`.
3. **Gate passes**: any driver/carrier can scan and advance any pass; no agency ownership check.
4. **Sockets**: any authenticated socket can join any `trip:*` room and can spoof `driverId`/`tripId`; `fleet_location_update` is broadcast to everyone.
5. **Admin/driver truck list** returns empty rather than leaking — a usability bug, not an escalation.
6. **Database RLS is inert** for the app (privileged `pg` connection, `auth.uid()` null). All security depends on controller code that has the gaps above.

### 15.4 Injection and input handling

- **SQL**: almost all queries use `$n` parameters. The two interpolations in `expiryAlertController.js` (`INTERVAL '${parseInt(days)} days'`, `agency_id = '${req.user.id}'`) are currently low-exploitability because `parseInt` coerces to a number and the id comes from a signed JWT — but they are fragile, defeat prepared-statement caching, and would become injectable the moment a user-controlled value is added. **Fix regardless.**
- **NoSQL/command injection**: not applicable.
- **XSS**: React escapes by default and no `dangerouslySetInnerHTML` was found; the main XSS risk is dependency compromise plus token-in-localStorage.
- **Mass assignment**: handlers destructure explicit fields, so there is no generic `...req.body` into SQL. Good.
- **File paths**: no file upload, so no traversal surface yet.
- **JSON body size**: `express.json()` is used with default 100 kb limit; large arrays (e.g. thousands of `cargo_order_ids`) can still cause heavy work.
- **Prototype pollution**: JSON bodies are destructured, not merged; low risk.

### 15.5 Transport, headers and CORS

- `app.use(cors())` → `Access-Control-Allow-Origin: *`; any website can call the API with a stolen Bearer token.
- FastAPI also allows `*` with `allow_credentials=True` (an invalid combination for browsers, but permissive).
- No `helmet`, no HSTS, no CSP, no `X-Content-Type-Options`, no referrer policy.
- Socket.IO CORS is `origin: '*'`.
- Local development is plain HTTP; production TLS depends entirely on Render/Vercel.
- No CSRF protection, which is acceptable for pure Bearer auth but would break if cookies are introduced.

### 15.6 Data exposure through errors and logs

- `cargoController`, `truckController` and `trackingController` return `error.message` (raw PostgreSQL text) to clients on 500, leaking table/column/constraint names.
- `console.log` prints the password-reset token, user emails, SMS recipient phone numbers, and every socket connection with a truncated user id.
- `console.error` in `cargoController` prints `error.detail`, `hint`, and the full stack.
- `errorHandler` correctly hides 500 messages for controllers that call `next(err)`, but not for the direct-response ones.

### 15.7 Denial-of-service and abuse

- No rate limits or quotas on any endpoint, including login and the optimizer.
- Public Python engine (`allow_origins=*`, no auth) can be called directly if its URL is known; each call can trigger two OSRM requests.
- OSRM public demo is rate-limited upstream and has no SLA; a burst of optimize calls will fail or be throttled.
- `io.emit` on every driver update (5 s cadence per driver) scales **O(drivers × connected clients)**; no debounce/throttle or delta strategy.
- `fleetState` Map grows one entry per trip forever (never evicted) → slow memory leak.
- Unbounded list endpoints (`/trips`, `/cargo/pending`, `/expiry-alerts` capped at 100, others not) allow large responses.
- `bcrypt` cost + synchronous CPU on the event loop amplifies login floods.

### 15.8 Privacy

- Exact pickup/drop-off coordinates and addresses are visible to every authenticated user (see §15.3).
- GPS positions are broadcast fleet-wide.
- Shipment coordinates are sent to the public OSRM server (and map tiles to OSM); there is no self-hosted routing or privacy agreement.
- Phone numbers appear in API responses (`/lorries`, `/drivers`, `/expiry-alerts`) scoped only partially.

### 15.9 Supply chain and configuration hygiene

- `backend-node/node_modules` is committed (~1,462 files), so the repo ships an un-audited dependency snapshot and bloats clones.
- Python dependencies are **unpinned floors** (`>=`), so builds are not reproducible and can silently pick up breaking/malicious releases.
- `driver-app` is a nested repo without `.gitmodules`; a fresh clone gets an empty directory.
- No lockfile audit step, no Dependabot/Renovate, no SBOM.
- `.env.example` files contain mojibake and the backend one is missing.

### 15.10 Performance characteristics

| Area | Observation | Impact |
|---|---|---|
| DB queries per optimize | 1 truck + 1 orders + 1 trip insert + **1 insert per order** + 1 update | N+1 writes; slow for large pools, non-transactional. |
| Analytics | 5 parallel aggregate scans on every dashboard mount/refetch | Fine at small scale; grows with table size. |
| Expiry scan | 3-way `UNION ALL` over all lorries/drivers, plus one dedupe query per expiring item | O(n) queries; the cron can hold a transaction open for a long time. |
| GeoJSON | `ST_AsGeoJSON` on every row of `/cargo/pending` and `/trips` (where selected) | Serialisation cost and large payloads. |
| Pagination | None on most lists | Payload and render cost grow without bound. |
| Indexes | Good coverage: status, created_at, FKs, GIST on geometry, expiry dates | Query planning should be acceptable at small/medium scale. |
| Connection pool | `pg.Pool` defaults (max 10) | Under concurrency, requests queue; no pool metrics. |
| Realtime fan-out | `io.emit` to all clients per update | Quadratic-ish cost as fleets and viewers grow. |
| Web bundle | Single Vite bundle with Leaflet + Recharts + html5-qrcode + lucide | Heavy first load; no route-level `React.lazy`/manual chunks. |
| Rendering | Recharts + Leaflet on dashboards; no memoisation of chart data | Re-renders on every analytics refetch. |
| Caching | None (no HTTP cache headers, no React Query, no server cache) | Every mount refetches. |
| Compression | No `compression` middleware | Larger JSON over the wire. |
| Mobile | `watchPositionAsync` every 5 s, emits regardless of movement | Battery/network cost; no batching/offline queue. |
| Background jobs | In-process `node-cron` | With >1 API instance, duplicate alerts and races. |

---

## 16. Recommended next steps

Ordered by risk reduction per unit of effort. Each item names the files involved.

### P0 — security and data integrity (do before any further feature work)

1. **Rotate and purge secrets.** Rotate `JWT_SECRET` and the database password; remove `backend-node/.env` from the working tree and from git history; add a fresh `.env.example`; enable GitHub secret scanning. *(Affects every deployment.)*
2. **Repair the schema.** Replace the two inline partial `UNIQUE` constraints in `migrations/003_port_operations_extended.sql` with `CREATE UNIQUE INDEX ... WHERE ...`; run all four scripts against a scratch database; add a `schema_migrations` table and a checked-in `apply.sh`/`psql` runner.
3. **Fix the assignment identity mismatch.** Decide the canonical driver model: either (a) make `drivers.user_id` mandatory and write `users.id` into `trips.driver_id`, or (b) change `trips.driver_id` to reference `drivers`. Backfill, add FKs, and wrap assignment + lorry/driver status updates + trip update in a single transaction.
4. **Close cross-tenant reads.** Add `shipper_id = req.user.id` to `GET /cargo/pending` for shippers (or add `GET /cargo/mine`), scope `GET /trips` for shippers to their own orders' trips, and enforce agency ownership on `PUT /cargo/:id/status` and gate-pass scans.
5. **Fix the web gate scanner.** Move the `useEffect` below the `useCallback` declarations (or inline the logic) in `frontend-web/src/pages/GateScanner.jsx`; add a smoke test/manual checklist.
6. **Harden sockets.** Verify `tripId`/`driverId` against the authenticated user before accepting `driver_location_update`; restrict `join_trip` to the trip's driver/carrier/admin; stop broadcasting fleet updates to unauthenticated-role sockets; add a bounded/TTL cache.
7. **Harden the API edge.** Add `helmet`, a CORS allowlist from env, `express-rate-limit` on auth/optimize, a smaller JSON body limit, and a shared validation layer (e.g. `zod` schemas per route).

### P1 — correctness and core UX

8. **Fix the known UI/API bugs** in §14.1: `CustomerDashboard` state initialiser, `LiveTracking` event/payload mismatch and empty stops, admin `GET /trucks`, carrier `GET /users/drivers`, analytics `in_transit`, quick-action hashes, active-nav highlighting, 401 auto-logout.
9. **Complete the trip lifecycle.** Add `GET /trips/:id`, `PATCH /trips/:id/status` (planned → in_progress → completed/cancelled), and a UI to start/complete a trip; update cargo statuses to `in_transit`/`delivered` in the same transaction.
10. **Wire route optimization into the UI.** Build an order multi-select + truck choice + optimize preview page that calls `POST /trips/optimize`, renders `OptimizationMap` with the returned stops/geometry, and lets the carrier confirm.
11. **Enforce capacity.** Use `truck_capacity_kg`/`max_volume_cbm` in the optimizer or in Node: reject over-capacity pools or split into multiple trips.
12. **Unify the fleet model.** Either merge `trucks` and `lorries`, or add an explicit `lorries.truck_id` link so gate passes, assignments, trips, and expiry alerts refer to the same vehicle.
13. **Make password reset production-safe.** Send a single-use, hashed token by email; store it in a `password_resets` table with expiry and `used_at`; return an identical generic response for known and unknown emails.
14. **Add transactions** to trip creation, assignment, gate transitions, and password reset (`pool.connect()` + `BEGIN/COMMIT/ROLLBACK`).

### P2 — product completeness

15. **Notification service.** Implement SMS (Twilio/local gateway), email, and Expo push; persist delivery status honestly; replace the console-only "SMS sent" path.
16. **Driver web experience.** Add a driver gate-pass page that uses `GET /port/gate-passes/driver/:id`, plus trip detail and a "show QR" view.
17. **Pagination, filtering, sorting** on all lists (page/limit/status/date), with React Query or a small cache to avoid refetch storms.
18. **Document uploads** for licences and gate documents (signed URLs, size/type checks, virus scanning if available).
19. **Ops features.** Audit log, user administration (list/disable/role change), maintenance scheduling, per-truck utilisation and revenue analytics.
20. **Mobile hardening.** Persist the session in `expo-secure-store`, add background location with `expo-task-manager`, retry/queue location batches, and remove the unused `trackingService`/`location.js` dead code.
21. **Tests and CI.** Unit tests for the optimizer, gate-pass transitions, and assignment conflict logic; integration tests for auth/RBAC with a disposable Postgres; a CI workflow running `oxlint`, backend tests, Python tests, and a migration dry run.
22. **Observability.** Structured logs (pino), request ids, error tracking (Sentry), `/health` + `/ready` that check DB and engine, and metrics for socket connections and queue depth.
23. **Performance pass.** Route-level code splitting for Leaflet/Recharts, response compression, HTTP caching for static assets, bounded realtime cache, throttled `fleet_location_update` (e.g. 3–5 s coalescing), and `EXPLAIN` review of the analytics and expiry queries.
24. **Documentation truth-up.** Update `README.md` to the real endpoint/socket contract, document `.env` variables, remove/fill `BLUEPRINT.md`, and delete or clearly label the mock `Dashboard.jsx`.

### Suggested verification sequence after P0/P1

1. Fresh database → apply migrations → confirm `trip_assignments` exists and partial indexes are present.
2. Seed one admin (manual role update), one carrier, one shipper, one driver login, one lorry, one driver record (with `user_id`), one truck.
3. Create an order as shipper; optimize as carrier; confirm trip, mapping, order status, truck status, and route geometry.
4. Assign lorry+driver; confirm `trips.truck_id/driver_id` still satisfy FKs and that statuses release on completion.
5. Issue a gate pass; scan it three times through issued→gate_in→gate_out→completed; confirm duplicate scans 409 and the UI updates live.
6. Run the driver app, stream GPS, and confirm the fleet map moves while `LiveTracking` shows the selected trip.
7. Attempt cross-tenant reads with each role and confirm 403/empty results.

---

## Appendix A — Files and folders not read (or only partially read)

The following were intentionally **not opened in full**, because they are generated, binary, vendored, or not application source. This is the complete disclosure list for this document.

| Path | Reason |
|---|---|
| `backend-node/node_modules/**` | Vendored dependencies (committed, ~1,462 files). Not application source. |
| `frontend-web/node_modules/**` | Installed dependencies. |
| `driver-app/node_modules/**` | Installed dependencies; some paths were unreadable due to long Windows paths. |
| `frontend-web/dist/**` | Build output (generated by `vite build`). |
| `driver-app/.expo/**` | Local Expo cache. |
| `backend-node/package-lock.json`, `frontend-web/package-lock.json`, `driver-app/package-lock.json` | Read only to extract resolved versions (§2); the full lock graph, integrity hashes, and transitive tree were not reviewed. |
| `backend-node/package-lock.json` nested `node_modules/.package-lock.json` | Generated lock metadata. |
| `frontend-web/public/favicon.svg` | Binary/vector asset; not read beyond being listed. |
| `frontend-web/public/icons.svg` | SVG sprite; contents not reviewed (usage not found in source). |
| `driver-app/assets/**` | App icon, splash, and image assets (binary). |
| `.git/**` | Git internals; only `git log`, `git status`, `git ls-files`, and `git remote` output was inspected. |
| `engine-python/__pycache__/**` (if present) | Python bytecode cache. |
| Any `.venv/`, `.idea/`, `.vscode/`, `*.log` | Not present or not source; no such authored files were found in the tracked tree. |
| Images/screenshots referenced by markdown | None were embedded in the repository outside `driver-app/assets`. |

**Everything else** — every `.js`, `.jsx`, `.py`, `.sql`, `.json`, `.md`, `.yaml`, `.html`, `.css`, and config file under `backend-node/`, `engine-python/`, `frontend-web/src/`, `frontend-web/` root, `driver-app/` (source + config), and the repository root — **was read in full** for this document.

---

*End of documentation.*
