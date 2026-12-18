CREATE TABLE IF NOT EXISTS companion_compaction_settings (
  singleton boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  method text NOT NULL,
  threshold integer NOT NULL,
  CHECK (
    (method = 'tokens' AND threshold BETWEEN 1 AND 99)
    OR (method = 'turns' AND threshold BETWEEN 3 AND 1000)
  )
);
