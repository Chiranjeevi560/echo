-- Wave 2A (ADR 0006): monthly event partitions, session ids, devices, idempotency keys, outbox, feature flags,
-- live thread notifications, hot-table fill factors and query timeouts.

-- 1. Behavior events, partitioned by month of occurred_at (D04-08), with the client's session id (D05-07).
ALTER TABLE app.user_behavior_events RENAME TO user_behavior_events_v1;
CREATE TABLE app.user_behavior_events (
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  event_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('IMPRESSION','DWELL','SCROLL','SEARCH','TAP','REPLAY','PAUSE','SAVE','SHARE','HIDE','MUTE','PROFILE_VISIT','SESSION_START','SESSION_END','CAPTURE','DRAFT_OPEN','DRAFT_DELETE','PUBLISH')),
  surface text NOT NULL CHECK (length(surface) <= 32),
  source text NOT NULL CHECK (source IN ('APP', 'EXTENSION')),
  device_id uuid, session_id bigint, client_session uuid,
  entity_id bigint REFERENCES app.cultural_entities, card_id bigint,
  dwell_ms integer CHECK (dwell_ms BETWEEN 0 AND 86400000), scroll_pct smallint CHECK (scroll_pct BETWEEN 0 AND 100),
  query text CHECK (length(query) <= 120), region text CHECK (length(region) <= 60),
  sensitive boolean NOT NULL, ads_eligible boolean NOT NULL,
  occurred_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id, occurred_at),
  CHECK (NOT (ads_eligible AND (sensitive OR source = 'EXTENSION')))
) PARTITION BY RANGE (occurred_at);
CREATE INDEX ON app.user_behavior_events (user_id, occurred_at DESC);
CREATE INDEX ON app.user_behavior_events (user_id, client_session, occurred_at) WHERE client_session IS NOT NULL;
CREATE INDEX ON app.user_behavior_events USING brin (received_at);
CREATE TABLE app.user_behavior_events_default PARTITION OF app.user_behavior_events DEFAULT;

-- A partitioned table cannot enforce a unique event id across months, so ids are kept here: an event sent twice is
-- stored once, whatever its timestamp (the guarantee clients have relied on since Wave 1).
CREATE TABLE app.event_ids (
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE, event_id uuid NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, event_id)
);
CREATE INDEX ON app.event_ids USING brin (received_at);

CREATE FUNCTION app.ensure_event_partition(p_month date) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m date := date_trunc('month', p_month)::date; t text := format('user_behavior_events_y%sm%s', to_char(m, 'YYYY'), to_char(m, 'MM'));
BEGIN
  IF to_regclass('app.' || t) IS NULL THEN
    EXECUTE format('CREATE TABLE app.%I (LIKE app.user_behavior_events INCLUDING DEFAULTS INCLUDING CONSTRAINTS)', t);
    -- Rows already in the default partition for this month move in before attaching, or attaching would fail.
    EXECUTE format('WITH moved AS (DELETE FROM app.user_behavior_events_default WHERE occurred_at >= %L AND occurred_at < %L RETURNING *) INSERT INTO app.%I SELECT * FROM moved',
      m, (m + interval '1 month')::date, t);
    EXECUTE format('ALTER TABLE app.user_behavior_events ATTACH PARTITION app.%I FOR VALUES FROM (%L) TO (%L)', t, m, (m + interval '1 month')::date);
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY; ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t, t);
  END IF;
  RETURN t;
END $$;
-- Drops whole months older than the 13-month retention; cheaper than deleting rows (D04-08).
CREATE FUNCTION app.drop_old_event_partitions() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record; n integer := 0; cutoff date := (date_trunc('month', now()) - interval '13 months')::date;
BEGIN
  FOR r IN SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
    WHERE i.inhparent = 'app.user_behavior_events'::regclass AND c.relname ~ '^user_behavior_events_y\d{4}m\d{2}$'
      AND make_date(substr(c.relname, 23, 4)::int, substr(c.relname, 28, 2)::int, 1) < cutoff LOOP
    EXECUTE format('DROP TABLE app.%I', r.relname);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
DO $$ DECLARE m date; BEGIN
  FOR m IN SELECT generate_series(date_trunc('month', now()) - interval '13 months', date_trunc('month', now()) + interval '2 months', interval '1 month')::date LOOP
    PERFORM app.ensure_event_partition(m);
  END LOOP;
END $$;
INSERT INTO app.user_behavior_events (user_id, event_id, type, surface, source, device_id, session_id, entity_id, card_id, dwell_ms, scroll_pct, query, region, sensitive, ads_eligible, occurred_at, received_at)
  SELECT user_id, event_id, type, surface, source, device_id, session_id, entity_id, card_id, dwell_ms, scroll_pct, query, region, sensitive, ads_eligible, occurred_at, received_at
  FROM app.user_behavior_events_v1;
INSERT INTO app.event_ids (user_id, event_id, received_at) SELECT user_id, event_id, received_at FROM app.user_behavior_events_v1;
DROP TABLE app.user_behavior_events_v1;

CREATE OR REPLACE FUNCTION app.ingest_events(p jsonb, p_session bigint, p_source text, p_device uuid, p_family text, p_region text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u app.users; k integer;
BEGIN
  SELECT * INTO u FROM app.users WHERE user_id = app.uid() FOR SHARE;
  IF NOT FOUND OR u.ghost_mode OR NOT u.taste_consent THEN RETURN 0; END IF;
  IF p_device IS NOT NULL THEN
    INSERT INTO app.devices (device_id, user_id, family) VALUES (p_device, u.user_id, p_family)
      ON CONFLICT (user_id, device_id) DO UPDATE SET last_seen = now();
  END IF;
  WITH e AS (
    SELECT * FROM jsonb_to_recordset(p) AS e(event_id uuid, type text, surface text, entity_id bigint, card_id bigint, dwell_ms integer, scroll_pct smallint,
      query text, sensitive boolean, occurred_at timestamptz, session_id uuid)
    WHERE u.sensitive_consent OR NOT e.sensitive
  ), fresh AS (
    INSERT INTO app.event_ids (user_id, event_id) SELECT u.user_id, e.event_id FROM e ON CONFLICT DO NOTHING RETURNING event_id
  )
  INSERT INTO app.user_behavior_events (user_id, event_id, type, surface, source, device_id, session_id, client_session, entity_id, card_id, dwell_ms, scroll_pct, query, region, sensitive, ads_eligible, occurred_at)
  SELECT u.user_id, e.event_id, e.type, e.surface, p_source, p_device, p_session, e.session_id, n.entity_id, e.card_id, e.dwell_ms, e.scroll_pct, e.query, p_region,
         e.sensitive, u.ads_consent AND p_source = 'APP' AND NOT e.sensitive,
         least(now(), greatest(now() - interval '7 days', e.occurred_at))
  FROM e JOIN fresh USING (event_id)
  LEFT JOIN app.cultural_entities n ON n.entity_id = e.entity_id;
  GET DIAGNOSTICS k = ROW_COUNT;
  RETURN k;
END $$;

-- A person's sessions, rebuilt in order from the client's session ids (D05-07).
CREATE FUNCTION app.my_sessions(p_limit integer) RETURNS TABLE (client_session uuid, started_at timestamptz, ended_at timestamptz, events bigint, types text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT e.client_session, min(e.occurred_at), max(e.occurred_at), count(*), array_agg(e.type ORDER BY e.occurred_at, e.event_id)
  FROM app.user_behavior_events e WHERE e.user_id = app.uid() AND e.client_session IS NOT NULL
  GROUP BY e.client_session ORDER BY min(e.occurred_at) DESC LIMIT least(greatest(p_limit, 1), 100) $$;

-- 2. Devices: listed, unlinked, exported (D05-08). Unlinking keeps past events but drops the link to the device.
CREATE FUNCTION app.unlink_device(p_device uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM app.devices WHERE user_id = app.uid() AND device_id = p_device;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE app.user_behavior_events SET device_id = NULL WHERE user_id = app.uid() AND device_id = p_device;
  PERFORM app.audit_append('DEVICES', 'UNLINK', jsonb_build_object('device', p_device));
  RETURN true;
END $$;

-- 3. Idempotency keys (D01-09): the first response to (person, route, key) is kept for 24 hours and replayed.
CREATE TABLE app.idempotency_keys (
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  route text NOT NULL CHECK (length(route) <= 120),
  key text NOT NULL CHECK (key ~ '^[A-Za-z0-9_-]{16,64}$'),
  request_hash bytea NOT NULL CHECK (length(request_hash) = 32),
  status smallint, response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, route, key)
);
CREATE INDEX ON app.idempotency_keys USING brin (created_at);
CREATE POLICY own ON app.idempotency_keys TO echo_authenticated USING (user_id = app.uid()) WITH CHECK (user_id = app.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON app.idempotency_keys TO echo_authenticated;

-- 4. Transactional outbox (D01-10): side effects written in the same transaction, delivered at least once.
CREATE TABLE app.outbox_events (
  outbox_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic text NOT NULL CHECK (topic IN ('CARD_PUBLISHED', 'THREAD_MESSAGE')),
  user_id bigint REFERENCES app.users ON DELETE CASCADE,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0, delivered_at timestamptz, last_error text
);
CREATE INDEX ON app.outbox_events (available_at) WHERE delivered_at IS NULL;
CREATE INDEX ON app.outbox_events (user_id);
CREATE FUNCTION app.outbox_card() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO app.outbox_events (topic, user_id, payload) VALUES ('CARD_PUBLISHED', NEW.user_id, jsonb_build_object('card_id', NEW.card_id, 'entity_id', NEW.entity_id));
  RETURN NULL;
END $$;
CREATE TRIGGER outbox_card AFTER INSERT ON app.published_cards FOR EACH ROW EXECUTE FUNCTION app.outbox_card();
-- Thread messages: one outbox row for delivery, and a notification for live streams (D04-05). The notification
-- carries ids only; each listener re-reads under its own row-level security.
CREATE FUNCTION app.outbox_message() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO app.outbox_events (topic, user_id, payload) VALUES ('THREAD_MESSAGE', NEW.user_id, jsonb_build_object('message_id', NEW.message_id, 'entity_id', NEW.entity_id));
  PERFORM pg_notify('thread_messages', jsonb_build_object('entity_id', NEW.entity_id, 'message_id', NEW.message_id)::text);
  RETURN NULL;
END $$;
CREATE TRIGGER outbox_message AFTER INSERT ON app.thread_messages FOR EACH ROW EXECUTE FUNCTION app.outbox_message();
CREATE FUNCTION app.claim_outbox(p_limit integer) RETURNS SETOF app.outbox_events LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM app.outbox_events WHERE delivered_at IS NULL AND available_at <= now() ORDER BY outbox_id
  FOR UPDATE SKIP LOCKED LIMIT least(greatest(p_limit, 1), 500) $$;
CREATE FUNCTION app.outbox_done(p_id bigint) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE app.outbox_events SET delivered_at = now(), attempts = attempts + 1, last_error = NULL WHERE outbox_id = p_id $$;
CREATE FUNCTION app.outbox_retry(p_id bigint, p_error text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE app.outbox_events SET attempts = attempts + 1, last_error = left(p_error, 500),
    available_at = now() + least(interval '1 hour', interval '5 seconds' * power(2, attempts)) WHERE outbox_id = p_id $$;

-- Push tokens (D02-15): registered by the phone after the person allows notifications. The outbox worker delivers.
CREATE TABLE app.push_tokens (
  token text PRIMARY KEY CHECK (token ~ '^ExponentPushToken\[[A-Za-z0-9_-]{10,200}\]$'),
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('ios', 'android')),
  created_at timestamptz NOT NULL DEFAULT now(), last_sent_at timestamptz
);
CREATE INDEX ON app.push_tokens (user_id);
CREATE POLICY own ON app.push_tokens TO echo_authenticated USING (user_id = app.uid()) WITH CHECK (user_id = app.uid());
GRANT SELECT, DELETE ON app.push_tokens TO echo_authenticated;
-- A token moves to whoever registers it last (a phone handed to someone else), at most 10 per person.
CREATE FUNCTION app.register_push_token(p_token text, p_platform text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF app.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  INSERT INTO app.push_tokens (token, user_id, platform) VALUES (p_token, app.uid(), p_platform)
    ON CONFLICT (token) DO UPDATE SET user_id = app.uid(), platform = p_platform, created_at = now();
  DELETE FROM app.push_tokens WHERE user_id = app.uid() AND token IN (
    SELECT token FROM app.push_tokens WHERE user_id = app.uid() ORDER BY created_at DESC OFFSET 10);
END $$;
-- Who is told about an outbox event: friends who can see it, never the author, never someone who muted the author.
CREATE FUNCTION app.push_targets(p_outbox bigint) RETURNS TABLE (user_id bigint, token text, author text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT DISTINCT t.user_id, t.token, a.handle
  FROM app.outbox_events o JOIN app.users a ON a.user_id = o.user_id
  JOIN app.inner_circle i ON i.owner_id = o.user_id
  JOIN app.push_tokens t ON t.user_id = i.member_id
  WHERE o.outbox_id = p_outbox AND i.member_id <> o.user_id
    AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = i.member_id AND m.muted_id = o.user_id)
    AND NOT EXISTS (SELECT 1 FROM app.blocks b WHERE (b.blocker_id, b.blocked_id) IN ((i.member_id, o.user_id), (o.user_id, i.member_id)))
    AND (o.topic = 'CARD_PUBLISHED' OR EXISTS (SELECT 1 FROM app.published_cards p WHERE p.user_id = i.member_id AND p.entity_id = (o.payload->>'entity_id')::bigint))
  LIMIT 500 $$;
CREATE FUNCTION app.drop_push_token(p_token text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM app.push_tokens WHERE token = p_token $$;

-- 5. Feature flags (D01-11): typed, off by default, every change audited.
CREATE TABLE app.feature_flags (
  name text PRIMARY KEY CHECK (name ~ '^FF_[A-Z_]{2,40}$'), enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(), updated_by bigint REFERENCES app.users ON DELETE SET NULL
);
INSERT INTO app.feature_flags (name) VALUES ('FF_ADS_SERVING'), ('FF_ADS_AUDIENCES'), ('FF_ADS_RETARGETING'), ('FF_ADS_PARTNER_EXCHANGE'), ('FF_TASTE_TWIN'), ('FF_CULTURE_RADAR');
CREATE FUNCTION app.flags() RETURNS TABLE (name text, enabled boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT f.name, f.enabled FROM app.feature_flags f ORDER BY f.name $$;
CREATE FUNCTION app.set_flag(p_name text, p_enabled boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT app.is_moderator() THEN RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501'; END IF;
  UPDATE app.feature_flags SET enabled = p_enabled, updated_at = now(), updated_by = app.uid() WHERE name = p_name;
  IF NOT FOUND THEN RAISE EXCEPTION 'no such flag' USING ERRCODE = 'EC006'; END IF;
  PERFORM app.audit_append('FLAGS', CASE WHEN p_enabled THEN 'ENABLE' ELSE 'DISABLE' END, jsonb_build_object('flag', p_name));
END $$;

-- 6. Hot tables keep room on each page for in-place (HOT) updates (D04-06).
ALTER TABLE app.user_anomaly_baselines SET (fillfactor = 80);
ALTER TABLE app.draft_inbox SET (fillfactor = 80);
ALTER TABLE app.jobs SET (fillfactor = 80);

-- 7. Retention for the new tables, run by the SKIP LOCKED worker.
ALTER TABLE app.jobs DROP CONSTRAINT jobs_name_check;
ALTER TABLE app.jobs ADD CONSTRAINT jobs_name_check CHECK (name IN ('PURGE_EVENTS', 'PURGE_DRAFTS', 'PURGE_SESSIONS', 'PURGE_FLOWS', 'PURGE_RATE',
  'PURGE_IDEMPOTENCY', 'PURGE_OUTBOX', 'ROLL_EVENT_PARTITIONS'));
INSERT INTO app.jobs (name, every) VALUES ('PURGE_IDEMPOTENCY', '15 minutes'), ('PURGE_OUTBOX', '1 hour'), ('ROLL_EVENT_PARTITIONS', '1 day');
CREATE OR REPLACE FUNCTION app.run_job(p_name text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer; lim constant integer := 10000;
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
    WHEN 'ROLL_EVENT_PARTITIONS' THEN
      PERFORM app.ensure_event_partition((now() + interval '1 month')::date), app.ensure_event_partition((now() + interval '2 months')::date);
      n := app.drop_old_event_partitions();
  END CASE;
  UPDATE app.jobs SET next_run = CASE WHEN n >= lim THEN now() ELSE now() + every END, last_run = now(), runs = runs + 1, failures = 0, last_error = NULL
    WHERE name = p_name;
  RETURN n;
END $$;

-- 8. Export: every table that holds the person's data (the export test compares this with the schema).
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
      FROM app.audit_chain a, me WHERE a.actor_id = me.id)) $$;

-- 9. Row-level security on every new table, forced, and the policies people need.
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'app' AND tablename IN ('user_behavior_events', 'user_behavior_events_default', 'event_ids', 'idempotency_keys', 'outbox_events', 'feature_flags', 'push_tokens') LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY; ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t, t);
  END LOOP;
END $$;
ALTER TABLE app.user_behavior_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.user_behavior_events FORCE ROW LEVEL SECURITY;
CREATE POLICY own ON app.user_behavior_events FOR SELECT TO echo_authenticated USING (user_id = app.uid());
GRANT SELECT ON app.user_behavior_events TO echo_authenticated;

-- 10. Query timeouts (D04-12): the API's login role; per-person transactions set a tighter one in the adapter.
ALTER ROLE echo_api SET statement_timeout = '15s';
ALTER ROLE echo_api SET idle_in_transaction_session_timeout = '30s';
-- JIT compilation pays off for long analytic queries and costs up to seconds on short ones; the API runs only short ones.
ALTER ROLE echo_api SET jit = off;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.my_sessions(integer), app.unlink_device(uuid), app.flags(), app.set_flag(text, boolean), app.register_push_token(text, text) TO echo_authenticated;
GRANT EXECUTE ON FUNCTION app.claim_outbox(integer), app.outbox_done(bigint), app.outbox_retry(bigint, text), app.flags(), app.push_targets(bigint), app.drop_push_token(text) TO echo_api;
