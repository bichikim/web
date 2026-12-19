BEGIN;

CREATE TABLE companion_otp_dispatch (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  mailbox_hash text NOT NULL,
  address_hash text NOT NULL,
  client_hash text NOT NULL,
  email text,
  origin text,
  may_use_reserve boolean NOT NULL,
  returning_user boolean NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  claimed_at timestamptz,
  lease uuid,
  retry_allowed boolean NOT NULL DEFAULT true,
  used_reserve boolean NOT NULL DEFAULT false,
  delivered boolean,
  provider_retry_until timestamptz,
  CHECK ((email IS NULL) = (origin IS NULL)),
  CHECK (claimed_at IS NOT NULL OR email IS NOT NULL)
);

CREATE UNIQUE INDEX companion_otp_dispatch_pending_mailbox
  ON companion_otp_dispatch (mailbox_hash) WHERE claimed_at IS NULL;
CREATE INDEX companion_otp_dispatch_claimed_at
  ON companion_otp_dispatch (claimed_at) WHERE claimed_at IS NOT NULL;

CREATE FUNCTION companion_otp_take_counter(counter_key text, ceiling integer, at_time timestamptz)
RETURNS boolean LANGUAGE sql AS $$
  WITH taken AS (
    INSERT INTO companion_rate_limits (key_hash, count, expires_at)
    VALUES (counter_key, 1, at_time + interval '1 hour')
    ON CONFLICT (key_hash) DO UPDATE SET
      count = CASE WHEN companion_rate_limits.expires_at <= at_time THEN 1
                   ELSE companion_rate_limits.count + 1 END,
      expires_at = CASE WHEN companion_rate_limits.expires_at <= at_time THEN excluded.expires_at
                        ELSE companion_rate_limits.expires_at END
    WHERE companion_rate_limits.expires_at <= at_time OR companion_rate_limits.count < ceiling
    RETURNING 1
  )
  SELECT EXISTS (SELECT FROM taken);
$$;

CREATE FUNCTION companion_claim_otp_dispatch(
  p_email text, p_origin text, p_mailbox text, p_address text, p_client text,
  p_proven boolean, p_queue_enabled boolean, p_lease uuid
)
RETURNS TABLE(kind text, retry_seconds integer, dispatch_id text, recipient text, request_origin text)
LANGUAGE plpgsql AS $$
DECLARE
  at_time timestamptz;
  global_key constant text := encode(sha256(convert_to('auth:send:global:hour', 'UTF8')), 'hex');
  ordinary_ceiling constant integer := 120;
  reserve_ceiling constant integer := 30;
  overall_ceiling constant integer := ordinary_ceiling + reserve_ceiling;
  mailbox_ceiling constant integer := 5;
  global_count integer := 0;
  window_end timestamptz;
  backoff_until timestamptz;
  mailbox_key text;
  pending companion_otp_dispatch%ROWTYPE;
  next_ticket companion_otp_dispatch%ROWTYPE;
  receipt companion_code_deliveries%ROWTYPE;
  earliest timestamptz;
  use_reserve boolean;
  wait_seconds integer;
  is_returning boolean;
  own_ticket bigint;
  own_may_use_reserve boolean;
BEGIN
  -- Keep the FIFO decision and both quota reservations in one transaction.
  PERFORM pg_advisory_xact_lock(hashtext('companion-otp-dispatch'));
  at_time := clock_timestamp();
  DELETE FROM companion_otp_dispatch
  WHERE (claimed_at IS NULL AND expires_at <= at_time)
     OR claimed_at <= at_time - interval '2 hours';
  UPDATE companion_otp_dispatch SET email = NULL, origin = NULL
  WHERE email IS NOT NULL AND claimed_at <= at_time - interval '60 seconds';
  DELETE FROM companion_code_deliveries WHERE mailbox_hash IN (
    SELECT mailbox_hash FROM companion_code_deliveries WHERE expires_at <= at_time
    ORDER BY expires_at LIMIT 32 FOR UPDATE SKIP LOCKED
  );

  SELECT counts.count, counts.expires_at INTO global_count, window_end
  FROM companion_rate_limits AS counts
  WHERE counts.key_hash = global_key AND counts.expires_at > at_time
  FOR UPDATE;
  global_count := coalesce(global_count, 0);
  SELECT max(ticket.provider_retry_until) INTO backoff_until
  FROM companion_otp_dispatch AS ticket WHERE ticket.provider_retry_until > at_time;

  IF p_email IS NOT NULL THEN
    SELECT * INTO receipt FROM companion_code_deliveries
    WHERE mailbox_hash = p_mailbox AND expires_at > at_time;
    IF FOUND THEN
      wait_seconds := greatest(1, ceil(extract(epoch FROM receipt.expires_at - at_time)))::integer;
      RETURN QUERY SELECT CASE WHEN receipt.address_hash <> p_address THEN 'limit'
        WHEN receipt.reservation IS NOT NULL THEN 'delivery_pending' ELSE 'recent_code' END,
        wait_seconds, NULL::text, NULL::text, NULL::text;
      RETURN;
    END IF;

    mailbox_key := encode(sha256(convert_to('auth:send:hour:' || p_mailbox, 'UTF8')), 'hex');
    SELECT counts.expires_at INTO earliest FROM companion_rate_limits AS counts
    WHERE counts.key_hash = mailbox_key AND counts.expires_at > at_time AND counts.count >= mailbox_ceiling;
    IF FOUND THEN
      RETURN QUERY SELECT 'limit', greatest(1, ceil(extract(epoch FROM earliest - at_time)))::integer,
        NULL::text, NULL::text, NULL::text;
      RETURN;
    END IF;

    SELECT * INTO pending FROM companion_otp_dispatch
    WHERE mailbox_hash = p_mailbox AND claimed_at IS NULL;
    IF FOUND AND pending.address_hash <> p_address THEN
      RETURN QUERY SELECT 'limit', 60, NULL::text, NULL::text, NULL::text;
      RETURN;
    END IF;

    -- Use the managed identity source, even when the requester has no device receipt.
    SELECT EXISTS (SELECT FROM neon_auth."user" WHERE email = p_email AND "emailVerified")
    INTO is_returning;
    IF pending.id IS NULL THEN
      -- A worker can put a provider-rejected send back in the queue once. Keep its place available.
      IF (SELECT count(*) FROM companion_otp_dispatch WHERE email IS NOT NULL AND client_hash = p_client) >= 3
         OR (SELECT count(*) FROM companion_otp_dispatch
             WHERE email IS NOT NULL AND may_use_reserve = (is_returning AND p_proven))
             >= (CASE WHEN is_returning AND p_proven THEN reserve_ceiling ELSE ordinary_ceiling - reserve_ceiling END) THEN
        RETURN QUERY SELECT 'limit', 60, NULL::text, NULL::text, NULL::text;
        RETURN;
      END IF;
      INSERT INTO companion_otp_dispatch (
        mailbox_hash, address_hash, client_hash, email, origin, may_use_reserve,
        returning_user, created_at, expires_at
      ) VALUES (p_mailbox, p_address, p_client, p_email, p_origin, is_returning AND p_proven,
                is_returning, at_time, at_time + interval '2 hours')
      RETURNING id INTO own_ticket;
    ELSE
      own_ticket := pending.id;
      IF is_returning AND p_proven AND NOT pending.may_use_reserve
         AND (SELECT count(*) FROM companion_otp_dispatch
              WHERE email IS NOT NULL AND may_use_reserve) < reserve_ceiling THEN
        UPDATE companion_otp_dispatch SET may_use_reserve = true WHERE id = own_ticket;
      END IF;
    END IF;
  END IF;

  IF global_count < overall_ceiling AND backoff_until IS NULL THEN
    SELECT ticket.* INTO next_ticket
    FROM companion_otp_dispatch AS ticket
    WHERE ticket.claimed_at IS NULL
      AND (global_count < ordinary_ceiling OR (ticket.may_use_reserve AND EXISTS (
        SELECT FROM neon_auth."user" WHERE email = ticket.email AND "emailVerified"
      )))
      AND NOT EXISTS (SELECT FROM companion_code_deliveries AS delivery
                      WHERE delivery.mailbox_hash = ticket.mailbox_hash AND delivery.expires_at > at_time)
      AND NOT EXISTS (
        SELECT FROM companion_rate_limits AS counts
        WHERE counts.key_hash = encode(sha256(convert_to('auth:send:hour:' || ticket.mailbox_hash, 'UTF8')), 'hex')
          AND counts.expires_at > at_time AND counts.count >= mailbox_ceiling
      )
    ORDER BY ticket.created_at, ticket.id LIMIT 1;
  END IF;

  IF next_ticket.id IS NOT NULL AND (own_ticket IS NULL OR own_ticket = next_ticket.id) THEN
    use_reserve := global_count >= ordinary_ceiling;
    IF companion_otp_take_counter(global_key, CASE WHEN use_reserve THEN overall_ceiling ELSE ordinary_ceiling END, at_time) THEN
      mailbox_key := encode(sha256(convert_to('auth:send:hour:' || next_ticket.mailbox_hash, 'UTF8')), 'hex');
      IF NOT companion_otp_take_counter(mailbox_key, mailbox_ceiling, at_time) THEN
        RAISE EXCEPTION 'OTP mailbox capacity changed' USING ERRCODE = '40001';
      END IF;
      INSERT INTO companion_code_deliveries (mailbox_hash, address_hash, reservation, expires_at)
      VALUES (next_ticket.mailbox_hash, next_ticket.address_hash, p_lease, at_time + interval '60 seconds')
      ON CONFLICT (mailbox_hash) DO UPDATE SET
        address_hash = excluded.address_hash, reservation = excluded.reservation, expires_at = excluded.expires_at
      WHERE companion_code_deliveries.expires_at <= at_time;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'OTP delivery already reserved' USING ERRCODE = '40001';
      END IF;
      UPDATE companion_otp_dispatch AS ticket SET
        email = CASE WHEN (p_email IS NULL OR pending.id = ticket.id) AND ticket.retry_allowed THEN ticket.email END,
        origin = CASE WHEN (p_email IS NULL OR pending.id = ticket.id) AND ticket.retry_allowed THEN ticket.origin END,
        claimed_at = at_time, lease = p_lease, used_reserve = use_reserve,
        returning_user = EXISTS (SELECT FROM neon_auth."user" WHERE email = next_ticket.email AND "emailVerified")
      WHERE ticket.id = next_ticket.id;
      RETURN QUERY SELECT 'dispatch', 0, next_ticket.id::text, next_ticket.email, next_ticket.origin;
      RETURN;
    END IF;
  END IF;

  IF own_ticket IS NULL THEN
    RETURN QUERY SELECT 'empty', 0, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;

  SELECT may_use_reserve INTO own_may_use_reserve FROM companion_otp_dispatch WHERE id = own_ticket;
  earliest := greatest(backoff_until, CASE
    WHEN global_count >= CASE WHEN own_may_use_reserve THEN overall_ceiling ELSE ordinary_ceiling END THEN window_end
  END);
  wait_seconds := greatest(1, coalesce(ceil(extract(epoch FROM earliest - at_time))::integer, 60));
  IF NOT p_queue_enabled THEN
    IF pending.id IS NULL THEN
      DELETE FROM companion_otp_dispatch WHERE id = own_ticket AND claimed_at IS NULL;
    END IF;
    RETURN QUERY SELECT 'limit', wait_seconds, NULL::text, NULL::text, NULL::text;
  ELSE
    RETURN QUERY SELECT 'queued', wait_seconds, NULL::text, NULL::text, NULL::text;
  END IF;
END;
$$;

CREATE FUNCTION companion_finish_otp_dispatch(p_id bigint, p_delivered boolean, p_backoff integer)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  ticket companion_otp_dispatch%ROWTYPE;
  backoff_until timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('companion-otp-dispatch'));
  SELECT * INTO ticket FROM companion_otp_dispatch
  WHERE id = p_id AND claimed_at IS NOT NULL AND delivered IS NULL;
  IF NOT FOUND THEN RETURN; END IF;

  backoff_until := CASE WHEN p_backoff > 0 THEN clock_timestamp() + make_interval(secs => p_backoff) END;
  UPDATE companion_otp_dispatch SET delivered = p_delivered, email = NULL, origin = NULL,
    provider_retry_until = backoff_until WHERE id = p_id;

  IF p_delivered THEN
    UPDATE companion_code_deliveries SET reservation = NULL, expires_at = now() + interval '60 seconds'
    WHERE mailbox_hash = ticket.mailbox_hash AND reservation = ticket.lease;
  ELSE
    DELETE FROM companion_code_deliveries WHERE mailbox_hash = ticket.mailbox_hash AND reservation = ticket.lease;
    IF ticket.email IS NOT NULL AND backoff_until < ticket.expires_at THEN
      INSERT INTO companion_otp_dispatch (
        mailbox_hash, address_hash, client_hash, email, origin, may_use_reserve,
        returning_user, created_at, expires_at, retry_allowed
      ) VALUES (ticket.mailbox_hash, ticket.address_hash, ticket.client_hash, ticket.email,
                ticket.origin, ticket.may_use_reserve, ticket.returning_user,
                ticket.created_at, ticket.expires_at, false)
      ON CONFLICT (mailbox_hash) WHERE claimed_at IS NULL DO NOTHING;
    END IF;
  END IF;
END;
$$;

CREATE FUNCTION companion_cancel_otp_dispatch(p_address text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('companion-otp-dispatch'));
  DELETE FROM companion_otp_dispatch WHERE address_hash = p_address AND claimed_at IS NULL;
  UPDATE companion_otp_dispatch SET email = NULL, origin = NULL
  WHERE address_hash = p_address AND claimed_at IS NOT NULL AND email IS NOT NULL;
END;
$$;

COMMIT;
