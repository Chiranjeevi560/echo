-- Optional (D04-09): applied only where the pgvector extension is installed (CI installs postgresql-17-pgvector).
-- Without it, packages/shared/src/math/vectorSearch.ts does the same job in process.
CREATE EXTENSION IF NOT EXISTS vector;
-- Entity embeddings are catalogue data, not personal data: no user_id, readable by every signed-in person.
CREATE TABLE app.entity_embeddings (
  entity_id bigint PRIMARY KEY REFERENCES app.cultural_entities ON DELETE CASCADE,
  embedding vector(64) NOT NULL, model text NOT NULL CHECK (length(model) <= 60), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX entity_embeddings_hnsw ON app.entity_embeddings USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);
ALTER TABLE app.entity_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.entity_embeddings FORCE ROW LEVEL SECURITY;
CREATE POLICY read ON app.entity_embeddings FOR SELECT TO echo_authenticated USING (true);
GRANT SELECT ON app.entity_embeddings TO echo_authenticated;
-- Nearest entities to one entity, by cosine distance through the HNSW index; ef_search widens the search for recall.
CREATE FUNCTION app.similar_entities(p_entity bigint, p_k integer) RETURNS TABLE (entity_id bigint, distance double precision)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE q public.vector;
BEGIN
  SELECT e.embedding INTO q FROM app.entity_embeddings e WHERE e.entity_id = p_entity;
  IF q IS NULL THEN RETURN; END IF;
  PERFORM set_config('hnsw.ef_search', '100', true);
  RETURN QUERY SELECT e.entity_id, (e.embedding OPERATOR(public.<=>) q)::double precision FROM app.entity_embeddings e
    WHERE e.entity_id <> p_entity ORDER BY e.embedding OPERATOR(public.<=>) q LIMIT least(greatest(p_k, 1), 100);
END $$;
REVOKE ALL ON FUNCTION app.similar_entities(bigint, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.similar_entities(bigint, integer) TO echo_authenticated;
