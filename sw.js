// Shows notifications while the app is closed. It keeps no copies of the app, so updates arrive as usual.
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil(Promise.all([
    registration.showNotification(m.title || 'Debt-B-Gone', { body: m.body || 'Something is waiting for you.', tag: m.tag, icon: 'icon-180.png' }),
    navigator.setAppBadge?.()?.catch?.(() => {})
  ]));
});
addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async all => {
    if (all[0]) { all[0].postMessage('confirm'); return all[0].focus(); }
    return clients.openWindow('./#confirm');
  }));
});
