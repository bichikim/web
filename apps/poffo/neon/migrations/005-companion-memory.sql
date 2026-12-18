CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION companion_memory_text_key(value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ SELECT lower(btrim(regexp_replace(value, '[[:space:]]+', ' ', 'g'))) $$;

CREATE TABLE IF NOT EXISTS companion_memory (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL,
  memory_key text NOT NULL CHECK (length(memory_key) BETWEEN 1 AND 100),
  category text NOT NULL CHECK (category IN ('fact', 'preference', 'project')),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 280),
  content_key text GENERATED ALWAYS AS (companion_memory_text_key(content)) STORED,
  evidence text NOT NULL CHECK (length(evidence) BETWEEN 1 AND 280),
  source_id uuid NOT NULL,
  observed_at timestamptz NOT NULL,
  embedding vector(512),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  archived_at timestamptz,
  UNIQUE (user_id, memory_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS companion_memory_active_content
  ON companion_memory (user_id, content_key)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS companion_memory_pending_vectors
  ON companion_memory (updated_at, id)
  WHERE archived_at IS NULL AND embedding IS NULL;

CREATE INDEX IF NOT EXISTS companion_memory_pending_review
  ON companion_memory (user_id, updated_at)
  WHERE archived_at IS NULL AND reviewed_at IS NULL;
