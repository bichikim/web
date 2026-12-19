\set ON_ERROR_STOP on

-- Run in a disposable PostgreSQL database with migrations 001, 014 and 026 applied.
BEGIN;
CREATE SCHEMA neon_auth;
CREATE TABLE neon_auth."user" (email text PRIMARY KEY, "emailVerified" boolean NOT NULL);
INSERT INTO neon_auth."user" VALUES ('member@example.test', true), ('pending@example.test', false);

DO $$
DECLARE
  result record;
  member text := 'member@example.test';
  pending text := 'pending@example.test';
  ordinary text := 'first@example.test';
  origin text := 'https://poffo.example.test';
  global_key text := encode(sha256(convert_to('auth:send:global:hour', 'UTF8')), 'hex');
BEGIN
  SELECT * INTO result FROM companion_claim_otp_dispatch(member,origin,'member','member','a',false,true,gen_random_uuid());
  ASSERT result.kind = 'dispatch';
  ASSERT (SELECT returning_user AND NOT used_reserve AND email IS NULL
          FROM companion_otp_dispatch WHERE id = result.dispatch_id::bigint),
         'A verified email has returning-user accounting even on a new device';
  PERFORM companion_finish_otp_dispatch(result.dispatch_id::bigint,true,0);
  ASSERT (SELECT kind FROM companion_claim_otp_dispatch(member,origin,'member','member','a',false,true,gen_random_uuid()))
         = 'recent_code', 'A resend should leave the existing code usable';

  UPDATE companion_rate_limits SET count = 120 WHERE key_hash = global_key;
  SELECT * INTO result FROM companion_claim_otp_dispatch(ordinary,origin,'first','first','a',false,true,gen_random_uuid());
  ASSERT result.kind = 'queued' AND result.retry_seconds > 0, 'Ordinary sends wait at 120';
  ASSERT (SELECT kind FROM companion_claim_otp_dispatch(ordinary,origin,'first','first','b',false,true,gen_random_uuid()))
         = 'queued' AND (SELECT count(*) FROM companion_otp_dispatch WHERE mailbox_hash = 'first') = 1,
         'A repeated request keeps its original ticket';
  ASSERT (SELECT kind FROM companion_claim_otp_dispatch(pending,origin,'second','second','a',true,true,gen_random_uuid()))
         = 'queued', 'An unverified email cannot use reserve capacity';

  UPDATE companion_code_deliveries SET expires_at = clock_timestamp() - interval '1 second' WHERE mailbox_hash = 'member';
  UPDATE companion_rate_limits SET count = 149 WHERE key_hash = global_key;
  SELECT * INTO result FROM companion_claim_otp_dispatch(member,origin,'member','member','a',true,true,gen_random_uuid());
  ASSERT result.kind = 'dispatch' AND result.recipient = member, 'Reserve capacity remains available';
  ASSERT (SELECT used_reserve FROM companion_otp_dispatch WHERE id = result.dispatch_id::bigint);
  ASSERT (SELECT count FROM companion_rate_limits WHERE key_hash = global_key) = 150;
  ASSERT (SELECT kind FROM companion_claim_otp_dispatch(NULL,NULL,NULL,NULL,NULL,false,false,gen_random_uuid()))
         = 'empty', 'The global ceiling includes both pools';

  UPDATE companion_rate_limits SET expires_at = clock_timestamp() - interval '1 second' WHERE key_hash = global_key;
  ASSERT (SELECT kind FROM companion_claim_otp_dispatch('later@example.test',origin,'later','later','c',false,true,gen_random_uuid()))
         = 'queued', 'A new arrival cannot pass the existing queue when capacity reopens';
  ASSERT (SELECT recipient FROM companion_claim_otp_dispatch(NULL,NULL,NULL,NULL,NULL,false,false,gen_random_uuid()))
         = ordinary, 'Drain the oldest waiting request first';
  ASSERT (SELECT recipient FROM companion_claim_otp_dispatch(NULL,NULL,NULL,NULL,NULL,false,false,gen_random_uuid()))
         = pending, 'Drain the second waiting request next';
  PERFORM companion_cancel_otp_dispatch('later');
  ASSERT (SELECT kind FROM companion_claim_otp_dispatch(NULL,NULL,NULL,NULL,NULL,false,false,gen_random_uuid()))
         = 'empty', 'Signing in with an existing code cancels a queued resend';
END;
$$;

DO $$
DECLARE
  ticket record;
  origin text := 'https://poffo.example.test';
  global_key text := encode(sha256(convert_to('auth:send:global:hour', 'UTF8')), 'hex');
BEGIN
  UPDATE companion_rate_limits SET count = 120 WHERE key_hash = global_key;
  SELECT * INTO ticket FROM companion_claim_otp_dispatch(
    'retry@example.test',origin,'retry','retry','retry-source',false,true,gen_random_uuid()
  );
  ASSERT ticket.kind = 'queued';
  UPDATE companion_rate_limits SET expires_at = clock_timestamp() - interval '1 second' WHERE key_hash = global_key;
  SELECT * INTO ticket FROM companion_claim_otp_dispatch(NULL,NULL,NULL,NULL,NULL,false,false,gen_random_uuid());
  ASSERT ticket.recipient = 'retry@example.test';
  PERFORM companion_finish_otp_dispatch(ticket.dispatch_id::bigint,false,90);
  ASSERT (SELECT count(*) FROM companion_otp_dispatch WHERE mailbox_hash = 'retry' AND claimed_at IS NULL) = 1,
         'A definite provider rate limit must leave an acknowledged request waiting';
  ASSERT (SELECT kind FROM companion_claim_otp_dispatch(NULL,NULL,NULL,NULL,NULL,false,false,gen_random_uuid()))
         = 'empty', 'The next worker must honor provider Retry-After';
  PERFORM companion_claim_otp_dispatch(
    'later-retry@example.test',origin,'later-retry','later-retry','later-source',false,true,gen_random_uuid()
  );
  UPDATE companion_otp_dispatch SET provider_retry_until = NULL WHERE mailbox_hash = 'retry';
  SELECT * INTO ticket FROM companion_claim_otp_dispatch(NULL,NULL,NULL,NULL,NULL,false,false,gen_random_uuid());
  ASSERT ticket.recipient = 'retry@example.test', 'The retry must keep its position ahead of newer requests';
  PERFORM companion_finish_otp_dispatch(ticket.dispatch_id::bigint,false,90);
  ASSERT (SELECT count(*) FROM companion_otp_dispatch WHERE mailbox_hash = 'retry' AND claimed_at IS NULL) = 0,
         'A second rate limit must not submit the same request indefinitely';
  UPDATE companion_otp_dispatch SET provider_retry_until = NULL WHERE mailbox_hash = 'retry';
  SELECT * INTO ticket FROM companion_claim_otp_dispatch(NULL,NULL,NULL,NULL,NULL,false,false,gen_random_uuid());
  ASSERT ticket.recipient = 'later-retry@example.test';
  PERFORM companion_cancel_otp_dispatch('later-retry');
  PERFORM companion_finish_otp_dispatch(ticket.dispatch_id::bigint,false,90);
  ASSERT (SELECT count(*) FROM companion_otp_dispatch WHERE mailbox_hash = 'later-retry' AND claimed_at IS NULL) = 0,
         'A successful verification must prevent retry of the captured pending request';
  UPDATE companion_otp_dispatch SET provider_retry_until = NULL WHERE mailbox_hash = 'later-retry';
END;
$$;

DO $$
DECLARE
  decision text;
  origin text := 'https://poffo.example.test';
  global_key text := encode(sha256(convert_to('auth:send:global:hour', 'UTF8')), 'hex');
BEGIN
  INSERT INTO neon_auth."user" VALUES ('reserve@example.test', true);
  UPDATE companion_rate_limits SET count = 120 WHERE key_hash = global_key;
  INSERT INTO companion_otp_dispatch (
    mailbox_hash, address_hash, client_hash, email, origin, may_use_reserve,
    returning_user, created_at, expires_at
  ) SELECT 'fixture-' || slot, 'fixture-' || slot, 'fixture-' || slot,
    'fixture-' || slot || '@example.test', origin, false, false, now(), now() + interval '2 hours'
    FROM generate_series(1,90) slot;
  SELECT kind INTO decision FROM companion_claim_otp_dispatch(
    'tail@example.test',origin,'tail','tail','tail-source',false,true,gen_random_uuid()
  );
  ASSERT decision = 'limit', 'An ordinary queue must leave space within the next window for reserved requests';
  SELECT kind INTO decision FROM companion_claim_otp_dispatch(
    'reserve@example.test',origin,'reserve','reserve','return-source',true,true,gen_random_uuid()
  );
  ASSERT decision = 'dispatch', 'An ordinary backlog must not block a reserved send';
END;
$$;

ROLLBACK;
