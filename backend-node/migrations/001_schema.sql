-- Smart Logistics Platform - Database Schema
-- Run this migration in the Supabase SQL Editor
-- Requires PostGIS extension enabled in Supabase project settings

-- ──────────────────────────────────────────────
-- 0. Enable PostGIS (must be enabled in Supabase dashboard first)
-- ──────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ──────────────────────────────────────────────
-- 1. ENUM Types
-- ──────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'shipper', 'carrier', 'driver');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE truck_status AS ENUM ('available', 'on_trip', 'maintenance');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE cargo_status AS ENUM ('pending', 'assigned', 'in_transit', 'delivered', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE trip_status AS ENUM ('planned', 'in_progress', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────
-- 2. Users
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  role        user_role NOT NULL DEFAULT 'driver',
  phone       TEXT,
  avatar_url  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ──────────────────────────────────────────────
-- 3. Trucks
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trucks (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  carrier_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  registration_number TEXT NOT NULL UNIQUE,
  make                TEXT,
  model               TEXT,
  year                INTEGER,
  max_weight_kg       NUMERIC(10,2) NOT NULL,
  max_volume_cbm      NUMERIC(10,2) NOT NULL,
  current_location    GEOMETRY(Point, 4326),
  status              truck_status NOT NULL DEFAULT 'available',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ──────────────────────────────────────────────
-- 4. Cargo Orders
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cargo_orders (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shipper_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pickup_location   GEOMETRY(Point, 4326) NOT NULL,
  dropoff_location  GEOMETRY(Point, 4326) NOT NULL,
  pickup_address    TEXT NOT NULL,
  dropoff_address   TEXT NOT NULL,
  weight_kg         NUMERIC(10,2) NOT NULL,
  volume_cbm        NUMERIC(10,2) NOT NULL DEFAULT 0,
  status            cargo_status NOT NULL DEFAULT 'pending',
  scheduled_pickup  TIMESTAMPTZ,
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ──────────────────────────────────────────────
-- 5. Trips
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trips (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  truck_id    UUID NOT NULL REFERENCES trucks(id) ON DELETE CASCADE,
  driver_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_time  TIMESTAMPTZ,
  end_time    TIMESTAMPTZ,
  route_line  GEOMETRY(LineString, 4326),
  status      trip_status NOT NULL DEFAULT 'planned',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ──────────────────────────────────────────────
-- 6. Trip <-> Cargo Mapping (junction with ordering)
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS trip_cargo_mapping (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id           UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  cargo_order_id    UUID NOT NULL REFERENCES cargo_orders(id) ON DELETE CASCADE,
  delivery_sequence INTEGER NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (trip_id, delivery_sequence),
  UNIQUE (trip_id, cargo_order_id)
);

-- ──────────────────────────────────────────────
-- 7. Indexes (performance, spatial, etc.)
-- ──────────────────────────────────────────────
-- Foreign-key indexes
CREATE INDEX IF NOT EXISTS idx_trucks_carrier    ON trucks(carrier_id);
CREATE INDEX IF NOT EXISTS idx_cargo_shipper     ON cargo_orders(shipper_id);
CREATE INDEX IF NOT EXISTS idx_trips_truck       ON trips(truck_id);
CREATE INDEX IF NOT EXISTS idx_trips_driver      ON trips(driver_id);
CREATE INDEX IF NOT EXISTS idx_tcm_trip          ON trip_cargo_mapping(trip_id);
CREATE INDEX IF NOT EXISTS idx_tcm_cargo         ON trip_cargo_mapping(cargo_order_id);

-- Spatial indexes (PostGIS GIST)
CREATE INDEX IF NOT EXISTS idx_trucks_location    ON trucks USING GIST (current_location);
CREATE INDEX IF NOT EXISTS idx_cargo_pickup       ON cargo_orders USING GIST (pickup_location);
CREATE INDEX IF NOT EXISTS idx_cargo_dropoff      ON cargo_orders USING GIST (dropoff_location);
CREATE INDEX IF NOT EXISTS idx_trips_route        ON trips USING GIST (route_line);

-- Status + time indexes for common queries
CREATE INDEX IF NOT EXISTS idx_cargo_status       ON cargo_orders(status);
CREATE INDEX IF NOT EXISTS idx_trips_status       ON trips(status);
CREATE INDEX IF NOT EXISTS idx_cargo_created      ON cargo_orders(created_at DESC);

-- ──────────────────────────────────────────────
-- 8. Automatic updated_at trigger
-- ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN
  CREATE TRIGGER trg_users_updated_at  BEFORE UPDATE ON users           FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  CREATE TRIGGER trg_trucks_updated_at BEFORE UPDATE ON trucks          FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  CREATE TRIGGER trg_cargo_updated_at  BEFORE UPDATE ON cargo_orders    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
  CREATE TRIGGER trg_trips_updated_at  BEFORE UPDATE ON trips           FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────
-- 9. Row-Level Security (Supabase / Postgres)
-- ──────────────────────────────────────────────
ALTER TABLE users              ENABLE ROW LEVEL SECURITY;
ALTER TABLE trucks             ENABLE ROW LEVEL SECURITY;
ALTER TABLE cargo_orders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips              ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_cargo_mapping ENABLE ROW LEVEL SECURITY;

-- Users: admins see all; users see own record
CREATE POLICY users_self_access ON users
  USING (id = auth.uid() OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin'));

-- Trucks: carriers see own; admins see all
CREATE POLICY trucks_carrier_access ON trucks
  USING (carrier_id = auth.uid() OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin'));

-- Cargo Orders: shipper sees own; carrier/driver see assigned; admin sees all
CREATE POLICY cargo_access ON cargo_orders
  USING (
    shipper_id = auth.uid()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    OR id IN (
      SELECT cargo_order_id FROM trip_cargo_mapping WHERE trip_id IN (
        SELECT id FROM trips WHERE driver_id = auth.uid()
      )
    )
  );

-- Trips: driver sees own; carrier sees own trucks; admin sees all
CREATE POLICY trips_access ON trips
  USING (
    driver_id = auth.uid()
    OR truck_id IN (SELECT id FROM trucks WHERE carrier_id = auth.uid())
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );

-- Trip_Cargo_Mapping: inherits trip visibility
CREATE POLICY tcm_access ON trip_cargo_mapping
  USING (
    trip_id IN (SELECT id FROM trips WHERE driver_id = auth.uid())
    OR trip_id IN (SELECT id FROM trips WHERE truck_id IN (SELECT id FROM trucks WHERE carrier_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );

-- ──────────────────────────────────────────────
-- 10. Helper view: active trips with cargo details
-- ──────────────────────────────────────────────
CREATE OR REPLACE VIEW v_active_trips AS
SELECT
  t.id              AS trip_id,
  t.status          AS trip_status,
  t.start_time,
  t.end_time,
  trk.registration_number,
  trk.current_location,
  d.name            AS driver_name,
  d.phone           AS driver_phone,
  json_agg(
    json_build_object(
      'order_id',    co.id,
      'pickup',      json_build_object('address', co.pickup_address, 'location', ST_AsGeoJSON(co.pickup_location)::jsonb),
      'dropoff',     json_build_object('address', co.dropoff_address, 'location', ST_AsGeoJSON(co.dropoff_location)::jsonb),
      'weight_kg',   co.weight_kg,
      'sequence',    tcm.delivery_sequence,
      'status',      co.status
    ) ORDER BY tcm.delivery_sequence
  ) AS cargo_manifest
FROM trips t
JOIN trucks trk           ON trk.id = t.truck_id
JOIN users d              ON d.id = t.driver_id
JOIN trip_cargo_mapping tcm ON tcm.trip_id = t.id
JOIN cargo_orders co      ON co.id = tcm.cargo_order_id
WHERE t.status IN ('planned', 'in_progress')
GROUP BY t.id, t.status, t.start_time, t.end_time,
         trk.registration_number, trk.current_location,
         d.name, d.phone;
