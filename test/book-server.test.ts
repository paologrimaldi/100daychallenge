import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "../app/days/rules.ts";
import { takenOn } from "../app/days/taken.ts";
import { kindFor } from "../app/story/special.ts";
import * as data from "../workers/data.ts";
import { d1 } from "./d1.ts";

const started = vi.hoisted(() => [] as string[]);
vi.mock("../workers/book/start.ts", () => ({ startPrinting: async (id: string) => { started.push(id); } }));
vi.mock("../workers/auth.ts", () => ({ personIdOf: async () => "ana" }));
const { contentsOf, markOf } = await import("../workers/book/contents.ts");
const { booksOf, orderBook, renewBook } = await import("../workers/book/order.ts");
const { isPrintKey, printKey } = await import("../workers/book/key.ts");
const { everything } = await import("../workers/book/everything.ts");
const { importDay } = await import("../workers/book/import.ts");
const { handleBook } = await import("../workers/book/api.ts");

const FIRST = "2026-03-01", NOW = Date.parse("2026-12-29T18:00:00Z");
let db: D1Database, env: Env, files: Map<string, { bytes: Uint8Array; type?: string }>;
const run = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args).run();
const road = async (now = NOW) => (await data.roadOf(db, "ana", now))!;
async function lit(from: string, count: number, line = "x") {
  const { id } = (await road()).journey;
  for (let i = 0; i < count; i++) await run("INSERT INTO day (journey_id, date, line, late, made_at, arrived_at) VALUES (?, ?, ?, 0, 0, 0)", id, addDays(from, i), line);
  return id;
}

beforeEach(async () => {
  started.length = 0;
  db = d1();
  files = new Map();
  const MEDIA = {
    get: async (key: string) => { const f = files.get(key); return f ? { arrayBuffer: async () => f.bytes.slice().buffer, httpMetadata: { contentType: f.type } } : null; },
    put: async (key: string, blob: Blob) => { files.set(key, { bytes: new Uint8Array(await blob.arrayBuffer()) }); },
    delete: async (keys: string[]) => { for (const k of keys) files.delete(k); },
  };
  env = { DB: db, MEDIA, AUTH_SECRET: "secret" } as unknown as Env;
  for (const id of ["ana", "luis"]) {
    await run('INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, 0, 0)', id, id, `${id}@example.com`);
    await data.savePerson(db, id, id, "en", "America/Guatemala");
    await data.startJourney(db, id, "Run", NOW);
  }
});

describe("what goes in a book", () => {
  it("tells the finished attempt, and the earlier ones before it", async () => {
    const id = await lit("2026-01-01", 12, "an early day");
    await lit(FIRST, 100);
    await run("INSERT INTO journal (journey_id, first, stage, words, mood, made_at, changed_at) VALUES (?, ?, 1, 'now', 'hard', 0, 0), (?, '2026-01-01', 1, 'then', null, 0, 0)", id, FIRST, id);
    const c = await contentsOf(db, await road());
    expect(c).toMatchObject({ complete: true, first: FIRST, earlierTries: 1, earlierDays: 12, chapters: { 1: { words: "now", mood: "hard" } } });
    expect(c.days).toHaveLength(100);
    expect(c.days[99].number).toBe(100);
    expect(c.earlier).toMatchObject([{ number: 1, days: 12, words: "then" }]);
  });

  it("keeps the letter closed until some attempt has reached day 50", async () => {
    const id = await lit("2026-12-01", 29);
    await run("UPDATE journey SET letter = 'dear me' WHERE id = ?", id);
    expect(await contentsOf(db, await road())).toMatchObject({ letter: null, letterWaits: true });
    await lit("2026-08-01", 50);
    expect(await contentsOf(db, await road())).toMatchObject({ letter: "dear me", letterWaits: false });
  });
});

describe("ordering", () => {
  const order = async () => orderBook(env, await road(), "letter", "en", "https://x.com", NOW);
  const finish = () => run("UPDATE book SET state = 'ready'");

  it("needs all 100 days", async () => {
    await lit("2026-12-01", 29);
    expect(await order()).toEqual({ ok: false, why: "not-yet" });
  });

  it("prints once however often it is asked, and again only when something changed", async () => {
    const id = await lit(FIRST, 100);
    const [one, two] = await Promise.all([order(), order()]);
    expect(one).toEqual(two);
    await finish();
    expect(await order()).toEqual(one);
    expect(started).toHaveLength(1);
    await run("UPDATE day SET line = 'better words' WHERE date = ?", FIRST);
    await order();
    expect((await booksOf(db, id)).map((b) => b.version).sort()).toEqual([1, 2]);
  });

  it("a failed printing can be tried again and leaves no gap in the versions", async () => {
    const id = await lit(FIRST, 100);
    await order();
    await run("UPDATE book SET state = 'failed'");
    await order();
    expect(await booksOf(db, id)).toMatchObject([{ version: 1, state: "waiting" }]);
  });

  it("a late signature renews a finished book, and starts none for someone without one", async () => {
    const id = await lit(FIRST, 100);
    await renewBook(env, id);
    expect(started).toHaveLength(0);
    await order();
    await finish();
    await run("INSERT INTO witness (id, journey_id, name, token, words, signed_at, made_at) VALUES ('w', ?, 'Luis', 't', 'true', 5, 0)", id);
    await renewBook(env, id);
    expect(started).toHaveLength(2);
  });

  it("the mark follows paper and language", async () => {
    await lit(FIRST, 100);
    const c = await contentsOf(db, await road());
    expect(new Set(await Promise.all([markOf(c, "a4", "en"), markOf(c, "letter", "en"), markOf(c, "letter", "es")])).size).toBe(3);
  });
});

it("the printing key opens one book only", async () => {
  const key = await printKey("secret", "one");
  expect(await isPrintKey("secret", "one", key)).toBe(true);
  for (const [secret, id, offered] of [["secret", "two", key], ["other", "one", key], ["secret", "one", null], ["secret", "one", "x"]] as const)
    expect(await isPrintKey(secret, id, offered)).toBe(false);
});

it("nobody can read or change a road that is not theirs through the book", async () => {
  const luis = (await data.roadOf(db, "luis", NOW))!.journey.slug;
  const ask = (path: string, init?: RequestInit) => { const r = new Request(`https://x.com${path}`, init); return handleBook(r, new URL(r.url), env); };
  expect((await ask(`/api/book/preview?road=${luis}`))!.status).toBe(404);
  expect((await ask("/api/line", { method: "POST", headers: { origin: "https://x.com" }, body: JSON.stringify({ road: luis, day: FIRST, line: "x" }) }))!.status).toBe(404);
  expect((await ask("/api/line", { method: "POST", headers: { origin: "https://evil.com" }, body: "{}" }))!.status).toBe(403);
  expect((await ask(`/api/book/print/${"a".repeat(22)}`))!.status).toBe(404);
});

it("everything comes as a ZIP that opens, with readable words", async () => {
  await lit(FIRST, 2, "ñandú & <b>");
  await run("UPDATE day SET photo = 'p1' WHERE date = ?", FIRST);
  files.set("photos/p1/print.jpg", { bytes: new Uint8Array([1, 2, 3]) });
  const folder = mkdtempSync(join(tmpdir(), "zip-"));
  writeFileSync(join(folder, "all.zip"), new Uint8Array(await (await everything(env, "ana", "https://x.com")).arrayBuffer()));
  execFileSync("unzip", ["-q", "all.zip"], { cwd: folder });
  expect([...readFileSync(join(folder, `photos/${FIRST}.jpg`))]).toEqual([1, 2, 3]);
  const saved = JSON.parse(readFileSync(join(folder, "data.json"), "utf8"));
  expect(saved.roads[0].days[0]).toMatchObject({ line: "ñandú & <b>", photo: `photos/${FIRST}.jpg` });
  expect(readFileSync(join(folder, "index.html"), "utf8")).toContain("ñandú &amp; &lt;b&gt;");
});

describe("bringing in earlier days", () => {
  const bring = (day: string, line = "ran") => {
    const body = new FormData();
    body.set("day", day);
    body.set("line", line);
    const r = new Request("https://x.com/api/lab/import", { method: "POST", body, headers: { origin: "https://x.com" } });
    return importDay(r, new URL(r.url), env);
  };
  it("adds a past day, and never replaces one or takes one from the future", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    expect((await bring("2026-12-28")).status).toBe(200);
    expect((await bring("2026-12-28", "other")).status).toBe(409);
    expect((await bring("2026-12-30")).status).toBe(400);
    expect((await bring("2025-12-28")).status).toBe(400);
    expect((await bring("2026-12-27", " ")).status).toBe(400);
    vi.useRealTimers();
    expect((await road()).days).toMatchObject([{ date: "2026-12-28", line: "ran" }]);
  });

  it("reads the day from the photo, and copes with photos that do not say", async () => {
    const plain = sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).jpeg();
    const dated = await plain.clone().withExif({ IFD2: { DateTimeOriginal: "2026:12:24 23:10:00" } }).toBuffer();
    expect(await takenOn(new Blob([new Uint8Array(dated)]))).toBe("2026-12-24");
    expect(await takenOn(new Blob([new Uint8Array(await plain.toBuffer())]))).toBeNull();
    expect(await takenOn(new Blob(["no photo"]))).toBeNull();
  });
});

it("each special day has its own picture", () => {
  expect([kindFor(1, 0), kindFor(1, 9), kindFor(30, 9), kindFor(34, 0), kindFor(100, 0)]).toEqual([null, "restart", "gate", null, "arrival"]);
});
