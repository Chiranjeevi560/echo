-- Wave 2B review fix (finding 1): a push token belongs to the session that registered it, not only to the person.
-- When that session ends for any reason (sign-out, expiry, deletion of the account, a later purge), the server stops
-- pushing to the phone, even if the phone never got the chance to unregister: a 401 means the phone can no longer
-- authenticate a DELETE, so the server must not depend on one.

-- Tokens registered before this migration belong to no known session; the phone registers again on its next start.
DELETE FROM app.push_tokens;
ALTER TABLE app.push_tokens ADD session_id bigint NOT NULL REFERENCES app.sessions (session_id) ON DELETE CASCADE;
CREATE INDEX ON app.push_tokens (session_id);

DROP FUNCTION app.register_push_token(text, text);
-- A token moves to whoever registers it last (a phone handed to someone else), at most 10 per person. The session
-- must be the caller's own and still alive; the API passes the one the request was authenticated with.
CREATE FUNCTION app.register_push_token(p_token text, p_platform text, p_session bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF app.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  IF NOT EXISTS (SELECT 1 FROM app.sessions WHERE session_id = p_session AND user_id = app.uid() AND expires_at > now()) THEN
    RAISE EXCEPTION 'not your session' USING ERRCODE = '28000';
  END IF;
  INSERT INTO app.push_tokens (token, user_id, platform, session_id) VALUES (p_token, app.uid(), p_platform, p_session)
    ON CONFLICT (token) DO UPDATE SET user_id = app.uid(), platform = p_platform, session_id = p_session, created_at = now();
  DELETE FROM app.push_tokens WHERE user_id = app.uid() AND token IN (
    SELECT token FROM app.push_tokens WHERE user_id = app.uid() ORDER BY created_at DESC OFFSET 10);
END $$;

-- Who is told about an outbox event: as before, and only through a token whose session is still alive (an expired
-- session is deleted by PURGE_SESSIONS later; until then this check stops its pushes).
CREATE OR REPLACE FUNCTION app.push_targets(p_outbox bigint) RETURNS TABLE (user_id bigint, token text, author text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT DISTINCT t.user_id, t.token, a.handle
  FROM app.outbox_events o JOIN app.users a ON a.user_id = o.user_id
  JOIN app.inner_circle i ON i.owner_id = o.user_id
  JOIN app.push_tokens t ON t.user_id = i.member_id
  JOIN app.sessions s ON s.session_id = t.session_id AND s.user_id = t.user_id AND s.expires_at > now()
  WHERE o.outbox_id = p_outbox AND i.member_id <> o.user_id
    AND NOT EXISTS (SELECT 1 FROM app.mutes m WHERE m.muter_id = i.member_id AND m.muted_id = o.user_id)
    AND NOT EXISTS (SELECT 1 FROM app.blocks b WHERE (b.blocker_id, b.blocked_id) IN ((i.member_id, o.user_id), (o.user_id, i.member_id)))
    AND (o.topic = 'CARD_PUBLISHED' OR EXISTS (SELECT 1 FROM app.published_cards p WHERE p.user_id = i.member_id AND p.entity_id = (o.payload->>'entity_id')::bigint))
  LIMIT 500 $$;

REVOKE ALL ON FUNCTION app.register_push_token(text, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.register_push_token(text, text, bigint) TO echo_authenticated;
