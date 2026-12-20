# Runbook: most pushes are refused

Owner: the person on call (`docs/runbooks/on-call.json`). Page: `PUSH_REFUSED`. Model: Google's SRE book, "Monitoring
Distributed Systems" (page on what people notice).

**What it means.** The push service refused at least half of the messages of one worker pass, or of all passes in up to 15
minutes, and at least five, for what they are (HTTP 400, 413 or 422, or `MessageTooBig`). It is paged at most once in 15
minutes, and again at the next pass if the page could not be sent. They are not tried again, so people are not getting notifications. One
refused message now and then is not paged; it is in the log and in `app.outbox_events.last_error`.

1. Look at what went out last: a release that changed `TEXT` or the message data in
   `apps/api/src/infrastructure/adapters/postgres/worker.ts`, or `expoPush.ts`. Roll it back first.
2. Check the push service's status page, and that `EXPO_ACCESS_TOKEN` belongs to this app.
3. See how many events were hit: `SELECT count(*) FROM app.outbox_events WHERE last_error LIKE 'refused by the push service%'
   AND delivered_at > now() - interval '1 day'`.
4. Do not send old cards again: a notification a day late is noise. Write the cause in the postmortem.
