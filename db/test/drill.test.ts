/* The CERT-In drill (scripts/incident-drill.ts) runs on every push: attack, page, incident, evidence, report on time. */
import { expect, it } from 'vitest';
import { runDrill } from '../../scripts/incident-drill.ts';

it('the timed CERT-In drill: an attack is detected, paged, opened, evidenced and reported inside 6 hours', async () => {
  const r = await runDrill();
  expect(r.steps.map((s) => s.step.split(':')[0]!.replace(/\d+/g, 'N'))).toEqual(['attack', 'paged owner', 'incident N opened', 'evidence', 'report sent on time']);
  expect(r.paged).toBe('owner');
  expect(r.events).toBeGreaterThanOrEqual(60);
  expect(r.addresses).toEqual(['198.51.100.0', '198.51.100.1', '198.51.100.2', '198.51.100.3']);
  expect(r.onTime).toBe(true);
  expect(r.dueInHours).toBeGreaterThan(5.9);
  expect(r.report).toMatchObject({ sendTo: 'incident@cert-in.org.in', sourceAddresses: r.addresses });
  expect(r.steps.at(-1)!.atMs).toBeLessThan(6 * 3600_000);
}, 120_000);
