-- 006_agencies_licence.sql
-- B2B SaaS agencies + licence enforcement. Non-destructive and idempotent.
-- Run in the Supabase SQL Editor after 001-005. Preserves legacy data and columns.
--
-- Notes:
--  * The live database uses integer primary keys and varchar status/role columns.
--  * Legacy agency_id columns on users/lorries/drivers/trip_assignments/expiry_alerts
--    referenced users(id). They are re-pointed to agencies(id) after backfilling.
--  * Legacy 'carrier'/'company' users become 'agency_owner' accounts of newly
--    created agencies; their drivers/lorries and related rows are re-linked.
--  * Legacy 'shipper', 'carrier', 'company' role values remain allowed by the DB
--    check so historical rows are never deleted or rejected.

-- ---------------------------------------------------------------------------
-- 0. Shared updated_at trigger function (also defined in 005)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 1. Agencies
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agencies (
  id                    SERIAL PRIMARY KEY,
  name                  TEXT NOT NULL,
  contact_email         VARCHAR(254) NOT NULL,
  phone                 VARCHAR(50),
  plan                  VARCHAR(32) NOT NULL DEFAULT 'starter',
  status                VARCHAR(32) NOT NULL DEFAULT 'pending_activation',
  licence_key_hash      VARCHAR(64),
  licence_activated_at  TIMESTAMPTZ,
  licence_expires_at    TIMESTAMPTZ,
  max_drivers           INTEGER NOT NULL DEFAULT 10,
  max_vehicles          INTEGER NOT NULL DEFAULT 10,
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE agencies ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS contact_email VARCHAR(254);
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS phone VARCHAR(50);
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS plan VARCHAR(32) NOT NULL DEFAULT 'starter';
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'pending_activation';
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS licence_key_hash VARCHAR(64);
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS licence_activated_at TIMESTAMPTZ;
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS licence_expires_at TIMESTAMPTZ;
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS max_drivers INTEGER NOT NULL DEFAULT 10;
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS max_vehicles INTEGER NOT NULL DEFAULT 10;
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE agencies ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'agencies'::regclass AND conname = 'agencies_status_check'
  ) THEN
    ALTER TABLE agencies DROP CONSTRAINT agencies_status_check;
  END IF;
  ALTER TABLE agencies ADD CONSTRAINT agencies_status_check
    CHECK (status IN ('pending_activation', 'active', 'suspended', 'expired'));
END $$;

-- ---------------------------------------------------------------------------
-- 2. Licence activations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS licence_activations (
  id            SERIAL PRIMARY KEY,
  agency_id     INTEGER NOT NULL REFERENCES agencies(id) ON DELETE CASCADE,
  device_label  VARCHAR(255),
  activated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agencies_status          ON agencies(status);
CREATE INDEX IF NOT EXISTS idx_agencies_contact_email   ON agencies(contact_email);
CREATE INDEX IF NOT EXISTS idx_licence_activations_agency
  ON licence_activations(agency_id);
CREATE INDEX IF NOT EXISTS idx_licence_activations_activated
  ON licence_activations(activated_at DESC);

-- ---------------------------------------------------------------------------
-- 3. Users: agency link + temporary password + last login
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS agency_id INTEGER;
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- ---------------------------------------------------------------------------
-- 4. Legacy entity agency_id columns + new scoping columns
-- ---------------------------------------------------------------------------
ALTER TABLE trucks       ADD COLUMN IF NOT EXISTS agency_id INTEGER;
ALTER TABLE cargo_orders ADD COLUMN IF NOT EXISTS agency_id INTEGER;
ALTER TABLE trips        ADD COLUMN IF NOT EXISTS agency_id INTEGER;

-- Drop legacy FKs from agency_id columns to users(id); data is remapped below.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conname
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f'
      AND c.connamespace = 'public'::regnamespace
      AND cl.relnamespace = 'public'::regnamespace
      AND cl.relname IN ('users', 'lorries', 'drivers', 'trip_assignments', 'expiry_alerts')
      AND a.attname = 'agency_id'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', r.tbl, r.conname);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Map legacy carrier/company accounts to agency_owner + agencies
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  u RECORD;
  aid INTEGER;
BEGIN
  FOR u IN
    SELECT id, name, email, phone, role, agency_id
    FROM users
    WHERE role IN ('carrier', 'company')
    ORDER BY id
  LOOP
    aid := NULL;

    IF u.agency_id IS NOT NULL AND EXISTS (SELECT 1 FROM agencies a WHERE a.id = u.agency_id) THEN
      aid := u.agency_id;
    ELSE
      INSERT INTO agencies (
        name, contact_email, phone, plan, status,
        licence_activated_at, licence_expires_at, notes
      )
      VALUES (
        COALESCE(NULLIF(trim(u.name), ''), 'Legacy Agency') || ' Agency',
        CASE
          WHEN u.email IS NOT NULL AND trim(u.email) <> '' THEN u.email
          ELSE 'legacy-' || u.id || '@logix.local'
        END,
        u.phone,
        'legacy',
        'active',
        now(),
        now() + INTERVAL '365 days',
        'Migrated from legacy ' || u.role || ' account #' || u.id
      )
      RETURNING id INTO aid;
    END IF;

    -- Re-link child rows that referenced the legacy carrier user id or an
    -- invalid old agency reference.
    UPDATE users
      SET agency_id = aid
      WHERE id <> u.id
        AND (
          agency_id = u.id
          OR (u.agency_id IS NOT NULL AND agency_id = u.agency_id
              AND NOT EXISTS (SELECT 1 FROM agencies a WHERE a.id = users.agency_id))
        );

    UPDATE lorries
      SET agency_id = aid
      WHERE agency_id = u.id
        OR (u.agency_id IS NOT NULL AND agency_id = u.agency_id
            AND NOT EXISTS (SELECT 1 FROM agencies a WHERE a.id = lorries.agency_id));

    UPDATE drivers
      SET agency_id = aid
      WHERE agency_id = u.id
        OR (u.agency_id IS NOT NULL AND agency_id = u.agency_id
            AND NOT EXISTS (SELECT 1 FROM agencies a WHERE a.id = drivers.agency_id));

    UPDATE trip_assignments
      SET agency_id = aid
      WHERE agency_id = u.id
        OR (u.agency_id IS NOT NULL AND agency_id = u.agency_id
            AND NOT EXISTS (SELECT 1 FROM agencies a WHERE a.id = trip_assignments.agency_id));

    UPDATE expiry_alerts
      SET agency_id = aid
      WHERE agency_id = u.id
        OR (u.agency_id IS NOT NULL AND agency_id = u.agency_id
            AND NOT EXISTS (SELECT 1 FROM agencies a WHERE a.id = expiry_alerts.agency_id));

    UPDATE users
      SET agency_id = aid,
          role = 'agency_owner'
      WHERE id = u.id;
  END LOOP;
END $$;

-- Safety net: any remaining agency_id values that do not exist in agencies
-- (for example orphaned legacy user references) get a legacy agency row so
-- the new foreign keys can be added without discarding data.
DO $$
DECLARE
  o RECORD;
  ref_user RECORD;
  aid INTEGER;
BEGIN
  FOR o IN
    SELECT DISTINCT old_id
    FROM (
      SELECT agency_id AS old_id FROM users            WHERE agency_id IS NOT NULL
      UNION
      SELECT agency_id FROM lorries                    WHERE agency_id IS NOT NULL
      UNION
      SELECT agency_id FROM drivers                    WHERE agency_id IS NOT NULL
      UNION
      SELECT agency_id FROM trip_assignments           WHERE agency_id IS NOT NULL
      UNION
      SELECT agency_id FROM expiry_alerts              WHERE agency_id IS NOT NULL
    ) vals
    WHERE NOT EXISTS (SELECT 1 FROM agencies a WHERE a.id = vals.old_id)
  LOOP
    ref_user := NULL;
    SELECT id, name, email, phone INTO ref_user FROM users WHERE id = o.old_id;

    INSERT INTO agencies (
      name, contact_email, phone, plan, status,
      licence_activated_at, licence_expires_at, notes
    )
    VALUES (
      CASE
        WHEN ref_user.id IS NOT NULL THEN
          COALESCE(NULLIF(trim(ref_user.name), ''), 'Legacy Agency') || ' Agency'
        ELSE 'Legacy Agency ' || o.old_id
      END,
      CASE
        WHEN ref_user.email IS NOT NULL AND trim(ref_user.email) <> '' THEN ref_user.email
        ELSE 'legacy-' || o.old_id || '@logix.local'
      END,
      ref_user.phone,
      'legacy',
      'active',
      now(),
      now() + INTERVAL '365 days',
      'Migrated legacy agency reference #' || o.old_id
    )
    RETURNING id INTO aid;

    UPDATE users            SET agency_id = aid WHERE agency_id = o.old_id;
    UPDATE lorries          SET agency_id = aid WHERE agency_id = o.old_id;
    UPDATE drivers          SET agency_id = aid WHERE agency_id = o.old_id;
    UPDATE trip_assignments SET agency_id = aid WHERE agency_id = o.old_id;
    UPDATE expiry_alerts    SET agency_id = aid WHERE agency_id = o.old_id;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 6. Re-add agency foreign keys against agencies(id)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'users'::regclass AND conname = 'users_agency_id_agencies_fkey'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_agency_id_agencies_fkey
      FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'lorries'::regclass AND conname = 'lorries_agency_id_agencies_fkey'
  ) THEN
    ALTER TABLE lorries
      ADD CONSTRAINT lorries_agency_id_agencies_fkey
      FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'drivers'::regclass AND conname = 'drivers_agency_id_agencies_fkey'
  ) THEN
    ALTER TABLE drivers
      ADD CONSTRAINT drivers_agency_id_agencies_fkey
      FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'trip_assignments'::regclass AND conname = 'trip_assignments_agency_id_agencies_fkey'
  ) THEN
    ALTER TABLE trip_assignments
      ADD CONSTRAINT trip_assignments_agency_id_agencies_fkey
      FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'expiry_alerts'::regclass AND conname = 'expiry_alerts_agency_id_agencies_fkey'
  ) THEN
    ALTER TABLE expiry_alerts
      ADD CONSTRAINT expiry_alerts_agency_id_agencies_fkey
      FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'trucks'::regclass AND conname = 'trucks_agency_id_agencies_fkey'
  ) THEN
    ALTER TABLE trucks
      ADD CONSTRAINT trucks_agency_id_agencies_fkey
      FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'cargo_orders'::regclass AND conname = 'cargo_orders_agency_id_agencies_fkey'
  ) THEN
    ALTER TABLE cargo_orders
      ADD CONSTRAINT cargo_orders_agency_id_agencies_fkey
      FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'trips'::regclass AND conname = 'trips_agency_id_agencies_fkey'
  ) THEN
    ALTER TABLE trips
      ADD CONSTRAINT trips_agency_id_agencies_fkey
      FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 7. Backfill new agency_id columns on trucks/cargo_orders/trips
-- ---------------------------------------------------------------------------
UPDATE trucks t
  SET agency_id = u.agency_id
  FROM users u
  WHERE t.carrier_id = u.id
    AND t.agency_id IS NULL
    AND u.agency_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM agencies a WHERE a.id = u.agency_id);

UPDATE trips t
  SET agency_id = trk.agency_id
  FROM trucks trk
  WHERE t.truck_id = trk.id
    AND t.agency_id IS NULL
    AND trk.agency_id IS NOT NULL;

UPDATE trips t
  SET agency_id = u.agency_id
  FROM users u
  WHERE t.driver_id = u.id
    AND t.agency_id IS NULL
    AND u.agency_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM agencies a WHERE a.id = u.agency_id);

UPDATE cargo_orders c
  SET agency_id = tr.agency_id
  FROM trip_cargo_mapping m
  JOIN trips tr ON tr.id = m.trip_id
  WHERE m.cargo_order_id = c.id
    AND c.agency_id IS NULL
    AND tr.agency_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 8. Widen user role check while keeping legacy role rows valid
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  role_type TEXT;
  r RECORD;
BEGIN
  SELECT data_type INTO role_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'role';

  IF role_type IN ('character varying', 'text') THEN
    -- Drop every check constraint on users that validates the role column,
    -- regardless of the legacy constraint name.
    FOR r IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'users'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%role%'
    LOOP
      EXECUTE format('ALTER TABLE users DROP CONSTRAINT IF EXISTS %I', r.conname);
    END LOOP;

    ALTER TABLE users ADD CONSTRAINT users_role_check
      CHECK (role IN ('admin', 'agency_owner', 'dispatcher', 'driver', 'carrier', 'company', 'shipper'));
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 9. Indexes + triggers
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_users_agency          ON users(agency_id);
CREATE INDEX IF NOT EXISTS idx_users_agency_role     ON users(agency_id, role);
CREATE INDEX IF NOT EXISTS idx_trucks_agency         ON trucks(agency_id);
CREATE INDEX IF NOT EXISTS idx_cargo_orders_agency   ON cargo_orders(agency_id);
CREATE INDEX IF NOT EXISTS idx_trips_agency          ON trips(agency_id);
CREATE INDEX IF NOT EXISTS idx_lorries_agency        ON lorries(agency_id);
CREATE INDEX IF NOT EXISTS idx_drivers_agency        ON drivers(agency_id);
CREATE INDEX IF NOT EXISTS idx_trip_assignments_agency ON trip_assignments(agency_id);
CREATE INDEX IF NOT EXISTS idx_expiry_alerts_agency  ON expiry_alerts(agency_id);

DROP TRIGGER IF EXISTS trg_agencies_updated_at ON agencies;
CREATE TRIGGER trg_agencies_updated_at
  BEFORE UPDATE ON agencies
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
