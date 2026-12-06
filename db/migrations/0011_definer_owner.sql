-- SW-01 (docs/reviews/security-gaps-2026-12-06.md, ADR 0026, ADR 0027): every SECURITY DEFINER function runs as a
-- dedicated owner that is neither a superuser nor able to log in, instead of the migration role (a superuser in tests,
-- undefined in production). CIS PostgreSQL: least-privilege object owners; a definer function is only as safe as the
-- role it runs as.
--
-- echo_definer owns every table and function in app: definer functions create and attach monthly partitions, which
-- needs ownership of the parent. It does not bypass row-level security: FORCE ROW LEVEL SECURITY applies to it like to
-- every other role, so each table gets one policy for echo_definer alone. No login role is a member of it, so only the
-- vetted functions ever act as it. db/test/rls.test.ts ("security definer functions run as a dedicated owner") fails if
-- any definer function or table is owned by anyone else.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'echo_definer') THEN
    CREATE ROLE echo_definer NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT;
  END IF;
END $$;
-- The migration role may hand objects to echo_definer (SET) but never acts with its rights by default (no INHERIT).
GRANT echo_definer TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
GRANT USAGE, CREATE ON SCHEMA app TO echo_definer;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') ORDER BY c.relname LOOP
    EXECUTE format('ALTER TABLE app.%I OWNER TO echo_definer', r.relname);
    EXECUTE format('CREATE POLICY definer ON app.%I TO echo_definer USING (true) WITH CHECK (true)', r.relname);
  END LOOP;
  FOR r IN SELECT p.oid::regprocedure AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'app' ORDER BY 1 LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO echo_definer', r.f);
  END LOOP;
END $$;
