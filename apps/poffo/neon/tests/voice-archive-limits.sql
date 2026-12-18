BEGIN;

DO $$
DECLARE
  account text := gen_random_uuid()::text;
  epoch uuid := '00000000-0000-4000-8000-000000000000';
  replacement uuid := gen_random_uuid();
  audio_id uuid := gen_random_uuid();
  token uuid := gen_random_uuid();
  speaker text := repeat('a', 64);
BEGIN
  INSERT INTO companion_conversation (user_id, character_id) VALUES (account, 'ash');
  INSERT INTO companion_conversation_audio (user_id, clip_id, character_id, generation, frames)
    VALUES (account, gen_random_uuid(), 'ash', epoch, decode('51', 'hex'));
  INSERT INTO companion_conversation_voice_variant
    (user_id, clip_id, character_id, generation, speaker_key, frames)
    SELECT account, gen_random_uuid(), 'ash', epoch, speaker, decode('51', 'hex')
    FROM generate_series(1, 1023);

  BEGIN
    PERFORM companion_claim_conversation_voice_variant(account, 'ash', epoch, audio_id, speaker, token);
    RAISE EXCEPTION 'Legacy audio and variants should share the count limit';
  EXCEPTION WHEN SQLSTATE 'PF002' THEN NULL;
  END;
  ASSERT (SELECT count(*) FROM companion_conversation_voice_variant WHERE user_id = account) = 1023,
    'An over-limit claim should leave the existing audio intact';

  PERFORM companion_reset_conversation(account, 'ash', epoch, replacement);
  ASSERT companion_claim_conversation_voice_variant(account, 'ash', replacement, audio_id, speaker, token) = token,
    'Reset should free the allocated voice slots';
END;
$$;

DO $$
DECLARE
  account text := gen_random_uuid()::text;
  epoch uuid := '00000000-0000-4000-8000-000000000000';
  first_clip uuid := gen_random_uuid();
  next_clip uuid := gen_random_uuid();
  token uuid := gen_random_uuid();
  speaker text := repeat('a', 64);
BEGIN
  ASSERT companion_claim_conversation_voice_variant(account, 'ash', epoch, first_clip, speaker, token) = token;
  FOR slot IN 1..15 LOOP
    PERFORM companion_claim_conversation_voice_variant(account, 'ash', epoch, gen_random_uuid(), speaker, token);
  END LOOP;
  BEGIN
    PERFORM companion_claim_conversation_voice_variant(account, 'ash', epoch, next_clip, speaker, token);
    RAISE EXCEPTION 'Open reservations should occupy the byte budget';
  EXCEPTION WHEN SQLSTATE 'PF002' THEN NULL;
  END;
  ASSERT companion_claim_conversation_voice_variant(account, 'ash', epoch, first_clip, speaker, token) IS NULL,
    'A duplicate request should still observe the existing lease';
  ASSERT NOT companion_save_conversation_voice_variant(
    account, 'ash', epoch, first_clip, speaker, gen_random_uuid(), decode('51', 'hex'), NULL
  ), 'A different token should not replace the reservation';
  ASSERT companion_save_conversation_voice_variant(
    account, 'ash', epoch, first_clip, speaker, token, decode('51', 'hex'), NULL
  ), 'Saving a clip should replace its reservation with its actual stored bytes';

  UPDATE companion_conversation_voice_variant SET lease_until = clock_timestamp() - interval '1 second'
    WHERE user_id = account AND frames IS NULL;
  ASSERT companion_claim_conversation_voice_variant(account, 'ash', epoch, next_clip, speaker, token) = token,
    'The next claim should reclaim expired reservations';
  ASSERT (SELECT count(*) FROM companion_conversation_voice_variant WHERE user_id = account) = 2,
    'Keep the completed file and the new reservation';
END;
$$;

ROLLBACK;
