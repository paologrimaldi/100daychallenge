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

// The road and the log page open without a connection: the last copy of each is
// kept, and days logged meanwhile wait on the phone. See app/days/outbox.ts.
const KEPT_PAGES = ["/", "/log"];
const KEPT_FILES = /^\/(assets|fonts|icons|road)\//;

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && KEPT_PAGES.includes(url.pathname)) event.respondWith(page(request, url));
  else if (KEPT_FILES.test(url.pathname)) event.respondWith(file(request, url));
});

async function page(request, url) {
  const pages = await caches.open("pages");
  const kept = async () => (await pages.match(url.pathname, { ignoreVary: true })) ?? Response.error();
  try {
    const answer = await fetch(request);
    if (answer.ok && !answer.redirected) await pages.put(url.pathname, answer.clone());
    // Signed out, or no road yet: the old copy no longer belongs here.
    else if (answer.type === "opaqueredirect") await pages.delete(url.pathname);
    return answer;
  } catch {
    return kept();
  }
}

async function file(request, url) {
  const files = await caches.open("files");
  const kept = await files.match(request, { ignoreVary: true });
  // Built files carry a fingerprint in their name; the others are refreshed in the background.
  if (kept && url.pathname.startsWith("/assets/")) return kept;
  const fresh = fetch(request).then((answer) => {
    if (answer.ok) files.put(request, answer.clone());
    return answer;
  });
  if (!kept) return fresh;
  fresh.catch(() => {});
  return kept;
}
