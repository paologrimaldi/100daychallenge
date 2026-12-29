/** Everything the app reads from and writes to the database. */
import { addDays, mayLog, momentOf, numberOf, standing, type Day, type Standing } from "../app/days/rules.ts";
import type { Lang } from "../app/i18n/index.ts";

export type Person = {
  id: string; name: string; lang: Lang; zone: string;
  zone_before: string | null; zone_until: number | null;
  remind_at: string | null; remind_next: number | null; mail_warning: number;
};
export type Journey = {
  id: string; person_id: string; habit: string; slug: string; made_at: number;
  reason: string; moment: string; minimum: string; letter: string; lit_by: string | null;
};
export type DayRow = { date: Day; line: string; photo: string | null; late: number; made_at: number };
/** `known` is 1 when the sender has an account, so they can be blocked. */
export type Cheer = { id: string; date: Day; name: string; words: string; voice: string | null; known: number; made_at: number };
export type Road = { journey: Journey; person: Person; days: DayRow[]; missed: Day[]; standing: Standing };

/** How long the place someone left still counts after they arrive elsewhere. */
const TRAVEL = 48 * 3_600_000;

export function randomId(bytes = 16): string {
  let text = "";
  for (const b of crypto.getRandomValues(new Uint8Array(bytes))) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function zonesOf(person: Pick<Person, "zone" | "zone_before" | "zone_until">, now: number): string[] {
  return person.zone_before && person.zone_until && person.zone_until > now ? [person.zone, person.zone_before] : [person.zone];
}

export const personOf = (db: D1Database, id: string) => db.prepare("SELECT * FROM person WHERE id = ?").bind(id).first<Person>();

export async function savePerson(db: D1Database, id: string, name: string, lang: Lang, zone: string): Promise<void> {
  await db
    .prepare("INSERT INTO person (id, name, lang, zone, remind_next) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id) DO UPDATE SET name = ?2, lang = ?3")
    .bind(id, name, lang, zone, nextAt([EVENING, LAST_CALL], zone, Date.now()))
    .run();
}

export async function arriveIn(db: D1Database, person: Person, zone: string, now: number): Promise<Person> {
  if (zone === person.zone) return person;
  // Of the places still in play, keep the one where it is earliest: it gives more time.
  const [before] = zonesOf(person, now).sort((a, b) => (clockIn(now, a) < clockIn(now, b) ? -1 : 1));
  const moved = { ...person, zone, zone_before: before === zone ? person.zone : before, zone_until: now + TRAVEL };
  moved.remind_next = nextAt(timesOf(person), zone, now);
  await db
    .prepare("UPDATE person SET zone = ?, zone_before = ?, zone_until = ?, remind_next = ? WHERE id = ?")
    .bind(moved.zone, moved.zone_before, moved.zone_until, moved.remind_next, person.id)
    .run();
  return moved;
}
const clockIn = (now: number, zone: string) => new Date(now).toLocaleString("sv-SE", { timeZone: zone });

async function roadFrom(db: D1Database, journey: Journey | null, now: number): Promise<Road | null> {
  if (!journey) return null;
  const [people, days, missed] = await db.batch([
    db.prepare("SELECT * FROM person WHERE id = ?").bind(journey.person_id),
    db.prepare("SELECT date, line, photo, late, made_at FROM day WHERE journey_id = ? ORDER BY date").bind(journey.id),
    db.prepare("SELECT date FROM missed WHERE journey_id = ?").bind(journey.id),
  ]);
  const person = people.results[0] as Person;
  const rows = days.results as DayRow[];
  const gone = (missed.results as { date: Day }[]).map((r) => r.date);
  return { journey, person, days: rows, missed: gone, standing: standing(rows.map((d) => d.date), gone, now, zonesOf(person, now)) };
}

/** A person walks one road at a time: the newest. */
export const roadOf = async (db: D1Database, personId: string, now = Date.now()) =>
  roadFrom(db, await db.prepare("SELECT * FROM journey WHERE person_id = ? ORDER BY made_at DESC LIMIT 1").bind(personId).first<Journey>(), now);

export const roadAt = async (db: D1Database, slug: string, now = Date.now()) =>
  roadFrom(db, await db.prepare("SELECT * FROM journey WHERE slug = ?").bind(slug).first<Journey>(), now);

/** Sent twice, for example over a bad connection, this still makes one journey. */
export async function startJourney(db: D1Database, personId: string, habit: string, now = Date.now(), litBy: string | null = null): Promise<Road> {
  const old = await roadOf(db, personId, now);
  if (old && !old.standing.complete) return old;
  await db.prepare("INSERT INTO journey (id, person_id, habit, slug, made_at, lit_by) VALUES (?, ?, ?, ?, ?, ?)").bind(randomId(), personId, habit, randomId(12), now, litBy).run();
  return (await roadOf(db, personId, now))!;
}

export type LogResult = { ok: true; road: Road; number: number; oldPhoto: string | null } | { ok: false; why: "too-late" | "too-early" | "complete" };

export async function logDay(
  db: D1Database,
  road: Road,
  log: { date: Day; line: string; photo: string | null; madeAt: number },
  now = Date.now(),
): Promise<LogResult> {
  const { journey, person } = road;
  const known = road.days.find((d) => d.date === log.date);
  if (road.standing.complete && !known) return { ok: false, why: "complete" };
  const moment = momentOf(log.madeAt, now);
  const verdict = mayLog(log.date, moment, zonesOf(person, moment));
  if (!verdict.ok) return verdict;
  await db.batch([
    db
      .prepare(
        `INSERT INTO day (journey_id, date, line, photo, late, made_at, arrived_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT (journey_id, date) DO UPDATE SET line = ?3, photo = COALESCE(?4, photo)`,
      )
      .bind(journey.id, log.date, log.line, log.photo, verdict.late ? 1 : 0, moment, now),
    db.prepare("DELETE FROM missed WHERE journey_id = ? AND date = ?").bind(journey.id, log.date),
  ]);
  const after = (await roadFrom(db, journey, now))!;
  return {
    ok: true,
    road: after,
    number: numberOf(log.date, after.standing.attempts)?.number ?? 1,
    oldPhoto: known?.photo && log.photo && known.photo !== log.photo ? known.photo : null,
  };
}

/** “I didn’t do it.” Only for a day that is empty and could still have been logged. */
export async function missDay(db: D1Database, road: Road, date: Day, now = Date.now()): Promise<boolean> {
  if (road.days.some((d) => d.date === date) || !mayLog(date, now, zonesOf(road.person, now)).ok) return false;
  await db.prepare("INSERT OR IGNORE INTO missed (journey_id, date) VALUES (?, ?)").bind(road.journey.id, date).run();
  return true;
}

const CHEER = "id, date, name, words, voice, person_id IS NOT NULL AS known, made_at";
export const cheersOf = async (db: D1Database, journeyId: string, date: Day) =>
  (await db.prepare(`SELECT ${CHEER} FROM cheer WHERE journey_id = ? AND date = ? ORDER BY made_at LIMIT 200`).bind(journeyId, date).all<Cheer>()).results;

export const newCheers = async (db: D1Database, journeyId: string, now = Date.now()) =>
  (await db.prepare(`SELECT ${CHEER} FROM cheer WHERE journey_id = ? AND made_at > ? ORDER BY made_at DESC LIMIT 5`).bind(journeyId, now - 2 * 86_400_000).all<Cheer>()).results;

export async function addCheer(db: D1Database, cheer: { journeyId: string; date: Day; personId: string | null; name: string; words: string; voice?: string | null }): Promise<Cheer> {
  const row = { id: randomId(), date: cheer.date, name: cheer.name, words: cheer.words, voice: cheer.voice ?? null, known: cheer.personId ? 1 : 0, made_at: Date.now() };
  await db
    .prepare("INSERT INTO cheer (id, journey_id, date, person_id, name, words, voice, made_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(row.id, cheer.journeyId, row.date, cheer.personId, row.name, row.words, row.voice, row.made_at)
    .run();
  return row;
}

/** Answers with the recording that belonged to it, if there was one. */
export async function removeCheer(db: D1Database, journeyId: string, id: string): Promise<string | null> {
  return (await db.prepare("DELETE FROM cheer WHERE id = ? AND journey_id = ? RETURNING voice").bind(id, journeyId).first<{ voice: string | null }>())?.voice ?? null;
}

export async function setFollow(db: D1Database, personId: string, journey: Pick<Journey, "id" | "person_id">, on: boolean): Promise<void> {
  if (journey.person_id === personId) return;
  await (on
    ? db.prepare("INSERT OR IGNORE INTO follow (person_id, journey_id, made_at) VALUES (?, ?, ?)").bind(personId, journey.id, Date.now())
    : db.prepare("DELETE FROM follow WHERE person_id = ? AND journey_id = ?").bind(personId, journey.id)
  ).run();
}

export const follows = async (db: D1Database, personId: string, journeyId: string) =>
  !!(await db.prepare("SELECT 1 AS yes FROM follow WHERE person_id = ? AND journey_id = ?").bind(personId, journeyId).first());

export async function followedRoads(db: D1Database, personId: string, now = Date.now()): Promise<Road[]> {
  const { results } = await db
    .prepare("SELECT journey.* FROM follow JOIN journey ON journey.id = follow.journey_id WHERE follow.person_id = ? ORDER BY follow.made_at LIMIT 50")
    .bind(personId)
    .all<Journey>();
  return (await Promise.all(results.map((j) => roadFrom(db, j, now)))).filter((r) => r !== null);
}

export async function newAddress(db: D1Database, journeyId: string): Promise<string> {
  const slug = randomId(12);
  await db.prepare("UPDATE journey SET slug = ? WHERE id = ?").bind(slug, journeyId).run();
  return slug;
}

export const photosOf = async (db: D1Database, personId: string) =>
  (await db.prepare("SELECT day.photo FROM day JOIN journey ON journey.id = day.journey_id WHERE journey.person_id = ? AND day.photo IS NOT NULL").bind(personId).all<{ photo: string }>()).results.map((r) => r.photo);

/** Removes a person and, through the table links, everything that belongs to them. */
export async function removePerson(db: D1Database, personId: string): Promise<void> {
  const user = await db.prepare('SELECT email FROM "user" WHERE id = ?').bind(personId).first<{ email: string }>();
  await db.batch([
    db.prepare("DELETE FROM cheer WHERE person_id = ?").bind(personId),
    db.prepare("DELETE FROM person WHERE id = ?").bind(personId),
    db.prepare('DELETE FROM "user" WHERE id = ?').bind(personId),
    db.prepare("DELETE FROM verification WHERE identifier LIKE '%' || ?").bind(user?.email ?? "-"),
    db.prepare("DELETE FROM tally WHERE key = ?").bind(`code:${user?.email ?? "-"}`),
  ]);
}

/* --------------------------------------------------------------- reminders */

/** The last call for an empty day, whatever time the daily reminder is set to. */
export const LAST_CALL = "21:00";
/** When friends hear that a flame is going out, with time left to call. */
export const EVENING = "18:00";

/** The moments of the day at which someone is looked at. */
export const timesOf = (person: Pick<Person, "remind_at">) => [...new Set([person.remind_at ?? EVENING, EVENING, LAST_CALL])];

/** The next moment a wall clock in this zone shows one of these times. */
export function nextAt(times: readonly string[], zone: string, after: number): number {
  let best = Infinity;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(after);
  for (const time of times)
    for (const date of [today, addDays(today, 1), addDays(today, 2)]) {
      const at = momentIn(zone, date, time);
      if (at > after) { best = Math.min(best, at); break; }
    }
  return best;
}

function momentIn(zone: string, date: Day, time: string): number {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  const offset = (at: number) => {
    const p: Record<string, string> = {};
    for (const { type, value } of new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at)) p[type] = value;
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - Math.floor(at / 60000) * 60000;
  };
  const guess = wanted - offset(wanted);
  return wanted - offset(guess); // a second look settles the days when clocks change
}

export async function setReminder(db: D1Database, person: Person, time: string | null, now = Date.now()): Promise<void> {
  const next = nextAt(timesOf({ remind_at: time }), person.zone, now);
  await db.prepare("UPDATE person SET remind_at = ?, remind_next = ? WHERE id = ?").bind(time, next, person.id).run();
}

export async function addDevice(db: D1Database, personId: string, s: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<void> {
  await db
    .prepare("INSERT INTO device (endpoint, person_id, p256dh, auth) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (endpoint) DO UPDATE SET person_id = ?2, p256dh = ?3, auth = ?4")
    .bind(s.endpoint, personId, s.keys.p256dh, s.keys.auth)
    .run();
}
