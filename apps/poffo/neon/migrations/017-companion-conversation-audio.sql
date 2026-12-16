CREATE TABLE companion_conversation_audio (
  user_id text NOT NULL,
  clip_id uuid NOT NULL,
  character_id text NOT NULL,
  generation uuid NOT NULL,
  frames bytea NOT NULL CHECK (octet_length(frames) BETWEEN 1 AND 6000000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, clip_id),
  FOREIGN KEY (user_id, character_id) REFERENCES companion_conversation (user_id, character_id) ON DELETE CASCADE
);

CREATE INDEX companion_conversation_audio_scope ON companion_conversation_audio (user_id, character_id);
CREATE INDEX companion_conversation_turn_voice_clip ON companion_conversation_turn
  (user_id, (coalesce(answer->>'voiceClipId', request_id::text)));

CREATE FUNCTION companion_clear_conversation_audio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM companion_conversation_audio
  WHERE user_id = OLD.user_id AND character_id = OLD.character_id AND generation = OLD.generation;
  RETURN NEW;
END;
$$;

CREATE TRIGGER companion_clear_conversation_audio AFTER UPDATE OF generation ON companion_conversation
  FOR EACH ROW WHEN (OLD.generation IS DISTINCT FROM NEW.generation)
  EXECUTE FUNCTION companion_clear_conversation_audio();
