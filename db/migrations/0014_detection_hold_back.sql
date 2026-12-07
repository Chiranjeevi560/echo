-- Detection fixes from docs/reviews/wave-5a-slice-5-recheck.md (N-L2, N-L4). Migrations 0012 and 0013 are committed
-- and not edited (ADR 0025); everything here is created as echo_definer (ADR 0027), whose default already takes
-- EXECUTE away from PUBLIC (0013, M2).

SET ROLE echo_definer;

-- N-L2. app.security_record stamps occurred_at inside its INSERT and the row commits a moment later. A claim that ran
-- up to "now" in that moment could not see the row, and the next claim started after its time, so the event was never
-- judged. A claim now ends 30 seconds before now: a row commits within 30 seconds of its stamp (security_record runs
-- in its own short statement, outside any long transaction), so it is visible to the claim that covers its time.
-- Google's MillWheel and Dataflow hold a watermark back by the allowed lateness in the same way.
CREATE OR REPLACE FUNCTION app.security_detect_claim() RETURNS TABLE (window_from timestamptz, window_to timestamptz, event_type text, subject bytea, n integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE f timestamptz; t timestamptz; now_ timestamptz := clock_timestamp();
BEGIN
  SELECT d.detected_to INTO f FROM app.security_detection d FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN; END IF;
  IF now_ - f < interval '5 minutes' THEN RETURN; END IF;
  t := least(f + interval '1 hour', now_ - interval '30 seconds');
  UPDATE app.security_detection SET detected_to = t;
  RETURN QUERY SELECT f, t, e.event_type, e.subject, sum(e.repeats)::integer FROM app.security_events e
    WHERE e.occurred_at >= f AND e.occurred_at < t GROUP BY e.event_type, e.subject;
END $$;

-- N-L4. One outage is one DETECTION_LAG page, not one per server per tick. The server that takes this row's lock
-- (SKIP LOCKED: the others skip) pages, and only if no lag page went out in the last p_every; it records the time in
-- the same transaction as it pages, so a page that fails rolls the record back and the next tick tries again.
-- Returns how far detection is behind when this caller should page, else NULL (Google SRE book: one incident, one page).
ALTER TABLE app.security_detection ADD COLUMN lag_paged_at timestamptz;
CREATE FUNCTION app.security_lag_claim(p_every interval) RETURNS interval LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE lag interval; last timestamptz; now_ timestamptz := clock_timestamp();
BEGIN
  IF p_every IS NULL OR p_every < interval '1 minute' THEN RAISE EXCEPTION 'BAD_EVERY' USING ERRCODE = '22023'; END IF;
  SELECT now_ - d.detected_to, d.lag_paged_at INTO lag, last FROM app.security_detection d FOR UPDATE SKIP LOCKED;
  IF NOT FOUND OR lag <= p_every OR (last IS NOT NULL AND now_ - last < p_every) THEN RETURN NULL; END IF;
  UPDATE app.security_detection SET lag_paged_at = now_;
  RETURN lag;
END $$;

GRANT EXECUTE ON FUNCTION app.security_lag_claim(interval) TO echo_api;

RESET ROLE;
