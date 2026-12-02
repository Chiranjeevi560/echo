-- Phone apps keep a bearer token in the device keychain instead of a cookie.
ALTER TABLE app.sessions DROP CONSTRAINT sessions_kind_check;
ALTER TABLE app.sessions ADD CONSTRAINT sessions_kind_check CHECK (kind IN ('WEB', 'EXTENSION', 'MOBILE'));
CREATE OR REPLACE FUNCTION app.refresh_auth(p_hash bytea, p_user bigint) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN UPDATE app.sessions SET auth_at = now() WHERE token_hash = p_hash AND user_id = p_user AND kind IN ('WEB', 'MOBILE'); RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION app.refresh_auth FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.refresh_auth TO echo_api;
