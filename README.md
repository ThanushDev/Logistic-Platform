# LogiX — B2B Transport Agency Platform

LogiX is a B2B SaaS logistics platform for transport agencies. Each agency gets a
licence key, a fleet workspace (lorries, drivers, trip assignment, expiry alerts,
live tracking and fleet map) and a desktop app. A separate admin console issues and
manages agency licences.

Hosting stays on free tiers with no card required:

| Part | Host | Notes |
|---|---|---|
| Database | Supabase PostgreSQL | Free project, Session Pooler connection string |
| API + Socket.IO | Render free web service | Sleeps when idle; frontend shows "Waking up the server..." |
| Admin + Agency web apps | Vercel free projects (2 projects, same repo) | Built from `frontend-web/` with `VITE_APP_TARGET=admin` / `agency` |
| Windows desktop app | GitHub Releases | `LogiX Agency` Electron installer built by tags `v*` |
| Driver app | Expo / React Native | Android licence enforcement, GPS tracking, generic QR scanner |

## Roles

| Role | Access |
|---|---|
| `admin` | Licence console only (`/api/admin/*`, own profile). No agency business data. |
| `agency_owner` | Full agency workspace, activate licence, create dispatcher/driver accounts within plan limits |
| `dispatcher` | Fleet operations for their agency |
| `driver` | Own trips and profile in the agency app / driver mobile app |

Legacy `carrier` / `company` users are normalised to `agency_owner`. Shipper and
port/gate-pass features were removed; the `gate_passes` table is kept untouched in
the database and no API/UI uses it.

## Licence lifecycle

1. Admin creates an agency (`POST /api/admin/agencies`). The server generates the
   `XXXX-XXXX-XXXX-XXXX` licence key and a temporary owner password. Both are
   returned **once**; only the HMAC-SHA256 hash of the key (peppered with
   `LICENCE_PEPPER`) is stored.
2. Owner signs in, is forced to change the temporary password, then activates the
   agency with the key (`POST /api/license/activate`). Activation is one-time and
   sets the licence expiry for the plan (`starter` 30d, `growth` 90d,
   `enterprise`/`legacy` 365d).
3. Every agency route, driver route and Socket.IO handshake checks the agency
   licence via a short-TTL cache. Blocked agencies receive `403` with
   `LICENCE_NOT_ACTIVATED`, `LICENCE_SUSPENDED` or `LICENCE_EXPIRED`; expired
   licences are lazily marked `expired`.
4. Admin can suspend/reactivate, extend the licence, regenerate the key (resets
   activation and unlinks devices), reset the owner password, unlink devices and
   edit internal notes.

## Project structure

```
Smart-Logistics-Platform/
├── backend-node/              # Express API + Socket.IO
│   ├── controllers/           # auth, admin, licence, lorries, drivers, trips, tracking, ...
│   ├── middleware/            # JWT auth, RBAC, licence + password-change guards
│   ├── routes/                # /api/admin, /api/license, /api/auth, /api/lorries, ...
│   ├── services/              # agencyService (keys/HMAC), licenceService (cache/expiry)
│   ├── migrations/            # 001..006 (run in order in Supabase SQL editor)
│   ├── scripts/tenant-isolation-check.js
│   └── server.js
├── engine-python/             # FastAPI route optimizer (unchanged)
├── frontend-web/              # React + Vite; two build targets from one source
│   ├── src/admin/             # Admin console (AdminApp entry)
│   ├── src/agency/            # Agency workspace (AgencyApp entry)
│   ├── src/services/          # api.js, config.js, session.js, websocket.js
│   └── vercel.json
├── electron/                  # LogiX Agency Windows desktop shell
│   ├── main.js                # Single-instance, sandboxed window, safeStorage, updater
│   ├── preload.js             # window.logixDesktop bridge
│   └── build/icon.ico|png
├── driver-app/                # Expo Android driver app (licence + password enforcement)
└── .github/workflows/         # logix-ci.yml + release-desktop.yml (tag v*)
```

## Database migrations

Run in order in the Supabase SQL Editor (all are idempotent and can be re-run):

1. `backend-node/migrations/001_schema.sql`
2. `backend-node/migrations/002_add_password_hash.sql`
3. `backend-node/migrations/003_port_operations_extended.sql` (historical; table kept)
4. `backend-node/migrations/004_password_reset_tokens.sql`
5. `backend-node/migrations/005_schema_sync.sql`
6. `backend-node/migrations/006_agencies_licence.sql` — creates `agencies`,
   `licence_activations`, adds `users.agency_id`, `must_change_password`,
   `last_login_at`, new role constraint, maps legacy carriers/companies to
   `agency_owner` with one agency per carrier and backfills `agency_id`.

## Environment variables

### Render — `backend-node`

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Supabase Session Pooler connection string |
| `JWT_SECRET` | Yes | Long random secret for access/refresh tokens |
| `LICENCE_PEPPER` | Yes in production | HMAC pepper for licence keys; server exits if missing when `NODE_ENV=production` |
| `NODE_ENV` | Yes | `production` on Render |
| `PYTHON_ENGINE_URL` | No | Optimization engine URL; falls back if unreachable |
| `CORS_ORIGINS` | Recommended | Comma-separated Vercel URLs (admin + agency) |
| `FRONTEND_URL` | Recommended | Password-reset link base URL (e.g. the agency Vercel URL) |
| `PORT` | No | Render sets this automatically |

Generate a pepper with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Vercel — two projects from the same repo (`frontend-web/`)

Create **two Vercel projects** with Root Directory `frontend-web`, Framework
Preset Vite, Output Directory `dist`:

| Setting | Admin project | Agency project |
|---|---|---|
| Build Command | `npm run build:admin` | `npm run build:agency` |
| Env `VITE_APP_TARGET` | `admin` | `agency` |
| Env `VITE_API_URL` | `https://<your-render-service>.onrender.com/api` | same |
| Env `VITE_SOCKET_URL` | optional (derived from API URL) | optional |

Both builds share the same source; the unused target is aliased away at build
time so admin bundles contain no agency pages (and vice versa).

### Local frontend (`frontend-web/.env`)

```bash
VITE_API_URL=http://localhost:4000/api
# VITE_APP_TARGET is set by the npm scripts / --mode admin|agency
```

### Driver app (`driver-app/.env`)

```bash
EXPO_PUBLIC_API_URL=http://<your-lan-ip>:4000/api   # default: Render URL
EXPO_PUBLIC_SOCKET_URL=http://<your-lan-ip>:4000    # optional
```

## Local development

```bash
# 1. Backend
cd backend-node
cp .env.example .env      # fill DATABASE_URL, JWT_SECRET, LICENCE_PEPPER
npm install
npm run dev               # http://localhost:4000

# 2. Admin console (separate terminal)
cd frontend-web
npm install
npm run dev:admin         # http://localhost:5173

# 3. Agency workspace
cd frontend-web
npm run dev:agency        # http://localhost:5173

# 4. Python optimizer (optional)
cd engine-python && pip install -r requirements.txt && python main.py

# 5. Driver app (Expo)
cd driver-app && npm install && npx expo start
```

Checks:

```bash
cd backend-node && node scripts/tenant-isolation-check.js
cd frontend-web && npm run lint && npm run build:admin && npm run build:agency
```

## Desktop app (Windows `.exe`)

The Electron app bundles the agency build (`VITE_APP_TARGET=agency`, relative
base for `file://`, hash router) with `contextIsolation: true`,
`nodeIntegration: false`, sandbox enabled, no remote module, external links in
the system browser, single-instance lock, tokens encrypted with Electron
`safeStorage` (localStorage fallback), runtime server URL override in
**Server settings**, and auto-updates via `electron-updater` from public GitHub
Releases.

From the repository root (`Smart-Logistics-Platform/`):

```powershell
cd frontend-web
npm ci
cd ..\electron
npm ci
npm run build:desktop
```

`npm run build:desktop` builds the agency renderer into `electron/renderer` and
runs electron-builder (NSIS, x64, per-user, desktop shortcut) producing:

```
electron/dist-desktop/LogiX-Agency-Setup-1.0.0.exe
electron/dist-desktop/latest.yml
```

To override the built-in API URL, set `VITE_API_URL` before the build, or use
**Server settings** inside the app at runtime (stored in the user profile).

### Releasing and auto-updates

Push a version tag matching `electron/package.json`:

```bash
git tag v1.0.0
git push origin v1.0.0
```

`.github/workflows/release-desktop.yml` builds on `windows-latest` and publishes
the installer, `latest.yml` and blockmap to GitHub Releases. Installed apps check
public GitHub Releases for updates on launch.

### Windows SmartScreen

The installer is not code-signed (free tier), so Windows SmartScreen may show
"Windows protected your PC". Click **More info → Run anyway** to install.

## API summary

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login`, `/refresh`, `/change-password`, `/forgot-password`, `/reset-password`, `GET /api/auth/me` (self-registration disabled) |
| Admin (admin only) | `GET /api/admin/summary`, `GET/POST /api/admin/agencies`, `GET/PATCH /api/admin/agencies/:id`, `/status`, `/extend-licence`, `/regenerate-key`, `/reset-owner-password`, `/unlink-devices` |
| Licence | `POST /api/license/activate` (`agency_owner`, after password change; rate-limited) |
| Agency data (licence + tenant scoped) | `/api/lorries`, `/api/drivers`, `/api/trips`, `/api/trip-assignments`, `/api/expiry-alerts`, `/api/tracking/live-fleet`, `/api/trucks`, `/api/users/drivers`, `/api/users/staff`, `/api/cargo` |

All agency data queries are scoped by `req.user.agency_id`. Run
`node backend-node/scripts/tenant-isolation-check.js` (requires the API running)
to verify 134 cross-tenant and licence checks.

### Socket.IO events

| Event | Direction | Description |
|---|---|---|
| `join_trip` / `join_agency` | Client → Server | Join tenant-scoped room (validated against agency) |
| `driver_location_update` | Client → Server | Driver GPS update |
| `location_changed` | Server → Client | Trip location broadcast |
| `fleet_location_update` | Server → Client | Agency room fleet location |
| `expiry_alert` | Server → Client | Agency expiry alerts |

Handshake errors include `TOKEN_MISSING`, `TOKEN_EXPIRED`, `TOKEN_INVALID`,
`PASSWORD_CHANGE_REQUIRED`, `LICENCE_NOT_ACTIVATED`, `LICENCE_SUSPENDED`,
`LICENCE_EXPIRED`.

## License

MIT
