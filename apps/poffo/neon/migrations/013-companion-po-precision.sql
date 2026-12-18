ALTER TABLE companion_daily_po_usage
  ADD COLUMN api_spent bigint NOT NULL DEFAULT 0 CHECK (api_spent >= 0);

-- Preserve the exact total recorded before sub-cent usage stopped counting against the limit.
UPDATE companion_daily_po_usage
SET api_spent = spent,
    spent = spent - spent % 10000;
