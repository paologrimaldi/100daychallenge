// Writes .env with a fresh key for the test pages and a fresh signing key for reminders.
import { randomBytes, webcrypto } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

if (existsSync(".env")) {
  console.log(".env already exists, left as it is.");
} else {
  const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const { kty, crv, x, y, d } = await webcrypto.subtle.exportKey("jwk", pair.privateKey);
  const key = randomBytes(12).toString("base64url");
  writeFileSync(".env", `LAB_KEY=${key}\nVAPID_PRIVATE_JWK='${JSON.stringify({ kty, crv, x, y, d })}'\n`, { mode: 0o600 });
  console.log(`Created .env. Run "npm run dev" and open http://localhost:5173/lab?key=${key}`);
}
