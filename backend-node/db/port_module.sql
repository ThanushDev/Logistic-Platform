-- ──────────────────────────────────────────────
-- Phase 4: Port Operations & Gate Pass (EIR) Module
-- Run this migration in the Supabase SQL Editor
-- (after 001_schema.sql and 002_add_password_hash.sql)
-- ──────────────────────────────────────────────

-- ──────────────────────────────────────────────
-- 1. ENUM Types
-- ──────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE pass_type AS ENUM ('import', 'export', 'empty_return');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE pass_status AS ENUM ('issued', 'gate_in', 'gate_out', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────
-- 2. Gate Passes (EIR)
--
-- Lifecycle: issued -> gate_in -> gate_out -> completed
-- (transitions are enforced at the API layer)
-- ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS gate_passes (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  container_no VARCHAR(11) NOT NULL,
  pass_type    pass_type NOT NULL DEFAULT 'import',
  status       pass_status NOT NULL DEFAULT 'issued',
  carrier_id   UUID REFERENCES users(id)  ON DELETE SET NULL,
  driver_id    UUID REFERENCES users(id)  ON DELETE SET NULL,
  truck_id     UUID REFERENCES trucks(id) ON DELETE SET NULL,
  qr_code_ref  VARCHAR(64) NOT NULL UNIQUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ──────────────────────────────────────────────
-- 3. Indexes
-- ──────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_gate_passes_driver    ON gate_passes(driver_id);
CREATE INDEX IF NOT EXISTS idx_gate_passes_carrier   ON gate_passes(carrier_id);
CREATE INDEX IF NOT EXISTS idx_gate_passes_truck     ON gate_passes(truck_id);
CREATE INDEX IF NOT EXISTS idx_gate_passes_status    ON gate_passes(status);
CREATE INDEX IF NOT EXISTS idx_gate_passes_container ON gate_passes(container_no);

-- ──────────────────────────────────────────────
-- 4. Automatic updated_at trigger
-- ──────────────────────────────────────────────
DO $$ BEGIN
  CREATE TRIGGER trg_gate_passes_updated_at
    BEFORE UPDATE ON gate_passes
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ──────────────────────────────────────────────
-- 5. Row-Level Security (consistent with core schema)
-- ──────────────────────────────────────────────
ALTER TABLE gate_passes ENABLE ROW LEVEL SECURITY;

CREATE POLICY gate_passes_access ON gate_passes
  USING (
    driver_id = auth.uid()
    OR carrier_id = auth.uid()
    OR EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
  );
