CREATE TABLE IF NOT EXISTS companion_conversation (
  user_id text NOT NULL,
  character_id text NOT NULL CHECK (length(character_id) BETWEEN 1 AND 128),
  generation uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000000',
  compacted_through bigint,
  summary text CHECK (length(summary) BETWEEN 1 AND 1200),
  PRIMARY KEY (user_id, character_id),
  CHECK ((compacted_through IS NULL) = (summary IS NULL))
);

CREATE TABLE IF NOT EXISTS companion_conversation_turn (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL,
  character_id text NOT NULL,
  request_id uuid NOT NULL,
  input text NOT NULL CHECK (length(input) BETWEEN 1 AND 4000),
  answer jsonb NOT NULL CHECK (jsonb_typeof(answer) = 'object'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (user_id, character_id) REFERENCES companion_conversation (user_id, character_id),
  UNIQUE (user_id, character_id, request_id)
);

CREATE INDEX IF NOT EXISTS companion_conversation_turn_page
  ON companion_conversation_turn (user_id, character_id, id DESC);

CREATE OR REPLACE FUNCTION companion_append_turn(
  account text, character_key text, epoch uuid, after_id bigint, request uuid, question text, response jsonb
) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  current_epoch uuid;
  saved_id bigint;
BEGIN
  INSERT INTO companion_conversation (user_id, character_id)
  VALUES (account, character_key) ON CONFLICT DO NOTHING;

  SELECT generation INTO current_epoch FROM companion_conversation
    WHERE user_id = account AND character_id = character_key FOR UPDATE;
  IF current_epoch <> epoch THEN
    RETURN NULL;
  END IF;

  SELECT id INTO saved_id FROM companion_conversation_turn
    WHERE user_id = account AND character_id = character_key
      AND request_id = request AND input = question AND answer = response;
  IF FOUND THEN
    RETURN saved_id;
  END IF;
  IF after_id IS DISTINCT FROM (SELECT max(id) FROM companion_conversation_turn
      WHERE user_id = account AND character_id = character_key) THEN
    RETURN NULL;
  END IF;

  INSERT INTO companion_conversation_turn (user_id, character_id, request_id, input, answer)
  VALUES (account, character_key, request, question, response)
  ON CONFLICT (user_id, character_id, request_id) DO NOTHING RETURNING id INTO saved_id;
  RETURN saved_id;
END;
$$;

CREATE OR REPLACE FUNCTION companion_reset_conversation(
  account text, character_key text, epoch uuid, replacement uuid
) RETURNS uuid LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO companion_conversation (user_id, character_id)
  VALUES (account, character_key) ON CONFLICT DO NOTHING;

  UPDATE companion_conversation SET generation = replacement, compacted_through = NULL, summary = NULL
    WHERE user_id = account AND character_id = character_key AND generation = epoch;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  DELETE FROM companion_conversation_turn WHERE user_id = account AND character_id = character_key;
  RETURN replacement;
END;
$$;
