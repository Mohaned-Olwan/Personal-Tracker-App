// Kai service worker — shows Web Push reminders and opens the right screen on tap.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const BASE = self.registration.scope.replace(/\/$/, ''); // e.g. https://kai-tracker.pages.dev or .../Personal-Tracker-App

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
