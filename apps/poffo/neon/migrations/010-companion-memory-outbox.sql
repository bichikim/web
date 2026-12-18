CREATE TABLE IF NOT EXISTS companion_memory_outbox (
  through_id bigint PRIMARY KEY REFERENCES companion_conversation_turn (id) ON DELETE CASCADE,
  user_id text NOT NULL,
  character_id text NOT NULL,
  generation uuid NOT NULL,
  memories jsonb NOT NULL CHECK (jsonb_typeof(memories) = 'array'),
  retirements jsonb NOT NULL CHECK (jsonb_typeof(retirements) = 'array'),
  retry_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS companion_memory_outbox_due
  ON companion_memory_outbox (retry_at, through_id);
CREATE INDEX IF NOT EXISTS companion_memory_outbox_account
  ON companion_memory_outbox (user_id, retry_at, through_id);
CREATE INDEX IF NOT EXISTS companion_conversation_turn_source
  ON companion_conversation_turn (user_id, request_id);
