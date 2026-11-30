const CACHE = 'prime-admin-shell-v2'; // bumped: v1 could contain cached admin API responses; activate() purges it
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon-192.svg', '/icons/icon-512.svg'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // Never cache or replay authenticated/API traffic (users, devices, audit data, tokens).
  if (url.pathname.startsWith('/.netlify/') || url.pathname.startsWith('/api/') || req.headers.has('authorization')) return;
  event.respondWith(fetch(req).then(response => { if (response.ok && req.destination !== 'document' && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest')) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(req, copy)); } return response; }).catch(async () => (await caches.match(req)) || (req.mode === 'navigate' ? caches.match('/index.html') : Response.error())));
});
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() || 'New PRIME TUBE admin alert' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'PRIME TUBE Admin', { body: data.body || 'You have a new alert.', icon: '/icons/icon-192.svg', badge: '/icons/icon-192.svg', tag: data.tag || 'prime-admin-alert', data: { url: data.url || '/' }, renotify: false }));
});
self.addEventListener('notificationclick', event => { event.notification.close(); const target = new URL(event.notification.data?.url || '/', self.location.origin).href; event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => { const client = list.find(item => item.url.startsWith(self.location.origin)); return client ? client.navigate(target).then(() => client.focus()) : self.clients.openWindow(target); })); });
