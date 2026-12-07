self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = tabs.find(tab => new URL(tab.url).pathname === '/');
    if (app) await app.focus();
    else await self.clients.openWindow('/');
  })());
});
