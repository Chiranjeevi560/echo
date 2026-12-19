/* The timed CERT-In drill (ADR 0019 decision 10, LR-01 to LR-04, D12-14): the whole chain from attack to report, run
   against a throwaway database and the real server, with the clock on every step.

   1. An attack: 60 failed sign-ins (credential stuffing) through the real HTTP routes.
   2. Detection claims the window and the SIGN_IN_FAILURES rule pages the person on call (docs/runbooks/on-call.json).
   3. The incident is opened from the page (Annexure I type xi, noticed when paged); the database sets the deadlines.
   4. The security reader pulls the window's events with a written reason (audited) and unseals the addresses.
   5. The CERT-In report is drafted from them (the fields of CERT-In's incident form) and marked sent.
   The drill passes only if every step happened and the report was on time. It writes reports/drill.json; a person
   copies the result into docs/runbooks/drills/. `node scripts/incident-drill.ts` runs it; db/test/drill.test.ts runs
   it in CI. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { startPg } from '../db/test/pg.ts';
import { buildServer } from '../apps/api/src/infrastructure/http/server.ts';
import { localKms } from '../apps/api/src/infrastructure/adapters/kms/localKms.ts';
import { localPager } from '../apps/api/src/infrastructure/adapters/pager/pagers.ts';
import { detectOnce } from '../apps/api/src/infrastructure/adapters/postgres/worker.ts';
import { unseal } from '../apps/api/src/domain/securityEvents.ts';
import type { Rota } from '../apps/api/src/domain/detection.ts';

export interface DrillResult { steps: { step: string; atMs: number }[]; paged: string | null; incident: number | null; events: number; addresses: string[]; onTime: boolean; dueInHours: number; report: Record<string, unknown> | null }

// node-postgres reads a date as local midnight; this gives back the calendar day it read.
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function runDrill(): Promise<DrillResult> {
  const t0 = performance.now(), steps: DrillResult['steps'] = [];
  const mark = (step: string) => steps.push({ step, atMs: Math.round(performance.now() - t0) });
  const db = startPg();
  await db.migrate();
  const owner = db.pool('owner'), api = db.pool('echo_api');
  await owner.query('CREATE ROLE drill_reader LOGIN INHERIT IN ROLE echo_security_reader');
  const reader = db.pool('drill_reader');
  const kms = localKms(), pager = localPager();
  const app = buildServer({ pool: api, origin: 'https://echo.test', trustProxy: ['127.0.0.1'], kms });
  const rota = JSON.parse(readFileSync('docs/runbooks/on-call.json', 'utf8')) as Rota;
  try {
    await owner.query("UPDATE app.security_detection SET detected_to = clock_timestamp() - interval '6 minutes'");
    for (let i = 0; i < 60; i++) await app.inject({ method: 'POST', url: '/v1/auth/recovery/use', payload: { handle: 'victim_1', code: 'AAAA-AAAA-AAAA-AAAA' },
      headers: { 'x-forwarded-for': `198.51.100.${i % 4}`, 'user-agent': 'stuffer/0.1' } });
    await app.securityLog.idle();
    // A claim ends 30 seconds before now (re-review of slice 5, N-L2), so in production the next tick judges this
    // attack. The drill does not wait: it moves the attack's events one minute into the past, as if that tick had come.
    await owner.query("UPDATE app.security_events SET occurred_at = occurred_at - interval '1 minute' WHERE occurred_at > clock_timestamp() - interval '1 minute'");
    mark('attack: 60 failed sign-ins');
    await detectOnce(api, pager, rota);
    const page = pager.pages.find((p) => p.rule === 'SIGN_IN_FAILURES') ?? null;
    if (page) mark(`paged ${page.onCall}: ${page.rule}`);
    const noticed = new Date();
    const incident = page ? Number((await reader.query("SELECT app.incident_open('xi', 'Drill: credential stuffing on sign-in', $1) id", [noticed])).rows[0].id) : null;
    if (incident) mark(`incident ${incident} opened`);
    // The window's end comes back to JavaScript in milliseconds; one more millisecond keeps its last microseconds in.
    const events = page ? (await reader.query('SELECT * FROM app.security_events_read($1)', [(await reader.query('SELECT app.security_events_open($1, $2, $3) t', [page.from, new Date(page.to.getTime() + 1), `CERT-In drill, incident ${incident}`])).rows[0].t])).rows : [];
    const days = [...new Set(events.filter((e) => e.key_day).map((e) => ymd(e.key_day as Date)))];
    const keys = new Map(await Promise.all((days.length ? (await reader.query('SELECT key_day::text AS day, key_wrapped FROM app.security_keys($1)', [(await reader.query('SELECT app.security_keys_open($1::date[], $2) t', [days, `CERT-In drill, incident ${incident}: unsealing the evidence`])).rows[0].t])).rows : [])
      .map(async (k) => [k.day as string, await kms.unwrap(k.key_wrapped)] as const)));
    const addresses = [...new Set(events.filter((e) => e.sealed_ip && keys.has(ymd(e.key_day as Date)))
      .map((e) => unseal(keys.get(ymd(e.key_day as Date))!, 'ip', e.sealed_ip)))].sort();
    if (events.length) mark(`evidence: ${events.length} events, ${addresses.length} addresses`);
    const report = incident ? {
      // CERT-In's incident reporting form (https://www.cert-in.org.in), with what is known now (FAQ Q30 allows the rest later).
      organisation: 'Echo', incidentType: 'Annexure I type xi (credential stuffing on sign-in)',
      noticedAt: noticed.toISOString(), affectedSystems: ['Echo sign-in API'], symptoms: `${page!.count} failed sign-ins in ${Math.round((page!.to.getTime() - page!.from.getTime()) / 60_000)} minutes`,
      sourceAddresses: addresses, actionsTaken: ['rate limits holding', 'affected accounts checked'], logsAttached: `${events.length} security events, ${page!.from.toISOString()} to ${page!.to.toISOString()}`,
      sendTo: 'incident@cert-in.org.in',
    } : null;
    const onTime = incident ? (await reader.query('SELECT app.incident_reported($1) ok', [incident])).rows[0].ok as boolean : false;
    const due = incident ? (await owner.query('SELECT extract(epoch FROM cert_in_due - reported_at) / 3600 AS h FROM app.incidents WHERE incident_id = $1', [incident])).rows[0].h : 0;
    if (onTime) mark('report sent on time');
    return { steps, paged: page?.onCall ?? null, incident, events: events.length, addresses, onTime, dueInHours: Math.round(Number(due) * 100) / 100, report };
  } finally {
    await app.close(); await reader.end(); await api.end(); await owner.end(); db.stop();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await runDrill();
  mkdirSync('reports', { recursive: true });
  writeFileSync('reports/drill.json', `${JSON.stringify(r, null, 2)}\n`);
  for (const s of r.steps) console.log(`${String(s.atMs).padStart(6)} ms  ${s.step}`);
  console.log(r.onTime ? `drill passed: reported with ${r.dueInHours} hours to spare` : 'drill FAILED: see reports/drill.json');
  if (!r.onTime) process.exit(1);
}
