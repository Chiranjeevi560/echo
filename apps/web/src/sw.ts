/// <reference lib="webworker" />
const sw = self as unknown as ServiceWorkerGlobalScope;
// The app shell is cached at install, so Echo opens with no network (D03-07). API responses are never cached:
// they are personal and must be fresh.
const SHELL = 'shell-v1', FILES = ['/', '/app.js', '/app.css', '/manifest.webmanifest', '/icon.svg', '/icon-192.png'];
sw.addEventListener('install', (e) => e.waitUntil((async () => { await (await caches.open(SHELL)).addAll(FILES); await sw.skipWaiting(); })()));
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
  // Pages: network first so a new version shows at once; the cached shell when offline.
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(async () => (await caches.match('/', { cacheName: SHELL })) ?? Response.error()));
    return;
  }
  // Shell files: network first, refreshing the cache; the cached copy when offline.
  if (FILES.includes(u.pathname)) e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    try { const r = await fetch(e.request); if (r.ok) await cache.put(u.pathname, r.clone()); return r; } catch { return (await cache.match(u.pathname)) ?? Response.error(); }
  })());
});
