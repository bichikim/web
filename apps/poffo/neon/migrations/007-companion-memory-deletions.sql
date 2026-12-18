CREATE OR REPLACE FUNCTION companion_memory_fingerprints(memory_key text, content text)
RETURNS bytea[] LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
  SELECT ARRAY[
    sha256(convert_to('key:' || memory_key, 'UTF8')),
    sha256(convert_to('content:' || companion_memory_text_key(content), 'UTF8'))
  ]
$$;

CREATE TABLE IF NOT EXISTS companion_memory_deletion (
  user_id text NOT NULL,
  fingerprint bytea NOT NULL,
  deleted_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, fingerprint)
);

CREATE INDEX IF NOT EXISTS companion_memory_active_by_id
  ON companion_memory (user_id, id DESC) WHERE archived_at IS NULL;
