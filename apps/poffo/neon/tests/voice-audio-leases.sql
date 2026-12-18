BEGIN;

DO $$
DECLARE
  account text := 'voice-audio-lease-test';
  character_key text := 'character';
  epoch uuid := '00000000-0000-4000-8000-000000000000';
  replacement uuid := gen_random_uuid();
  audio_id uuid := gen_random_uuid();
  first_token uuid := gen_random_uuid();
  next_token uuid := gen_random_uuid();
BEGIN
  ASSERT companion_claim_conversation_audio(account, character_key, epoch, audio_id, first_token) = first_token;
  ASSERT companion_claim_conversation_audio(account, character_key, epoch, audio_id, next_token) IS NULL;
  ASSERT companion_claim_conversation_audio(account || '-other', character_key, epoch, audio_id, next_token) = next_token;

  UPDATE companion_conversation_audio SET lease_until = clock_timestamp() - interval '1 second'
    WHERE user_id = account AND clip_id = audio_id;
  ASSERT companion_claim_conversation_audio(account, character_key, epoch, audio_id, next_token) = next_token;

  DELETE FROM companion_conversation_audio WHERE user_id = account AND clip_id = audio_id AND lease_id = first_token;
  ASSERT NOT FOUND, 'An expired worker must not delete a new worker lease';
  UPDATE companion_conversation_audio SET frames = decode('QQ==', 'base64'), lease_id = NULL, lease_until = NULL
    WHERE user_id = account AND clip_id = audio_id AND lease_id = next_token;
  ASSERT FOUND, 'The current worker can save the completed file';
  ASSERT companion_claim_conversation_audio(account, character_key, epoch, audio_id, first_token) IS NULL;

  PERFORM companion_reset_conversation(account, character_key, epoch, replacement);
  ASSERT companion_claim_conversation_audio(account, character_key, epoch, audio_id, first_token) IS NULL;
  ASSERT companion_claim_conversation_audio(account, character_key, replacement, audio_id, first_token) = first_token;
END;
$$;

ROLLBACK;
