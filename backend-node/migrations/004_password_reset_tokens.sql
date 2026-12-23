-- Password reset tokens: only a SHA-256 hash of the emailed token is stored.
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expires TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_reset_token_hash
  ON users (reset_token_hash)
  WHERE reset_token_hash IS NOT NULL;
