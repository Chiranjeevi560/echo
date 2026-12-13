-- Review of slice 6, nit n4: app.security_record read pg_catalog.pg_settings on every write to learn the running
-- transaction_timeout. That view builds every setting of the server for each call: 0.89 ms a call, against 0.0004 ms for
-- current_setting() (measured on Postgres 17, 5,000 calls each; db/test/plans.test.ts measures it on every run). 0015
-- is committed and not edited (ADR 0025); this replaces the function with the same rules and the cheaper read.
--
-- current_setting('transaction_timeout') shows the value in the unit that reads best ('0', '500ms', '20s', '1min',
-- '1h', '1d'), so it is converted back to milliseconds here. A form this does not know is treated as no timeout and the
-- bound is set: the function never leaves a transaction unbounded because it could not read the setting (fail closed).

SET ROLE echo_definer;

CREATE OR REPLACE FUNCTION app.security_record(p_type text, p_request text, p_route text, p_status integer, p_subject bytea, p_key_day date, p_ip bytea, p_agent bytea,
  p_repeats integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t timestamptz := clock_timestamp(); bound integer; cur bigint; v text; m text[];
BEGIN
  IF (p_ip IS NOT NULL OR p_agent IS NOT NULL) AND p_key_day IS DISTINCT FROM (t AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'KEY_DAY' USING ERRCODE = 'EC020';
  END IF;
  -- Only refusals are aggregated; a sign-in or an account change is one row per event, always.
  IF p_repeats IS NULL OR (p_repeats <> 1 AND p_type NOT IN ('RATE_LIMITED', 'UNAUTHENTICATED', 'FORBIDDEN', 'BAD_ORIGIN', 'PLAIN_HTTP_REFUSED')) THEN
    RAISE EXCEPTION 'REPEATS' USING ERRCODE = '22023';
  END IF;
  -- N2-L3, as in 0015: a running transaction_timeout no longer than the bound is kept; none, a longer one, or one in a
  -- form not read here is restarted from now at the bound.
  SELECT s.commit_within_ms INTO bound FROM app.security_log_settings s;
  v := pg_catalog.current_setting('transaction_timeout');
  m := pg_catalog.regexp_match(v, '^([0-9]+)(ms|s|min|h|d)?$');
  cur := CASE WHEN m IS NULL OR pg_catalog.length(m[1]) > 12 THEN NULL
    ELSE m[1]::bigint * CASE coalesce(m[2], 'ms') WHEN 'ms' THEN 1 WHEN 's' THEN 1000 WHEN 'min' THEN 60000 WHEN 'h' THEN 3600000 ELSE 86400000 END END;
  IF cur IS NULL OR cur = 0 OR cur > bound THEN
    PERFORM pg_catalog.set_config('transaction_timeout', '0', true);
    PERFORM pg_catalog.set_config('transaction_timeout', bound::text, true);
  END IF;
  INSERT INTO app.security_events (occurred_at, event_type, request_id, route, status, subject, key_day, sealed_ip, sealed_agent, repeats)
    VALUES (t, p_type, p_request, p_route, p_status, p_subject, CASE WHEN p_ip IS NULL AND p_agent IS NULL THEN NULL ELSE p_key_day END, p_ip, p_agent, p_repeats);
END $$;

RESET ROLE;
