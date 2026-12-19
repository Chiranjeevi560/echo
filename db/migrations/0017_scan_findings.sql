-- Fixes for the confirmed candidates of the Claude Security scan of 2026-12-13 that live in the database; the verdict on
-- each candidate, by number, is in docs/reviews/claude-security-triage.md. Committed migrations are not edited (ADR
-- 0025), so the functions here replace earlier ones.

SET ROLE echo_definer;

-- 1. The security log's retention runs on the real clock (candidates 1 and 8). app.run_job read app.clock(), which any
-- caller sets through app.now, and the API's role may run jobs: one statement could have destroyed every day's key and
-- every row of the log the law asks for. The two steps are functions of their own that take the time, so a test can run
-- them at any date; no role but the owner may execute them, and app.run_job passes clock_timestamp().
-- Identifying fields: a day's key goes once all of that day is identifying_days old (never under 180), then the sealed
-- columns of that day are emptied in batches. The key goes first: from then on no copy can be read.
CREATE FUNCTION app.shred_security_keys(p_at timestamptz, p_lim integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer; cut date;
BEGIN
  SELECT (p_at AT TIME ZONE 'UTC')::date - greatest(s.identifying_days, 180) INTO cut FROM app.security_log_settings s;
  UPDATE app.security_log_keys SET wrapped_key = NULL, shredded_at = clock_timestamp() WHERE day < cut AND wrapped_key IS NOT NULL;
  UPDATE app.security_events e SET sealed_ip = NULL, sealed_agent = NULL FROM (
    SELECT tableoid, ctid FROM app.security_events WHERE key_day < cut AND (sealed_ip IS NOT NULL OR sealed_agent IS NOT NULL) LIMIT p_lim) x
    WHERE e.tableoid = x.tableoid AND e.ctid = x.ctid;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
-- Rows: deleted once older than row_days (never under 365); then whole months that end before the cut are dropped, and
-- destroyed keys of days before it are forgotten. Read tickets (3 below) last an hour; their audit entries stay.
CREATE FUNCTION app.purge_security_events(p_at timestamptz, p_lim integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer; cut_at timestamptz;
BEGIN
  SELECT p_at - make_interval(days => greatest(s.row_days, 365)) INTO cut_at FROM app.security_log_settings s;
  DELETE FROM app.security_events e USING (SELECT tableoid, ctid FROM app.security_events WHERE occurred_at < cut_at LIMIT p_lim) x
    WHERE e.tableoid = x.tableoid AND e.ctid = x.ctid;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n < p_lim THEN
    PERFORM app.drop_old_security_partitions(cut_at);
    DELETE FROM app.security_log_keys WHERE day < (cut_at AT TIME ZONE 'UTC')::date AND wrapped_key IS NULL;
  END IF;
  DELETE FROM app.security_reads WHERE opened_at < p_at - interval '1 day';
  RETURN n;
END $$;

-- 2. The catalogue (candidate 30). An entry nothing refers to is deleted by the PURGE_ENTITIES job, which needs an index
-- behind every reference. Ids are random, so an id in a person's own data does not say how many entries there are or
-- whether an entry is older than their own capture of it.
ALTER TABLE app.cultural_entities ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE app.jobs ADD COLUMN cursor bigint NOT NULL DEFAULT 0;
CREATE INDEX captures_entity_id_idx ON app.captures (entity_id);
CREATE INDEX draft_inbox_entity_id_idx ON app.draft_inbox (entity_id);
CREATE INDEX draft_seen_entity_id_idx ON app.draft_seen (entity_id);
CREATE INDEX user_behavior_events_entity_id_idx ON app.user_behavior_events (entity_id) WHERE entity_id IS NOT NULL;
CREATE FUNCTION app.entity_used(p_entity bigint) RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM app.captures x WHERE x.entity_id = p_entity) OR EXISTS (SELECT 1 FROM app.draft_inbox x WHERE x.entity_id = p_entity)
    OR EXISTS (SELECT 1 FROM app.draft_seen x WHERE x.entity_id = p_entity) OR EXISTS (SELECT 1 FROM app.published_cards x WHERE x.entity_id = p_entity)
    OR EXISTS (SELECT 1 FROM app.thread_messages x WHERE x.entity_id = p_entity) OR EXISTS (SELECT 1 FROM app.user_behavior_events x WHERE x.entity_id = p_entity) $$;
CREATE OR REPLACE FUNCTION app.upsert_entity(p_domain text, p_slug text, p_url text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE e bigint;
BEGIN
  IF app.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  -- The entry is locked against PURGE_ENTITIES until this transaction's own reference to it exists. A pass that finds
  -- neither lost a race (the entry was deleted, or its random id was taken), so it tries again.
  FOR i IN 1..5 LOOP
    SELECT c.entity_id INTO e FROM app.cultural_entities c WHERE c.slug = p_slug FOR KEY SHARE;
    IF e IS NOT NULL THEN RETURN e; END IF;
    INSERT INTO app.cultural_entities (entity_id, domain, slug, canonical_url) OVERRIDING SYSTEM VALUE
      VALUES (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))::bit(48)::bigint + 1, p_domain, p_slug, p_url)
      ON CONFLICT DO NOTHING RETURNING entity_id INTO e;
    IF e IS NOT NULL THEN RETURN e; END IF;
  END LOOP;
  RAISE EXCEPTION 'entity' USING ERRCODE = '40001';
END $$;

-- 3. A read of the security log is audited even if the reader rolls it back (candidates 37 and 38). The audit entry and a
-- ticket are written first, by one call; the read takes the ticket and refuses one opened in the same transaction, so
-- by the time anything is returned the audit entry is committed and the reader cannot take it back.
CREATE TABLE app.security_reads (
  ticket uuid PRIMARY KEY DEFAULT gen_random_uuid(), reader text NOT NULL, kind text NOT NULL CHECK (kind IN ('EVENTS', 'KEYS')),
  from_at timestamptz, to_at timestamptz, days date[], opened_xact xid8 NOT NULL DEFAULT pg_current_xact_id(), opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (CASE kind WHEN 'EVENTS' THEN from_at IS NOT NULL AND to_at IS NOT NULL AND days IS NULL ELSE days IS NOT NULL AND from_at IS NULL AND to_at IS NULL END)
);
CREATE INDEX ON app.security_reads (opened_at);
ALTER TABLE app.security_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.security_reads FORCE ROW LEVEL SECURITY;
REVOKE ALL ON app.security_reads FROM PUBLIC;
CREATE POLICY definer ON app.security_reads TO echo_definer USING (true) WITH CHECK (true);
DROP FUNCTION app.security_events_read(timestamptz, timestamptz, text);
DROP FUNCTION app.security_keys(date[], text);
CREATE FUNCTION app.security_events_open(p_from timestamptz, p_to timestamptz, p_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t uuid;
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 10 OR p_from IS NULL OR p_to IS NULL OR p_to <= p_from OR p_to - p_from > interval '31 days' THEN
    RAISE EXCEPTION 'BAD_READ' USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.security_reads (reader, kind, from_at, to_at) VALUES (session_user, 'EVENTS', p_from, p_to) RETURNING ticket INTO t;
  PERFORM app.audit_append('SECURITY_LOG', 'READ', jsonb_build_object('reader', session_user::text, 'ticket', t, 'from', p_from, 'to', p_to, 'reason', p_reason));
  RETURN t;
END $$;
CREATE FUNCTION app.security_keys_open(p_days date[], p_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t uuid;
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 10 OR coalesce(cardinality(p_days), 0) NOT BETWEEN 1 AND 31 THEN
    RAISE EXCEPTION 'BAD_READ' USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.security_reads (reader, kind, days) VALUES (session_user, 'KEYS', p_days) RETURNING ticket INTO t;
  PERFORM app.audit_append('SECURITY_LOG', 'KEYS', jsonb_build_object('reader', session_user::text, 'ticket', t, 'days', to_jsonb(p_days), 'reason', p_reason));
  RETURN t;
END $$;
-- The caller's own ticket of this kind, opened within the hour by a transaction that has committed.
CREATE FUNCTION app.security_read_ticket(p_ticket uuid, p_kind text) RETURNS app.security_reads LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE t app.security_reads;
BEGIN
  SELECT * INTO t FROM app.security_reads r WHERE r.ticket = p_ticket AND r.kind = p_kind AND r.reader = session_user AND r.opened_at > clock_timestamp() - interval '1 hour';
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_TICKET' USING ERRCODE = '42501'; END IF;
  IF t.opened_xact = pg_current_xact_id_if_assigned() THEN
    RAISE EXCEPTION 'TICKET_NOT_COMMITTED' USING ERRCODE = '42501', HINT = 'Open the ticket in a transaction of its own and commit it first.';
  END IF;
  RETURN t;
END $$;
CREATE FUNCTION app.security_events_read(p_ticket uuid)
RETURNS TABLE (occurred_at timestamptz, event_type text, request_id text, route text, status smallint, subject bytea, key_day date, sealed_ip bytea, sealed_agent bytea)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE t app.security_reads := app.security_read_ticket(p_ticket, 'EVENTS');
BEGIN
  RETURN QUERY SELECT e.occurred_at, e.event_type, e.request_id, e.route, e.status, e.subject, e.key_day, e.sealed_ip, e.sealed_agent
    FROM app.security_events e WHERE e.occurred_at >= t.from_at AND e.occurred_at < t.to_at ORDER BY e.occurred_at;
END $$;
CREATE FUNCTION app.security_keys(p_ticket uuid) RETURNS TABLE (key_day date, key_wrapped bytea) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE t app.security_reads := app.security_read_ticket(p_ticket, 'KEYS');
BEGIN
  RETURN QUERY SELECT k.day, k.wrapped_key FROM app.security_log_keys k WHERE k.day = ANY (t.days) AND k.wrapped_key IS NOT NULL;
END $$;

-- 4. Unlinking a device ends no session, so the log must not say it did (candidate 6).
ALTER TABLE app.security_events DROP CONSTRAINT security_events_event_type_check;
ALTER TABLE app.security_events ADD CONSTRAINT security_events_event_type_check CHECK (event_type IN (
  'SIGN_IN', 'SIGN_IN_FAILED', 'SIGN_UP', 'SIGN_OUT', 'STEP_UP', 'STEP_UP_FAILED', 'PASSKEY_ADDED', 'PASSKEY_REMOVED',
  'RECOVERY_USED', 'RECOVERY_REGENERATED', 'SESSION_REVOKED', 'DEVICE_UNLINKED', 'EXTENSION_TOKEN', 'ACCOUNT_DELETED', 'EXPORT',
  'RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'BAD_ORIGIN', 'PLAIN_HTTP_REFUSED', 'IDEMPOTENCY_MISMATCH',
  'SSRF_BLOCKED', 'WEBHOOK_SIGNATURE_FAILED', 'STAFF_ACTION', 'FLAG_CHANGED', 'SERVER_ERROR'));

-- 5. Nothing on a request's path scans a table a signed-out client can fill (candidates 4 and 13): expired rows are left
-- to the jobs PURGE_FLOWS and PURGE_RATE, each now behind an index.
CREATE INDEX auth_flows_expires_at_idx ON app.auth_flows (expires_at);
CREATE INDEX rate_windows_over_idx ON app.rate_windows (((win + 2) * secs));
CREATE OR REPLACE FUNCTION app.put_flow(p_hash bytea, p_kind text, p_data jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO app.auth_flows VALUES (p_hash, p_kind, p_data, now() + interval '5 minutes') $$;
-- A request may cost more than one: a batch of events costs its size against the person's day (candidates 30 and 45).
DROP FUNCTION app.rate_hit(text, integer, integer);
CREATE FUNCTION app.rate_hit(p_key text, p_limit integer, p_secs integer, p_cost integer DEFAULT 1) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t double precision := extract(epoch FROM clock_timestamp()); w bigint := floor(t / p_secs); cur int; prev int;
BEGIN
  INSERT INTO app.rate_windows AS r VALUES (p_key, w, p_cost, p_secs) ON CONFLICT (key, win) DO UPDATE SET n = r.n + p_cost RETURNING n INTO cur;
  SELECT n INTO prev FROM app.rate_windows WHERE key = p_key AND win = w - 1;
  RETURN cur + coalesce(prev, 0) * (1 - (t / p_secs - w)) <= p_limit;
END $$;
-- What one person may store in a day. Called in the transaction that stores it, as that person: the bucket is always the
-- caller's own, and a request that is refused or fails rolls its count back with everything else.
CREATE FUNCTION app.spend_day(p_what text, p_limit integer, p_cost integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF app.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  IF p_what NOT IN ('captures', 'events') OR p_cost < 1 THEN RAISE EXCEPTION 'spend' USING ERRCODE = '22023'; END IF;
  RETURN app.rate_hit('day:' || p_what || ':u' || app.uid(), p_limit, 86400, p_cost);
END $$;
-- A signed-out client's own bucket and its /48's, judged together. A /48 already at its limit is refused before its
-- client's bucket is made, so one that is refused adds no rows however many /64s it sends from. Otherwise the client's
-- own limit comes first: one /64 over its own limit does not use up the /48's.
CREATE FUNCTION app.rate_hit_wide(p_key text, p_limit integer, p_wide text, p_wide_limit integer, p_secs integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t double precision := extract(epoch FROM clock_timestamp()); w bigint := floor(t / p_secs); held double precision;
BEGIN
  SELECT coalesce(sum(r.n * CASE WHEN r.win = w THEN 1 ELSE 1 - (t / p_secs - w) END), 0) INTO held
    FROM app.rate_windows r WHERE r.key = p_wide AND r.win IN (w, w - 1);
  IF held >= p_wide_limit THEN RETURN 'WIDE'; END IF;
  IF NOT app.rate_hit(p_key, p_limit, p_secs) THEN RETURN 'OWN'; END IF;
  RETURN CASE WHEN app.rate_hit(p_wide, p_wide_limit, p_secs) THEN 'OK' ELSE 'WIDE' END;
END $$;

-- 6. Backoff that cannot overflow (candidate 15): power(2, n) of an interval is out of range after a few dozen failures,
-- the retry itself then failed, and the row was due again at once, for ever. 2^12 of either step is past the hour's cap.
CREATE OR REPLACE FUNCTION app.job_failed(p_name text, p_error text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE app.jobs SET failures = failures + 1, last_error = left(p_error, 500),
    next_run = now() + least(interval '1 hour', interval '1 minute' * power(2, least(failures, 12))) WHERE name = p_name $$;

-- 7. A push is retried only to the phones it has not reached, and not for ever (candidates 21 and 46). sent_to holds the
-- SHA-256 of each token that is settled for this event. The 24th failure, about 15 hours in, is the last: the event is
-- closed with its error kept, since "posted today's card" is no news after that.
ALTER TABLE app.outbox_events ADD COLUMN sent_to bytea[] NOT NULL DEFAULT '{}';
DROP FUNCTION app.outbox_retry(bigint, text);
CREATE FUNCTION app.outbox_retry(p_id bigint, p_error text, p_settled text[] DEFAULT '{}') RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE app.outbox_events SET attempts = attempts + 1, last_error = left(p_error, 500),
    sent_to = sent_to || ARRAY(SELECT sha256(convert_to(t, 'UTF8')) FROM unnest(p_settled) t),
    delivered_at = CASE WHEN attempts >= 23 THEN now() END,
    available_at = now() + least(interval '1 hour', interval '5 seconds' * power(2, least(attempts, 12))) WHERE outbox_id = p_id RETURNING delivered_at IS NULL $$;
CREATE OR REPLACE FUNCTION app.push_targets(p_outbox bigint) RETURNS TABLE (user_id bigint, token text, author text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT DISTINCT t.user_id, t.token, a.handle
  FROM app.outbox_events o JOIN app.users a ON a.user_id = o.user_id
  JOIN app.inner_circle i ON i.owner_id = o.user_id
  JOIN app.push_tokens t ON t.user_id = i.member_id
  JOIN app.sessions s ON s.session_id = t.session_id AND s.user_id = t.user_id AND s.expires_at > now()
  WHERE o.outbox_id = p_outbox AND i.member_id <> o.user_id AND sha256(convert_to(t.token, 'UTF8')) <> ALL (o.sent_to)
    AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = i.member_id AND m.muted_id = o.user_id)
    AND NOT EXISTS (SELECT 1 FROM app.blocks b WHERE (b.blocker_id, b.blocked_id) IN ((i.member_id, o.user_id), (o.user_id, i.member_id)))
    AND (o.topic = 'CARD_PUBLISHED' OR EXISTS (SELECT 1 FROM app.published_cards p WHERE p.user_id = i.member_id AND p.entity_id = (o.payload->>'entity_id')::bigint))
  LIMIT 500 $$;

-- 8. A session is as fresh as the sign-in behind it (candidate 22): an OpenID Connect provider may sign a person in from
-- a session it opened days ago, and says when (auth_time). Passkeys and recovery codes are used now.
DROP FUNCTION app.create_session(bigint, bytea, text);
CREATE FUNCTION app.create_session(p_user bigint, p_hash bytea, p_kind text, p_auth_at timestamptz DEFAULT now()) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ INSERT INTO app.sessions (token_hash, user_id, expires_at, kind, auth_at) VALUES (p_hash, p_user, now() + interval '30 days', p_kind, least(p_auth_at, now())) $$;

-- 9. A full circle is refused before the handle is looked up (candidate 23), so a full circle cannot be used to ask,
-- with no trace, whether a person blocked you. With room, a blocked person is "no such person", as on Instagram.
CREATE OR REPLACE FUNCTION app.add_to_circle(p_handle text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m bigint;
BEGIN
  -- This row's lock also orders the add against app.block_user, whose new row needs a share of it (candidate 36).
  PERFORM 1 FROM app.users WHERE user_id = app.uid() FOR UPDATE;
  IF (SELECT count(*) FROM app.inner_circle WHERE owner_id = app.uid()) >= 25 THEN RAISE EXCEPTION 'circle full' USING ERRCODE = 'EC005'; END IF;
  SELECT user_id INTO m FROM app.users WHERE handle = p_handle AND user_id <> app.uid();
  IF m IS NULL OR app.is_blocked(app.uid(), m) THEN RAISE EXCEPTION 'no such person' USING ERRCODE = 'EC004'; END IF;
  INSERT INTO app.inner_circle VALUES (app.uid(), m) ON CONFLICT DO NOTHING;
  RETURN m;
END $$;

ALTER TABLE app.jobs DROP CONSTRAINT jobs_name_check;
ALTER TABLE app.jobs ADD CONSTRAINT jobs_name_check CHECK (name IN ('PURGE_EVENTS', 'PURGE_DRAFTS', 'PURGE_SESSIONS', 'PURGE_FLOWS', 'PURGE_RATE',
  'PURGE_IDEMPOTENCY', 'PURGE_OUTBOX', 'ROLL_EVENT_PARTITIONS', 'PURGE_DELETED_SESSIONS', 'SHRED_SECURITY_KEYS', 'PURGE_SECURITY_EVENTS', 'PURGE_ENTITIES'));
INSERT INTO app.jobs (name, every) VALUES ('PURGE_ENTITIES', '1 minute');
CREATE OR REPLACE FUNCTION app.run_job(p_name text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer; lim constant integer := 10000; page constant integer := 2000; seen bigint[]; unused bigint[];
BEGIN
  CASE p_name
    -- (tableoid, ctid) names a row uniquely across partitions; ctid alone repeats in every partition.
    WHEN 'PURGE_EVENTS' THEN DELETE FROM app.user_behavior_events e USING (
      SELECT tableoid, ctid FROM app.user_behavior_events WHERE received_at < now() - interval '13 months' LIMIT lim) x
      WHERE e.tableoid = x.tableoid AND e.ctid = x.ctid;
      GET DIAGNOSTICS n = ROW_COUNT;
      DELETE FROM app.event_ids WHERE ctid = ANY (ARRAY(SELECT ctid FROM app.event_ids WHERE received_at < now() - interval '13 months' LIMIT lim));
    WHEN 'PURGE_DRAFTS' THEN DELETE FROM app.draft_inbox WHERE draft_id IN (SELECT d.draft_id FROM app.draft_inbox d JOIN app.users u USING (user_id)
      WHERE d.draft_day < (now() AT TIME ZONE u.zone)::date LIMIT lim);
      GET DIAGNOSTICS n = ROW_COUNT;
    WHEN 'PURGE_SESSIONS' THEN DELETE FROM app.sessions WHERE token_hash IN (SELECT token_hash FROM app.sessions WHERE expires_at < now() LIMIT lim);
      GET DIAGNOSTICS n = ROW_COUNT;
    WHEN 'PURGE_FLOWS' THEN DELETE FROM app.auth_flows WHERE flow_hash IN (SELECT flow_hash FROM app.auth_flows WHERE expires_at < now() LIMIT lim);
      GET DIAGNOSTICS n = ROW_COUNT;
    WHEN 'PURGE_RATE' THEN DELETE FROM app.rate_windows WHERE ctid = ANY (ARRAY(
      SELECT ctid FROM app.rate_windows WHERE (win + 2) * secs < floor(extract(epoch FROM now()))::bigint LIMIT lim));
      GET DIAGNOSTICS n = ROW_COUNT;
    WHEN 'PURGE_IDEMPOTENCY' THEN DELETE FROM app.idempotency_keys WHERE ctid = ANY (ARRAY(
      SELECT ctid FROM app.idempotency_keys WHERE created_at < now() - interval '24 hours' LIMIT lim));
      GET DIAGNOSTICS n = ROW_COUNT;
    WHEN 'PURGE_OUTBOX' THEN DELETE FROM app.outbox_events WHERE outbox_id IN (
      SELECT outbox_id FROM app.outbox_events WHERE delivered_at < now() - interval '7 days' LIMIT lim);
      GET DIAGNOSTICS n = ROW_COUNT;
    WHEN 'PURGE_DELETED_SESSIONS' THEN DELETE FROM app.deleted_sessions WHERE token_hash IN (
      SELECT token_hash FROM app.deleted_sessions WHERE deleted_at < now() - interval '31 days' LIMIT lim);
      GET DIAGNOSTICS n = ROW_COUNT;
    WHEN 'ROLL_EVENT_PARTITIONS' THEN
      PERFORM app.ensure_event_partition((now() + interval '1 month')::date), app.ensure_event_partition((now() + interval '2 months')::date);
      PERFORM app.ensure_security_partition((now() + interval '1 month')::date), app.ensure_security_partition((now() + interval '2 months')::date);
      n := app.drop_old_event_partitions();
    -- Both read the real clock, never app.now, which any caller can set (scan candidates 1 and 8).
    WHEN 'SHRED_SECURITY_KEYS' THEN n := app.shred_security_keys(clock_timestamp(), lim);
    WHEN 'PURGE_SECURITY_EVENTS' THEN n := app.purge_security_events(clock_timestamp(), lim);
    -- A catalogue entry nothing refers to any more goes, at least a day after it was made (candidate 30): so a link
    -- saved by an account that is deleted does not outlive it. One page of the table a run, round and round. The
    -- candidates are locked first and judged again in a second statement, so a capture made meanwhile keeps its entry.
    WHEN 'PURGE_ENTITIES' THEN
      seen := ARRAY(SELECT e.entity_id FROM app.cultural_entities e WHERE e.entity_id > (SELECT j.cursor FROM app.jobs j WHERE j.name = p_name) ORDER BY e.entity_id LIMIT page);
      unused := ARRAY(SELECT e.entity_id FROM app.cultural_entities e WHERE e.entity_id = ANY (seen) AND e.created_at < now() - interval '1 day'
        AND NOT app.entity_used(e.entity_id) FOR UPDATE SKIP LOCKED);
      DELETE FROM app.cultural_entities e WHERE e.entity_id = ANY (unused) AND NOT app.entity_used(e.entity_id);
      GET DIAGNOSTICS n = ROW_COUNT;
      UPDATE app.jobs SET cursor = CASE WHEN cardinality(seen) < page THEN 0 ELSE seen[page] END WHERE name = p_name;
  END CASE;
  UPDATE app.jobs SET next_run = CASE WHEN n >= lim THEN now() ELSE now() + every END, last_run = now(), runs = runs + 1, failures = 0, last_error = NULL
    WHERE name = p_name;
  RETURN n;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.rate_hit(text, integer, integer, integer), app.rate_hit_wide(text, integer, text, integer, integer), app.outbox_retry(bigint, text, text[]), app.create_session(bigint, bytea, text, timestamptz) TO echo_api;
GRANT EXECUTE ON FUNCTION app.spend_day(text, integer, integer) TO echo_authenticated;
GRANT EXECUTE ON FUNCTION app.security_events_open(timestamptz, timestamptz, text), app.security_keys_open(date[], text), app.security_events_read(uuid), app.security_keys(uuid) TO echo_security_reader;

RESET ROLE;
