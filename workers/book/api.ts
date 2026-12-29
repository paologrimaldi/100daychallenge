/** Addresses of the book: its preview, its printed pages, its files, and everything a person kept. */
import { pickPaper } from "../../app/book/contents.ts";
import { isDay } from "../../app/days/rules.ts";
import { langOf, pickLang } from "../../app/i18n/index.ts";
import { no, text } from "../api.ts";
import { personIdOf } from "../auth.ts";
import { roadAt, roadOf, type Road } from "../data.ts";
import { contentsOf } from "./contents.ts";
import { everything } from "./everything.ts";
import { isPrintKey } from "./key.ts";
import { fileOf, orderBook, type BookRow } from "./order.ts";
import { bookPage } from "./page.ts";

const ID = "[\\w-]{22}";

/** The road with this address if it is this person's own, or their newest one. */
export async function ownRoad(db: D1Database, me: string, slug: unknown): Promise<Road | null> {
  if (typeof slug !== "string" || !slug) return roadOf(db, me);
  const road = await roadAt(db, slug);
  return road?.person.id === me ? road : null;
}

export async function handleBook(request: Request, url: URL, env: Env): Promise<Response | null> {
  const path = url.pathname;
  const reads = request.method === "GET";
  if (path === "/api/everything" && reads) {
    const me = await personIdOf(request, env);
    return me ? everything(env, me, url.origin) : no(401, "signed-out");
  }
  if (path !== "/api/line" && !path.startsWith("/api/book/") ) return null;

  const printed = path.match(new RegExp(`^/api/book/print/(${ID})$`));
  if (printed && reads) return printPage(request, env, printed[1], url.origin);

  if (!reads && request.method !== "POST") return no(405, "method");
  if (!reads && request.headers.get("origin") !== url.origin) return no(403, "origin");
  const me = await personIdOf(request, env);
  if (!me) return no(401, "signed-out");

  const file = path.match(new RegExp(`^/api/book/(${ID})\\.pdf$`));
  if (file && reads) return bookFile(request, env, me, file[1]);

  if (path === "/api/book/preview" && reads) {
    const road = await ownRoad(env.DB, me, url.searchParams.get("road"));
    if (!road) return no(404, "road");
    return bookPage(await contentsOf(env.DB, road), { lang: langOf(request), paper: pickPaper(url.searchParams.get("paper")), preview: true, origin: url.origin });
  }
  if (reads) return no(404, "address");

  const body = await request.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
  const road = await ownRoad(env.DB, me, body.road);
  if (!road) return no(404, "road");
  if (path === "/api/book/order") {
    const ordered = await orderBook(env, road, pickPaper(body.paper), pickLang(String(body.lang)), url.origin);
    return ordered.ok ? Response.json({ id: ordered.id }) : no(ordered.why === "slow-down" ? 429 : ordered.why === "failed" ? 500 : 409, ordered.why);
  }
  if (path === "/api/line") {
    const line = text(body.line, 280);
    const day = isDay(body.day) && road.days.find((d) => d.date === body.day);
    if (!day) return no(404, "day");
    if (!line && !day.photo) return no(400, "empty");
    await env.DB.prepare("UPDATE day SET line = ? WHERE journey_id = ? AND date = ?").bind(line, road.journey.id, day.date).run();
    return Response.json({ line });
  }
  return no(404, "address");
}

async function printPage(request: Request, env: Env, id: string, origin: string): Promise<Response> {
  if (!(await isPrintKey(env.AUTH_SECRET, id, request.headers.get("x-book-key")))) return no(404, "address");
  const book = await env.DB.prepare("SELECT book.*, journey.slug FROM book JOIN journey ON journey.id = book.journey_id WHERE book.id = ?").bind(id).first<BookRow & { slug: string }>();
  const road = book && (await roadAt(env.DB, book.slug));
  if (!road) return no(404, "road");
  return bookPage(await contentsOf(env.DB, road), { lang: book.lang, paper: book.paper, preview: false, origin });
}

async function bookFile(request: Request, env: Env, me: string, id: string): Promise<Response> {
  const book = await env.DB
    .prepare("SELECT book.version, book.lang FROM book JOIN journey ON journey.id = book.journey_id WHERE book.id = ? AND journey.person_id = ? AND book.state = 'ready'")
    .bind(id, me)
    .first<Pick<BookRow, "version" | "lang">>();
  if (!book) return no(404, "book");
  const size = (await env.MEDIA.head(fileOf(id)))?.size;
  const asked = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
  const from = asked ? Number(asked[1]) : 0;
  const to = Math.min(asked?.[2] ? Number(asked[2]) : Infinity, (size ?? 0) - 1);
  const partial = !!asked && from <= to;
  const object = size === undefined ? null : await env.MEDIA.get(fileOf(id), partial ? { range: { offset: from, length: to - from + 1 } } : undefined);
  if (!object) return no(404, "book");
  return new Response(object.body, {
    status: partial ? 206 : 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(partial ? to - from + 1 : size),
      ...(partial && { "Content-Range": `bytes ${from}-${to}/${size}` }),
      "Accept-Ranges": "bytes",
      // Saved rather than shown: an installed iPhone app has no way back from a PDF.
      "Content-Disposition": `attachment; filename="100-${book.lang === "es" ? "dias" : "days"}-${book.version}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
