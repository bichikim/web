BEGIN;

CREATE FUNCTION companion_voice_archive_reservation_bytes()
RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
  SELECT 8388608::bigint
$$;

ALTER TABLE companion_conversation_voice_variant
  ADD CONSTRAINT companion_voice_variant_reserved_bytes CHECK (
    frames IS NULL OR
    octet_length(frames)::bigint + coalesce(pg_column_size(opus_timeline), 0)
      <= companion_voice_archive_reservation_bytes()
  ) NOT VALID;

-- Called while the account's voice archive lock is held.
CREATE FUNCTION companion_check_voice_archive_capacity(account text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  clips bigint;
  stored_bytes bigint;
  reservation_bytes bigint := companion_voice_archive_reservation_bytes();
BEGIN
  SELECT count(*), coalesce(sum(clip_bytes), 0) INTO clips, stored_bytes
  FROM (
    SELECT coalesce(octet_length(frames)::bigint + coalesce(pg_column_size(opus_timeline), 0),
                    reservation_bytes) AS clip_bytes
    FROM companion_conversation_voice_variant WHERE user_id = account
    UNION ALL
    SELECT octet_length(frames)::bigint + coalesce(pg_column_size(opus_timeline), 0)
    FROM companion_conversation_audio WHERE user_id = account AND frames IS NOT NULL
  ) AS usage;

  IF clips >= 1024 OR stored_bytes + reservation_bytes > 134217728 THEN
    RAISE EXCEPTION 'Companion voice archive limit reached' USING ERRCODE = 'PF002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION companion_claim_conversation_voice_variant(
  account text, character_key text, epoch uuid, requested_clip uuid, speaker text, token uuid
) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE claimed uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('companion-voice-archive:' || account, 0));

  INSERT INTO companion_conversation (user_id, character_id)
    VALUES (account, character_key) ON CONFLICT DO NOTHING;

  PERFORM 1 FROM companion_conversation
    WHERE user_id = account AND character_id = character_key AND generation = epoch
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  WITH expired AS (
    SELECT clip_id, speaker_key FROM companion_conversation_voice_variant
    WHERE user_id = account AND frames IS NULL AND lease_until <= clock_timestamp()
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM companion_conversation_voice_variant AS clip USING expired
  WHERE clip.user_id = account AND clip.clip_id = expired.clip_id
    AND clip.speaker_key = expired.speaker_key;

  IF EXISTS (
    SELECT 1 FROM companion_conversation_voice_variant
    WHERE user_id = account AND clip_id = requested_clip AND speaker_key = speaker
  ) THEN
    RETURN NULL;
  END IF;

  PERFORM companion_check_voice_archive_capacity(account);
  INSERT INTO companion_conversation_voice_variant
    (user_id, clip_id, character_id, generation, speaker_key, lease_id, lease_until)
    VALUES (account, requested_clip, character_key, epoch, speaker, token, clock_timestamp() + interval '75 seconds')
    RETURNING lease_id INTO claimed;
  RETURN claimed;
END;
$$;

CREATE FUNCTION companion_save_conversation_voice_variant(
  account text, character_key text, epoch uuid, requested_clip uuid, speaker text, token uuid,
  audio bytea, timeline jsonb
) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('companion-voice-archive:' || account, 0));
  PERFORM 1 FROM companion_conversation
    WHERE user_id = account AND character_id = character_key AND generation = epoch
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  -- A completed clip replaces its active reservation without increasing the account total.
  IF octet_length(audio) > 6000000 OR
     octet_length(audio)::bigint + coalesce(pg_column_size(timeline), 0) >
       companion_voice_archive_reservation_bytes() THEN
    RAISE EXCEPTION 'Companion voice clip limit reached' USING ERRCODE = 'PF002';
  END IF;

  UPDATE companion_conversation_voice_variant
    SET frames = audio, opus_timeline = timeline, lease_id = NULL, lease_until = NULL
    WHERE user_id = account AND clip_id = requested_clip AND speaker_key = speaker
      AND character_id = character_key AND generation = epoch
      AND lease_id = token AND lease_until > clock_timestamp();
  RETURN FOUND;
END;
$$;

COMMIT;
