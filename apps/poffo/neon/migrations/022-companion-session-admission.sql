CREATE TABLE IF NOT EXISTS companion_session_admission (
  session_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS companion_session_admission_expires_at
  ON companion_session_admission (expires_at);
