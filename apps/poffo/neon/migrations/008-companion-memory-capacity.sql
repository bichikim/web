ALTER TABLE companion_memory ADD COLUMN IF NOT EXISTS merged_into_id bigint;

CREATE INDEX IF NOT EXISTS companion_memory_merged_into
  ON companion_memory (user_id, merged_into_id) WHERE merged_into_id IS NOT NULL;
