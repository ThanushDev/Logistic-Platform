-- ──────────────────────────────────────────────
-- Phase 5: Extended Port Operations - Agencies, Lorries, Drivers, Trip Assignments, Expiry Alerts
-- Run this migration after 001_schema.sql, 002_add_password_hash.sql, and port_module.sql
-- ──────────────────────────────────────────────

-- ──────────────────────────────────────────────
-- 1. ENUM Types
-- ──────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE lorry_status AS ENUM ('active', 'maintenance', 'retired', 'in_transit');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE driver_status AS ENUM ('active', 'on_leave', 'suspended', 'inactive');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE trip_assignment_status AS ENUM ('planned', 'active', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE expiry_alert_type AS ENUM ('revenue_license', 'emission_test', 'driving_license');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE expiry_alert_channel AS ENUM ('sms', 'websocket', 'email');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────
-- 2. Agencies (Transport Companies)
-- ──────────────────────────────────────────────
-- We extend the existing users table concept. Carriers ARE agencies.
-- Add agency_id to users for sub-accounts (drivers, staff under agency)
ALTER TABLE users ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_agency_admin BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS license_image_url TEXT;

-- Index for agency queries
CREATE INDEX IF NOT EXISTS idx_users_agency ON users(agency_id);
CREATE INDEX IF NOT EXISTS idx_users_is_agency_admin ON users(is_agency_admin);

-- ──────────────────────────────────────────────
-- 3. Lorries (Extended Truck Entity)
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lorries (
  id                      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agency_id               UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  registration_number     VARCHAR(20) NOT NULL UNIQUE,
  chassis_number          VARCHAR(50) NOT NULL UNIQUE,
  trailer_size            VARCHAR(20), -- e.g., '20ft', '40ft', '40ft HC'
  owner_name              TEXT NOT NULL,
  owner_phone             TEXT NOT NULL,
  lorry_model             TEXT,
  revenue_license_expiry  DATE NOT NULL,
  emission_test_expiry    DATE NOT NULL,
  status                  lorry_status NOT NULL DEFAULT 'active',
  current_location        GEOMETRY(Point, 4326),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for lorries
CREATE INDEX IF NOT EXISTS idx_lorries_agency        ON lorries(agency_id);
CREATE INDEX IF NOT EXISTS idx_lorries_reg_no        ON lorries(registration_number);
CREATE INDEX IF NOT EXISTS idx_lorries_chassis       ON lorries(chassis_number);
CREATE INDEX IF NOT EXISTS idx_lorries_status        ON lorries(status);
CREATE INDEX IF NOT EXISTS idx_lorries_revenue_expiry ON lorries(revenue_license_expiry);
CREATE INDEX IF NOT EXISTS idx_lorries_emission_expiry ON lorries(emission_test_expiry);
CREATE INDEX IF NOT EXISTS idx_lorries_location      ON lorries USING GIST (current_location);

-- ──────────────────────────────────────────────
-- 4. Drivers (Extended Driver Entity)
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS drivers (
  id                     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agency_id              UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id                UUID REFERENCES users(id) ON DELETE SET NULL, -- Link to user account if they have login
  name                   TEXT NOT NULL,
  phone                  TEXT NOT NULL,
  driving_license_image_url TEXT,
  license_expiry         DATE NOT NULL,
  status                 driver_status NOT NULL DEFAULT 'active',
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for drivers
CREATE INDEX IF NOT EXISTS idx_drivers_agency     ON drivers(agency_id);
CREATE INDEX IF NOT EXISTS idx_drivers_user       ON drivers(user_id);
CREATE INDEX IF NOT EXISTS idx_drivers_status     ON drivers(status);
CREATE INDEX IF NOT EXISTS idx_drivers_lic_expiry ON drivers(license_expiry);

-- ──────────────────────────────────────────────
-- 5. Trip Assignments (Dynamic Driver-Lorry Mapping)
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trip_assignments (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id               UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  lorry_id              UUID NOT NULL REFERENCES lorries(id) ON DELETE CASCADE,
  driver_id             UUID NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  agency_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by           UUID NOT NULL REFERENCES users(id) ON DELETE SET NULL, -- Who created the assignment
  status                trip_assignment_status NOT NULL DEFAULT 'planned',
  start_time            TIMESTAMPTZ,
  end_time              TIMESTAMPTZ,
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Ensure one active assignment per lorry/driver at a time
  UNIQUE (lorry_id, status) WHERE status IN ('planned', 'active'),
  UNIQUE (driver_id, status) WHERE status IN ('planned', 'active')
);

-- Indexes for trip assignments
CREATE INDEX IF NOT EXISTS idx_trip_assignments_trip   ON trip_assignments(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_assignments_lorry  ON trip_assignments(lorry_id);
CREATE INDEX IF NOT EXISTS idx_trip_assignments_driver ON trip_assignments(driver_id);
CREATE INDEX IF NOT EXISTS idx_trip_assignments_agency ON trip_assignments(agency_id);
CREATE INDEX IF NOT EXISTS idx_trip_assignments_status ON trip_assignments(status);

-- ──────────────────────────────────────────────
-- 6. Expiry Alerts Log
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS expiry_alerts (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  agency_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type     TEXT NOT NULL, -- 'lorry' or 'driver'
  entity_id       UUID NOT NULL,
  alert_type      expiry_alert_type NOT NULL,
  expiry_date     DATE NOT NULL,
  days_until_expiry INTEGER NOT NULL,
  channel         expiry_alert_channel NOT NULL,
  recipient       TEXT NOT NULL, -- phone number or user id
  message         TEXT NOT NULL,
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered       BOOLEAN DEFAULT FALSE,
  error_message   TEXT
);

-- Indexes for expiry alerts
CREATE INDEX IF NOT EXISTS idx_expiry_alerts_agency   ON expiry_alerts(agency_id);
CREATE INDEX IF NOT EXISTS idx_expiry_alerts_entity   ON expiry_alerts(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_expiry_alerts_type     ON expiry_alerts(alert_type);
CREATE INDEX IF NOT EXISTS idx_expiry_alerts_sent_at  ON expiry_alerts(sent_at DESC);

-- ──────────────────────────────────────────────
-- 7. Automatic updated_at triggers
-- ──────────────────────────────────────────────
DO $$ BEGIN
  CREATE TRIGGER trg_lorries_updated_at
    BEFORE UPDATE ON lorries
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_drivers_updated_at
    BEFORE UPDATE ON drivers
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_trip_assignments_updated_at
    BEFORE UPDATE ON trip_assignments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────
-- 8. Row-Level Security
-- ──────────────────────────────────────────────
ALTER TABLE lorries ENABLE ROW LEVEL SECURITY;
ALTER TABLE drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE expiry_alerts ENABLE ROW LEVEL SECURITY;

-- Lorries: Agency admins see their own; Port Admin sees all
CREATE POLICY lorries_agency_access ON lorries
  USING (
    agency_id = auth.uid()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );

-- Drivers: Agency admins see their own; Port Admin sees all
CREATE POLICY drivers_agency_access ON drivers
  USING (
    agency_id = auth.uid()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );

-- Trip Assignments: Agency admins see their own; Port Admin sees all
CREATE POLICY trip_assignments_agency_access ON trip_assignments
  USING (
    agency_id = auth.uid()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );

-- Expiry Alerts: Agency admins see their own; Port Admin sees all
CREATE POLICY expiry_alerts_agency_access ON expiry_alerts
  USING (
    agency_id = auth.uid()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );

-- ──────────────────────────────────────────────
-- 9. Helper Views
-- ──────────────────────────────────────────────

-- View: Active trip assignments with lorry and driver details
CREATE OR REPLACE VIEW v_active_trip_assignments AS
SELECT
  ta.id AS assignment_id,
  ta.trip_id,
  ta.lorry_id,
  ta.driver_id,
  ta.agency_id,
  ta.status AS assignment_status,
  ta.start_time,
  ta.end_time,
  l.registration_number AS lorry_reg_no,
  l.chassis_number,
  l.trailer_size,
  l.owner_name AS lorry_owner_name,
  l.owner_phone AS lorry_owner_phone,
  l.revenue_license_expiry,
  l.emission_test_expiry,
  d.name AS driver_name,
  d.phone AS driver_phone,
  d.license_expiry AS driver_license_expiry,
  d.driving_license_image_url,
  t.status AS trip_status,
  t.route_line
FROM trip_assignments ta
JOIN lorries l ON l.id = ta.lorry_id
JOIN drivers d ON d.id = ta.driver_id
JOIN trips t ON t.id = ta.trip_id
WHERE ta.status IN ('planned', 'active');

-- View: Expiring documents (next 30 days)
CREATE OR REPLACE VIEW v_expiring_documents AS
SELECT
  'lorry' AS entity_type,
  l.id AS entity_id,
  l.agency_id,
  'revenue_license' AS alert_type,
  l.revenue_license_expiry AS expiry_date,
  (l.revenue_license_expiry - CURRENT_DATE) AS days_until_expiry,
  l.owner_phone AS recipient,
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
  d.name AS reference
FROM drivers d
WHERE d.license_expiry <= CURRENT_DATE + INTERVAL '30 days'
  AND d.status = 'active';