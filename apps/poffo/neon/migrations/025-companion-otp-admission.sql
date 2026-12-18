CREATE TABLE IF NOT EXISTS companion_otp_admission (
  token_hash text PRIMARY KEY,
  email_hash text NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS companion_otp_admission_expires_at
  ON companion_otp_admission (expires_at);
