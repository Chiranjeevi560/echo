-- Optional, after pgvector_definer_owner.sql (SW-01, ADR 0027). Migration 0001 removes EXECUTE from PUBLIC on every
-- function created later (ALTER DEFAULT PRIVILEGES), and that includes pgvector's own. Before SW-01 the migrator owned
-- app.similar_entities and could call them; echo_definer owns it now, so it is given the one function the cosine
-- operator <=> runs, and nothing else. pgvector_definer_owner.sql is committed and is not edited.
GRANT EXECUTE ON FUNCTION public.cosine_distance(public.vector, public.vector) TO echo_definer;
