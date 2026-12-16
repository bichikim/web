ALTER TABLE companion_conversation_audio
  ALTER COLUMN frames DROP NOT NULL,
  ADD COLUMN lease_id uuid,
  ADD COLUMN lease_until timestamptz,
  ADD CONSTRAINT companion_conversation_audio_state CHECK (
    (frames IS NOT NULL AND lease_id IS NULL AND lease_until IS NULL)
    OR (frames IS NULL AND lease_id IS NOT NULL AND lease_until IS NOT NULL)
  );

CREATE FUNCTION companion_claim_conversation_audio(
  account text, character_key text, epoch uuid, requested_clip uuid, token uuid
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

  INSERT INTO companion_conversation_audio AS clip
    (user_id, clip_id, character_id, generation, lease_id, lease_until)
    VALUES (account, requested_clip, character_key, epoch, token, clock_timestamp() + interval '75 seconds')
    ON CONFLICT (user_id, clip_id) DO UPDATE SET
      lease_id = EXCLUDED.lease_id, lease_until = EXCLUDED.lease_until, created_at = EXCLUDED.created_at
      WHERE clip.frames IS NULL AND clip.lease_until <= clock_timestamp()
        AND clip.character_id = EXCLUDED.character_id AND clip.generation = EXCLUDED.generation
    RETURNING lease_id INTO claimed;
  RETURN claimed;
END;
$$;
