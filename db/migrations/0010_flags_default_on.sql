-- ADR 0015 (owner decision, 2026-12-04): every feature flag defaults to on. A flag is a kill switch a moderator turns
-- off, audited as before. A flag never stands in for consent: nothing here or anywhere reads a flag in a consent
-- check (ADR 0003 unchanged; apps/api/test/api.test.ts, "flags on never bypass consent").
ALTER TABLE app.feature_flags ALTER COLUMN enabled SET DEFAULT true;
-- Flags no moderator has set follow the new default; a moderator's off stays off.
UPDATE app.feature_flags SET enabled = true WHERE updated_by IS NULL;
