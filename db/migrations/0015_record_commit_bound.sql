-- Re-review of slice 5, round 2, N2-L3: the 30-second hold-back of 0014 is enforced, not assumed. Migrations 0012 to
-- 0014 are committed and not edited (ADR 0025); everything here is created as echo_definer (ADR 0027).
--
-- A claim ends 30 seconds before now, which is right only if a row of app.security_events commits within 30 seconds of
-- its occurred_at stamp. Today's one caller writes in its own autocommitted statement, but echo_api could call
-- app.security_record inside any transaction and hold it open far longer (idle_in_transaction_session_timeout bounds
-- each idle gap, not the transaction). The review's first idea, refusing unless statement_timestamp() equals
-- transaction_timestamp(), does not work: with the extended query protocol the driver uses, the two differ even in an
-- autocommitted statement (measured on Postgres 17). So the bound itself is enforced: security_record sets
-- PostgreSQL 17's transaction_timeout for the rest of its transaction to commit_within_ms (20 seconds) from the
-- stamp, so the transaction commits within that time of the stamp or is rolled back with the row (25P04), and the
-- caller's write fails loudly. An event is judged by the claim that covers it, or it was never written: never late and
-- missed (Dataflow and MillWheel bound allowed lateness; a row past it is refused, not silently dropped).

SET ROLE echo_definer;

-- The bound, in milliseconds. Below 25 seconds, so a commit's own few milliseconds still land inside the 30-second
-- hold-back of app.security_detect_claim; tests lower it to watch the bound act without waiting 20 seconds.
ALTER TABLE app.security_log_settings ADD COLUMN commit_within_ms integer NOT NULL DEFAULT 20000 CHECK (commit_within_ms BETWEEN 100 AND 25000);

CREATE OR REPLACE FUNCTION app.security_record(p_type text, p_request text, p_route text, p_status integer, p_subject bytea, p_key_day date, p_ip bytea, p_agent bytea,
  p_repeats integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t timestamptz := clock_timestamp(); bound integer; cur integer;
BEGIN
  IF (p_ip IS NOT NULL OR p_agent IS NOT NULL) AND p_key_day IS DISTINCT FROM (t AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'KEY_DAY' USING ERRCODE = 'EC020';
  END IF;
  -- Only refusals are aggregated; a sign-in or an account change is one row per event, always.
  IF p_repeats IS NULL OR (p_repeats <> 1 AND p_type NOT IN ('RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'BAD_ORIGIN', 'PLAIN_HTTP_REFUSED')) THEN
    RAISE EXCEPTION 'REPEATS' USING ERRCODE = '22023';
  END IF;
  -- N2-L3. A transaction_timeout already running started before this stamp, so one no longer than the bound already
  -- ends the transaction in time. Anything else (none, or longer) is restarted from now at the bound: PostgreSQL 17
  -- arms the timer when the setting goes from 0 to a value inside a transaction, so it is set to 0 first.
  SELECT s.commit_within_ms INTO bound FROM app.security_log_settings s;
  SELECT g.setting::integer INTO cur FROM pg_catalog.pg_settings g WHERE g.name = 'transaction_timeout';
  IF cur = 0 OR cur > bound THEN
    PERFORM pg_catalog.set_config('transaction_timeout', '0', true);
    PERFORM pg_catalog.set_config('transaction_timeout', bound::text, true);
  END IF;
  INSERT INTO app.security_events (occurred_at, event_type, request_id, route, status, subject, key_day, sealed_ip, sealed_agent, repeats)
    VALUES (t, p_type, p_request, p_route, p_status, p_subject, CASE WHEN p_ip IS NULL AND p_agent IS NULL THEN NULL ELSE p_key_day END, p_ip, p_agent, p_repeats);
END $$;

RESET ROLE;
