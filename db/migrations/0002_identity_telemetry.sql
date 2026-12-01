-- Sign-in, rate limits, telemetry and threads. See docs/adr/0003.
ALTER TABLE app.users
  ADD adult boolean NOT NULL DEFAULT true CHECK (adult),
  ADD partner_consent boolean NOT NULL DEFAULT false,
  ADD sensitive_consent boolean NOT NULL DEFAULT false,
  ADD consent_choice_at timestamptz,
  ADD CONSTRAINT consent_order CHECK (taste_consent OR NOT (ads_consent OR partner_consent OR sensitive_consent));
ALTER TABLE app.users ALTER adult DROP DEFAULT;
DO $$ DECLARE t text; c text; BEGIN
  FOREACH t IN ARRAY ARRAY['cultural_entities', 'user_anomaly_baselines'] LOOP
    EXECUTE format('ALTER TABLE app.%I DROP CONSTRAINT %I', t, t || '_domain_check');
    EXECUTE format('ALTER TABLE app.%I ADD CONSTRAINT %I CHECK (domain IN (''MUSIC'',''VIDEO'',''FILM_TV'',''BOOKS'',''GAMES'',''PODCASTS'',''FITNESS'',''SHOPPING'',''LIFESTYLE''))', t, t || '_domain_check');
  END LOOP;
END $$;
ALTER TABLE app.captures ADD sensitive boolean NOT NULL DEFAULT false,
  ADD source text NOT NULL DEFAULT 'APP' CHECK (source IN ('APP', 'EXTENSION'));
ALTER POLICY own ON app.captures WITH CHECK (user_id = app.uid() AND EXISTS (SELECT 1 FROM app.users u WHERE u.user_id = app.uid()
  AND u.taste_consent AND NOT u.ghost_mode AND (u.sensitive_consent OR NOT captures.sensitive)));

CREATE TABLE app.devices (
  device_id uuid NOT NULL, user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  family text NOT NULL CHECK (length(family) <= 40),
  first_seen timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, device_id)
);
DROP FUNCTION app.create_user(text, text, text);
DROP FUNCTION app.create_session(bigint, bytea);
DROP FUNCTION app.session_user_id(bytea);
ALTER TABLE app.sessions ADD session_id bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  ADD kind text NOT NULL DEFAULT 'WEB' CHECK (kind IN ('WEB', 'EXTENSION')), ADD auth_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE app.identities (
  issuer text NOT NULL, subject text NOT NULL, user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE, PRIMARY KEY (issuer, subject)
);
CREATE INDEX ON app.identities (user_id);
CREATE TABLE app.passkeys (
  credential_id text PRIMARY KEY, user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  public_key bytea NOT NULL, counter bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON app.passkeys (user_id);
-- One-time state for sign-in ceremonies. Only the hash of the browser-bound secret is stored.
CREATE UNLOGGED TABLE app.auth_flows (
  flow_hash bytea PRIMARY KEY, kind text NOT NULL, data jsonb NOT NULL, expires_at timestamptz NOT NULL
);
CREATE UNLOGGED TABLE app.rate_windows (key text NOT NULL, win bigint NOT NULL, n integer NOT NULL, secs integer NOT NULL, PRIMARY KEY (key, win)) WITH (fillfactor = 70);

CREATE TABLE app.user_behavior_events (
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  event_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('IMPRESSION','DWELL','SCROLL','SEARCH','TAP','REPLAY','PAUSE','SAVE','SHARE','HIDE','MUTE','PROFILE_VISIT','SESSION_START','SESSION_END','CAPTURE','DRAFT_OPEN','DRAFT_DELETE','PUBLISH')),
  surface text NOT NULL CHECK (length(surface) <= 32),
  source text NOT NULL CHECK (source IN ('APP', 'EXTENSION')),
  device_id uuid, session_id bigint,
  entity_id bigint REFERENCES app.cultural_entities, card_id bigint,
  dwell_ms integer CHECK (dwell_ms BETWEEN 0 AND 86400000), scroll_pct smallint CHECK (scroll_pct BETWEEN 0 AND 100),
  query text CHECK (length(query) <= 120), region text CHECK (length(region) <= 60),
  sensitive boolean NOT NULL, ads_eligible boolean NOT NULL,
  occurred_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id),
  CHECK (NOT (ads_eligible AND (sensitive OR source = 'EXTENSION')))
);
CREATE INDEX ON app.user_behavior_events (user_id, occurred_at DESC);
CREATE INDEX ON app.user_behavior_events USING brin (received_at);

CREATE TABLE app.thread_messages (
  message_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_id bigint NOT NULL REFERENCES app.cultural_entities,
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 300), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON app.thread_messages (entity_id, message_id);
CREATE INDEX ON app.thread_messages (user_id);

DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'app' LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY; ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t, t);
  END LOOP;
END $$;
CREATE POLICY own ON app.user_behavior_events FOR SELECT TO echo_authenticated USING (user_id = app.uid());
CREATE POLICY own ON app.devices FOR SELECT TO echo_authenticated USING (user_id = app.uid());
-- A message is visible to its author and to the people its author added.
CREATE POLICY visible ON app.thread_messages FOR SELECT TO echo_authenticated USING (
  user_id = app.uid() OR EXISTS (SELECT 1 FROM app.inner_circle i WHERE i.owner_id = thread_messages.user_id AND i.member_id = app.uid()));
CREATE POLICY post ON app.thread_messages FOR INSERT TO echo_authenticated WITH CHECK (
  user_id = app.uid() AND EXISTS (SELECT 1 FROM app.published_cards p WHERE p.entity_id = thread_messages.entity_id));
CREATE POLICY own_del ON app.thread_messages FOR DELETE TO echo_authenticated USING (user_id = app.uid());
DROP POLICY circle_del ON app.inner_circle;
-- Either side can end it.
CREATE POLICY circle_del ON app.inner_circle FOR DELETE TO echo_authenticated USING (app.uid() IN (owner_id, member_id));
REVOKE INSERT ON app.inner_circle FROM echo_authenticated;
GRANT SELECT ON app.user_behavior_events, app.devices TO echo_authenticated;
GRANT SELECT, INSERT, DELETE ON app.thread_messages TO echo_authenticated;
GRANT DELETE ON app.captures TO echo_authenticated;

CREATE FUNCTION app.create_user(p_handle text, p_country text, p_zone text, p_adult boolean) RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ INSERT INTO app.users (handle, country_iso, zone, adult) VALUES (p_handle, p_country, p_zone, p_adult) RETURNING user_id $$;
CREATE FUNCTION app.handle_taken(p_handle text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT EXISTS (SELECT 1 FROM app.users WHERE handle = p_handle) $$;
CREATE FUNCTION app.create_session(p_user bigint, p_hash bytea, p_kind text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ INSERT INTO app.sessions (token_hash, user_id, expires_at, kind) VALUES (p_hash, p_user, now() + interval '30 days', p_kind) $$;
CREATE FUNCTION app.find_session(p_hash bytea) RETURNS TABLE (user_id bigint, session_id bigint, kind text, fresh boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT s.user_id, s.session_id, s.kind, s.auth_at > now() - interval '300 seconds' FROM app.sessions s WHERE s.token_hash = p_hash AND s.expires_at > now() $$;
CREATE FUNCTION app.refresh_auth(p_hash bytea, p_user bigint) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN UPDATE app.sessions SET auth_at = now() WHERE token_hash = p_hash AND user_id = p_user AND kind = 'WEB'; RETURN FOUND; END $$;
CREATE FUNCTION app.end_session(p_hash bytea) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ DELETE FROM app.sessions WHERE token_hash = p_hash $$;
CREATE FUNCTION app.put_flow(p_hash bytea, p_kind text, p_data jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM app.auth_flows WHERE expires_at < now();
  INSERT INTO app.auth_flows VALUES (p_hash, p_kind, p_data, now() + interval '5 minutes') $$;
CREATE FUNCTION app.take_flow(p_hash bytea, p_kind text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ DELETE FROM app.auth_flows WHERE flow_hash = p_hash AND kind = p_kind AND expires_at > now() RETURNING data $$;
CREATE FUNCTION app.find_identity(p_issuer text, p_subject text) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT user_id FROM app.identities WHERE issuer = p_issuer AND subject = p_subject $$;
CREATE FUNCTION app.add_identity(p_issuer text, p_subject text, p_user bigint) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ INSERT INTO app.identities VALUES (p_issuer, p_subject, p_user) $$;
CREATE FUNCTION app.add_passkey(p_id text, p_user bigint, p_key bytea, p_counter bigint) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ INSERT INTO app.passkeys (credential_id, user_id, public_key, counter) VALUES (p_id, p_user, p_key, p_counter) $$;
CREATE FUNCTION app.find_passkey(p_id text) RETURNS TABLE (user_id bigint, public_key bytea, counter bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT k.user_id, k.public_key, k.counter FROM app.passkeys k WHERE k.credential_id = p_id $$;
CREATE FUNCTION app.bump_passkey(p_id text, p_counter bigint) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ UPDATE app.passkeys SET counter = greatest(counter, p_counter) WHERE credential_id = p_id $$;

-- Sliding window: the previous fixed window counts in proportion to how much of it still overlaps.
CREATE FUNCTION app.rate_hit(p_key text, p_limit integer, p_secs integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t double precision := extract(epoch FROM clock_timestamp()); w bigint := floor(t / p_secs); cur int; prev int;
BEGIN
  INSERT INTO app.rate_windows AS r VALUES (p_key, w, 1, p_secs) ON CONFLICT (key, win) DO UPDATE SET n = r.n + 1 RETURNING n INTO cur;
  SELECT n INTO prev FROM app.rate_windows WHERE key = p_key AND win = w - 1;
  IF random() < 0.01 THEN DELETE FROM app.rate_windows WHERE (win + 2) * secs < t; END IF;
  RETURN cur + coalesce(prev, 0) * (1 - (t / p_secs - w)) <= p_limit;
END $$;

DROP FUNCTION app.set_privacy(boolean, boolean, boolean);
CREATE FUNCTION app.set_privacy(p jsonb, p_gpc boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u app.users; t boolean;
BEGIN
  SELECT * INTO u FROM app.users WHERE user_id = app.uid() FOR UPDATE;
  t := coalesce((p->>'taste')::boolean, u.taste_consent);
  UPDATE app.users SET ghost_mode = coalesce((p->>'ghost')::boolean, ghost_mode), taste_consent = t,
    ads_consent = t AND coalesce((p->>'ads')::boolean, ads_consent),
    partner_consent = t AND NOT p_gpc AND coalesce((p->>'partner')::boolean, partner_consent),
    sensitive_consent = t AND coalesce((p->>'sensitive')::boolean, sensitive_consent),
    consent_choice_at = CASE WHEN p ? 'taste' THEN now() ELSE consent_choice_at END
    WHERE user_id = app.uid() RETURNING * INTO u;
  IF NOT u.taste_consent THEN
    DELETE FROM app.user_anomaly_baselines WHERE user_id = u.user_id;
    DELETE FROM app.draft_inbox WHERE user_id = u.user_id;
    DELETE FROM app.captures WHERE user_id = u.user_id;
    DELETE FROM app.draft_seen WHERE user_id = u.user_id;
    DELETE FROM app.user_behavior_events WHERE user_id = u.user_id;
    DELETE FROM app.devices WHERE user_id = u.user_id;
  END IF;
  IF NOT u.sensitive_consent THEN
    DELETE FROM app.captures WHERE user_id = u.user_id AND sensitive;
    DELETE FROM app.user_behavior_events WHERE user_id = u.user_id AND sensitive;
  END IF;
  IF NOT u.ads_consent THEN UPDATE app.user_behavior_events SET ads_eligible = false WHERE user_id = u.user_id AND ads_eligible; END IF;
  PERFORM app.audit_append('CONSENT', 'SET', p || jsonb_build_object('gpc', p_gpc));
END $$;
CREATE FUNCTION app.apply_gpc() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE app.users SET partner_consent = false WHERE user_id = app.uid() AND partner_consent;
  IF FOUND THEN PERFORM app.audit_append('CONSENT', 'GPC_OPT_OUT', '{}'); END IF;
END $$;

CREATE FUNCTION app.ingest_events(p jsonb, p_session bigint, p_source text, p_device uuid, p_family text, p_region text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u app.users; k integer;
BEGIN
  SELECT * INTO u FROM app.users WHERE user_id = app.uid() FOR SHARE;
  IF NOT FOUND OR u.ghost_mode OR NOT u.taste_consent THEN RETURN 0; END IF;
  IF p_device IS NOT NULL THEN
    INSERT INTO app.devices (device_id, user_id, family) VALUES (p_device, u.user_id, p_family)
      ON CONFLICT (user_id, device_id) DO UPDATE SET last_seen = now();
  END IF;
  INSERT INTO app.user_behavior_events (user_id, event_id, type, surface, source, device_id, session_id, entity_id, card_id, dwell_ms, scroll_pct, query, region, sensitive, ads_eligible, occurred_at)
  SELECT u.user_id, e.event_id, e.type, e.surface, p_source, p_device, p_session, n.entity_id, e.card_id, e.dwell_ms, e.scroll_pct, e.query, p_region,
         e.sensitive, u.ads_consent AND p_source = 'APP' AND NOT e.sensitive,
         least(now(), greatest(now() - interval '7 days', e.occurred_at))
  FROM jsonb_to_recordset(p) AS e(event_id uuid, type text, surface text, entity_id bigint, card_id bigint, dwell_ms integer, scroll_pct smallint, query text, sensitive boolean, occurred_at timestamptz)
  LEFT JOIN app.cultural_entities n ON n.entity_id = e.entity_id
  WHERE u.sensitive_consent OR NOT e.sensitive
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS k = ROW_COUNT;
  RETURN k;
END $$;
-- Keeps a waiting draft's count current. One hand-logged share makes the whole card hand-logged.
CREATE FUNCTION app.refresh_draft(p_entity bigint, p_count integer, p_proof text, p_unit text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE app.draft_inbox d SET proof = p_proof, explanation = d.explanation || jsonb_build_object('count', p_count, 'unit', p_unit)
  FROM app.users u WHERE u.user_id = app.uid() AND d.user_id = u.user_id AND d.entity_id = p_entity AND d.draft_day = (now() AT TIME ZONE u.zone)::date $$;
-- For a scheduled job run by the owner.
CREATE FUNCTION app.purge_old_events() RETURNS void LANGUAGE sql SET search_path = '' AS
$$ DELETE FROM app.user_behavior_events WHERE received_at < now() - interval '13 months' $$;

CREATE FUNCTION app.add_to_circle(p_handle text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m bigint;
BEGIN
  PERFORM 1 FROM app.users WHERE user_id = app.uid() FOR UPDATE;
  SELECT user_id INTO m FROM app.users WHERE handle = p_handle AND user_id <> app.uid();
  IF m IS NULL THEN RAISE EXCEPTION 'no such person' USING ERRCODE = 'EC004'; END IF;
  IF (SELECT count(*) FROM app.inner_circle WHERE owner_id = app.uid()) >= 25 THEN RAISE EXCEPTION 'circle full' USING ERRCODE = 'EC005'; END IF;
  INSERT INTO app.inner_circle VALUES (app.uid(), m) ON CONFLICT DO NOTHING;
  RETURN m;
END $$;
-- Handles of people connected to the caller in either direction.
CREATE FUNCTION app.people() RETURNS TABLE (user_id bigint, handle text, sees_me boolean, i_see boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.user_id, u.handle, bool_or(i.owner_id = app.uid()), bool_or(i.member_id = app.uid())
  FROM app.inner_circle i JOIN app.users u ON u.user_id = CASE WHEN i.owner_id = app.uid() THEN i.member_id ELSE i.owner_id END
  WHERE app.uid() IN (i.owner_id, i.member_id) GROUP BY u.user_id, u.handle $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.set_privacy, app.apply_gpc, app.ingest_events, app.refresh_draft, app.add_to_circle, app.people TO echo_authenticated;
GRANT EXECUTE ON FUNCTION app.create_user, app.handle_taken, app.create_session, app.find_session, app.refresh_auth, app.end_session, app.put_flow, app.take_flow,
  app.find_identity, app.add_identity, app.add_passkey, app.find_passkey, app.bump_passkey, app.rate_hit TO echo_api;
