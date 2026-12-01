// Kai service worker — shows Web Push reminders and opens the right screen on tap.
const BASE = self.registration.scope.replace(/\/$/, ''); // e.g. https://kai-tracker.pages.dev or .../Personal-Tracker-App
const SHELL = 'kai-shell-v1';
const PRECACHE = []; // filled in at build time (scripts/postexport.mjs)

self.addEventListener('install', (e) => {
  // keep the start page so the app opens with no internet
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => Promise.all([BASE + '/', ...PRECACHE.map((f) => BASE + '/' + f)].map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) =>
  e.waitUntil(
    // Keep the newest two versions: a page that was opened before this update can still load its files
    // until it reloads (the app reloads itself when the new version takes over).
    caches
      .keys()
      .then((keys) => {
        const mine = keys.filter((k) => k.startsWith('kai-shell-'));
        const old = mine.filter((k) => k !== SHELL).slice(0, -1); // caches.keys() is oldest first
        return Promise.all(old.map((k) => caches.delete(k)));
      })
      .then(() => self.clients.claim()),
  ),
);

// Offline app shell: pages = network first (fallback: saved start page); app files = saved copy first.
// Data from Supabase is NOT cached here; the app keeps its own saved copy (lib/offline.ts).
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(BASE + '/', copy));
          return res;
        })
        .catch(() => caches.match(BASE + '/').then((r) => r || caches.match(req))),
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Kai', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Kai', {
      body: data.body || '',
      tag: data.tag,
      icon: BASE + '/icons/icon-192.png',
      badge: BASE + '/icons/icon-192.png',
      data: { url: BASE + (data.url || '/') },
      // alarms (medicines, timed habits) stay on screen and vibrate hard until dismissed
      requireInteraction: !!data.alarm,
      vibrate: data.alarm ? [400, 200, 400, 200, 400] : [200, 100, 200],
      renotify: !!data.alarm,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || BASE + '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(BASE) && 'focus' in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
