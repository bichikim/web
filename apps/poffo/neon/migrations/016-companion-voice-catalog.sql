CREATE TABLE companion_voice_profile (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  position bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  reference_id text NOT NULL UNIQUE CHECK (reference_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
  enabled boolean NOT NULL DEFAULT true
);

ALTER TABLE companion_voice_settings
  ADD COLUMN default_voice_profile_id uuid REFERENCES companion_voice_profile(id) ON DELETE SET NULL;
