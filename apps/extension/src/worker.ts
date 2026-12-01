import { prepare } from './plays.ts';
chrome.runtime.onMessage.addListener((m: { type?: string; url?: string; title?: string }, sender) => {
  if (sender.id !== chrome.runtime.id || m.type !== 'play' || !m.url || !m.title) return;
  const p = prepare(m.url, m.title);
  if (p) void send(p);
});
async function send(p: { url: string; title: string }): Promise<void> {
  const { token, on, server } = await chrome.storage.local.get({ token: '', on: false, server: 'http://localhost:3000' }) as { token: string; on: boolean; server: string };
  if (!on || !token) return;
  await fetch(`${server}/v1/capture`, { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(p) }).catch(() => undefined);
}
