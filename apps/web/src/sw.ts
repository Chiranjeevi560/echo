/// <reference lib="webworker" />
// Receives shares. POST keeps shared links out of server logs and history.
const sw = self as unknown as ServiceWorkerGlobalScope;
sw.addEventListener('install', () => { void sw.skipWaiting(); });
sw.addEventListener('activate', (e) => e.waitUntil(sw.clients.claim()));
sw.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== sw.location.origin || u.pathname !== '/share' || e.request.method !== 'POST') return;
  e.respondWith((async () => {
    const f = await e.request.formData();
    const text = String(f.get('text') ?? '');
    const url = String(f.get('url') ?? '') || /https:\/\/\S+/.exec(text)?.[0] || '';
    const title = String(f.get('title') ?? '') || text.replace(/https?:\/\/\S+/g, '').trim();
    // Nothing is saved until the person confirms it in the app, so another site cannot post a share for them.
    await (await caches.open('share')).put('/pending-share', new Response(JSON.stringify({ url, title })));
    return Response.redirect('/#log', 303);
  })());
});
