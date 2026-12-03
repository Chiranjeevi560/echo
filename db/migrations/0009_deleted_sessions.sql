-- Final review of Wave 2B, finding 8 (ADR 0012): every 401 said only SIGN_IN, so a phone could not tell an account
-- deleted on the web from an expired session. It kept the deleted person's captures for 30 days, saying they would be
-- sent "when the person signs in again", which could never happen.
--
-- When an account is deleted, the hashes of its live session tokens are kept here for 31 days, with nothing else: no
-- user id, no device, no time of use. A request that presents one of those tokens gets 401 with the reason
-- ACCOUNT_DELETED, and the phone then removes everything of that person instead of keeping it. The phone already holds
-- the token, so the server tells it nothing it did not know. After 31 days a phone still offline treats the 401 as an
-- expiry, and its own 30-day limit removes the captures anyway.
--
-- Data class: not personal (a hash of a dead random token). Retention: 31 days (PURGE_DELETED_SESSIONS). No person
-- can read it (RLS forced, no policy, no grant); only the two SECURITY DEFINER functions below touch it.
CREATE TABLE app.deleted_sessions (
  token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  deleted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE app.deleted_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.deleted_sessions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON app.deleted_sessions FROM PUBLIC;
CREATE INDEX ON app.deleted_sessions (deleted_at);

-- Runs for every way an account row goes (app.delete_me() and any operator deletion), before the sessions cascade.
CREATE FUNCTION app.remember_deleted_sessions() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO app.deleted_sessions (token_hash) SELECT s.token_hash FROM app.sessions s WHERE s.user_id = OLD.user_id AND s.expires_at > now()
    ON CONFLICT (token_hash) DO NOTHING;
  RETURN OLD;
END $$;
CREATE TRIGGER remember_deleted_sessions BEFORE DELETE ON app.users FOR EACH ROW EXECUTE FUNCTION app.remember_deleted_sessions();
REVOKE ALL ON FUNCTION app.remember_deleted_sessions() FROM PUBLIC;

-- Why a token that finds no session was refused: 'ACCOUNT_DELETED', or NULL for anything else (expired, signed out,
-- never valid). Called by the API only after app.find_session() found nothing.
CREATE FUNCTION app.session_gone_reason(p_hash bytea) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT 'ACCOUNT_DELETED' FROM app.deleted_sessions WHERE token_hash = p_hash AND deleted_at > now() - interval '31 days' $$;
REVOKE ALL ON FUNCTION app.session_gone_reason(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.session_gone_reason(bytea) TO echo_api;

ALTER TABLE app.jobs DROP CONSTRAINT jobs_name_check;
ALTER TABLE app.jobs ADD CONSTRAINT jobs_name_check CHECK (name IN ('PURGE_EVENTS', 'PURGE_DRAFTS', 'PURGE_SESSIONS', 'PURGE_FLOWS', 'PURGE_RATE',
  'PURGE_IDEMPOTENCY', 'PURGE_OUTBOX', 'ROLL_EVENT_PARTITIONS', 'PURGE_DELETED_SESSIONS'));
INSERT INTO app.jobs (name, every) VALUES ('PURGE_DELETED_SESSIONS', '1 day');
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
    WHEN 'PURGE_DELETED_SESSIONS' THEN DELETE FROM app.deleted_sessions WHERE token_hash IN (
      SELECT token_hash FROM app.deleted_sessions WHERE deleted_at < now() - interval '31 days' LIMIT lim);
      GET DIAGNOSTICS n = ROW_COUNT;
    WHEN 'ROLL_EVENT_PARTITIONS' THEN
      PERFORM app.ensure_event_partition((now() + interval '1 month')::date), app.ensure_event_partition((now() + interval '2 months')::date);
      n := app.drop_old_event_partitions();
  END CASE;
  UPDATE app.jobs SET next_run = CASE WHEN n >= lim THEN now() ELSE now() + every END, last_run = now(), runs = runs + 1, failures = 0, last_error = NULL
    WHERE name = p_name;
  RETURN n;
END $$;
