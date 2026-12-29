/**
 * The test pages can start browsers and send notifications, so they are not
 * open to the public. Opening any of them once with ?key=… stores the key.
 * With no key configured, everything under /lab is closed.
 */
const COOKIE = "lab_key";

export function readCookie(request: Request, name: string): string | undefined {
  const all = request.headers.get("cookie") ?? "";
  for (const part of all.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
}

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function labGate(request: Request, url: URL, key: string | undefined): Response | null {
  // The manifest only repeats the key it is given, and phones fetch it without cookies.
  if (url.pathname === "/lab/app.webmanifest") return null;
  if (!key) return new Response("Not found", { status: 404 });

  const offered = url.searchParams.get("key");
  if (offered && same(offered, key) && request.method === "GET") {
    const clean = new URL(url);
    clean.searchParams.delete("key");
    const secure = url.protocol === "https:" ? "; Secure" : "";
    return new Response(null, {
      status: 302,
      headers: {
        Location: clean.pathname + clean.search,
        "Set-Cookie": `${COOKIE}=${encodeURIComponent(key)}; Path=/; Max-Age=7776000; HttpOnly; SameSite=Lax${secure}`,
      },
    });
  }

  const held = request.headers.get("x-lab-key") ?? readCookie(request, COOKIE);
  if (held && same(held, key)) return null;
  return new Response("Not found", { status: 404 });
}

export const labKeyOf = (request: Request) => readCookie(request, COOKIE);
