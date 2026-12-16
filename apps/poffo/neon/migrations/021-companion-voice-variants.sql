CREATE TABLE companion_conversation_voice_variant (
  LIKE companion_conversation_audio INCLUDING DEFAULTS INCLUDING CONSTRAINTS,
  speaker_key text NOT NULL CHECK (speaker_key ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (user_id, clip_id, speaker_key),
  FOREIGN KEY (user_id, character_id) REFERENCES companion_conversation (user_id, character_id) ON DELETE CASCADE
);

CREATE INDEX companion_conversation_voice_variant_scope
  ON companion_conversation_voice_variant (user_id, character_id, generation);

CREATE FUNCTION companion_claim_conversation_voice_variant(
  account text, character_key text, epoch uuid, requested_clip uuid, speaker text, token uuid
) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE claimed uuid;
BEGIN
  INSERT INTO companion_conversation (user_id, character_id)
    VALUES (account, character_key) ON CONFLICT DO NOTHING;

  PERFORM 1 FROM companion_conversation
    WHERE user_id = account AND character_id = character_key AND generation = epoch
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO companion_conversation_voice_variant AS clip
    (user_id, clip_id, character_id, generation, speaker_key, lease_id, lease_until)
    VALUES (account, requested_clip, character_key, epoch, speaker, token, clock_timestamp() + interval '75 seconds')
  ON CONFLICT (user_id, clip_id, speaker_key) DO UPDATE
    SET lease_id = EXCLUDED.lease_id, lease_until = EXCLUDED.lease_until, created_at = EXCLUDED.created_at
    WHERE clip.frames IS NULL AND clip.lease_until <= clock_timestamp()
      AND clip.character_id = EXCLUDED.character_id AND clip.generation = EXCLUDED.generation
  RETURNING lease_id INTO claimed;
  RETURN claimed;
END;
$$;

CREATE OR REPLACE FUNCTION companion_clear_conversation_audio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM companion_conversation_audio
    WHERE user_id = OLD.user_id AND character_id = OLD.character_id AND generation = OLD.generation;
  DELETE FROM companion_conversation_voice_variant
    WHERE user_id = OLD.user_id AND character_id = OLD.character_id AND generation = OLD.generation;
  RETURN NEW;
END;
$$;
