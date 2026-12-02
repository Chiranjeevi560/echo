-- Block, mute and report: required by both app stores for social apps (Apple Guideline 1.2, Play UGC policy).
CREATE TABLE app.blocks (
  blocker_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  blocked_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (blocker_id, blocked_id), CHECK (blocker_id <> blocked_id)
);
CREATE INDEX ON app.blocks (blocked_id);
CREATE TABLE app.mutes (
  muter_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  muted_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (muter_id, muted_id), CHECK (muter_id <> muted_id)
);
-- Kept after either account is deleted, as evidence for moderation and legal requests.
CREATE TABLE app.reports (
  report_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_id bigint REFERENCES app.users ON DELETE SET NULL,
  target_user_id bigint REFERENCES app.users ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('CARD', 'MESSAGE', 'USER')),
  card_id bigint, message_id bigint,
  reason text NOT NULL CHECK (reason IN ('SPAM','HARASSMENT','HATE','SEXUAL','VIOLENCE','SELF_HARM','IMPERSONATION','PRIVACY','OTHER')),
  note text CHECK (length(note) <= 500),
  content_snapshot text CHECK (length(content_snapshot) <= 400),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWING', 'ACTIONED', 'DISMISSED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON app.reports (status, created_at);
CREATE UNIQUE INDEX reports_once ON app.reports (reporter_id, kind, coalesce(card_id, message_id, target_user_id)) WHERE status = 'OPEN';

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['blocks', 'mutes', 'reports'] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY; ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t, t);
  END LOOP;
END $$;
-- People see their own block and mute lists. Nobody can tell they were blocked or muted. Reports are for moderators only.
CREATE POLICY own ON app.blocks FOR SELECT TO echo_authenticated USING (blocker_id = app.uid());
CREATE POLICY own ON app.mutes FOR SELECT TO echo_authenticated USING (muter_id = app.uid());
CREATE POLICY own_del ON app.mutes FOR DELETE TO echo_authenticated USING (muter_id = app.uid());
CREATE POLICY own_del ON app.blocks FOR DELETE TO echo_authenticated USING (blocker_id = app.uid());
GRANT SELECT, DELETE ON app.blocks, app.mutes TO echo_authenticated;

CREATE FUNCTION app.is_blocked(a bigint, b bigint) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM app.blocks WHERE (blocker_id = a AND blocked_id = b) OR (blocker_id = b AND blocked_id = a)) $$;

-- Only people the caller is connected to (or already blocked) can be blocked: ids cannot be probed.
CREATE FUNCTION app.block_user(p_user bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_user = app.uid() OR NOT EXISTS (SELECT 1 FROM app.inner_circle WHERE (owner_id = app.uid() AND member_id = p_user) OR (owner_id = p_user AND member_id = app.uid()))
     AND NOT EXISTS (SELECT 1 FROM app.blocks WHERE blocker_id = app.uid() AND blocked_id = p_user) THEN
    RAISE EXCEPTION 'no such person' USING ERRCODE = 'EC004';
  END IF;
  INSERT INTO app.blocks (blocker_id, blocked_id) VALUES (app.uid(), p_user) ON CONFLICT DO NOTHING;
  DELETE FROM app.inner_circle WHERE (owner_id = app.uid() AND member_id = p_user) OR (owner_id = p_user AND member_id = app.uid());
  DELETE FROM app.mutes WHERE muter_id = app.uid() AND muted_id = p_user;
  PERFORM app.audit_append('MODERATION', 'BLOCK', jsonb_build_object('target', p_user));
END $$;
CREATE FUNCTION app.mute_user(p_user bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_user = app.uid() OR NOT EXISTS (SELECT 1 FROM app.inner_circle WHERE (owner_id = app.uid() AND member_id = p_user) OR (owner_id = p_user AND member_id = app.uid())) THEN
    RAISE EXCEPTION 'no such person' USING ERRCODE = 'EC004';
  END IF;
  INSERT INTO app.mutes (muter_id, muted_id) VALUES (app.uid(), p_user) ON CONFLICT DO NOTHING;
END $$;
CREATE FUNCTION app.safety_lists() RETURNS TABLE (kind text, user_id bigint, handle text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT 'BLOCKED', u.user_id, u.handle FROM app.blocks b JOIN app.users u ON u.user_id = b.blocked_id WHERE b.blocker_id = app.uid()
  UNION ALL
  SELECT 'MUTED', u.user_id, u.handle FROM app.mutes m JOIN app.users u ON u.user_id = m.muted_id WHERE m.muter_id = app.uid()
  ORDER BY 1, 3 $$;

-- A report must point at something the reporter can actually see; the target is resolved here, not taken from the client.
CREATE FUNCTION app.report(p_kind text, p_id bigint, p_reason text, p_note text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE target bigint; snap text; r bigint;
BEGIN
  IF p_kind = 'CARD' THEN
    SELECT p.user_id, coalesce(p.title, '') || coalesce(' / ' || p.take, '') INTO target, snap FROM app.published_cards p WHERE p.card_id = p_id
      AND (p.user_id = app.uid() OR EXISTS (SELECT 1 FROM app.inner_circle i WHERE i.owner_id = p.user_id AND i.member_id = app.uid()));
  ELSIF p_kind = 'MESSAGE' THEN
    SELECT m.user_id, m.body INTO target, snap FROM app.thread_messages m WHERE m.message_id = p_id
      AND (m.user_id = app.uid() OR EXISTS (SELECT 1 FROM app.inner_circle i WHERE i.owner_id = m.user_id AND i.member_id = app.uid()));
  ELSIF p_kind = 'USER' THEN
    SELECT p_id INTO target WHERE EXISTS (SELECT 1 FROM app.inner_circle WHERE (owner_id = app.uid() AND member_id = p_id) OR (owner_id = p_id AND member_id = app.uid()))
      OR EXISTS (SELECT 1 FROM app.blocks WHERE blocker_id = app.uid() AND blocked_id = p_id);
  END IF;
  IF target IS NULL OR target = app.uid() THEN RAISE EXCEPTION 'nothing to report' USING ERRCODE = 'EC006'; END IF;
  INSERT INTO app.reports (reporter_id, target_user_id, kind, card_id, message_id, reason, note, content_snapshot)
    VALUES (app.uid(), target, p_kind, CASE WHEN p_kind = 'CARD' THEN p_id END, CASE WHEN p_kind = 'MESSAGE' THEN p_id END, p_reason, nullif(p_note, ''), left(snap, 400))
    ON CONFLICT DO NOTHING RETURNING report_id INTO r;
  PERFORM app.audit_append('MODERATION', 'REPORT', jsonb_build_object('report', r, 'kind', p_kind, 'reason', p_reason));
  RETURN r;
END $$;

-- Blocking stops either side adding the other back, without revealing the block.
CREATE OR REPLACE FUNCTION app.add_to_circle(p_handle text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m bigint;
BEGIN
  PERFORM 1 FROM app.users WHERE user_id = app.uid() FOR UPDATE;
  SELECT user_id INTO m FROM app.users WHERE handle = p_handle AND user_id <> app.uid();
  IF m IS NULL OR app.is_blocked(app.uid(), m) THEN RAISE EXCEPTION 'no such person' USING ERRCODE = 'EC004'; END IF;
  IF (SELECT count(*) FROM app.inner_circle WHERE owner_id = app.uid()) >= 25 THEN RAISE EXCEPTION 'circle full' USING ERRCODE = 'EC005'; END IF;
  INSERT INTO app.inner_circle VALUES (app.uid(), m) ON CONFLICT DO NOTHING;
  RETURN m;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.block_user, app.mute_user, app.safety_lists, app.report, app.add_to_circle TO echo_authenticated;
