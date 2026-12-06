# ADR 0027: Security definer functions run as a dedicated owner

Status: Accepted, 2026-12-06. Recorded in Wave 5A slice 2 for gap SW-01 (`docs/reviews/security-gaps-2026-12-06.md`,
ADR 0026 consequences).
Amended by ADR 0030 (2026-12-07): `echo_definer`'s own default privileges revoke EXECUTE from PUBLIC (migration 0013),
so decision 5 no longer depends on each migration remembering a revoke; `rls.test.ts` checks every `app` function.

## Context

Echo's requests run as `echo_api`, which reads no table; every read and write goes through `SECURITY DEFINER`
functions in schema `app` (58 today, counted from `pg_proc` on a fresh database; the review's figure of 77 counted
definitions across migration files, some of them replaced later). A definer function runs with its owner's rights.
Until now the owner was whoever ran the migrations: the superuser `owner` in tests, and an undefined role in
production. A superuser owner bypasses row-level security entirely, so FORCE ROW LEVEL SECURITY never held the
functions, and a bug in any one of them ran with every right in the cluster. A non-superuser migration role would
have broken them instead, because FORCE ROW LEVEL SECURITY with no policy for that role hides every row.

CIS PostgreSQL and the least-privilege practice that Google, Meta and Apple apply to service identities both ask for
the narrowest owner that can do the job, distinct from any role a person or service logs in as.

## Decision

1. **A dedicated owner.** Migration `0011_definer_owner.sql` creates `echo_definer`: `NOLOGIN NOSUPERUSER
   NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT`. It owns every function and every table in `app`.
   Tables as well as functions, because definer functions create and attach monthly partitions, which needs ownership
   of the parent.
2. **Held by row-level security, not exempt from it.** `echo_definer` does not get `BYPASSRLS`. Each table gets one
   policy, `definer`, for `echo_definer` alone. The rights are the same as before for the functions, but they are
   written down per table, visible in `pg_policy`, and give no other role anything.
3. **Nobody acts as it.** The migration role is granted `echo_definer` with `SET TRUE, INHERIT FALSE` so it can hand
   objects over; it never uses its rights by default. No request role is a member, and `echo_api` cannot `SET ROLE`
   to it.
4. **Enforced by a test.** `db/test/rls.test.ts`, "security definer functions run as a dedicated owner", fails when
   any definer function or table in `app` is owned by another role, when a table lacks the `definer` policy, when the
   owner is a superuser or can log in, or when a request role can become it. `db/test/vector.test.ts` checks the
   optional pgvector objects the same way (`db/migrations/optional/pgvector_definer_owner.sql`; `pgvector.sql` itself
   is not edited, ADR 0025). Migration 0001 removes EXECUTE from PUBLIC on every later function, pgvector's too, so the
   owner is granted the one it calls, `public.cosine_distance` (`pgvector_definer_grants.sql`); CI run 47637608814
   failed without it. Four mutations in `db/test/mutate.ts` prove the test fails when the rule breaks.
5. **Every later migration hands its objects over.** A migration that adds a table or a function in `app` ends with
   `ALTER ... OWNER TO echo_definer` and, for a table, the `definer` policy. The test above fails otherwise.

## Consequences

- A bug in a definer function can reach only Echo's own tables, through policies, never the rest of the cluster.
- The production migration role needs `CREATEROLE` once, to create `echo_definer`; it needs no superuser.
- The optional pgvector migration's ownership check runs in CI only, where pgvector is installed; it has no mutation
  in the local runner, which cannot judge it.
