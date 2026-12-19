CREATE SCHEMA IF NOT EXISTS castline;

CREATE TABLE IF NOT EXISTS castline.rooms (
  scope text NOT NULL,
  code text NOT NULL,
  watch_key text NOT NULL,
  creator text NOT NULL,
  expires_at bigint NOT NULL,
  waiting boolean NOT NULL,
  state jsonb NOT NULL,
  PRIMARY KEY (scope, code),
  UNIQUE (scope, watch_key)
);

CREATE INDEX IF NOT EXISTS castline_room_expiry ON castline.rooms (scope, expires_at);
CREATE INDEX IF NOT EXISTS castline_room_creator ON castline.rooms (scope, creator);

CREATE TABLE IF NOT EXISTS castline.turn_waits (
  scope text NOT NULL,
  code text NOT NULL,
  side text NOT NULL,
  caller text NOT NULL,
  lease_id uuid NOT NULL,
  expires_at bigint NOT NULL,
  PRIMARY KEY (scope, code, side),
  FOREIGN KEY (scope, code) REFERENCES castline.rooms (scope, code) ON DELETE CASCADE
);
