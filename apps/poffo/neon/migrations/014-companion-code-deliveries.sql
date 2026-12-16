CREATE TABLE IF NOT EXISTS companion_code_deliveries (
  mailbox_hash text PRIMARY KEY,
  address_hash text NOT NULL,
  reservation uuid,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS companion_code_deliveries_expires_at
  ON companion_code_deliveries (expires_at);
