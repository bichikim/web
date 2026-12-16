BEGIN;
TRUNCATE companion_voice_ticket;
UPDATE companion_voice_settings SET concurrency = 1, model = 's3-pro-free' WHERE singleton;

DO $$
DECLARE
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  third_id uuid := gen_random_uuid();
  refused_id uuid := gen_random_uuid();
  granted record;
BEGIN
  SELECT * INTO granted FROM companion_claim_voice(first_id, 'first');
  IF granted.state IS DISTINCT FROM 'acquired' OR granted.model IS DISTINCT FROM 's3-pro-free' THEN
    RAISE EXCEPTION 'First ticket should acquire the free model';
  END IF;
  IF (SELECT state FROM companion_claim_voice(second_id, 'first')) IS DISTINCT FROM 'waiting' THEN
    RAISE EXCEPTION 'An occupied slot should make the next ticket wait';
  END IF;
  IF (SELECT state FROM companion_claim_voice(refused_id, 'first')) IS DISTINCT FROM 'full' THEN
    RAISE EXCEPTION 'One account should not fill the global queue';
  END IF;
  IF (SELECT state FROM companion_claim_voice(third_id, 'third')) IS DISTINCT FROM 'waiting' THEN
    RAISE EXCEPTION 'A different account should be able to queue';
  END IF;
  UPDATE companion_voice_settings SET model = 's3-pro' WHERE singleton;
  IF (SELECT model FROM companion_claim_voice(first_id, 'first')) IS DISTINCT FROM 's3-pro-free' THEN
    RAISE EXCEPTION 'A configuration update should not change an active session model';
  END IF;
  DELETE FROM companion_voice_ticket WHERE id = first_id;
  IF (SELECT state FROM companion_claim_voice(third_id, 'third')) IS DISTINCT FROM 'waiting' THEN
    RAISE EXCEPTION 'A later ticket should not pass the head of the queue';
  END IF;
  SELECT * INTO granted FROM companion_claim_voice(second_id, 'first');
  IF granted.state IS DISTINCT FROM 'acquired' OR granted.model IS DISTINCT FROM 's3-pro' THEN
    RAISE EXCEPTION 'The oldest waiting ticket should receive the new model upon admission';
  END IF;
  UPDATE companion_voice_ticket SET expires_at = clock_timestamp() - interval '1 second'
  WHERE id = second_id;
  IF (SELECT state FROM companion_claim_voice(third_id, 'third')) IS DISTINCT FROM 'acquired' THEN
    RAISE EXCEPTION 'An expired lease should not continue to occupy a slot';
  END IF;
END;
$$;

ROLLBACK;
