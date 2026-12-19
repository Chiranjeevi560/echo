import { prepare } from './plays.ts';
/** The one server this build sends to, fixed when it is built (origin.ts): nothing stored can change it. */
declare const __SERVER__: string;
chrome.runtime.onMessage.addListener((m: { type?: string; url?: string; title?: string; seconds?: number }, sender) => {
  if (sender.id !== chrome.runtime.id) return;
  if (m.type === 'pause' && Number.isInteger(m.seconds) && m.seconds! > 0 && m.seconds! <= 86_400) { void pause(m.seconds!); return; }
  if (m.type !== 'play' || !m.url || !m.title) return;
  const p = prepare(m.url, m.title);
  if (p) void send(p);
});
/** A PAUSE event with the seconds played. Extension events never feed ads (ADR 0003); the server enforces it too. */
async function pause(seconds: number): Promise<void> {
  const { token, on } = await chrome.storage.local.get({ token: '', on: false }) as { token: string; on: boolean };
  if (!on || !token) return;
  const event = { event_id: crypto.randomUUID(), type: 'PAUSE', surface: 'player', occurred_at: new Date().toISOString(), dwell_ms: seconds * 1000 };
  await fetch(`${__SERVER__}/v1/events`, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ events: [event] }) }).catch(() => undefined);
}
async function send(p: { url: string; title: string }): Promise<void> {
  const { token, on } = await chrome.storage.local.get({ token: '', on: false }) as { token: string; on: boolean };
  if (!on || !token) return;
  await fetch(`${__SERVER__}/v1/capture`, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(p) }).catch(() => undefined);
}
