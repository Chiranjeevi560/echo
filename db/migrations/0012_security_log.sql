-- The security log of ADR 0019 (D13-12, D13-10, D09-19; gaps LR-01 to LR-04 of docs/reviews/security-gaps-2026-12-06.md).
--
-- CERT-In's Directions of 28 April 2022 (section 70B(6) of the IT Act) ask for 180 days of logs of all ICT systems,
-- kept in India, and a report within 6 hours of noticing an incident. Echo's operational rows (sessions, rate windows,
-- idempotency keys) are purged early on purpose, so a separate log records each security-relevant event when it
-- happens. Google's admin audit logs (400 days) and Meta's and Apple's "recent security activity" pages are the model.
--
-- What a row holds: the real time (clock_timestamp(), not request time), the event type from a closed list, the
-- request id, the route template, the status, the subject as a keyed hash of the user id (the key is held by the KMS
-- port, so the database alone names no one), and the client address and user agent sealed under that day's own data
-- key. Never content, handles, email, tokens, cookies, codes or passwords.
--
-- Retention in two stages (owner decision, ADR 0019 decision 4):
--   * identifying fields, 180 days: SHRED_SECURITY_KEYS destroys each day's wrapped key once the whole day is 180 days
--     old, then empties the sealed columns. Copies in backups can no longer be read.
--   * the rest of the row, 1 year: PURGE_SECURITY_EVENTS deletes rows older than 365 days and drops empty months.
--   Both floors are CHECKs on app.security_log_settings, and the jobs take the greater of the setting and the floor.
--
-- Purpose lock (ADR 0003 "Essential", ADR 0019 decision 5): recorded whatever the person's consent, Ghost Mode or
-- Sec-GPC, as rate limiting is; never read by ads, ranking, Duo/Trio or analytics. The API writes only through
-- app.security_record(); no request role can read the table. Only echo_security_reader reads it, through
-- app.security_events_read(), and every read is written to the audit chain with its reason.
--
-- Everything below is created as echo_definer (ADR 0027), so every new table and function has the dedicated owner.

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'echo_security_reader') THEN
    CREATE ROLE echo_security_reader NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT;
  END IF;
END $$;
GRANT USAGE ON SCHEMA app TO echo_security_reader;

SET ROLE echo_definer;

-- One row: how long each stage lasts. The floors are the law (180 days) and the owner's decision (1 year).
CREATE TABLE app.security_log_settings (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  identifying_days integer NOT NULL DEFAULT 180 CHECK (identifying_days >= 180),
  row_days integer NOT NULL DEFAULT 365 CHECK (row_days >= 365),
  CHECK (identifying_days <= row_days)
);

-- One data key per UTC day, wrapped by the KMS port. A NULL key has been destroyed: that day's sealed fields are gone.
CREATE TABLE app.security_log_keys (
  day date PRIMARY KEY,
  wrapped_key bytea CHECK (octet_length(wrapped_key) BETWEEN 16 AND 1024),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  shredded_at timestamptz,
  CHECK ((wrapped_key IS NULL) = (shredded_at IS NOT NULL))
);

CREATE TABLE app.security_events (
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  event_type text NOT NULL CHECK (event_type IN (
    'SIGN_IN', 'SIGN_IN_FAILED', 'SIGN_UP', 'SIGN_OUT', 'STEP_UP', 'STEP_UP_FAILED', 'PASSKEY_ADDED', 'PASSKEY_REMOVED',
    'RECOVERY_USED', 'RECOVERY_REGENERATED', 'SESSION_REVOKED', 'EXTENSION_TOKEN', 'ACCOUNT_DELETED', 'EXPORT',
    'RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'BAD_ORIGIN', 'PLAIN_HTTP_REFUSED', 'IDEMPOTENCY_MISMATCH',
    'SSRF_BLOCKED', 'WEBHOOK_SIGNATURE_FAILED', 'STAFF_ACTION', 'FLAG_CHANGED', 'SERVER_ERROR')),
  request_id text CHECK (request_id ~ '^[A-Za-z0-9._-]{1,64}$'),
  route text CHECK (length(route) <= 200),
  status smallint CHECK (status BETWEEN 100 AND 599),
  subject bytea CHECK (octet_length(subject) = 32),
  key_day date,
  sealed_ip bytea CHECK (octet_length(sealed_ip) <= 512),
  sealed_agent bytea CHECK (octet_length(sealed_agent) <= 2048),
  -- Sealed fields are always under the key of the day the event happened, so the shred date is exact.
  CHECK ((sealed_ip IS NULL AND sealed_agent IS NULL) OR key_day = (occurred_at AT TIME ZONE 'UTC')::date)
) PARTITION BY RANGE (occurred_at);
CREATE TABLE app.security_events_default PARTITION OF app.security_events DEFAULT;
CREATE INDEX ON app.security_events (occurred_at);
CREATE INDEX ON app.security_events (subject, occurred_at DESC) WHERE subject IS NOT NULL;
CREATE INDEX ON app.security_events (key_day) WHERE sealed_ip IS NOT NULL OR sealed_agent IS NOT NULL;

-- A fixed number of hours later. Immutable, unlike timestamptz + interval in general: hours do not depend on the time
-- zone (days and months do), so it may compute a stored column.
CREATE FUNCTION app.hours_after(p timestamptz, h integer) RETURNS timestamptz LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS
$$ SELECT p + make_interval(hours => h) $$;

-- The 6-hour report (ADR 0019 decision 10, D09-19). The deadlines are computed by the database, never typed. No person's
-- data: the incident names an Annexure I type and a short title; who opened and reported it is in the audit chain.
CREATE TABLE app.incidents (
  incident_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  annex_type text NOT NULL CHECK (annex_type IN ('i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii',
    'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx')),
  title text NOT NULL CHECK (length(title) BETWEEN 5 AND 200),
  noticed_at timestamptz NOT NULL,
  cert_in_due timestamptz GENERATED ALWAYS AS (app.hours_after(noticed_at, 6)) STORED,
  dpdp_due timestamptz GENERATED ALWAYS AS (app.hours_after(noticed_at, 72)) STORED,
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reported_at timestamptz,
  CHECK (noticed_at <= opened_at),
  CHECK (reported_at IS NULL OR reported_at >= noticed_at)
);

-- Detection (LR-03): the end of the last window the rules have seen, so each event is judged once.
CREATE TABLE app.security_detection (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  detected_to timestamptz NOT NULL DEFAULT clock_timestamp()
);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['security_log_settings', 'security_log_keys', 'security_events', 'security_events_default', 'incidents', 'security_detection'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY; ALTER TABLE app.%I FORCE ROW LEVEL SECURITY; REVOKE ALL ON app.%I FROM PUBLIC', t, t, t);
    IF t <> 'security_events_default' THEN
      EXECUTE format('CREATE POLICY definer ON app.%I TO echo_definer USING (true) WITH CHECK (true)', t);
    END IF;
  END LOOP;
END $$;
-- The parent's policy covers rows read through it; a partition read directly needs its own.
CREATE POLICY definer ON app.security_events_default TO echo_definer USING (true) WITH CHECK (true);
INSERT INTO app.security_log_settings DEFAULT VALUES;
INSERT INTO app.security_detection DEFAULT VALUES;

CREATE FUNCTION app.ensure_security_partition(p_month date) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m date := date_trunc('month', p_month)::date; t text := format('security_events_y%sm%s', to_char(m, 'YYYY'), to_char(m, 'MM'));
BEGIN
  IF to_regclass('app.' || t) IS NULL THEN
    EXECUTE format('CREATE TABLE app.%I (LIKE app.security_events INCLUDING DEFAULTS INCLUDING CONSTRAINTS)', t);
    EXECUTE format('WITH moved AS (DELETE FROM app.security_events_default WHERE occurred_at >= %L AND occurred_at < %L RETURNING *) INSERT INTO app.%I SELECT * FROM moved',
      m, (m + interval '1 month')::date, t);
    EXECUTE format('ALTER TABLE app.security_events ATTACH PARTITION app.%I FOR VALUES FROM (%L) TO (%L)', t, m, (m + interval '1 month')::date);
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY; ALTER TABLE app.%I FORCE ROW LEVEL SECURITY; REVOKE ALL ON app.%I FROM PUBLIC', t, t, t);
    EXECUTE format('CREATE POLICY definer ON app.%I TO echo_definer USING (true) WITH CHECK (true)', t);
  END IF;
  RETURN t;
END $$;
DO $$ DECLARE m date; BEGIN
  FOR m IN SELECT generate_series(date_trunc('month', now()) - interval '1 month', date_trunc('month', now()) + interval '2 months', interval '1 month')::date LOOP
    PERFORM app.ensure_security_partition(m);
  END LOOP;
END $$;

-- Today's data key: the first caller's wrapped key is kept, and every caller gets the kept one back, so two servers
-- starting a day at once seal under the same key (db/test/security-log.test.ts forces that race).
CREATE FUNCTION app.security_day_key(p_wrapped bytea) RETURNS TABLE (key_day date, key_wrapped bytea) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d date := (clock_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
  INSERT INTO app.security_log_keys AS k (day, wrapped_key) VALUES (d, p_wrapped) ON CONFLICT (day) DO NOTHING;
  RETURN QUERY SELECT k.day, k.wrapped_key FROM app.security_log_keys k WHERE k.day = d;
END $$;
-- The keys of the days whose sealed fields may still be read (for the reader's unsealing tool).
CREATE FUNCTION app.security_keys(p_days date[]) RETURNS TABLE (key_day date, key_wrapped bytea) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT k.day, k.wrapped_key FROM app.security_log_keys k WHERE k.day = ANY (p_days) AND k.wrapped_key IS NOT NULL $$;

-- One event. Sealed fields must be under today's key; a caller holding yesterday's key (midnight passed) gets
-- KEY_DAY and seals again under the new day's key.
CREATE FUNCTION app.security_record(p_type text, p_request text, p_route text, p_status integer, p_subject bytea, p_key_day date, p_ip bytea, p_agent bytea)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t timestamptz := clock_timestamp();
BEGIN
  IF (p_ip IS NOT NULL OR p_agent IS NOT NULL) AND p_key_day IS DISTINCT FROM (t AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'KEY_DAY' USING ERRCODE = 'EC020';
  END IF;
  INSERT INTO app.security_events (occurred_at, event_type, request_id, route, status, subject, key_day, sealed_ip, sealed_agent)
    VALUES (t, p_type, p_request, p_route, p_status, p_subject, CASE WHEN p_ip IS NULL AND p_agent IS NULL THEN NULL ELSE p_key_day END, p_ip, p_agent);
END $$;

-- The person's own recent security activity (Apple, Google and Meta all show one): time, type and route, never the
-- sealed fields. The subject is the keyed hash the API set for this transaction, after it set the person's id.
CREATE FUNCTION app.security_subject() RETURNS bytea LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN app.uid() IS NOT NULL AND current_setting('app.security_subject', true) ~ '^[0-9a-f]{64}$'
    THEN decode(current_setting('app.security_subject', true), 'hex') END $$;
CREATE FUNCTION app.my_security_events(p_limit integer) RETURNS TABLE (occurred_at timestamptz, event_type text, route text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT e.occurred_at, e.event_type, e.route FROM app.security_events e
  WHERE e.subject = app.security_subject() ORDER BY e.occurred_at DESC LIMIT least(greatest(p_limit, 1), 200) $$;

-- Detection claims the window since the last claim, at least 5 minutes long and at most 1 hour, and counts it. The row
-- lock makes every event judged by exactly one server; a page that fails rolls the claim back to be judged again.
CREATE FUNCTION app.security_detect_claim() RETURNS TABLE (window_from timestamptz, window_to timestamptz, event_type text, subject bytea, n integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE f timestamptz; t timestamptz := clock_timestamp();
BEGIN
  SELECT greatest(d.detected_to, t - interval '1 hour') INTO f FROM app.security_detection d FOR UPDATE;
  IF t - f < interval '5 minutes' THEN RETURN; END IF;
  UPDATE app.security_detection SET detected_to = t;
  RETURN QUERY SELECT f, t, e.event_type, e.subject, count(*)::integer FROM app.security_events e
    WHERE e.occurred_at >= f AND e.occurred_at < t GROUP BY e.event_type, e.subject;
END $$;

-- The reader (ADR 0019 decision 6, D13-10): a time range of at most 31 days, a written reason, and an audit entry.
CREATE FUNCTION app.security_events_read(p_from timestamptz, p_to timestamptz, p_reason text)
RETURNS TABLE (occurred_at timestamptz, event_type text, request_id text, route text, status smallint, subject bytea, key_day date, sealed_ip bytea, sealed_agent bytea)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 10 OR p_to <= p_from OR p_to - p_from > interval '31 days' THEN
    RAISE EXCEPTION 'BAD_READ' USING ERRCODE = '22023';
  END IF;
  PERFORM app.audit_append('SECURITY_LOG', 'READ', jsonb_build_object('reader', session_user::text, 'from', p_from, 'to', p_to, 'reason', p_reason));
  RETURN QUERY SELECT e.occurred_at, e.event_type, e.request_id, e.route, e.status, e.subject, e.key_day, e.sealed_ip, e.sealed_agent
    FROM app.security_events e WHERE e.occurred_at >= p_from AND e.occurred_at < p_to ORDER BY e.occurred_at;
END $$;

CREATE FUNCTION app.incident_open(p_annex text, p_title text, p_noticed timestamptz) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE id bigint;
BEGIN
  INSERT INTO app.incidents (annex_type, title, noticed_at) VALUES (p_annex, p_title, p_noticed) RETURNING incident_id INTO id;
  PERFORM app.audit_append('INCIDENT', 'OPEN', jsonb_build_object('incident', id, 'annex', p_annex, 'by', session_user::text));
  RETURN id;
END $$;
-- Marks the CERT-In report sent; returns whether it met the 6-hour deadline.
CREATE FUNCTION app.incident_reported(p_id bigint) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE ok boolean;
BEGIN
  UPDATE app.incidents SET reported_at = clock_timestamp() WHERE incident_id = p_id AND reported_at IS NULL RETURNING reported_at <= cert_in_due INTO ok;
  IF ok IS NULL THEN RAISE EXCEPTION 'NOT_FOUND' USING ERRCODE = 'EC006'; END IF;
  PERFORM app.audit_append('INCIDENT', 'REPORTED', jsonb_build_object('incident', p_id, 'on_time', ok, 'by', session_user::text));
  RETURN ok;
END $$;

-- The person's export: their own security events (ADR 0019 decision 7). Erasure keeps them (legal duty, decision 7);
-- only the keyed hash links them, and the identifying fields are shredded at 180 days whatever happens.
CREATE OR REPLACE FUNCTION app.export_me() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH me AS (SELECT app.uid() id)
  SELECT jsonb_build_object(
    'users', (SELECT to_jsonb(u) FROM app.users u, me WHERE u.user_id = me.id),
    'sessions', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', s.kind, 'signed_in_at', s.auth_at, 'expires_at', s.expires_at)), '[]') FROM app.sessions s, me WHERE s.user_id = me.id),
    'inner_circle', (SELECT coalesce(jsonb_agg(jsonb_build_object('handle', u.handle, 'sees_my_cards', i.owner_id = me.id)), '[]')
      FROM app.inner_circle i, me, app.users u WHERE me.id IN (i.owner_id, i.member_id) AND u.user_id = CASE WHEN i.owner_id = me.id THEN i.member_id ELSE i.owner_id END),
    'captures', (SELECT coalesce(jsonb_agg(to_jsonb(c)), '[]') FROM app.captures c, me WHERE c.user_id = me.id),
    'user_anomaly_baselines', (SELECT coalesce(jsonb_agg(to_jsonb(b)), '[]') FROM app.user_anomaly_baselines b, me WHERE b.user_id = me.id),
    'draft_inbox', (SELECT coalesce(jsonb_agg(to_jsonb(d)), '[]') FROM app.draft_inbox d, me WHERE d.user_id = me.id),
    'draft_seen', (SELECT coalesce(jsonb_agg(to_jsonb(d)), '[]') FROM app.draft_seen d, me WHERE d.user_id = me.id),
    'publish_days', (SELECT coalesce(jsonb_agg(p.publish_day), '[]') FROM app.publish_days p, me WHERE p.user_id = me.id),
    'published_cards', (SELECT coalesce(jsonb_agg(to_jsonb(p)), '[]') FROM app.published_cards p, me WHERE p.user_id = me.id),
    'user_behavior_events', (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.occurred_at), '[]') FROM app.user_behavior_events e, me WHERE e.user_id = me.id),
    'event_ids', (SELECT jsonb_build_object('count', count(*)) FROM app.event_ids x, me WHERE x.user_id = me.id),
    'devices', (SELECT coalesce(jsonb_agg(to_jsonb(d)), '[]') FROM app.devices d, me WHERE d.user_id = me.id),
    'thread_messages', (SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]') FROM app.thread_messages t, me WHERE t.user_id = me.id),
    'identities', (SELECT coalesce(jsonb_agg(jsonb_build_object('issuer', i.issuer, 'subject', i.subject)), '[]') FROM app.identities i, me WHERE i.user_id = me.id),
    'passkeys', (SELECT coalesce(jsonb_agg(jsonb_build_object('credential_id', k.credential_id, 'created_at', k.created_at)), '[]') FROM app.passkeys k, me WHERE k.user_id = me.id),
    'blocks', (SELECT coalesce(jsonb_agg(jsonb_build_object('handle', u.handle, 'at', b.created_at)), '[]') FROM app.blocks b JOIN app.users u ON u.user_id = b.blocked_id, me WHERE b.blocker_id = me.id),
    'mutes', (SELECT coalesce(jsonb_agg(jsonb_build_object('handle', u.handle, 'at', m.created_at)), '[]') FROM app.mutes m JOIN app.users u ON u.user_id = m.muted_id, me WHERE m.muter_id = me.id),
    'reports', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.report_id, 'kind', r.kind, 'reason', r.reason, 'note', r.note, 'status', r.status, 'at', r.created_at)), '[]')
      FROM app.reports r, me WHERE r.reporter_id = me.id),
    'recovery_codes', (SELECT jsonb_build_object('unused', count(*)) FROM app.recovery_codes c, me WHERE c.user_id = me.id),
    'moderators', (SELECT to_jsonb(EXISTS (SELECT 1 FROM app.moderators m WHERE m.user_id = me.id)) FROM me),
    'push_tokens', (SELECT coalesce(jsonb_agg(jsonb_build_object('platform', t.platform, 'at', t.created_at)), '[]') FROM app.push_tokens t, me WHERE t.user_id = me.id),
    'idempotency_keys', (SELECT coalesce(jsonb_agg(jsonb_build_object('route', k.route, 'status', k.status, 'at', k.created_at)), '[]') FROM app.idempotency_keys k, me WHERE k.user_id = me.id),
    'outbox_events', (SELECT coalesce(jsonb_agg(jsonb_build_object('topic', o.topic, 'at', o.created_at, 'delivered_at', o.delivered_at)), '[]') FROM app.outbox_events o, me WHERE o.user_id = me.id),
    'feature_flags', (SELECT coalesce(jsonb_agg(jsonb_build_object('flag', f.name, 'enabled', f.enabled, 'at', f.updated_at)), '[]') FROM app.feature_flags f, me WHERE f.updated_by = me.id),
    'audit_chain', (SELECT coalesce(jsonb_agg(jsonb_build_object('stream', a.stream, 'action', a.action, 'payload', a.payload, 'at', a.created_at)), '[]')
      FROM app.audit_chain a, me WHERE a.actor_id = me.id),
    'security_events', (SELECT coalesce(jsonb_agg(jsonb_build_object('type', e.event_type, 'route', e.route, 'status', e.status, 'at', e.occurred_at) ORDER BY e.occurred_at), '[]')
      FROM app.security_events e WHERE e.subject = app.security_subject())) $$;

ALTER TABLE app.jobs DROP CONSTRAINT jobs_name_check;
ALTER TABLE app.jobs ADD CONSTRAINT jobs_name_check CHECK (name IN ('PURGE_EVENTS', 'PURGE_DRAFTS', 'PURGE_SESSIONS', 'PURGE_FLOWS', 'PURGE_RATE',
  'PURGE_IDEMPOTENCY', 'PURGE_OUTBOX', 'ROLL_EVENT_PARTITIONS', 'PURGE_DELETED_SESSIONS', 'SHRED_SECURITY_KEYS', 'PURGE_SECURITY_EVENTS'));
INSERT INTO app.jobs (name, every) VALUES ('SHRED_SECURITY_KEYS', '1 hour'), ('PURGE_SECURITY_EVENTS', '1 day');
-- The security jobs read the clock through app.clock(), which is now() for the worker (it never sets a request time),
-- so a test can run them at any date (db/test/security-log.test.ts, the retention property).
CREATE OR REPLACE FUNCTION app.run_job(p_name text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer; lim constant integer := 10000; s app.security_log_settings; cut date; cut_at timestamptz;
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
      SELECT ctid FROM app.rate_windows WHERE (win + 2) * secs < extract(epoch FROM now()) LIMIT lim));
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
    -- Identifying fields: a day's key goes once all of that day is identifying_days old (never under 180), then the
    -- sealed columns of that day are emptied in batches. The key goes first: from then on no copy can be read.
    WHEN 'SHRED_SECURITY_KEYS' THEN
      SELECT * INTO s FROM app.security_log_settings;
      cut := (app.clock() AT TIME ZONE 'UTC')::date - greatest(s.identifying_days, 180);
      UPDATE app.security_log_keys SET wrapped_key = NULL, shredded_at = clock_timestamp() WHERE day < cut AND wrapped_key IS NOT NULL;
      UPDATE app.security_events e SET sealed_ip = NULL, sealed_agent = NULL FROM (
        SELECT tableoid, ctid FROM app.security_events WHERE key_day < cut AND (sealed_ip IS NOT NULL OR sealed_agent IS NOT NULL) LIMIT lim) x
        WHERE e.tableoid = x.tableoid AND e.ctid = x.ctid;
      GET DIAGNOSTICS n = ROW_COUNT;
    -- Rows: deleted once older than row_days (never under 365); then whole months that end before the cut are dropped,
    -- and destroyed keys of days before it are forgotten.
    WHEN 'PURGE_SECURITY_EVENTS' THEN
      SELECT * INTO s FROM app.security_log_settings;
      cut_at := app.clock() - make_interval(days => greatest(s.row_days, 365));
      DELETE FROM app.security_events e USING (SELECT tableoid, ctid FROM app.security_events WHERE occurred_at < cut_at LIMIT lim) x
        WHERE e.tableoid = x.tableoid AND e.ctid = x.ctid;
      GET DIAGNOSTICS n = ROW_COUNT;
      IF n < lim THEN
        PERFORM app.drop_old_security_partitions(cut_at);
        DELETE FROM app.security_log_keys WHERE day < (cut_at AT TIME ZONE 'UTC')::date AND wrapped_key IS NULL;
      END IF;
  END CASE;
  UPDATE app.jobs SET next_run = CASE WHEN n >= lim THEN now() ELSE now() + every END, last_run = now(), runs = runs + 1, failures = 0, last_error = NULL
    WHERE name = p_name;
  RETURN n;
END $$;
-- Drops months whose last instant is before the cut (all their rows are older than the row floor).
CREATE FUNCTION app.drop_old_security_partitions(p_cut timestamptz) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
    WHERE i.inhparent = 'app.security_events'::regclass AND c.relname ~ '^security_events_y\d{4}m\d{2}$'
      AND (make_date(substr(c.relname, 18, 4)::int, substr(c.relname, 23, 2)::int, 1) + interval '1 month') <= p_cut LOOP
    EXECUTE format('DROP TABLE app.%I', r.relname);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.security_day_key(bytea), app.security_record(text, text, text, integer, bytea, date, bytea, bytea), app.security_detect_claim() TO echo_api;
GRANT EXECUTE ON FUNCTION app.my_security_events(integer), app.security_subject() TO echo_authenticated;
GRANT EXECUTE ON FUNCTION app.security_subject() TO echo_api;
GRANT EXECUTE ON FUNCTION app.security_events_read(timestamptz, timestamptz, text), app.security_keys(date[]), app.incident_open(text, text, timestamptz),
  app.incident_reported(bigint) TO echo_security_reader;
-- REVOKE above also took these from roles that had them through PUBLIC; the grants of earlier migrations to named roles stay.

RESET ROLE;
