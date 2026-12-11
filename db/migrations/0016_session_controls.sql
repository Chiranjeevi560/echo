-- ID-01 and ID-02 (security hardening gaps, 2026-12-11): a person sees where they are signed in, signs any one of those
-- sessions out, or all but this one, and a recovery code ends every other session and replaces the codes.
-- NIST SP 800-63B-4 §4.2 (session binding and termination) and §3.2.1 / 4.6 (recovery is a re-binding: the old
-- sessions and the old codes no longer stand); OWASP ASVS 5.0 V7.4 (termination) and 7.5.2 (view the active sessions
-- and, having re-authenticated, end any or all of them). Migrations 0001 to 0015 are committed and not edited
-- (ADR 0025); everything here is created as echo_definer (ADR 0027).

SET ROLE echo_definer;

-- 1. What a person needs to recognise a session, and nothing more: when it started, when it was last used (to five
-- minutes) and a coarse device label the API derives from the User-Agent from a fixed vocabulary ("Firefox on
-- Windows", "Echo app on iPhone"). The raw User-Agent and the IP address are never stored here.
ALTER TABLE app.sessions ADD COLUMN created_at timestamptz, ADD COLUMN last_used_at timestamptz,
  ADD COLUMN label text CHECK (label IS NULL OR length(label) BETWEEN 1 AND 60);
-- Every session so far lasted 30 days from its start (0002), so its start is known; its last use is not, so its last
-- sign-in stands in for it.
UPDATE app.sessions SET created_at = expires_at - interval '30 days', last_used_at = auth_at;
ALTER TABLE app.sessions ALTER COLUMN created_at SET DEFAULT now(), ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN last_used_at SET DEFAULT now(), ALTER COLUMN last_used_at SET NOT NULL;

DROP FUNCTION app.create_session(bigint, bytea, text);
CREATE FUNCTION app.create_session(p_user bigint, p_hash bytea, p_kind text, p_label text DEFAULT NULL) RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO app.sessions (token_hash, user_id, expires_at, kind, label) VALUES (p_hash, p_user, now() + interval '30 days', p_kind, p_label)
  RETURNING session_id $$;
GRANT EXECUTE ON FUNCTION app.create_session(bigint, bytea, text, text) TO echo_api;

-- Every request finds its session here, so the last use is written at most once in five minutes per session: one
-- index lookup that updates nothing on the other requests, and a HOT update when it does (no indexed column changes).
CREATE OR REPLACE FUNCTION app.find_session(p_hash bytea) RETURNS TABLE (user_id bigint, session_id bigint, kind text, fresh boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE app.sessions s SET last_used_at = now() WHERE s.token_hash = p_hash AND s.expires_at > now() AND s.last_used_at < now() - interval '5 minutes';
  RETURN QUERY SELECT s.user_id, s.session_id, s.kind, s.auth_at > now() - interval '300 seconds' FROM app.sessions s WHERE s.token_hash = p_hash AND s.expires_at > now();
END $$;

-- 2. ID-01: the signed-in person's own live sessions, this one first and marked, then by last use.
CREATE FUNCTION app.my_signins(p_current bigint)
RETURNS TABLE (session_id bigint, kind text, label text, created_at timestamptz, last_used_at timestamptz, expires_at timestamptz, current boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.session_id, s.kind, s.label, s.created_at, s.last_used_at, s.expires_at, s.session_id = p_current
  FROM app.sessions s WHERE s.user_id = app.uid() AND s.expires_at > now()
  ORDER BY s.session_id = p_current DESC, s.last_used_at DESC, s.session_id DESC LIMIT 100 $$;

-- Ends one of the person's own sessions. Another person's session id answers false, exactly like one that does not
-- exist, so ids cannot be probed. The session in use is signed out with /v1/auth/logout instead (EC007).
CREATE FUNCTION app.revoke_session(p_session bigint, p_current bigint) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE k text;
BEGIN
  IF app.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  IF p_session = p_current THEN RAISE EXCEPTION 'CURRENT_SESSION' USING ERRCODE = 'EC007'; END IF;
  DELETE FROM app.sessions WHERE session_id = p_session AND user_id = app.uid() RETURNING kind INTO k;
  IF k IS NULL THEN RETURN false; END IF;
  PERFORM app.audit_append('AUTH', 'SESSION_REVOKED', jsonb_build_object('session', p_session, 'kind', k));
  RETURN true;
END $$;

-- Ends every session of the person but the one in use ("sign out everywhere else"). Push tokens go with their
-- sessions (0008, ON DELETE CASCADE), so no phone that was signed out still gets pushes.
CREATE FUNCTION app.revoke_other_sessions(p_current bigint) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF app.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  IF p_current IS NULL THEN RAISE EXCEPTION 'no current session' USING ERRCODE = '28000'; END IF;
  DELETE FROM app.sessions WHERE user_id = app.uid() AND session_id <> p_current;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM app.audit_append('AUTH', 'SESSIONS_REVOKED', jsonb_build_object('kept', p_current, 'ended', n));
  RETURN n;
END $$;
GRANT EXECUTE ON FUNCTION app.my_signins(bigint), app.revoke_session(bigint, bigint), app.revoke_other_sessions(bigint) TO echo_authenticated;

-- 3. ID-02: using a recovery code is a fresh start. The code works once; every session the account had ends, wherever
-- it was (whoever lost or took the old passkey or session is signed out); and ten new codes replace all the old ones,
-- so a copy of the old sheet is worthless. The caller shows the new codes once and starts the one new session in the
-- same transaction. Locking the person's row makes two recoveries at once take turns: the second finds its code
-- replaced and is refused, so there is never a second set of codes or a second session the first did not end.
DROP FUNCTION app.use_recovery_code(text, bytea);
CREATE FUNCTION app.use_recovery_code(p_handle text, p_hash bytea, p_new bytea[]) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u bigint; used bytea; ended integer;
BEGIN
  IF coalesce(cardinality(p_new), 0) <> 10 THEN RAISE EXCEPTION 'ten new codes' USING ERRCODE = '22023'; END IF;
  SELECT x.user_id INTO u FROM app.users x WHERE x.handle = p_handle FOR UPDATE;
  IF u IS NULL THEN RETURN NULL; END IF;
  DELETE FROM app.recovery_codes r WHERE r.user_id = u AND r.code_hash = p_hash RETURNING r.code_hash INTO used;
  IF used IS NULL THEN RETURN NULL; END IF;
  DELETE FROM app.sessions s WHERE s.user_id = u;
  GET DIAGNOSTICS ended = ROW_COUNT;
  DELETE FROM app.recovery_codes r WHERE r.user_id = u;
  INSERT INTO app.recovery_codes (code_hash, user_id) SELECT h, u FROM unnest(p_new) h;
  PERFORM app.audit_append('AUTH', 'RECOVERY_CODE_USED', jsonb_build_object('user', u, 'sessions_ended', ended));
  PERFORM app.audit_append('AUTH', 'RECOVERY_CODES_SET', jsonb_build_object('user', u, 'after', 'RECOVERY'));
  RETURN u;
END $$;
GRANT EXECUTE ON FUNCTION app.use_recovery_code(text, bytea, bytea[]) TO echo_api;

-- 4. The export (GDPR Art. 15 and 20) shows each session as the person sees it in the list. Unchanged otherwise from
-- 0013.
CREATE OR REPLACE FUNCTION app.export_me() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH me AS (SELECT app.uid() id)
  SELECT jsonb_build_object(
    'users', (SELECT to_jsonb(u) FROM app.users u, me WHERE u.user_id = me.id),
    'sessions', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', s.kind, 'device', s.label, 'started_at', s.created_at, 'signed_in_at', s.auth_at,
      'last_used_at', s.last_used_at, 'expires_at', s.expires_at)), '[]') FROM app.sessions s, me WHERE s.user_id = me.id),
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

RESET ROLE;
