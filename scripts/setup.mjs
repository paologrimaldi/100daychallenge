// Writes .env with a fresh key for the test pages and a fresh signing key for reminders.
import { randomBytes, webcrypto } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

const NEWER = {
  KEEPER_EMAIL: "keeper@example.com",
  AUTH_SECRET: randomBytes(32).toString("base64url"),
  // Cloudflare's published test key: every check passes on a development machine.
  TURNSTILE_SECRET: "1x0000000000000000000000000000000AA",
};

if (existsSync(".env")) {
  const old = readFileSync(".env", "utf8");
  const missing = Object.entries(NEWER).filter(([name]) => !new RegExp(`^${name}=`, "m").test(old));
  for (const [name, value] of missing) appendFileSync(".env", `${name}=${value}\n`);
  console.log(missing.length ? `Added ${missing.map(([name]) => name).join(", ")} to .env.` : ".env already exists, left as it is.");
} else {
  const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const { kty, crv, x, y, d } = await webcrypto.subtle.exportKey("jwk", pair.privateKey);
  const key = randomBytes(12).toString("base64url");
  writeFileSync(".env", `LAB_KEY=${key}\nVAPID_PRIVATE_JWK='${JSON.stringify({ kty, crv, x, y, d })}'\n${Object.entries(NEWER).map(([name, value]) => `${name}=${value}\n`).join("")}`, { mode: 0o600 });
  console.log(`Created .env. Run "npm run dev" and open http://localhost:5173/lab?key=${key}`);
}
