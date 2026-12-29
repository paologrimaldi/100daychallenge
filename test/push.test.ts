import { expect, test } from "vitest";
import { isPushService, payloadFor, publicKeyOf } from "../workers/lab/push.ts";

test("only real push services are contacted", () => {
  for (const ok of ["https://web.push.apple.com/QF3x", "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x"])
    expect(isPushService(ok)).toBe(true);
  for (const no of ["http://web.push.apple.com/x", "https://evil.com/web.push.apple.com", "https://push.apple.com.evil.com/", "https://evilfcm.googleapis.com.co/", "https://web.push.apple.com:8443/x", "https://a@web.push.apple.com/", "", "undefined"])
    expect(isPushService(no)).toBe(false);
});

test("the public key is the 65-byte point browsers ask for", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const raw = Buffer.from(await crypto.subtle.exportKey("raw", pair.publicKey)).toString("base64url");
  expect(publicKeyOf(await crypto.subtle.exportKey("jwk", pair.privateKey))).toBe(raw);
});

test("iPhone's declarative format has its marker, a title and an address", () => {
  const { web_push, notification } = payloadFor({ title: "t", body: "b", navigate: "https://x/", lang: "es" });
  expect(web_push).toBe(8030);
  expect(notification).toMatchObject({ title: "t", navigate: "https://x/", lang: "es" });
});
