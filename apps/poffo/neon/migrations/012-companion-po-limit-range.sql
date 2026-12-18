ALTER TABLE companion_daily_po_limits
  DROP CONSTRAINT companion_daily_po_limits_daily_limit_check,
  ADD CONSTRAINT companion_daily_po_limits_daily_limit_check
    CHECK (daily_limit BETWEEN -1 AND 50000);
