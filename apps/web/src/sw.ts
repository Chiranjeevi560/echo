/// <reference lib="webworker" />
const sw = self as unknown as ServiceWorkerGlobalScope;
// The app shell and the public pages are cached at install, so Echo opens with no network (D03-07). API responses
// are never cached: they are personal and must be fresh. The cache is named after this build (build.ts defines
// __BUILD__ from a hash of the files), so a new release replaces the old copies instead of keeping the first
// index.html forever (review finding 16).
declare const __BUILD__: string;
const SHELL = `shell-${__BUILD__}`, FILES = ['/', '/app.js', '/guard.js', '/app.css', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];
const PAGES = ['/', '/terms', '/guidelines', '/delete-account'];
const OFFLINE = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · Echo</title>'
  + '<body style="font-family:system-ui;padding:2rem;max-width:32rem;margin:auto"><h1>You are offline</h1><p>This page has not been saved on this device yet. Connect and try again.</p><p><a href="/">Open Echo</a></p></body></html>';
sw.addEventListener('install', (e) => e.waitUntil((async () => { await (await caches.open(SHELL)).addAll([...new Set([...FILES, ...PAGES])]); await sw.skipWaiting(); })()));
sw.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('shell-') && k !== SHELL) await caches.delete(k);
  await sw.clients.claim();
})()));
sw.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== sw.location.origin) return;
  // Receives shares. POST keeps shared links out of server logs and history.
  if (u.pathname === '/share' && e.request.method === 'POST') {
    e.respondWith((async () => {
      const f = await e.request.formData();
      const text = String(f.get('text') ?? '');
      const url = String(f.get('url') ?? '') || /https:\/\/\S+/.exec(text)?.[0] || '';
      const title = String(f.get('title') ?? '') || text.replace(/https?:\/\/\S+/g, '').trim();
      // Nothing is saved until the person confirms it in the app, so another site cannot post a share for them.
      await (await caches.open('share')).put('/pending-share', new Response(JSON.stringify({ url, title })));
      return Response.redirect('/#log', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || u.pathname.startsWith('/v1/')) return;
  // Pages: network first so a new version shows at once, and each good copy is kept for offline use. Offline, a
  // page gets its own saved copy; a page never saved gets an offline page, not the app shell.
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL), key = PAGES.includes(u.pathname) ? u.pathname : null;
      try { const r = await fetch(e.request); if (r.ok && key) await cache.put(key, r.clone()); return r; }
      catch { return (key && await cache.match(key)) || new Response(OFFLINE, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } }); }
    })());
    return;
  }
  // Shell files: network first, refreshing the cache; the cached copy when offline.
  if (FILES.includes(u.pathname)) e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    try { const r = await fetch(e.request); if (r.ok) await cache.put(u.pathname, r.clone()); return r; } catch { return (await cache.match(u.pathname)) ?? Response.error(); }
  })());
});
