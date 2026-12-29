import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as data from "../workers/data.ts";
import { take } from "../workers/limits.ts";
import { noticeFor } from "../workers/reminders.ts";

/** Just enough of D1 on top of Node's own SQLite. */
function d1(): D1Database {
  const db = new DatabaseSync(":memory:");
  const folder = new URL("../migrations/", import.meta.url);
  db.exec("PRAGMA foreign_keys = ON;" + readdirSync(folder).sort().map((f) => readFileSync(new URL(f, folder), "utf8")).join("\n"));
  const prepare = (sql: string, args: any[] = []): any => ({
    bind: (...next: any[]) => prepare(sql, next),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
    now: () => (/^\s*SELECT/i.test(sql) ? { results: db.prepare(sql).all(...args) } : (db.prepare(sql).run(...args), { results: [] })),
  });
  return { prepare, batch: async (list: any[]) => list.map((s) => s.now()) } as unknown as D1Database;
}

const gt = (text: string) => Date.parse(`${text.replace(" ", "T")}:00-06:00`);
let db: D1Database;
async function join(id: string, zone = "America/Guatemala") {
  await db.prepare('INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, 0, 0)').bind(id, id, `${id}@example.com`).run();
  await data.savePerson(db, id, id, "en", zone);
  return data.startJourney(db, id, "Run", gt("2027-01-04 08:00"));
}
const log = async (id: string, date: string, when: string, more: object = {}) =>
  data.logDay(db, (await data.roadOf(db, id, gt(when)))!, { date, line: "x", photo: null, madeAt: gt(when), ...more }, gt(when));

beforeEach(async () => { db = d1(); await join("ana"); });

describe("logging", () => {
  it("keeps one day per date, however often it arrives", async () => {
    await log("ana", "2027-01-04", "2027-01-04 20:00");
    const again = await log("ana", "2027-01-04", "2027-01-04 20:01", { line: "better words" });
    expect(again).toMatchObject({ ok: true, number: 1 });
    const road = (await data.roadOf(db, "ana", gt("2027-01-04 21:00")))!;
    expect(road.days).toMatchObject([{ line: "better words", late: 0 }]);
  });

  it("keeps the old photo when only the words change, and reports a replaced one", async () => {
    await log("ana", "2027-01-04", "2027-01-04 20:00", { photo: "one" });
    expect(await log("ana", "2027-01-04", "2027-01-04 20:01")).toMatchObject({ oldPhoto: null });
    expect(await log("ana", "2027-01-04", "2027-01-04 20:02", { photo: "two" })).toMatchObject({ oldPhoto: "one" });
  });

  it("marks a late day, and refuses one whose time has passed", async () => {
    await log("ana", "2027-01-04", "2027-01-05 23:00");
    expect((await data.roadOf(db, "ana", gt("2027-01-05 23:01")))!.days[0].late).toBe(1);
    expect(await log("ana", "2027-01-05", "2027-01-07 03:00")).toEqual({ ok: false, why: "too-late" });
  });

  it("takes a day made offline two days ago", async () => {
    const now = gt("2027-01-06 20:00");
    const road = (await data.roadOf(db, "ana", now))!;
    expect(await data.logDay(db, road, { date: "2027-01-04", line: "x", photo: null, madeAt: gt("2027-01-04 19:00") }, now)).toMatchObject({ ok: true });
  });

  it("only says “I didn’t do it” about a day that is empty and still open", async () => {
    await log("ana", "2027-01-04", "2027-01-04 20:00");
    const now = gt("2027-01-05 20:00");
    const road = (await data.roadOf(db, "ana", now))!;
    expect(await data.missDay(db, road, "2027-01-04", now)).toBe(false);
    expect(await data.missDay(db, road, "2027-01-02", now)).toBe(false);
    expect(await data.missDay(db, road, "2027-01-05", now)).toBe(true);
    expect((await data.roadOf(db, "ana", now))!.standing.current).toBeNull();
  });

  it("starting twice makes one journey", async () => {
    const one = (await data.roadOf(db, "ana"))!.journey.id;
    expect((await data.startJourney(db, "ana", "Swim", gt("2027-01-05 08:00"))).journey.id).toBe(one);
  });
});

it("travelling keeps the old place for two days", async () => {
  const now = gt("2027-01-05 20:00");
  const person = (await data.personOf(db, "ana"))!;
  const moved = await data.arriveIn(db, person, "Europe/Madrid", now);
  expect(data.zonesOf(moved, now)).toEqual(["Europe/Madrid", "America/Guatemala"]);
  expect(data.zonesOf(moved, now + 49 * 3_600_000)).toEqual(["Europe/Madrid"]);
  // A stop on the way does not lose the place that gives the most time.
  const on = await data.arriveIn(db, moved, "Asia/Tokyo", now + 3_600_000);
  expect(data.zonesOf(on, now + 3_600_000)).toEqual(["Asia/Tokyo", "America/Guatemala"]);
});

it("leaving removes everything and nothing of anyone else", async () => {
  const luis = await join("luis");
  const ana = (await data.roadOf(db, "ana"))!;
  await log("ana", "2027-01-04", "2027-01-04 20:00");
  await data.setFollow(db, "ana", luis.journey, true);
  await data.addCheer(db, { journeyId: ana.journey.id, date: "2027-01-04", personId: "luis", name: "luis", words: "hi" });
  await data.removePerson(db, "ana");
  for (const table of ["day", "cheer", "follow"]) expect((await db.prepare(`SELECT * FROM ${table}`).all()).results).toEqual([]);
  expect(await data.roadOf(db, "luis")).not.toBeNull();
});

it("limits start again after their time", async () => {
  vi.useFakeTimers();
  const uses = async () => take(db, "code:x", 2, 60);
  expect([await uses(), await uses(), await uses()]).toEqual([true, true, false]);
  vi.advanceTimersByTime(61_000);
  expect(await uses()).toBe(true);
  vi.useRealTimers();
});

describe("reminders", () => {
  it("finds the next time on the local clock, also when summer time starts", () => {
    expect(data.nextAt(["19:00", "21:00"], "America/Guatemala", gt("2027-01-04 19:00"))).toBe(gt("2027-01-04 21:00"));
    expect(data.nextAt(["19:00"], "America/Guatemala", gt("2027-01-04 23:30"))).toBe(gt("2027-01-05 19:00"));
    expect(new Date(data.nextAt(["19:00"], "Europe/Madrid", Date.parse("2027-03-27T20:00:00Z"))).toISOString()).toBe("2027-03-28T17:00:00.000Z");
  });

  it("speaks only when there is something to do", async () => {
    const at = async (when: string, last = false) => noticeFor((await data.roadOf(db, "ana", gt(when)))!, last, "https://x.com");
    expect((await at("2027-01-04 19:00"))?.title).toBe("Day 1 is waiting");
    await log("ana", "2027-01-04", "2027-01-04 20:00");
    expect(await at("2027-01-04 21:00")).toBeNull();
    expect(await at("2027-01-05 21:00", true)).toBeNull();
    expect((await at("2027-01-05 19:00"))?.body).toBe("Light it. 9 days to the next gate.");
    expect(await at("2027-01-06 21:00", true)).toMatchObject({ title: "Your flame is going out", navigate: "https://x.com/log?day=2027-01-05" });
  });
});
