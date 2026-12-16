BEGIN;

LOCK TABLE companion_conversation, companion_conversation_turn IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS companion_conversation_archive_usage (
  user_id text PRIMARY KEY,
  conversations bigint NOT NULL DEFAULT 0,
  turns bigint NOT NULL DEFAULT 0,
  bytes bigint NOT NULL DEFAULT 0
);

INSERT INTO companion_conversation_archive_usage (user_id, conversations, turns, bytes)
SELECT conversations.user_id, conversations.count, coalesce(turns.count, 0), coalesce(turns.bytes, 0)
FROM (SELECT user_id, count(*) FROM companion_conversation GROUP BY user_id) AS conversations
LEFT JOIN (
  SELECT user_id, count(*), sum(octet_length(input) + octet_length(answer::text)) AS bytes
  FROM companion_conversation_turn GROUP BY user_id
) AS turns USING (user_id)
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION companion_account_archive_change()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  account text := coalesce(NEW.user_id, OLD.user_id);
  conversation_count bigint := 0;
  turn_count bigint := 0;
  byte_count bigint := 0;
  direction integer := CASE WHEN TG_OP = 'INSERT' THEN 1 ELSE -1 END;
BEGIN
  IF TG_TABLE_NAME = 'companion_conversation' THEN
    conversation_count := direction;
  ELSE
    turn_count := direction;
    IF TG_OP = 'INSERT' THEN
      byte_count := octet_length(NEW.input) + octet_length(NEW.answer::text);
    ELSE
      byte_count := -(octet_length(OLD.input) + octet_length(OLD.answer::text));
    END IF;
  END IF;

  INSERT INTO companion_conversation_archive_usage (user_id)
  VALUES (account) ON CONFLICT DO NOTHING;

  UPDATE companion_conversation_archive_usage
  SET conversations = conversations + conversation_count, turns = turns + turn_count,
      bytes = bytes + byte_count
  WHERE user_id = account AND (TG_OP = 'DELETE' OR (
    conversations + conversation_count <= 128 AND turns + turn_count <= 10000
    AND bytes + byte_count <= 33554432
  ));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Companion conversation archive limit reached' USING ERRCODE = 'PF001';
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS companion_account_archive_conversations ON companion_conversation;
CREATE TRIGGER companion_account_archive_conversations
AFTER INSERT OR DELETE ON companion_conversation
FOR EACH ROW EXECUTE FUNCTION companion_account_archive_change();

DROP TRIGGER IF EXISTS companion_account_archive_turns ON companion_conversation_turn;
CREATE TRIGGER companion_account_archive_turns
AFTER INSERT OR DELETE ON companion_conversation_turn
FOR EACH ROW EXECUTE FUNCTION companion_account_archive_change();

COMMIT;
