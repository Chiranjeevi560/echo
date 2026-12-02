-- Wave 1.5 (ADR 0006): one clock per request, and bounded, keyset-paged moderation reads.

-- The API sets app.now once per transaction from its own clock, so the server and the database can never disagree
-- about "today" across midnight. Without it (jobs, direct SQL) the database clock is used.
CREATE FUNCTION app.clock() RETURNS timestamptz LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now()) $$;

CREATE OR REPLACE FUNCTION app.create_draft(p_entity bigint, p_type text, p_score double precision, p_proof text, p_title text, p_explanation jsonb)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me app.users; d date; s int; r bigint;
BEGIN
  SELECT * INTO me FROM app.users WHERE user_id = app.uid() FOR UPDATE;
  IF NOT FOUND OR me.ghost_mode OR NOT me.taste_consent THEN RETURN NULL; END IF;
  d := (app.clock() AT TIME ZONE me.zone)::date;
  DELETE FROM app.draft_inbox WHERE user_id = me.user_id AND draft_day < d;
  DELETE FROM app.draft_seen WHERE user_id = me.user_id AND draft_day < d;
  SELECT count(*) + 1 INTO s FROM app.draft_seen WHERE user_id = me.user_id AND draft_day = d;
  IF s > 3 THEN RETURN NULL; END IF;
  INSERT INTO app.draft_seen VALUES (me.user_id, d, p_entity) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO app.draft_inbox (user_id, entity_id, draft_day, slot, anomaly_type, anomaly_score, proof, title, explanation)
    VALUES (me.user_id, p_entity, d, s, p_type, p_score, p_proof, p_title, p_explanation) RETURNING draft_id INTO r;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION app.publish_draft(p_draft bigint, p_take text, p_theme text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me app.users; d app.draft_inbox; today date; r bigint;
BEGIN
  SELECT * INTO me FROM app.users WHERE user_id = app.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  IF me.ghost_mode THEN RAISE EXCEPTION 'ghost mode' USING ERRCODE = 'EC002'; END IF;
  today := (app.clock() AT TIME ZONE me.zone)::date;
  DELETE FROM app.draft_inbox WHERE draft_id = p_draft AND user_id = me.user_id AND draft_day = today RETURNING * INTO d;
  IF d.draft_id IS NULL THEN RAISE EXCEPTION 'no such draft' USING ERRCODE = 'EC001'; END IF;
  INSERT INTO app.publish_days VALUES (me.user_id, today);
  INSERT INTO app.published_cards (user_id, publish_day, entity_id, anomaly_type, anomaly_score, proof, take, theme, title, explanation, created_at)
    VALUES (me.user_id, today, d.entity_id, d.anomaly_type, d.anomaly_score, d.proof, p_take, p_theme, d.title, d.explanation, app.clock())
    RETURNING card_id INTO r;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION app.purge_expired_drafts() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM app.draft_inbox x USING app.users u WHERE u.user_id = app.uid() AND x.user_id = u.user_id
    AND x.draft_day < (app.clock() AT TIME ZONE u.zone)::date $$;

CREATE OR REPLACE FUNCTION app.refresh_draft(p_entity bigint, p_count integer, p_proof text, p_unit text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE app.draft_inbox d SET proof = p_proof, explanation = d.explanation || jsonb_build_object('count', p_count, 'unit', p_unit)
  FROM app.users u WHERE u.user_id = app.uid() AND d.user_id = u.user_id AND d.entity_id = p_entity AND d.draft_day = (app.clock() AT TIME ZONE u.zone)::date $$;

-- The moderation queue, oldest first, one page at a time: reports after p_after, at most p_limit (1 to 100).
DROP FUNCTION app.mod_queue();
CREATE FUNCTION app.mod_queue(p_after bigint, p_limit integer)
RETURNS TABLE (report_id bigint, kind text, reason text, note text, snapshot text, target_id bigint, target text, reported_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT app.is_moderator() THEN RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501'; END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'limit must be 1 to 100' USING ERRCODE = '22023'; END IF;
  RETURN QUERY SELECT r.report_id, r.kind, r.reason, r.note, r.content_snapshot, r.target_user_id, u.handle, r.created_at
    FROM app.reports r LEFT JOIN app.users u ON u.user_id = r.target_user_id
    WHERE r.status IN ('OPEN', 'REVIEWING') AND r.target_user_id IS DISTINCT FROM app.uid() AND r.report_id > coalesce(p_after, 0)
    ORDER BY r.report_id LIMIT p_limit;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.clock() TO echo_authenticated, echo_api;
GRANT EXECUTE ON FUNCTION app.mod_queue(bigint, integer) TO echo_authenticated;
