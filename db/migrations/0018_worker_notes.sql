-- Two small steps for the worker, from the independent review of slice 7 (docs/reviews/wave-5a-slice-7.md).
SET ROLE echo_definer;

-- S7-L3. An event whose phones are all settled is done, but one the push service refused did not arrive: the note says so
-- and stays in last_error, where a done event had nothing before.
DROP FUNCTION app.outbox_done(bigint);
CREATE FUNCTION app.outbox_done(p_id bigint, p_note text DEFAULT NULL) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE app.outbox_events SET delivered_at = now(), attempts = attempts + 1, last_error = left(p_note, 500) WHERE outbox_id = p_id $$;

-- S7-L5. A job that found a page full of work is due again at once, not at its next time. It can only bring a job forward.
CREATE FUNCTION app.job_again(p_name text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE app.jobs SET next_run = least(next_run, now()) WHERE name = p_name $$;

REVOKE ALL ON FUNCTION app.outbox_done(bigint, text), app.job_again(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.outbox_done(bigint, text), app.job_again(text) TO echo_api;

RESET ROLE;
