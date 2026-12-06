-- Fixes to the security log of migration 0012, from docs/reviews/wave-5a-slice-2.md (M1, M2, M4, L7, L8).
-- Migration 0012 is committed and not edited (ADR 0025); everything here is created as echo_definer (ADR 0027).

SET ROLE echo_definer;

-- M2. Migration 0001 took EXECUTE away from PUBLIC only for functions the migration role creates. Since ADR 0027 the
-- functions of app are created by echo_definer, so its own default is set too: a function a later migration creates
-- as echo_definer is executable by no one until it is granted (CIS PostgreSQL, least privilege by default).
-- db/test/rls.test.ts lists every app function PUBLIC may execute and expects none, and creates a new one to prove it.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- M1. Repeated refusals (429, 401, 403, a bad Origin, plain HTTP) are aggregated, as Google Cloud Audit Logs and Meta's
-- integrity logging do: each server writes the first such event per client (or person) and type in a minute, then
-- one more row carrying how many followed it. The log stays append-only and every refusal is still counted (CERT-In
-- FAQ Q37), but an attacker can no longer turn it into one row per request. Every other event is always 1.
ALTER TABLE app.security_events ADD COLUMN repeats integer NOT NULL DEFAULT 1 CHECK (repeats BETWEEN 1 AND 1000000);

DROP FUNCTION app.security_record(text, text, text, integer, bytea, date, bytea, bytea);
CREATE FUNCTION app.security_record(p_type text, p_request text, p_route text, p_status integer, p_subject bytea, p_key_day date, p_ip bytea, p_agent bytea,
  p_repeats integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t timestamptz := clock_timestamp();
BEGIN
  IF (p_ip IS NOT NULL OR p_agent IS NOT NULL) AND p_key_day IS DISTINCT FROM (t AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'KEY_DAY' USING ERRCODE = 'EC020';
  END IF;
  -- Only refusals are aggregated; a sign-in or an account change is one row per event, always.
  IF p_repeats IS NULL OR (p_repeats <> 1 AND p_type NOT IN ('RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'BAD_ORIGIN', 'PLAIN_HTTP_REFUSED')) THEN
    RAISE EXCEPTION 'REPEATS' USING ERRCODE = '22023';
  END IF;
  INSERT INTO app.security_events (occurred_at, event_type, request_id, route, status, subject, key_day, sealed_ip, sealed_agent, repeats)
    VALUES (t, p_type, p_request, p_route, p_status, p_subject, CASE WHEN p_ip IS NULL AND p_agent IS NULL THEN NULL ELSE p_key_day END, p_ip, p_agent, p_repeats);
END $$;

-- M4 and L8. Detection judges every event once, however long the workers or the pager were down: each claim takes
-- the next window from where the last one ended, at most an hour long (bounded work per claim), and the worker
-- claims again until it is caught up (Google SRE book, monitoring: a backlog is drained, never skipped). The row lock
-- is taken with SKIP LOCKED, so a second server never waits on the first one's pages; it simply skips this tick.
CREATE OR REPLACE FUNCTION app.security_detect_claim() RETURNS TABLE (window_from timestamptz, window_to timestamptz, event_type text, subject bytea, n integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE f timestamptz; t timestamptz; now_ timestamptz := clock_timestamp();
BEGIN
  SELECT d.detected_to INTO f FROM app.security_detection d FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  IF now_ - f < interval '5 minutes' THEN RETURN; END IF;
  t := least(f + interval '1 hour', now_);
  UPDATE app.security_detection SET detected_to = t;
  RETURN QUERY SELECT f, t, e.event_type, e.subject, sum(e.repeats)::integer FROM app.security_events e
    WHERE e.occurred_at >= f AND e.occurred_at < t GROUP BY e.event_type, e.subject;
END $$;
-- How far detection is behind the clock; over 15 minutes the worker pages DETECTION_LAG (a gap is itself an alert).
CREATE FUNCTION app.security_detection_lag() RETURNS interval LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT clock_timestamp() - d.detected_to FROM app.security_detection d $$;

-- L7. Reading wrapped keys is a read of the log (ADR 0019, Implementation 7: every read is audited): a written reason,
-- at most 31 days, and an entry in the audit chain, as app.security_events_read asks.
DROP FUNCTION app.security_keys(date[]);
CREATE FUNCTION app.security_keys(p_days date[], p_reason text) RETURNS TABLE (key_day date, key_wrapped bytea)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF length(trim(coalesce(p_reason, ''))) < 10 OR coalesce(cardinality(p_days), 0) NOT BETWEEN 1 AND 31 THEN
    RAISE EXCEPTION 'BAD_READ' USING ERRCODE = '22023';
  END IF;
  PERFORM app.audit_append('SECURITY_LOG', 'KEYS', jsonb_build_object('reader', session_user::text, 'days', to_jsonb(p_days), 'reason', p_reason));
  RETURN QUERY SELECT k.day, k.wrapped_key FROM app.security_log_keys k WHERE k.day = ANY (p_days) AND k.wrapped_key IS NOT NULL;
END $$;

-- The person's export says how many refusals each aggregated row stands for (M1).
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
    'security_events', (SELECT coalesce(jsonb_agg(jsonb_build_object('type', e.event_type, 'route', e.route, 'status', e.status, 'at', e.occurred_at, 'repeats', e.repeats) ORDER BY e.occurred_at), '[]')
      FROM app.security_events e WHERE e.subject = app.security_subject())) $$;

GRANT EXECUTE ON FUNCTION app.security_record(text, text, text, integer, bytea, date, bytea, bytea, integer), app.security_detection_lag() TO echo_api;
GRANT EXECUTE ON FUNCTION app.security_keys(date[], text) TO echo_security_reader;

RESET ROLE;
