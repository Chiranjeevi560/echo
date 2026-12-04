-- ADR 0015 (owner decision, 2026-12-04): every feature flag defaults to on. A flag is a kill switch a moderator turns
-- off, audited as before. A flag never stands in for consent: nothing here or anywhere reads a flag in a consent
-- check (ADR 0003 unchanged; apps/api/test/api.test.ts, "flags on never bypass consent").
ALTER TABLE app.feature_flags ALTER COLUMN enabled SET DEFAULT true;
-- Flags no moderator has set follow the new default; a moderator's off stays off. "Set by a moderator" is read from
-- the FLAGS audit stream, which erasure keeps, not from updated_by, which erasure clears (ON DELETE SET NULL; review
-- of Wave 2C, finding 2). Every flag turned on here gets its own audited ENABLE entry, so the stream still explains
-- each flag's state (D01-11). This file had reached no database outside tests when it was changed (no production
-- database exists yet); db/test/upgrade.test.ts upgrades a populated database through it.
DO $$
DECLARE f text;
BEGIN
  FOR f IN SELECT x.name FROM app.feature_flags x
      WHERE NOT EXISTS (SELECT 1 FROM app.audit_chain a WHERE a.stream = 'FLAGS' AND a.payload->>'flag' = x.name)
      ORDER BY x.name LOOP
    UPDATE app.feature_flags SET enabled = true, updated_at = now() WHERE name = f;
    PERFORM app.audit_append('FLAGS', 'ENABLE', jsonb_build_object('flag', f, 'by', 'migration 0010_flags_default_on'));
  END LOOP;
END $$;
