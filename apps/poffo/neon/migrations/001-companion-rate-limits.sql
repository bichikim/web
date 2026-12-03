CREATE TABLE IF NOT EXISTS companion_rate_limits (
  key_hash text PRIMARY KEY,
  count integer NOT NULL CHECK (count > 0),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS companion_rate_limits_expires_at
  ON companion_rate_limits (expires_at);
