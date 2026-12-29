import { pickPaper } from "../../app/book/contents.ts";
import { sampleBook } from "../../app/book/sample.ts";
import { bookPage } from "../book/page.ts";
import { importDay } from "../book/import.ts";
import { pickLang, words } from "../../app/i18n/index.ts";
import { bookKey } from "./book.ts";
import { isPushService, publicKeyOf } from "./push.ts";

const DELAYS = [10, 60, 600];
const photoKey = (n: number) => `lab/photos/${String(n).padStart(3, "0")}.jpg`;

async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const bad = (message: string, status = 400) => Response.json({ error: message }, { status });

export async function handleLabApi(
  request: Request,
  url: URL,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response | null> {
  const { pathname } = url;
  const is = (method: string, path: string) => request.method === method && pathname === path;

  if (is("GET", "/lab/app.webmanifest")) return manifest(url);
  if (!pathname.startsWith("/api/lab/")) return null;

  if (is("GET", "/api/lab/push/key")) {
    return Response.json({ key: publicKeyOf(JSON.parse(env.VAPID_PRIVATE_JWK)) });
  }

  if (is("POST", "/api/lab/push/schedule")) {
    const body = await request.json<any>().catch(() => null);
    const sub = body?.subscription;
    if (!isPushService(String(sub?.endpoint)) || !sub.keys?.p256dh || !sub.keys?.auth) {
      return bad("not a push subscription");
    }
    if (!DELAYS.includes(body.delay)) return bad("unknown delay");
    const lang = body.lang === "es" ? "es" : "en";
    const id = await digest(sub.endpoint);
    const stub = ctx.exports.TestReminder.getByName(id);
    const state = await stub.schedule(
      {
        subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
        origin: url.origin,
        notice: {
          title: words[lang].reminders.noticeTitle,
          body: words[lang].reminders.noticeBody,
          navigate: `${url.origin}/lab/reminders?opened=1`,
          lang,
        },
      },
      body.delay,
    );
    return Response.json({ id, ...state });
  }

  const reminder = pathname.match(/^\/api\/lab\/push\/([0-9a-f]{64})$/);
  if (reminder && request.method === "GET") {
    return Response.json(await ctx.exports.TestReminder.getByName(reminder[1]).status());
  }

  const photo = pathname.match(/^\/api\/lab\/photo\/(\d{1,3})$/);
  if (photo) {
    const n = Number(photo[1]);
    if (n < 1 || n > 100) return bad("no such photo", 404);
    if (request.method === "PUT") {
      const file = await request.arrayBuffer();
      if (file.byteLength > 5_000_000) return bad("too large", 413);
      await env.MEDIA.put(photoKey(n), file, { httpMetadata: { contentType: "image/jpeg" } });
      return Response.json({ ok: true });
    }
    const found = await env.MEDIA.get(photoKey(n));
    if (!found) return bad("no such photo", 404);
    return new Response(found.body, {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" },
    });
  }

  if (is("GET", "/api/lab/book/print")) {
    const lang = pickLang(url.searchParams.get("lang"));
    return bookPage(sampleBook(lang), {
      lang, paper: pickPaper(url.searchParams.get("paper")), preview: url.searchParams.has("preview"), origin: url.origin,
      photo: (id) => `/api/lab/photo/${id}`,
    });
  }

  if (is("POST", "/api/lab/book")) {
    const body = await request.json<any>().catch(() => ({}));
    // Only the newest test book is worth its storage.
    const old = await env.MEDIA.list({ prefix: "lab/books/" });
    if (old.objects.length) await env.MEDIA.delete(old.objects.map((o) => o.key));
    const run = await ctx.exports.TestBook.create({
      params: { origin: url.origin, paper: body.paper === "a4" ? "a4" : "letter", lang: pickLang(body.lang) },
    });
    return Response.json({ id: run.id });
  }

  const book = pathname.match(/^\/api\/lab\/book\/([\w-]{8,100})(\/file)?$/);
  if (book && request.method === "GET") {
    if (book[2]) {
      const file = await env.MEDIA.get(bookKey(book[1]));
      if (!file) return bad("no such book", 404);
      return new Response(file.body, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Length": String(file.size),
          "Content-Disposition": 'inline; filename="100-day-challenge-test.pdf"',
        },
      });
    }
    try {
      const run = await ctx.exports.TestBook.get(book[1]);
      const { status, output, error } = await run.status();
      return Response.json({ status, output, error });
    } catch {
      return bad("no such book", 404);
    }
  }

  if (is("POST", "/api/lab/import")) return importDay(request, url, env);

  return bad("not found", 404);
}

/**
 * On iPhone the Home Screen app starts without Safari's cookies, so its start
 * address carries the key it was installed with.
 */
function manifest(url: URL): Response {
  const lang = pickLang(url.searchParams.get("lang"));
  const start = new URLSearchParams({ lang });
  const key = url.searchParams.get("key");
  if (key) start.set("key", key);
  return Response.json(
    {
      id: "/lab",
      name: words[lang].name,
      short_name: words[lang].shortName,
      lang,
      start_url: `/lab?${start}`,
      scope: "/",
      display: "standalone",
      background_color: "#0b1a26",
      theme_color: "#0b1a26",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
