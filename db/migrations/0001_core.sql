-- Echo Wave 1. Departures from the charter schema: docs/adr/0001.
-- Run as the schema owner. Requests never run as the owner.
CREATE SCHEMA app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'echo_authenticated') THEN
    CREATE ROLE echo_authenticated NOLOGIN NOBYPASSRLS NOSUPERUSER NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'echo_api') THEN
    CREATE ROLE echo_api LOGIN NOBYPASSRLS NOSUPERUSER NOINHERIT;
  END IF;
END $$;
GRANT echo_authenticated TO echo_api;
GRANT USAGE ON SCHEMA app TO echo_authenticated, echo_api;

CREATE FUNCTION app.uid() RETURNS bigint LANGUAGE sql STABLE SET search_path = '' AS
$$ SELECT nullif(current_setting('app.current_user_id', true), '')::bigint $$;

CREATE TABLE app.users (
  user_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  handle text NOT NULL UNIQUE CHECK (handle ~ '^[a-z0-9_]{3,20}$'),
  country_iso char(2) NOT NULL,
  zone text NOT NULL,
  ghost_mode boolean NOT NULL DEFAULT false,
  taste_consent boolean NOT NULL DEFAULT false,
  ads_consent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.sessions (
  token_hash bytea PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON app.sessions (user_id);
CREATE TABLE app.inner_circle (
  owner_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  member_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  PRIMARY KEY (owner_id, member_id), CHECK (owner_id <> member_id)
);
CREATE INDEX ON app.inner_circle (member_id);
CREATE TABLE app.cultural_entities (
  entity_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  domain text NOT NULL CHECK (domain IN ('MUSIC','VIDEO','FILM_TV','BOOKS','GAMES')),
  slug text NOT NULL UNIQUE CHECK (length(slug) <= 180),
  canonical_url text NOT NULL CHECK (canonical_url LIKE 'https://%')
);
CREATE TABLE app.captures (
  capture_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  entity_id bigint NOT NULL REFERENCES app.cultural_entities,
  proof text NOT NULL CHECK (proof IN ('LOGGED','VERIFIED')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  intensity double precision NOT NULL CHECK (intensity > 0 AND intensity <= 1000),
  captured_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON app.captures (user_id, captured_at DESC);
CREATE TABLE app.user_anomaly_baselines (
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  domain text NOT NULL CHECK (domain IN ('MUSIC','VIDEO','FILM_TV','BOOKS','GAMES')),
  ewma_mean double precision NOT NULL, ewma_variance double precision NOT NULL,
  cusum_pos double precision NOT NULL, cusum_neg double precision NOT NULL,
  sample_count integer NOT NULL, PRIMARY KEY (user_id, domain)
);
CREATE TABLE app.draft_inbox (
  draft_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  entity_id bigint NOT NULL REFERENCES app.cultural_entities,
  draft_day date NOT NULL,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 3),
  anomaly_type text NOT NULL CHECK (anomaly_type IN ('OBSESSION_STREAK','HABIT_BREAK')),
  anomaly_score double precision NOT NULL CHECK (anomaly_score >= 0),
  proof text NOT NULL CHECK (proof IN ('LOGGED','VERIFIED')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  explanation jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, draft_day, slot)
);
-- Outlives the draft, so deleting a draft neither frees a slot nor lets it come back.
CREATE TABLE app.draft_seen (
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  draft_day date NOT NULL, entity_id bigint NOT NULL REFERENCES app.cultural_entities,
  PRIMARY KEY (user_id, draft_day, entity_id)
);
-- Outlives the card, so deleting a card does not free the day.
CREATE TABLE app.publish_days (
  user_id bigint NOT NULL REFERENCES app.users ON DELETE CASCADE,
  publish_day date NOT NULL, PRIMARY KEY (user_id, publish_day)
);
CREATE TABLE app.published_cards (
  card_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL, publish_day date NOT NULL,
  entity_id bigint NOT NULL REFERENCES app.cultural_entities,
  anomaly_type text NOT NULL, anomaly_score double precision NOT NULL, proof text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  take text CHECK (length(take) <= 180),
  theme text NOT NULL CHECK (theme IN ('rings','stub','type')),
  explanation jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, publish_day),
  FOREIGN KEY (user_id, publish_day) REFERENCES app.publish_days ON DELETE CASCADE
);
CREATE INDEX ON app.published_cards (entity_id, created_at DESC);

-- Audit chain: ids and flags only, never content, so erasure does not need to rewrite it.
CREATE TABLE app.audit_chain (
  stream text NOT NULL, seq bigint NOT NULL, actor_id bigint, action text NOT NULL, payload jsonb NOT NULL,
  created_at timestamptz NOT NULL, prev_hash text NOT NULL, entry_hash text NOT NULL, PRIMARY KEY (stream, seq)
);
CREATE FUNCTION app.audit_hash(prev text, stream text, seq bigint, actor bigint, action text, payload jsonb, at timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(prev, stream, seq, actor, action, payload, extract(epoch FROM at))::text, 'UTF8')), 'hex') $$;
CREATE FUNCTION app.audit_append(p_stream text, p_action text, p_payload jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s bigint; h text; t timestamptz := clock_timestamp();
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('echo.audit.' || p_stream, 0));
  SELECT a.seq, a.entry_hash INTO s, h FROM app.audit_chain a WHERE a.stream = p_stream ORDER BY a.seq DESC LIMIT 1;
  s := coalesce(s, 0) + 1; h := coalesce(h, repeat('0', 64));
  INSERT INTO app.audit_chain VALUES (p_stream, s, app.uid(), p_action, p_payload, t, h,
    app.audit_hash(h, p_stream, s, app.uid(), p_action, p_payload, t));
END $$;
CREATE FUNCTION app.audit_verify(p_stream text) RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(bool_and(ok), true) FROM (
    SELECT seq = row_number() OVER w
       AND prev_hash = coalesce(lag(entry_hash) OVER w, repeat('0', 64))
       AND entry_hash = app.audit_hash(prev_hash, stream, seq, actor_id, action, payload, created_at) AS ok
    FROM app.audit_chain WHERE stream = p_stream WINDOW w AS (ORDER BY seq)) x $$;

-- Writes that carry an invariant go through these functions.
CREATE FUNCTION app.create_user(p_handle text, p_country text, p_zone text) RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ INSERT INTO app.users (handle, country_iso, zone) VALUES (p_handle, p_country, p_zone) RETURNING user_id $$;
CREATE FUNCTION app.create_session(p_user bigint, p_hash bytea) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS
$$ INSERT INTO app.sessions VALUES (p_hash, p_user, now() + interval '7 days') $$;
CREATE FUNCTION app.session_user_id(p_hash bytea) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS
$$ SELECT user_id FROM app.sessions WHERE token_hash = p_hash AND expires_at > now() $$;

CREATE FUNCTION app.upsert_entity(p_domain text, p_slug text, p_url text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE e bigint;
BEGIN
  IF app.uid() IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  INSERT INTO app.cultural_entities (domain, slug, canonical_url) VALUES (p_domain, p_slug, p_url)
    ON CONFLICT (slug) DO NOTHING RETURNING entity_id INTO e;
  IF e IS NULL THEN SELECT entity_id INTO e FROM app.cultural_entities WHERE slug = p_slug; END IF;
  RETURN e;
END $$;

CREATE FUNCTION app.create_draft(p_entity bigint, p_type text, p_score double precision, p_proof text, p_title text, p_explanation jsonb)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me app.users; d date; s int; r bigint;
BEGIN
  SELECT * INTO me FROM app.users WHERE user_id = app.uid() FOR UPDATE;
  IF NOT FOUND OR me.ghost_mode OR NOT me.taste_consent THEN RETURN NULL; END IF;
  d := (now() AT TIME ZONE me.zone)::date;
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

CREATE FUNCTION app.publish_draft(p_draft bigint, p_take text, p_theme text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me app.users; d app.draft_inbox; today date; r bigint;
BEGIN
  SELECT * INTO me FROM app.users WHERE user_id = app.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '28000'; END IF;
  IF me.ghost_mode THEN RAISE EXCEPTION 'ghost mode' USING ERRCODE = 'EC002'; END IF;
  today := (now() AT TIME ZONE me.zone)::date;
  DELETE FROM app.draft_inbox WHERE draft_id = p_draft AND user_id = me.user_id AND draft_day = today RETURNING * INTO d;
  IF d.draft_id IS NULL THEN RAISE EXCEPTION 'no such draft' USING ERRCODE = 'EC001'; END IF;
  INSERT INTO app.publish_days VALUES (me.user_id, today);
  INSERT INTO app.published_cards (user_id, publish_day, entity_id, anomaly_type, anomaly_score, proof, take, theme, title, explanation)
    VALUES (me.user_id, today, d.entity_id, d.anomaly_type, d.anomaly_score, d.proof, p_take, p_theme, d.title, d.explanation)
    RETURNING card_id INTO r;
  RETURN r;
END $$;

CREATE FUNCTION app.purge_expired_drafts() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM app.draft_inbox x USING app.users u WHERE u.user_id = app.uid() AND x.user_id = u.user_id
    AND x.draft_day < (now() AT TIME ZONE u.zone)::date $$;

CREATE FUNCTION app.set_privacy(p_ghost boolean, p_taste boolean, p_ads boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE app.users SET ghost_mode = coalesce(p_ghost, ghost_mode), taste_consent = coalesce(p_taste, taste_consent),
    ads_consent = coalesce(p_ads, ads_consent) WHERE user_id = app.uid();
  IF p_taste IS FALSE THEN
    DELETE FROM app.user_anomaly_baselines WHERE user_id = app.uid();
    DELETE FROM app.draft_inbox WHERE user_id = app.uid();
    DELETE FROM app.captures WHERE user_id = app.uid();
    DELETE FROM app.draft_seen WHERE user_id = app.uid();
  END IF;
  PERFORM app.audit_append('CONSENT', 'SET', jsonb_build_object('ghost', p_ghost, 'taste', p_taste, 'ads', p_ads));
END $$;
CREATE FUNCTION app.delete_me() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM app.audit_append('ERASURE', 'DELETE_USER', '{}');
  DELETE FROM app.users WHERE user_id = app.uid();
END $$;

-- Row level security
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'app' LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY; ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', t, t);
  END LOOP;
END $$;
CREATE POLICY own ON app.users FOR SELECT TO echo_authenticated USING (user_id = app.uid());
CREATE POLICY circle_read ON app.inner_circle FOR SELECT TO echo_authenticated USING (app.uid() IN (owner_id, member_id));
CREATE POLICY circle_add ON app.inner_circle FOR INSERT TO echo_authenticated WITH CHECK (owner_id = app.uid());
CREATE POLICY circle_del ON app.inner_circle FOR DELETE TO echo_authenticated USING (owner_id = app.uid());
CREATE POLICY entities_read ON app.cultural_entities FOR SELECT TO echo_authenticated USING (
  EXISTS (SELECT 1 FROM app.captures c WHERE c.entity_id = cultural_entities.entity_id)
  OR EXISTS (SELECT 1 FROM app.draft_inbox d WHERE d.entity_id = cultural_entities.entity_id)
  OR EXISTS (SELECT 1 FROM app.published_cards p WHERE p.entity_id = cultural_entities.entity_id));
CREATE POLICY own ON app.captures TO echo_authenticated USING (user_id = app.uid())
  WITH CHECK (user_id = app.uid() AND EXISTS (SELECT 1 FROM app.users u WHERE u.user_id = app.uid() AND u.taste_consent AND NOT u.ghost_mode));
CREATE POLICY own ON app.user_anomaly_baselines TO echo_authenticated USING (user_id = app.uid())
  WITH CHECK (user_id = app.uid() AND EXISTS (SELECT 1 FROM app.users u WHERE u.user_id = app.uid() AND u.taste_consent AND NOT u.ghost_mode));
CREATE POLICY own_read ON app.draft_inbox FOR SELECT TO echo_authenticated USING (user_id = app.uid());
CREATE POLICY own_del ON app.draft_inbox FOR DELETE TO echo_authenticated USING (user_id = app.uid());
-- The author decides who sees a card: the viewer must be in the author's inner circle.
CREATE POLICY visible ON app.published_cards FOR SELECT TO echo_authenticated USING (
  user_id = app.uid() OR EXISTS (SELECT 1 FROM app.inner_circle i WHERE i.owner_id = published_cards.user_id AND i.member_id = app.uid()));
CREATE POLICY own_del ON app.published_cards FOR DELETE TO echo_authenticated USING (user_id = app.uid());

GRANT SELECT ON app.users, app.cultural_entities, app.draft_inbox, app.published_cards, app.inner_circle TO echo_authenticated;
GRANT INSERT, DELETE ON app.inner_circle TO echo_authenticated;
GRANT SELECT, INSERT ON app.captures TO echo_authenticated;
GRANT SELECT, INSERT, UPDATE ON app.user_anomaly_baselines TO echo_authenticated;
GRANT DELETE ON app.draft_inbox, app.published_cards TO echo_authenticated;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.uid() TO echo_authenticated, echo_api;
GRANT EXECUTE ON FUNCTION app.upsert_entity, app.create_draft, app.publish_draft, app.purge_expired_drafts, app.set_privacy, app.delete_me TO echo_authenticated;
GRANT EXECUTE ON FUNCTION app.create_user, app.create_session, app.session_user_id TO echo_api;
