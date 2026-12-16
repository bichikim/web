CREATE TABLE companion_daily_po_limits (
  scope text PRIMARY KEY,
  daily_limit integer NOT NULL CHECK (daily_limit BETWEEN -1 AND 3000),
  CHECK (scope <> 'default' OR daily_limit >= 0)
);

INSERT INTO companion_daily_po_limits (scope, daily_limit)
SELECT scope, CASE WHEN daily_limit < 0 THEN daily_limit ELSE daily_limit * 3 END
FROM companion_daily_limits;

CREATE TABLE companion_daily_po_usage (
  account_key text PRIMARY KEY,
  spent bigint NOT NULL DEFAULT 0 CHECK (spent >= 0),
  expires_at timestamptz NOT NULL,
  reservation uuid,
  lease_until timestamptz
);
