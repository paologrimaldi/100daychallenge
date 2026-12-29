import type { Paper } from "../../app/book/contents.ts";
import type { Lang } from "../../app/i18n/index.ts";
import { randomId, roadAt, type Journey, type Road } from "../data.ts";
import { take } from "../limits.ts";
import { attemptOf, contentsOf, markOf } from "./contents.ts";
import { startPrinting } from "./start.ts";

export type BookRow = {
  id: string; journey_id: string; first: string; version: number; state: "waiting" | "making" | "ready" | "failed";
  file: string | null; pages: number | null; bytes: number | null; made_at: number; paper: Paper; lang: Lang; mark: string;
};

/** Longer than any printing takes, so a job that died never blocks the next one. */
const PATIENCE = 40 * 60_000;
export const underWay = (book: Pick<BookRow, "state" | "made_at">, now = Date.now()) =>
  (book.state === "waiting" || book.state === "making") && now - book.made_at < PATIENCE;

export const booksOf = async (db: D1Database, journeyId: string) =>
  (await db.prepare("SELECT * FROM book WHERE journey_id = ? ORDER BY made_at DESC, version DESC").bind(journeyId).all<BookRow>()).results;

export const bookFilesOf = async (db: D1Database, personId: string) =>
  (await db.prepare("SELECT book.id FROM book JOIN journey ON journey.id = book.journey_id WHERE journey.person_id = ?").bind(personId).all<{ id: string }>())
    .results.map((b) => fileOf(b.id));

export const fileOf = (id: string) => `books/${id}.pdf`;

export type Ordered = { ok: true; id: string } | { ok: false; why: "not-yet" | "slow-down" | "failed" };

/** Starts a new version, unless this exact book exists or one is being printed right now. */
export async function orderBook(env: Env, road: Road, paper: Paper, lang: Lang, origin: string, now = Date.now()): Promise<Ordered> {
  const attempt = attemptOf(road);
  if (!attempt || !road.standing.complete) return { ok: false, why: "not-yet" };
  const mark = await markOf(await contentsOf(env.DB, road), paper, lang);
  const known = (await booksOf(env.DB, road.journey.id)).find((b) => underWay(b, now) || (b.state === "ready" && b.mark === mark));
  if (known) return { ok: true, id: known.id };
  if (!(await take(env.DB, `book:${road.person.id}`, 8, 86_400))) return { ok: false, why: "slow-down" };
  // A printing that failed leaves no gap in the version numbers.
  await env.DB.prepare("DELETE FROM book WHERE journey_id = ? AND state = 'failed'").bind(road.journey.id).run();
  const id = randomId();
  // One statement, so two taps at the same moment cannot start two printings.
  const made = await env.DB
    .prepare(
      `INSERT INTO book (id, journey_id, first, version, state, made_at, paper, lang, mark)
       SELECT ?1, ?2, ?3, COALESCE(MAX(version), 0) + 1, 'waiting', ?4, ?5, ?6, ?7 FROM book WHERE journey_id = ?2 AND first = ?3
       HAVING COALESCE(SUM(state IN ('waiting', 'making') AND made_at > ?8), 0) = 0`,
    )
    .bind(id, road.journey.id, attempt.first, now, paper, lang, mark, now - PATIENCE)
    .run();
  if (!made.meta.changes) {
    const other = (await booksOf(env.DB, road.journey.id)).find((b) => underWay(b, now));
    return other ? { ok: true, id: other.id } : { ok: false, why: "failed" };
  }
  try {
    await startPrinting(id, origin);
  } catch (error) {
    console.error("book", error);
    await env.DB.prepare("UPDATE book SET state = 'failed' WHERE id = ?").bind(id).run();
    return { ok: false, why: "failed" };
  }
  return { ok: true, id };
}

/** After a late signature: prints the book again, but only for someone who already has one. */
export async function renewBook(env: Env, journeyId: string, origin = "https://100daychallenge.app"): Promise<void> {
  const last = (await booksOf(env.DB, journeyId)).find((b) => b.state === "ready");
  const journey = last && (await env.DB.prepare("SELECT * FROM journey WHERE id = ?").bind(journeyId).first<Journey>());
  const road = journey && (await roadAt(env.DB, journey.slug));
  if (last && road) await orderBook(env, road, last.paper, last.lang, origin);
}
