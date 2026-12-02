-- Sprint 1: terms at sign-up, recovery codes, moderation queue, retention jobs, complete export. See docs/adr/0005.

-- Terms and community guidelines (Apple Guideline 1.2). Accounts from before terms existed are version 0 and are asked.
ALTER TABLE app.users ADD terms_version integer, ADD terms_at timestamptz;
UPDATE app.users SET terms_version = 0, terms_at = created_at;
ALTER TABLE app.users ALTER terms_version SET NOT NULL, ALTER terms_at SET NOT NULL, ADD CONSTRAINT terms_known CHECK (terms_version >= 0);
DROP FUNCTION app.create_user(text, text, text, boolean);
CREATE FUNCTION app.create_user(p_handle text, p_country text, p_zone text, p_adult boolean, p_terms integer) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u bigint;
BEGIN
  IF p_terms IS NULL OR p_terms < 1 THEN RAISE EXCEPTION 'terms not accepted' USING ERRCODE = '23514'; END IF;
  INSERT INTO app.users (handle, country_iso, zone, adult, terms_version, terms_at) VALUES (p_handle, p_country, p_zone, p_adult, p_terms, now()) RETURNING user_id INTO u;
  RETURN u;
END $$;
CREATE FUNCTION app.accept_terms(p_version integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE app.users SET terms_version = p_version, terms_at = now() WHERE user_id = app.uid() AND terms_version < p_version;
  IF FOUND THEN PERFORM app.audit_append('CONSENT', 'TERMS', jsonb_build_object('version', p_version)); END IF;
END $$;

-- Recovery codes: high-entropy, so a SHA-256 hash is enough. A used code is deleted.
CREATE TABLE app.recovery_codes (
  code_hash bytea PRIMARY KEY CHECK (length(code_hash) = 32),
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON app.recovery_codes (user_id);
CREATE FUNCTION app.set_recovery_codes(p_hashes bytea[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF cardinality(p_hashes) <> 10 THEN RAISE EXCEPTION 'ten codes' USING ERRCODE = '22023'; END IF;
  DELETE FROM app.recovery_codes WHERE user_id = app.uid();
  INSERT INTO app.recovery_codes (code_hash, user_id) SELECT h, app.uid() FROM unnest(p_hashes) h;
  PERFORM app.audit_append('AUTH', 'RECOVERY_CODES_SET', '{}');
END $$;
CREATE FUNCTION app.recovery_left() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT count(*)::int FROM app.recovery_codes WHERE user_id = app.uid() $$;
-- Runs before sign-in, so it takes the handle and returns the account only when the code matches it.
CREATE FUNCTION app.use_recovery_code(p_handle text, p_hash bytea) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u bigint;
BEGIN
  DELETE FROM app.recovery_codes r USING app.users x WHERE x.handle = p_handle AND r.user_id = x.user_id AND r.code_hash = p_hash RETURNING r.user_id INTO u;
  IF u IS NOT NULL THEN PERFORM app.audit_append('AUTH', 'RECOVERY_CODE_USED', jsonb_build_object('user', u)); END IF;
  RETURN u;
END $$;

-- Moderation. Only the database owner adds moderators.
CREATE TABLE app.moderators (
  user_id bigint PRIMARY KEY REFERENCES app.users ON DELETE CASCADE, added_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app.reports ADD resolved_at timestamptz, ADD resolved_by bigint REFERENCES app.users ON DELETE SET NULL,
  ADD resolution text CHECK (length(resolution) <= 500);
CREATE FUNCTION app.is_moderator() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM app.moderators WHERE user_id = app.uid()) $$;
CREATE FUNCTION app.mod_queue() RETURNS TABLE (report_id bigint, kind text, reason text, note text, snapshot text, target_id bigint, target text, reported_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT app.is_moderator() THEN RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT r.report_id, r.kind, r.reason, r.note, r.content_snapshot, r.target_user_id, u.handle, r.created_at
    FROM app.reports r LEFT JOIN app.users u ON u.user_id = r.target_user_id
    WHERE r.status IN ('OPEN', 'REVIEWING') AND r.target_user_id IS DISTINCT FROM app.uid() ORDER BY r.created_at LIMIT 100;
END $$;
CREATE FUNCTION app.mod_resolve(p_report bigint, p_action text, p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r app.reports;
BEGIN
  IF NOT app.is_moderator() THEN RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM app.reports WHERE report_id = p_report AND status IN ('OPEN', 'REVIEWING') FOR UPDATE;
  IF r.report_id IS NULL THEN RAISE EXCEPTION 'no open report' USING ERRCODE = 'EC006'; END IF;
  IF r.target_user_id = app.uid() THEN RAISE EXCEPTION 'not about yourself' USING ERRCODE = '42501'; END IF;
  IF p_action = 'ACT' THEN
    IF r.kind = 'CARD' THEN DELETE FROM app.published_cards WHERE card_id = r.card_id; END IF;
    IF r.kind = 'MESSAGE' THEN DELETE FROM app.thread_messages WHERE message_id = r.message_id; END IF;
  ELSIF p_action <> 'DISMISS' THEN RAISE EXCEPTION 'unknown action' USING ERRCODE = '22023';
  END IF;
  -- Every open report on the same item is settled by one decision.
  UPDATE app.reports SET status = CASE p_action WHEN 'ACT' THEN 'ACTIONED' ELSE 'DISMISSED' END, resolved_at = now(), resolved_by = app.uid(), resolution = nullif(p_note, '')
    WHERE status IN ('OPEN', 'REVIEWING') AND kind = r.kind AND coalesce(card_id, message_id, target_user_id) = coalesce(r.card_id, r.message_id, r.target_user_id);
  PERFORM app.audit_append('MODERATION', p_action, jsonb_build_object('report', p_report, 'kind', r.kind));
END $$;

-- Retention jobs. A worker claims one due job with SKIP LOCKED and runs it in the same transaction.
CREATE TABLE app.jobs (
  name text PRIMARY KEY CHECK (name IN ('PURGE_EVENTS', 'PURGE_DRAFTS', 'PURGE_SESSIONS', 'PURGE_FLOWS', 'PURGE_RATE')),
  every interval NOT NULL, next_run timestamptz NOT NULL DEFAULT now(), last_run timestamptz,
  runs bigint NOT NULL DEFAULT 0, failures integer NOT NULL DEFAULT 0, last_error text
);
INSERT INTO app.jobs (name, every) VALUES ('PURGE_EVENTS', '1 hour'), ('PURGE_DRAFTS', '15 minutes'), ('PURGE_SESSIONS', '1 hour'),
  ('PURGE_FLOWS', '15 minutes'), ('PURGE_RATE', '15 minutes');
CREATE FUNCTION app.claim_job() RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ SELECT name FROM app.jobs WHERE next_run <= now() ORDER BY next_run FOR UPDATE SKIP LOCKED LIMIT 1 $$;
-- At most 10,000 rows a run; a job that hits the limit stays due.
CREATE FUNCTION app.run_job(p_name text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer; lim constant integer := 10000;
BEGIN
  CASE p_name
    WHEN 'PURGE_EVENTS' THEN DELETE FROM app.user_behavior_events WHERE ctid = ANY (ARRAY(
      SELECT ctid FROM app.user_behavior_events WHERE received_at < now() - interval '13 months' LIMIT lim));
    WHEN 'PURGE_DRAFTS' THEN DELETE FROM app.draft_inbox WHERE draft_id IN (SELECT d.draft_id FROM app.draft_inbox d JOIN app.users u USING (user_id)
      WHERE d.draft_day < (now() AT TIME ZONE u.zone)::date LIMIT lim);
    WHEN 'PURGE_SESSIONS' THEN DELETE FROM app.sessions WHERE token_hash IN (SELECT token_hash FROM app.sessions WHERE expires_at < now() LIMIT lim);
    WHEN 'PURGE_FLOWS' THEN DELETE FROM app.auth_flows WHERE flow_hash IN (SELECT flow_hash FROM app.auth_flows WHERE expires_at < now() LIMIT lim);
    WHEN 'PURGE_RATE' THEN DELETE FROM app.rate_windows WHERE ctid = ANY (ARRAY(
      SELECT ctid FROM app.rate_windows WHERE (win + 2) * secs < extract(epoch FROM now()) LIMIT lim));
  END CASE;
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE app.jobs SET next_run = CASE WHEN n >= lim THEN now() ELSE now() + every END, last_run = now(), runs = runs + 1, failures = 0, last_error = NULL
    WHERE name = p_name;
  RETURN n;
END $$;
CREATE FUNCTION app.job_failed(p_name text, p_error text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE app.jobs SET failures = failures + 1, last_error = left(p_error, 500),
    next_run = now() + least(interval '1 hour', interval '1 minute' * power(2, failures)) WHERE name = p_name $$;
DROP FUNCTION app.purge_old_events();

-- Export: one key per table that holds the person's data (checked by a test against the schema).
CREATE FUNCTION app.export_me() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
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
    'user_behavior_events', (SELECT coalesce(jsonb_agg(to_jsonb(e)), '[]') FROM app.user_behavior_events e, me WHERE e.user_id = me.id),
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
    'audit_chain', (SELECT coalesce(jsonb_agg(jsonb_build_object('stream', a.stream, 'action', a.action, 'payload', a.payload, 'at', a.created_at)), '[]')
      FROM app.audit_chain a, me WHERE a.actor_id = me.id)) $$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['recovery_codes', 'moderators', 'jobs'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY; ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t, t);
  END LOOP;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.accept_terms, app.set_recovery_codes, app.recovery_left, app.is_moderator, app.mod_queue, app.mod_resolve, app.export_me TO echo_authenticated;
GRANT EXECUTE ON FUNCTION app.create_user, app.use_recovery_code, app.claim_job, app.run_job, app.job_failed TO echo_api;
