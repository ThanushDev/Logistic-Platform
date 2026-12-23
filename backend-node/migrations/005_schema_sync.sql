-- 005_schema_sync.sql
-- Non-destructive, idempotent schema sync for the live legacy schema.
-- Run in the Supabase SQL Editor (after 001-004, or standalone on the live DB).
--
-- The live database uses integer primary keys and varchar status/role columns.
-- This migration keeps those types intact and only adds missing columns,
-- tables, indexes, triggers, and widened checks so every API endpoint works.
-- It is safe to run multiple times.

-- ---------------------------------------------------------------------------
-- 0. Shared updated_at trigger function
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 1. Users: profile, agency, password reset, and role check
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE users ADD COLUMN IF NOT EXISTS agency_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_agency_admin BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS license_image_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires TIMESTAMPTZ;

-- Legacy check allowed admin/company/carrier/driver; include shipper too.
-- (Only applies when role is a text column; on UUID/enum schemas this is skipped.)
DO $$
DECLARE role_type TEXT;
BEGIN
  SELECT data_type INTO role_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'role';

  IF role_type IN ('character varying', 'text') THEN
    IF EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'users'::regclass AND conname = 'users_role_check'
    ) THEN
      ALTER TABLE users DROP CONSTRAINT users_role_check;
    END IF;
    ALTER TABLE users ADD CONSTRAINT users_role_check
      CHECK (role IN ('admin', 'company', 'carrier', 'shipper', 'driver'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_users_agency ON users(agency_id);
CREATE INDEX IF NOT EXISTS idx_users_reset_token_hash
  ON users(reset_token_hash)
  WHERE reset_token_hash IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Trucks: registration/profile columns + updated_at
-- ---------------------------------------------------------------------------
ALTER TABLE trucks ADD COLUMN IF NOT EXISTS registration_number TEXT;
ALTER TABLE trucks ADD COLUMN IF NOT EXISTS make TEXT;
ALTER TABLE trucks ADD COLUMN IF NOT EXISTS model TEXT;
ALTER TABLE trucks ADD COLUMN IF NOT EXISTS year INTEGER;
ALTER TABLE trucks ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_trucks_registration_number
  ON trucks(registration_number)
  WHERE registration_number IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 3. Cargo orders: addresses, scheduling, notes, updated_at
-- ---------------------------------------------------------------------------
ALTER TABLE cargo_orders ADD COLUMN IF NOT EXISTS pickup_address TEXT;
ALTER TABLE cargo_orders ADD COLUMN IF NOT EXISTS dropoff_address TEXT;
ALTER TABLE cargo_orders ADD COLUMN IF NOT EXISTS scheduled_pickup TIMESTAMPTZ;
ALTER TABLE cargo_orders ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE cargo_orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- ---------------------------------------------------------------------------
-- 4. Trips: updated_at + widen status check for app statuses
-- ---------------------------------------------------------------------------
ALTER TABLE trips ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

DO $$
DECLARE status_type TEXT;
BEGIN
  SELECT data_type INTO status_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'trips' AND column_name = 'status';

  IF status_type IN ('character varying', 'text') THEN
    IF EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'trips'::regclass AND conname = 'trips_status_check'
    ) THEN
      ALTER TABLE trips DROP CONSTRAINT trips_status_check;
    END IF;
    ALTER TABLE trips ADD CONSTRAINT trips_status_check
      CHECK (status IN ('scheduled', 'active', 'completed', 'planned', 'in_progress', 'cancelled'));
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Trip <-> cargo mapping uniqueness used by ON CONFLICT / indexes
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_tcm_trip_cargo_unique
  ON trip_cargo_mapping(trip_id, cargo_order_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tcm_trip_sequence_unique
  ON trip_cargo_mapping(trip_id, delivery_sequence);

-- ---------------------------------------------------------------------------
-- 6. Extended port operations tables (match live integer key types)
-- ---------------------------------------------------------------------------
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

CREATE TABLE IF NOT EXISTS lorries (
  id                      SERIAL PRIMARY KEY,
  agency_id               INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  registration_number     VARCHAR(20) NOT NULL UNIQUE,
  chassis_number          VARCHAR(50) NOT NULL UNIQUE,
  trailer_size            VARCHAR(20),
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

CREATE INDEX IF NOT EXISTS idx_lorries_agency         ON lorries(agency_id);
CREATE INDEX IF NOT EXISTS idx_lorries_reg_no         ON lorries(registration_number);
CREATE INDEX IF NOT EXISTS idx_lorries_chassis        ON lorries(chassis_number);
CREATE INDEX IF NOT EXISTS idx_lorries_status         ON lorries(status);
CREATE INDEX IF NOT EXISTS idx_lorries_revenue_expiry ON lorries(revenue_license_expiry);
CREATE INDEX IF NOT EXISTS idx_lorries_emission_expiry ON lorries(emission_test_expiry);
CREATE INDEX IF NOT EXISTS idx_lorries_location       ON lorries USING GIST (current_location);

CREATE TABLE IF NOT EXISTS drivers (
  id                         SERIAL PRIMARY KEY,
  agency_id                  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id                    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name                       TEXT NOT NULL,
  phone                      TEXT NOT NULL,
  driving_license_image_url  TEXT,
  license_expiry             DATE NOT NULL,
  status                     driver_status NOT NULL DEFAULT 'active',
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_drivers_agency     ON drivers(agency_id);
CREATE INDEX IF NOT EXISTS idx_drivers_user       ON drivers(user_id);
CREATE INDEX IF NOT EXISTS idx_drivers_status     ON drivers(status);
CREATE INDEX IF NOT EXISTS idx_drivers_lic_expiry ON drivers(license_expiry);

CREATE TABLE IF NOT EXISTS trip_assignments (
  id           SERIAL PRIMARY KEY,
  trip_id      INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  lorry_id     INTEGER NOT NULL REFERENCES lorries(id) ON DELETE CASCADE,
  driver_id    INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  agency_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status       trip_assignment_status NOT NULL DEFAULT 'planned',
  start_time   TIMESTAMPTZ,
  end_time     TIMESTAMPTZ,
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_assignments_trip   ON trip_assignments(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_assignments_lorry  ON trip_assignments(lorry_id);
CREATE INDEX IF NOT EXISTS idx_trip_assignments_driver ON trip_assignments(driver_id);
CREATE INDEX IF NOT EXISTS idx_trip_assignments_agency ON trip_assignments(agency_id);
CREATE INDEX IF NOT EXISTS idx_trip_assignments_status ON trip_assignments(status);

-- One planned/active assignment per lorry and per driver. Index names match
-- the constraint names checked by tripAssignmentController.
CREATE UNIQUE INDEX IF NOT EXISTS trip_assignments_lorry_id_status_key
  ON trip_assignments(lorry_id)
  WHERE status IN ('planned', 'active');
CREATE UNIQUE INDEX IF NOT EXISTS trip_assignments_driver_id_status_key
  ON trip_assignments(driver_id)
  WHERE status IN ('planned', 'active');

CREATE TABLE IF NOT EXISTS expiry_alerts (
  id                 SERIAL PRIMARY KEY,
  agency_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type        TEXT NOT NULL,
  entity_id          INTEGER NOT NULL,
  alert_type         expiry_alert_type NOT NULL,
  expiry_date        DATE NOT NULL,
  days_until_expiry  INTEGER NOT NULL,
  channel            expiry_alert_channel NOT NULL,
  recipient          TEXT NOT NULL,
  message            TEXT NOT NULL,
  sent_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered          BOOLEAN DEFAULT FALSE,
  error_message      TEXT
);

CREATE INDEX IF NOT EXISTS idx_expiry_alerts_agency   ON expiry_alerts(agency_id);
CREATE INDEX IF NOT EXISTS idx_expiry_alerts_entity   ON expiry_alerts(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_expiry_alerts_type     ON expiry_alerts(alert_type);
CREATE INDEX IF NOT EXISTS idx_expiry_alerts_sent_at  ON expiry_alerts(sent_at DESC);

-- ---------------------------------------------------------------------------
-- 7. updated_at triggers (idempotent)
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_trucks_updated_at ON trucks;
CREATE TRIGGER trg_trucks_updated_at
  BEFORE UPDATE ON trucks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_cargo_updated_at ON cargo_orders;
CREATE TRIGGER trg_cargo_updated_at
  BEFORE UPDATE ON cargo_orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_trips_updated_at ON trips;
CREATE TRIGGER trg_trips_updated_at
  BEFORE UPDATE ON trips
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_gate_passes_updated_at ON gate_passes;
CREATE TRIGGER trg_gate_passes_updated_at
  BEFORE UPDATE ON gate_passes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_lorries_updated_at ON lorries;
CREATE TRIGGER trg_lorries_updated_at
  BEFORE UPDATE ON lorries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_drivers_updated_at ON drivers;
CREATE TRIGGER trg_drivers_updated_at
  BEFORE UPDATE ON drivers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_trip_assignments_updated_at ON trip_assignments;
CREATE TRIGGER trg_trip_assignments_updated_at
  BEFORE UPDATE ON trip_assignments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
