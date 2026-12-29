// Shows reminders on browsers that do not read the declarative format themselves,
// and brings the open app forward when one is tapped.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let notice = {};
  try {
    notice = event.data.json().notification ?? {};
  } catch {
    // A message without readable data still has to show something.
  }
  const { title = "100 Day Challenge", app_badge, navigate = "/", ...options } = notice;
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        ...options,
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-96.png",
        data: { navigate },
      }),
      app_badge && self.navigator.setAppBadge?.(Number(app_badge)).catch(() => {}),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.navigate ?? "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (open) => {
      for (const client of open) {
        const moved = await client.navigate(target).catch(() => null);
        if (moved) return moved.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});
