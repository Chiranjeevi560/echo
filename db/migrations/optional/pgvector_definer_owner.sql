-- Optional, after pgvector.sql (SW-01, migration 0011, ADR 0027): the embeddings table and its definer function join
-- every other app table and function under echo_definer, which FORCE ROW LEVEL SECURITY still holds through one policy
-- of its own. pgvector.sql itself is not edited (ADR 0025).
ALTER TABLE app.entity_embeddings OWNER TO echo_definer;
CREATE POLICY definer ON app.entity_embeddings TO echo_definer USING (true) WITH CHECK (true);
ALTER FUNCTION app.similar_entities(bigint, integer) OWNER TO echo_definer;
