CREATE TABLE IF NOT EXISTS companion_daily_limits (
  scope text PRIMARY KEY,
  daily_limit integer NOT NULL CHECK (daily_limit BETWEEN -1 AND 1000),
  CHECK (scope <> 'default' OR daily_limit >= 0)
);
