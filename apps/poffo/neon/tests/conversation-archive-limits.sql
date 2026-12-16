BEGIN;

DO $$
DECLARE
  account text := gen_random_uuid()::text;
  epoch uuid := '00000000-0000-4000-8000-000000000000';
  next_epoch uuid := gen_random_uuid();
  first_request uuid := gen_random_uuid();
  second_request uuid := gen_random_uuid();
  first_id bigint;
BEGIN
  first_id := companion_append_turn(account, 'first', epoch, NULL, first_request, 'Hi', '{"text":"Hello"}');
  IF first_id IS NULL OR (SELECT turns FROM companion_conversation_archive_usage WHERE user_id = account) <> 1 THEN
    RAISE EXCEPTION 'Initial turn should be counted';
  END IF;

  UPDATE companion_conversation_archive_usage SET turns = 10000 WHERE user_id = account;
  IF companion_append_turn(account, 'first', epoch, NULL, first_request, 'Hi', '{"text":"Hello"}') IS DISTINCT FROM first_id THEN
    RAISE EXCEPTION 'Retry at the limit should return the original id';
  END IF;
  BEGIN
    PERFORM companion_append_turn(account, 'second', epoch, NULL, second_request, 'Hi again', '{"text":"Hello"}');
    RAISE EXCEPTION 'A different conversation should share the account turn limit';
  EXCEPTION WHEN SQLSTATE 'PF001' THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM companion_conversation WHERE user_id = account AND character_id = 'second') THEN
    RAISE EXCEPTION 'An over-limit append should roll back the new conversation';
  END IF;

  UPDATE companion_conversation_archive_usage SET turns = 1 WHERE user_id = account;
  PERFORM companion_reset_conversation(account, 'first', epoch, next_epoch);
  IF EXISTS (SELECT 1 FROM companion_conversation_archive_usage WHERE user_id = account AND (turns <> 0 OR bytes <> 0)) THEN
    RAISE EXCEPTION 'Reset should reclaim the turn and byte allocations';
  END IF;
  IF companion_append_turn(account, 'first', next_epoch, NULL, second_request, 'Hi', '{"text":"Hello"}') IS NULL THEN
    RAISE EXCEPTION 'Append after reset should succeed';
  END IF;
END;
$$;

ROLLBACK;
