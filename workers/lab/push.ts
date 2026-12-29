import { buildPushHTTPRequest } from "@pushforge/builder";

export type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };
export type Notice = { title: string; body: string; navigate: string; lang: string; /** Messages with the same tag replace each other. */ tag?: string };

/** Only real push services, so a made-up subscription cannot aim our server at other sites. */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  ".push.apple.com",
  ".push.services.mozilla.com",
  ".notify.windows.com",
];

export function isPushService(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username) return false;
  return PUSH_HOSTS.some((h) => (h.startsWith(".") ? url.hostname.endsWith(h) : url.hostname === h));
}

/**
 * The "declarative" format: iPhones show it even if our service worker is gone,
 * and older browsers get the same JSON through public/sw.js.
 */
export function payloadFor(notice: Notice) {
  return {
    web_push: 8030,
    notification: {
      title: notice.title,
      body: notice.body,
      lang: notice.lang,
      navigate: notice.navigate,
      tag: notice.tag ?? "daily",
      ...(!notice.tag && { app_badge: "1" }),
    },
  };
}

/** What the browser needs to subscribe: the uncompressed public point, base64url. */
export function publicKeyOf(jwk: JsonWebKey): string {
  const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const point = new Uint8Array(65);
  point[0] = 4;
  point.set(bytes(jwk.x!), 1);
  point.set(bytes(jwk.y!), 33);
  return btoa(String.fromCharCode(...point)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sendPush(
  subscription: Subscription,
  notice: Notice,
  privateJWK: JsonWebKey,
  contact: string,
): Promise<{ status: number; detail: string }> {
  try {
    const { endpoint, headers, body } = await buildPushHTTPRequest({
      privateJWK,
      subscription,
      message: {
        payload: payloadFor(notice),
        adminContact: contact,
        options: { ttl: 6 * 3600, urgency: "high", topic: notice.tag ?? "daily" },
      },
    });
    const response = await fetch(endpoint, { method: "POST", headers, body });
    return { status: response.status, detail: (await response.text()).slice(0, 300) };
  } catch (error) {
    return { status: 0, detail: String(error).slice(0, 300) };
  }
}
