CREATE TABLE companion_voice_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  model text NOT NULL CHECK (model IN ('s3-pro-free', 's3-pro')),
  concurrency smallint NOT NULL CHECK (concurrency BETWEEN 1 AND 50)
);
INSERT INTO companion_voice_settings (model, concurrency) VALUES ('s3-pro-free', 5);

CREATE TABLE companion_voice_ticket (
  id uuid PRIMARY KEY,
  position bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  user_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  active_model text CHECK (active_model IN ('s3-pro-free', 's3-pro'))
);

CREATE FUNCTION companion_claim_voice(ticket_id uuid, account_id text)
RETURNS TABLE (state text, model text)
LANGUAGE plpgsql AS $$
DECLARE
  settings companion_voice_settings;
  ticket companion_voice_ticket;
  now_at timestamptz;
  active_count integer;
BEGIN
  SELECT * INTO STRICT settings FROM companion_voice_settings WHERE singleton FOR UPDATE;
  now_at := clock_timestamp();
  DELETE FROM companion_voice_ticket WHERE expires_at <= now_at;

  SELECT * INTO ticket FROM companion_voice_ticket WHERE id = ticket_id;
  IF FOUND THEN
    IF ticket.user_id <> account_id THEN
      RETURN QUERY SELECT 'full'::text, NULL::text;
      RETURN;
    END IF;
    IF ticket.active_model IS NOT NULL THEN
      RETURN QUERY SELECT 'acquired'::text, ticket.active_model;
      RETURN;
    END IF;
  ELSE
    IF (SELECT count(*) FROM companion_voice_ticket WHERE user_id = account_id) >= 2
      OR (SELECT count(*) FROM companion_voice_ticket WHERE active_model IS NULL) >= 24 THEN
      RETURN QUERY SELECT 'full'::text, NULL::text;
      RETURN;
    END IF;
    INSERT INTO companion_voice_ticket (id, user_id, expires_at)
    VALUES (ticket_id, account_id, now_at + interval '4 seconds')
    RETURNING * INTO ticket;
  END IF;

  SELECT count(*) INTO active_count FROM companion_voice_ticket WHERE active_model IS NOT NULL;
  IF active_count + (SELECT count(*) FROM companion_voice_ticket
    WHERE active_model IS NULL AND position < ticket.position) < settings.concurrency THEN
    UPDATE companion_voice_ticket
    SET active_model = settings.model, expires_at = now_at + interval '75 seconds'
    WHERE id = ticket_id;
    RETURN QUERY SELECT 'acquired'::text, settings.model;
  ELSE
    RETURN QUERY SELECT 'waiting'::text, NULL::text;
  END IF;
END;
$$;
