import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "../app/days/rules.ts";
import * as data from "../workers/data.ts";
import * as gates from "../workers/gates.ts";
import { handleGates, pages } from "../workers/gates-api.ts";
import { dutiesAt, noticeFor, sendDueReminders } from "../workers/reminders.ts";
import { hear, keepVoice, pieceOf, playVoice, soundOf } from "../workers/voice.ts";
import { d1 } from "./d1.ts";

// Printing needs Cloudflare; nothing here gets that far.
vi.mock("../workers/book/start.ts", () => ({ startPrinting: async () => {} }));

const gt = (text: string) => Date.parse(`${text.replace(" ", "T")}:00-06:00`);
const START = "2027-01-04";
let db: D1Database;

async function join(id: string, litBy: string | null = null, zone = "America/Guatemala") {
  await db.prepare('INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, 0, 0)').bind(id, id, `${id}@example.com`).run();
  await data.savePerson(db, id, id, "en", zone);
  return data.startJourney(db, id, "Run", gt(`${START} 08:00`), litBy);
}
async function walk(id: string, count: number, from = START) {
  const { journey } = (await data.roadOf(db, id))!;
  for (let i = 0; i < count; i++) await db.prepare("INSERT INTO day (journey_id, date, line, made_at, arrived_at) VALUES (?, ?, 'x', 0, 0)").bind(journey.id, addDays(from, i)).run();
}
const road = async (id: string, when: string) => (await data.roadOf(db, id, gt(when)))!;
const count = async (table: string) => (await db.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

beforeEach(async () => { db = d1(); await join("ana"); });

describe("the oath", () => {
  it("keeps the letter sealed until day 50 and unchangeable after", async () => {
    expect(await gates.sealLetter(db, await road("ana", `${START} 09:00`), "Dear me")).toBe(true);
    await walk("ana", 50);
    const day49 = await road("ana", `${START} 09:00`);
    day49.standing.attempts[0].days.pop();
    expect(gates.oathOf(day49)).toMatchObject({ sealed: true, letter: null });
    const day50 = await road("ana", `${addDays(START, 49)} 09:00`);
    expect(gates.oathOf(day50)).toMatchObject({ sealed: false, letter: "Dear me" });
    expect(await gates.sealLetter(db, day50, "Other")).toBe(false);
  });

  it("takes three witnesses, who sign with their own link", async () => {
    const { journey } = await road("ana", `${START} 09:00`);
    const [one] = [await gates.addWitness(db, journey.id, "Luis"), await gates.addWitness(db, journey.id, "Eva"), await gates.addWitness(db, journey.id, "Leo")];
    expect(await gates.addWitness(db, journey.id, "Fourth")).toBeNull();
    expect(await gates.sign(db, "made-up", "X", "x")).toBeNull();
    expect(await gates.sign(db, one!.token, "Luis P.", "I saw it")).toBe(journey.id);
    expect((await gates.witnessesOf(db, journey.id))[0]).toMatchObject({ name: "Luis P.", words: "I saw it" });
  });
});

describe("journals", () => {
  it("opens a gate only on a lit tenth day, and tells attempts apart", async () => {
    await walk("ana", 10);
    await walk("ana", 20, "2027-02-01");
    const { standing } = await road("ana", "2027-02-20 12:00");
    expect(gates.gatesOf(standing.attempts).map((g) => [g.attempt, g.stage, g.date])).toEqual([[1, 1, "2027-01-13"], [2, 1, "2027-02-10"], [2, 2, "2027-02-20"]]);
    expect(gates.gateAt(standing, 1)?.first).toBe("2027-02-01");
    expect(gates.gateAt(standing, 1, START)?.attempt).toBe(1);
    expect(gates.gateAt(standing, 3)).toBeNull();
  });

  it("never lets a late transcript replace what was typed", async () => {
    await walk("ana", 10);
    const { journey, standing } = await road("ana", "2027-01-13 12:00");
    const gate = gates.gateAt(standing, 1)!;
    expect(await gates.setVoice(db, journey.id, gate, "one", 40)).toBeNull();
    await gates.saveJournal(db, journey.id, gate, { words: "typed", mood: "hard", shared: false });
    await gates.setHeard(db, journey.id, gate, "heard");
    expect(await gates.setVoice(db, journey.id, gate, "two", 41)).toBe("one");
    expect(await gates.journalAt(db, journey.id, gate)).toMatchObject({ words: "typed", mood: "hard", voice: "two", shared: 0 });
  });

  it("shows visitors only the weather of shared journals", async () => {
    await walk("ana", 20);
    const r = await road("ana", "2027-01-23 12:00");
    await gates.saveJournal(db, r.journey.id, { first: START, stage: 1 }, { words: "", mood: "hard", shared: false });
    await gates.saveJournal(db, r.journey.id, { first: START, stage: 2 }, { words: "", mood: "strong", shared: true });
    expect((await gates.moodsOf(db, r, true)).slice(0, 3)).toEqual(["hard", "strong", null]);
    expect((await gates.moodsOf(db, r, false)).slice(0, 3)).toEqual([null, "strong", null]);
  });

  it("keeps paragraphs and drops the rest of the spacing", () => expect(pages("  a  b \r\n\r\n\r\n\n c\t", 99)).toBe("a b\n\nc"));
});

describe("circles", () => {
  const circle = async () => (await gates.circleBy(db, (await gates.makeCircle(db, "ana", "Fire", gt(`${START} 08:00`)))!))!;

  it("has room for twelve", async () => {
    const c = await circle();
    for (let i = 0; i < 12; i++) { await join(`p${i}`); expect(await gates.joinCircle(db, c, `p${i}`)).toBe(i < 11 ? "in" : "full"); }
    expect(await gates.joinCircle(db, c, "p1")).toBe("in");
  });

  it("counts days since joining, and never loses them", async () => {
    await join("luis");
    const c = await circle();
    await walk("ana", 5);
    await walk("luis", 6);
    await gates.joinCircle(db, c, "luis", gt(`${addDays(START, 3)} 12:00`)); // days 4, 5 and 6 count
    expect(await gates.totalOf(db, c)).toBe(8);
    await gates.leaveCircle(db, c, "ana");
    const after = (await gates.circleBy(db, c.slug))!;
    expect(after.made_by).toBe("luis");
    expect(await gates.totalOf(db, after)).toBe(8);
    await gates.leaveAllCircles(db, "luis");
    expect(await count("circle")).toBe(0);
  });

  it("shows outsiders no roads, and hides a road from someone its owner blocked", async () => {
    await join("luis");
    const c = await circle();
    await gates.joinCircle(db, c, "luis", gt(`${START} 09:00`));
    expect((await gates.seeCircle(db, c, null)).people).toMatchObject([{ id: null, road: null }, { road: null }]);
    await gates.block(db, (await data.roadOf(db, "ana"))!.journey, "luis");
    expect((await gates.seeCircle(db, c, "luis")).people[0].road).toBeNull();
    expect((await gates.seeCircle(db, c, "ana")).people[1].road).not.toBeNull();
  });
});

describe("calls", () => {
  it("come once a day, from friends only, while a day is open", async () => {
    for (const id of ["luis", "eva"]) await join(id);
    await walk("ana", 3);
    const fine = await road("ana", `${addDays(START, 3)} 12:00`);
    const late = await road("ana", `${addDays(START, 4)} 12:00`);
    await data.setFollow(db, "luis", late.journey, true);
    expect(await gates.addCall(db, fine, "luis")).toBe("no");
    expect(await gates.addCall(db, late, "eva")).toBe("no");
    expect(await gates.addCall(db, late, "luis")).toBe("called");
    expect(await gates.addCall(db, late, "luis")).toBe("already");
    expect(await gates.callersOf(db, late.journey.id, late.standing.open[0])).toEqual(["luis"]);
    await gates.block(db, late.journey, "luis");
    expect(await gates.addCall(db, late, "luis")).toBe("no");
    expect(await count("call")).toBe(0);
    expect(await data.follows(db, "luis", late.journey.id)).toBe(false);
  });
});

it("a block outlives the journey it was made on, and can be lifted", async () => {
  const old = (await data.roadOf(db, "ana"))!.journey;
  await join("luis");
  await gates.block(db, old, "luis");
  await db.prepare("INSERT INTO journey (id, person_id, habit, slug, made_at) VALUES ('new', 'ana', 'Read', 'new', 9999999999999)").run();
  expect(await gates.isBlocked(db, "ana", "luis")).toBe(true);
  await gates.unblock(db, "ana", "luis");
  expect(await gates.isBlocked(db, "ana", "luis")).toBe(false);
});

it("the relay names those you lit and counts those they lit", async () => {
  const ana = (await data.roadOf(db, "ana"))!.journey.id;
  const luis = (await join("luis", ana)).journey.id;
  const eva = (await join("eva", luis)).journey.id;
  await join("leo", eva);
  await join("sol", ana);
  expect(await gates.relayOf(db, "ana")).toEqual({ by: null, lit: [{ name: "luis", more: 2 }, { name: "sol", more: 0 }], count: 4 });
  expect(await gates.relayOf(db, "eva")).toMatchObject({ by: "luis", count: 1 });
});

describe("voices", () => {
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6]);
  const store = () => {
    const files = new Map<string, any>();
    return {
      files,
      put: async (k: string, v: ArrayBuffer, o: any) => void files.set(k, { v, ...o }),
      head: async (k: string) => files.has(k) ? { size: files.get(k).v.byteLength, httpEtag: '"e"', httpMetadata: files.get(k).httpMetadata } : null,
      get: async (k: string, o: any) => ({ body: new Response(files.get(k).v.slice(o.range.offset, o.range.offset + o.range.length)).body }),
      delete: async (keys: string[]) => keys.forEach((k) => files.delete(k)),
    };
  };

  it("knows a sound by its first bytes, not its name", async () => {
    expect(soundOf(webm)).toBe("audio/webm");
    expect(soundOf(new TextEncoder().encode("\0\0\0 ftypM4A "))).toBe("audio/mp4");
    expect(await keepVoice({ MEDIA: store() } as any, new Blob(["<html>"], { type: "audio/webm" }), "cheer")).toBeNull();
  });

  it("plays in pieces, as iPhones ask", async () => {
    expect(pieceOf("bytes=0-1", 10)).toEqual({ offset: 0, length: 2 });
    expect(pieceOf("bytes=4-", 10)).toEqual({ offset: 4, length: 6 });
    expect(pieceOf("bytes=-3", 10)).toEqual({ offset: 7, length: 3 });
    expect(pieceOf("bytes=10-", 10)).toBe("bad");
    const env = { MEDIA: store() } as any;
    const { id } = (await keepVoice(env, new Blob([webm]), "cheer"))!;
    const answer = await playVoice(new Request("https://x.com/", { headers: { range: "bytes=0-1" } }), env, id);
    expect([answer.status, answer.headers.get("content-range"), answer.headers.get("content-type")]).toEqual([206, "bytes 0-1/10", "audio/webm"]);
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(webm.slice(0, 2));
  });

  it("a failure to write it down is an answer, not an error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await hear({ AI: { run: async () => { throw new Error("busy"); } } } as any, webm.buffer)).toBeNull();
    expect(await hear({ AI: { run: async () => ({ text: " Hola " }) } } as any, webm.buffer)).toBe("Hola");
  });

  it("a deleted account takes every recording along, also the notes it left elsewhere", async () => {
    await join("luis");
    await walk("ana", 10);
    const ana = (await data.roadOf(db, "ana"))!.journey.id;
    const luis = (await data.roadOf(db, "luis"))!.journey.id;
    await gates.setVoice(db, ana, { first: START, stage: 1 }, "journal", 9);
    const cheer = (journeyId: string, personId: string | null, voice: string) => data.addCheer(db, { journeyId, date: START, personId, name: "x", words: "", voice });
    await cheer(ana, "luis", "to-ana");
    await cheer(luis, "ana", "by-ana");
    await cheer(luis, null, "other");
    expect((await gates.voicesOf(db, "ana")).sort()).toEqual(["by-ana", "journal", "to-ana"]);
  });
});

describe("the evening", () => {
  const env = () => { const sent: any[] = []; return { sent, DB: db, EMAIL: { send: async (m: any) => void sent.push(m) }, VAPID_PRIVATE_JWK: "{}" } as any; };

  it("plans everyone, with or without a reminder", async () => {
    await db.prepare("UPDATE person SET remind_next = NULL").run();
    await sendDueReminders(env(), gt("2027-01-10 12:00"), "https://x.com");
    expect((await data.personOf(db, "ana"))!.remind_next).toBe(gt("2027-01-10 18:00"));
  });

  it("knows what each moment is for", () => {
    const at = (time: string, remind_at: string | null) => dutiesAt(gt(`2027-01-10 ${time}`), { zone: "America/Guatemala", remind_at });
    expect(at("18:00", "07:00")).toEqual({ own: false, evening: true, last: false });
    expect(at("18:00", "18:00")).toEqual({ own: true, evening: true, last: false });
    expect(at("21:00", null)).toEqual({ own: false, evening: false, last: true });
    expect(at("07:00", "07:00").own).toBe(true);
  });

  it("emails on a late day, once, and only those who agreed", async () => {
    await walk("ana", 3);
    const night = gt(`${addDays(START, 4)} 21:00`);
    const run = async (agreed: number) => {
      const e = env();
      await db.prepare("UPDATE person SET mail_warning = ?, remind_next = ?").bind(agreed, night).run();
      await sendDueReminders(e, night + 60_000, "https://x.com");
      await sendDueReminders(e, night + 120_000, "https://x.com");
      return e.sent;
    };
    expect(await run(0)).toEqual([]);
    const [mail, ...more] = await run(1);
    expect(more).toEqual([]);
    expect(mail).toMatchObject({ to: "ana@example.com", subject: "Your flame is going out: day 4 is still empty" });
    expect(mail.text).toContain("https://x.com/log");
  });

  it("speaks of the gate on the last two days of a stage", async () => {
    await walk("ana", 8);
    const say = async (when: string) => noticeFor(await road("ana", when), false, "https://x.com")?.title;
    expect(await say(`${addDays(START, 8)} 19:00`)).toBe("Gate 1 is in sight");
    await walk("ana", 1, addDays(START, 8));
    expect(await say(`${addDays(START, 9)} 19:00`)).toBe("Gate 1 opens today");
  });
});

it("a reported cheer leaves the road but keeps a copy, with its recording", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await walk("ana", 1);
  const mine = (await data.roadOf(db, "ana"))!;
  const erased: string[] = [];
  const cheer = await data.addCheer(db, { journeyId: mine.journey.id, date: START, personId: null, name: "Troll", words: "bad", voice: "v1" });
  const env = { DB: db, MEDIA: { delete: async (k: string[]) => void erased.push(...k) } } as any;
  expect((await handleGates(env, "/api/cheer/report", { id: cheer.id }, mine, ""))?.status).toBe(200);
  expect(await count("cheer")).toBe(0);
  expect(erased).toEqual([]);
  expect(await db.prepare("SELECT about, words FROM report").first()).toMatchObject({ words: "Troll: bad", about: expect.stringContaining("voice v1") });
});
