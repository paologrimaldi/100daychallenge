/** Data for the oath, gates, circles, calls, the relay and blocking. */
import { dayAt, daysBetween, addDays, STAGE, type Attempt, type Day, type Standing } from "../app/days/rules.ts";
import { randomId, roadOf, type Journey, type Person, type Road } from "./data.ts";

export type Mood = "hard" | "steady" | "strong";
export const isMood = (value: unknown): value is Mood => value === "hard" || value === "steady" || value === "strong";

/* ------------------------------------------------------------------- oath */

/** The day a letter opens. */
const HALFWAY = 50;
export const letterIsOpen = (s: Pick<Standing, "attempts">) => s.attempts.some((a) => daysBetween(a.first, a.days[a.days.length - 1]) + 1 >= HALFWAY);

/** The oath as its owner may see it: a sealed letter never leaves the server. */
export function oathOf(road: Road) {
  const { reason, moment, minimum, letter } = road.journey;
  const open = letterIsOpen(road.standing);
  return { reason, moment, minimum, sealed: !!letter && !open, letter: open && letter ? letter : null };
}

export async function saveOath(db: D1Database, journeyId: string, oath: { reason: string; moment: string; minimum: string }): Promise<void> {
  await db.prepare("UPDATE journey SET reason = ?, moment = ?, minimum = ? WHERE id = ?").bind(oath.reason, oath.moment, oath.minimum, journeyId).run();
}

export async function sealLetter(db: D1Database, road: Road, letter: string): Promise<boolean> {
  if (letterIsOpen(road.standing)) return false;
  await db.prepare("UPDATE journey SET letter = ? WHERE id = ?").bind(letter, road.journey.id).run();
  return true;
}

export type Witness = { id: string; name: string; token: string; words: string; signed_at: number | null };
export const WITNESSES = 3;

export const witnessesOf = async (db: D1Database, journeyId: string) =>
  (await db.prepare("SELECT id, name, token, words, signed_at FROM witness WHERE journey_id = ? ORDER BY made_at").bind(journeyId).all<Witness>()).results;

export async function addWitness(db: D1Database, journeyId: string, name: string): Promise<Witness | null> {
  const witness = { id: randomId(), name, token: randomId(18), words: "", signed_at: null };
  // Counted and added in one step, so two taps cannot make a fourth.
  const { meta } = await db
    .prepare("INSERT INTO witness (id, journey_id, name, token, made_at) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT count(*) FROM witness WHERE journey_id = ?2) < ?6")
    .bind(witness.id, journeyId, name, witness.token, Date.now(), WITNESSES)
    .run();
  return meta.changes ? witness : null;
}

export async function removeWitness(db: D1Database, journeyId: string, id: string): Promise<void> {
  await db.prepare("DELETE FROM witness WHERE id = ? AND journey_id = ?").bind(id, journeyId).run();
}

export async function witnessAt(db: D1Database, token: string) {
  const witness = await db.prepare("SELECT id, journey_id, name, words, signed_at FROM witness WHERE token = ?").bind(token).first<Omit<Witness, "token"> & { journey_id: string }>();
  if (!witness) return null;
  const journey = (await db.prepare("SELECT * FROM journey WHERE id = ?").bind(witness.journey_id).first<Journey>())!;
  const person = (await db.prepare("SELECT * FROM person WHERE id = ?").bind(journey.person_id).first<Person>())!;
  return { witness, journey, person };
}

export async function sign(db: D1Database, token: string, name: string, words: string): Promise<string | null> {
  const row = await db
    .prepare("UPDATE witness SET name = ?, words = ?, signed_at = ? WHERE token = ? RETURNING journey_id")
    .bind(name, words, Date.now(), token)
    .first<{ journey_id: string }>();
  return row?.journey_id ?? null;
}

/* --------------------------------------------------------------- journals */

export type Journal = {
  first: Day; stage: number; words: string; mood: Mood | null;
  voice: string | null; seconds: number | null; shared: number; made_at: number; changed_at: number;
};
export type Gate = { attempt: number; first: Day; stage: number; date: Day };

/** The gates an attempt has reached: one for each tenth day that was lit. */
export function gatesOf(attempts: readonly Attempt[]): Gate[] {
  return attempts.flatMap((a) =>
    a.days
      .map((date) => ({ date, number: daysBetween(a.first, date) + 1 }))
      .filter((d) => d.number % STAGE === 0)
      .map((d) => ({ attempt: a.number, first: a.first, stage: d.number / STAGE, date: d.date })),
  );
}

/** The gate asked for, or the newest one with that number when no attempt is named. */
export const gateAt = (s: Standing, stage: number, first?: string | null) =>
  gatesOf(s.attempts).reverse().find((g) => g.stage === stage && (!first || g.first === first)) ?? null;

export const journalsOf = async (db: D1Database, journeyId: string) =>
  (await db.prepare("SELECT * FROM journal WHERE journey_id = ? ORDER BY first, stage").bind(journeyId).all<Journal>()).results;

export const journalAt = (db: D1Database, journeyId: string, gate: Pick<Gate, "first" | "stage">) =>
  db.prepare("SELECT * FROM journal WHERE journey_id = ? AND first = ? AND stage = ?").bind(journeyId, gate.first, gate.stage).first<Journal>();

export async function saveJournal(db: D1Database, journeyId: string, gate: Pick<Gate, "first" | "stage">, j: { words: string; mood: Mood | null; shared: boolean }, now = Date.now()): Promise<void> {
  await db
    .prepare(
      `INSERT INTO journal (journey_id, first, stage, words, mood, shared, made_at, changed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
       ON CONFLICT (journey_id, first, stage) DO UPDATE SET words = ?4, mood = ?5, shared = ?6, changed_at = ?7`,
    )
    .bind(journeyId, gate.first, gate.stage, j.words, j.mood, j.shared ? 1 : 0, now)
    .run();
}

/** Puts a recording on a gate, or takes it away. Answers with the recording it replaced. */
export async function setVoice(db: D1Database, journeyId: string, gate: Pick<Gate, "first" | "stage">, voice: string | null, seconds: number | null, now = Date.now()): Promise<string | null> {
  const old = await journalAt(db, journeyId, gate);
  await db
    .prepare(
      `INSERT INTO journal (journey_id, first, stage, voice, seconds, made_at, changed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
       ON CONFLICT (journey_id, first, stage) DO UPDATE SET voice = ?4, seconds = ?5, changed_at = ?6`,
    )
    .bind(journeyId, gate.first, gate.stage, voice, seconds, now)
    .run();
  return old?.voice ?? null;
}

/** Keeps what was heard if nobody has written anything yet, in case the page is closed before saving. */
export async function setHeard(db: D1Database, journeyId: string, gate: Pick<Gate, "first" | "stage">, words: string): Promise<void> {
  await db.prepare("UPDATE journal SET words = ? WHERE journey_id = ? AND first = ? AND stage = ? AND words = ''").bind(words, journeyId, gate.first, gate.stage).run();
}

/** How each stage of the present run felt, for the weather. Visitors only learn it from shared journals. */
export async function moodsOf(db: D1Database, road: Road, owner: boolean): Promise<(Mood | null)[]> {
  const moods: (Mood | null)[] = Array(10).fill(null);
  const { current, complete, attempts } = road.standing;
  const run = current ?? (complete ? attempts[attempts.length - 1] : null);
  if (!run) return moods;
  for (const j of await journalsOf(db, road.journey.id)) if (j.first === run.first && (owner || j.shared)) moods[j.stage - 1] = j.mood;
  return moods;
}

/* ----------------------------------------------------------------- voices */

/** Every recording that goes away with a person: theirs, and those left on their road. */
export async function voicesOf(db: D1Database, personId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT journal.voice FROM journal JOIN journey ON journey.id = journal.journey_id WHERE journey.person_id = ?1 AND journal.voice IS NOT NULL
       UNION SELECT cheer.voice FROM cheer JOIN journey ON journey.id = cheer.journey_id WHERE (journey.person_id = ?1 OR cheer.person_id = ?1) AND cheer.voice IS NOT NULL`,
    )
    .bind(personId)
    .all<{ voice: string }>();
  return results.map((r) => r.voice);
}

/* ------------------------------------------------------- block and report */

/** Whether the owner of a road has blocked someone, on this journey or an earlier one. */
export const isBlocked = async (db: D1Database, ownerId: string, personId: string | null) =>
  !!personId && !!(await db.prepare("SELECT 1 AS yes FROM block JOIN journey ON journey.id = block.journey_id WHERE journey.person_id = ? AND block.person_id = ?").bind(ownerId, personId).first());

export async function block(db: D1Database, journey: Journey, personId: string): Promise<void> {
  if (journey.person_id === personId) return;
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO block (journey_id, person_id, made_at) VALUES (?, ?, ?)").bind(journey.id, personId, Date.now()),
    // Neither follows the other any more.
    db.prepare("DELETE FROM follow WHERE person_id = ?1 AND journey_id IN (SELECT id FROM journey WHERE person_id = ?2)").bind(personId, journey.person_id),
    db.prepare("DELETE FROM follow WHERE person_id = ?1 AND journey_id IN (SELECT id FROM journey WHERE person_id = ?2)").bind(journey.person_id, personId),
    db.prepare("DELETE FROM call WHERE person_id = ?1 AND journey_id IN (SELECT id FROM journey WHERE person_id = ?2)").bind(personId, journey.person_id),
  ]);
}

export const blockedBy = async (db: D1Database, ownerId: string) =>
  (await db.prepare("SELECT DISTINCT person.id, person.name FROM block JOIN journey ON journey.id = block.journey_id JOIN person ON person.id = block.person_id WHERE journey.person_id = ? ORDER BY person.name").bind(ownerId).all<{ id: string; name: string }>()).results;

export async function unblock(db: D1Database, ownerId: string, personId: string): Promise<void> {
  await db.prepare("DELETE FROM block WHERE person_id = ? AND journey_id IN (SELECT id FROM journey WHERE person_id = ?)").bind(personId, ownerId).run();
}

export async function addReport(db: D1Database, personId: string | null, about: string, words: string): Promise<void> {
  await db.prepare("INSERT INTO report (id, person_id, about, words, made_at) VALUES (?, ?, ?, ?, ?)").bind(randomId(), personId, about, words, Date.now()).run();
}

/* ---------------------------------------------------------------- circles */

export const CIRCLE = { least: 3, most: 12, each: 5 } as const;
export type Circle = { id: string; name: string; slug: string; made_by: string | null; made_at: number; kept: number };
type Member = { person: Person; made_at: number };

const membersOf = async (db: D1Database, circleId: string): Promise<Member[]> =>
  (await db.prepare("SELECT person.*, circle_member.made_at AS joined FROM circle_member JOIN person ON person.id = circle_member.person_id WHERE circle_id = ? ORDER BY circle_member.made_at, person.id").bind(circleId).all<Person & { joined: number }>())
    .results.map(({ joined, ...person }) => ({ person, made_at: joined }));

/** Days a member has lit since the day they joined. */
const walked = (db: D1Database, m: Member) =>
  db.prepare("SELECT count(*) AS days FROM day JOIN journey ON journey.id = day.journey_id WHERE journey.person_id = ? AND day.date >= ?").bind(m.person.id, dayAt(m.made_at, m.person.zone));

export async function totalOf(db: D1Database, circle: Circle, members?: Member[]): Promise<number> {
  const people = members ?? (await membersOf(db, circle.id));
  if (!people.length) return circle.kept;
  const counts = await db.batch<{ days: number }>(people.map((m) => walked(db, m)));
  return counts.reduce((sum, c) => sum + c.results[0].days, circle.kept);
}

export const circleBy = (db: D1Database, slug: string) => db.prepare("SELECT * FROM circle WHERE slug = ?").bind(slug).first<Circle>();

export async function circlesOf(db: D1Database, personId: string) {
  const { results } = await db
    .prepare("SELECT circle.* FROM circle_member JOIN circle ON circle.id = circle_member.circle_id WHERE circle_member.person_id = ? ORDER BY circle_member.made_at")
    .bind(personId)
    .all<Circle>();
  return Promise.all(results.map(async (c) => {
    const members = await membersOf(db, c.id);
    return { slug: c.slug, name: c.name, people: members.length, total: await totalOf(db, c, members) };
  }));
}

export async function joinCircle(db: D1Database, circle: Circle, personId: string, now = Date.now()): Promise<"in" | "full" | "too-many"> {
  const { meta } = await db
    .prepare(
      `INSERT OR IGNORE INTO circle_member (circle_id, person_id, made_at) SELECT ?1, ?2, ?3
       WHERE (SELECT count(*) FROM circle_member WHERE circle_id = ?1) < ?4 AND (SELECT count(*) FROM circle_member WHERE person_id = ?2) < ?5`,
    )
    .bind(circle.id, personId, now, CIRCLE.most, CIRCLE.each)
    .run();
  if (meta.changes || (await inCircle(db, circle.id, personId))) return "in";
  const { n } = (await db.prepare("SELECT count(*) AS n FROM circle_member WHERE circle_id = ?").bind(circle.id).first<{ n: number }>())!;
  return n >= CIRCLE.most ? "full" : "too-many";
}

export const inCircle = async (db: D1Database, circleId: string, personId: string) =>
  !!(await db.prepare("SELECT 1 AS yes FROM circle_member WHERE circle_id = ? AND person_id = ?").bind(circleId, personId).first());

export async function makeCircle(db: D1Database, personId: string, name: string, now = Date.now()): Promise<string | null> {
  const circle = { id: randomId(), name, slug: randomId(12), made_by: personId, made_at: now, kept: 0 };
  await db.prepare("INSERT INTO circle (id, name, slug, made_by, made_at) VALUES (?, ?, ?, ?, ?)").bind(circle.id, name, circle.slug, personId, now).run();
  if ((await joinCircle(db, circle, personId, now)) === "in") return circle.slug;
  await db.prepare("DELETE FROM circle WHERE id = ?").bind(circle.id).run();
  return null;
}

/** Their days stay in the shared total. An empty circle goes out. */
export async function leaveCircle(db: D1Database, circle: Circle, personId: string): Promise<void> {
  const members = await membersOf(db, circle.id);
  const me = members.find((m) => m.person.id === personId);
  if (!me) return;
  const others = members.filter((m) => m !== me);
  if (!others.length) return void (await db.prepare("DELETE FROM circle WHERE id = ?").bind(circle.id).run());
  const { days } = (await walked(db, me).first<{ days: number }>())!;
  await db.batch([
    db.prepare("UPDATE circle SET kept = kept + ?1, made_by = CASE WHEN made_by = ?2 THEN ?3 ELSE made_by END WHERE id = ?4 AND EXISTS (SELECT 1 FROM circle_member WHERE circle_id = ?4 AND person_id = ?2)").bind(days, personId, others[0].person.id, circle.id),
    db.prepare("DELETE FROM circle_member WHERE circle_id = ? AND person_id = ?").bind(circle.id, personId),
  ]);
}

export async function leaveAllCircles(db: D1Database, personId: string): Promise<void> {
  const { results } = await db.prepare("SELECT circle.* FROM circle_member JOIN circle ON circle.id = circle_member.circle_id WHERE circle_member.person_id = ?").bind(personId).all<Circle>();
  for (const circle of results) await leaveCircle(db, circle, personId);
}

export async function newCircleAddress(db: D1Database, circleId: string): Promise<string> {
  const slug = randomId(12);
  await db.prepare("UPDATE circle SET slug = ? WHERE id = ?").bind(slug, circleId).run();
  return slug;
}

/** The circle as this visitor may see it. Outsiders with the link see first names and the total, no roads. */
export async function seeCircle(db: D1Database, circle: Circle, me: string | null, now = Date.now()) {
  const members = await membersOf(db, circle.id);
  const total = await totalOf(db, circle, members);
  const inside = !!me && members.some((m) => m.person.id === me);
  const roads = inside ? await Promise.all(members.map((m) => roadOf(db, m.person.id, now))) : [];
  const hidden = inside ? new Set((await db.prepare("SELECT journey.person_id AS id FROM block JOIN journey ON journey.id = block.journey_id WHERE block.person_id = ?").bind(me).all<{ id: string }>()).results.map((r) => r.id)) : new Set<string>();
  const called = inside ? await calledToday(db, me!) : new Set<string>();
  return {
    slug: circle.slug, name: circle.name, total, inside, mine: !!me && circle.made_by === me,
    people: members.map(({ person }, i) => {
      const road = roads[i];
      const seen = road && !hidden.has(person.id) ? road : null;
      return {
        // Only needed to remove someone, so only its maker gets it.
        id: circle.made_by === me && inside ? person.id : null,
        name: person.name, me: person.id === me,
        lit: !!road?.standing.todayDone,
        road: seen && {
          slug: seen.journey.slug, habit: seen.journey.habit, state: stateOf(seen.standing),
          called: !!seen.standing.open[0] && called.has(`${seen.journey.id} ${seen.standing.open[0]}`),
        },
      };
    }),
  };
}
export type SeenCircle = Awaited<ReturnType<typeof seeCircle>>;

export type State = "arrived" | "risk" | "lit" | "notYet" | "again" | "notStarted";
export const stateOf = (s: Standing): State =>
  s.complete ? "arrived" : s.open.length ? "risk" : s.todayDone ? "lit" : s.current ? "notYet" : s.total ? "again" : "notStarted";

/* ------------------------------------------------------------------ calls */

/** Calls this person has made for days that may still be open, as "journey date". */
export const calledToday = async (db: D1Database, personId: string, now = Date.now()) =>
  new Set((await db.prepare("SELECT journey_id, date FROM call WHERE person_id = ? AND date >= ?").bind(personId, addDays(dayAt(now, "UTC"), -3)).all<{ journey_id: string; date: Day }>()).results.map((c) => `${c.journey_id} ${c.date}`));

const near = `SELECT follow.person_id AS id FROM follow JOIN journey ON journey.id = follow.journey_id WHERE journey.person_id = ?1
  UNION SELECT them.person_id FROM circle_member me JOIN circle_member them ON them.circle_id = me.circle_id WHERE me.person_id = ?1 AND them.person_id <> ?1`;

/** Records a call. Only friends may call, only while a day is open, and once for each day. */
export async function addCall(db: D1Database, road: Road, personId: string, now = Date.now()): Promise<"called" | "already" | "no"> {
  const date = road.standing.open[0];
  if (!date || road.person.id === personId || (await isBlocked(db, road.person.id, personId))) return "no";
  if (!(await db.prepare(`SELECT 1 AS yes FROM (${near}) WHERE id = ?2`).bind(road.person.id, personId).first())) return "no";
  const { meta } = await db.prepare("INSERT OR IGNORE INTO call (journey_id, date, person_id, made_at) VALUES (?, ?, ?, ?)").bind(road.journey.id, date, personId, now).run();
  return meta.changes ? "called" : "already";
}

/** Who has called about a day, newest first. */
export const callersOf = async (db: D1Database, journeyId: string, date: Day) =>
  (await db.prepare("SELECT person.name FROM call JOIN person ON person.id = call.person_id WHERE journey_id = ? AND date = ? ORDER BY call.made_at DESC").bind(journeyId, date).all<{ name: string }>()).results.map((r) => r.name);

/** Followers and circle friends who have reminders on and are not blocked. */
export const friendsToTell = async (db: D1Database, ownerId: string) =>
  (await db
    .prepare(`SELECT * FROM person WHERE remind_at IS NOT NULL AND id IN (${near}) AND id NOT IN (SELECT block.person_id FROM block JOIN journey ON journey.id = block.journey_id WHERE journey.person_id = ?1) LIMIT 100`)
    .bind(ownerId)
    .all<Person>()).results;

/* ------------------------------------------------------------------ relay */

/** Who lit this person's torch, and whose they lit. Beyond the first step only a number is shown. */
export async function relayOf(db: D1Database, personId: string) {
  const [by, direct, reach] = await db.batch<any>([
    db.prepare("SELECT person.name FROM journey JOIN journey AS theirs ON theirs.id = journey.lit_by JOIN person ON person.id = theirs.person_id WHERE journey.person_id = ? ORDER BY journey.made_at DESC LIMIT 1").bind(personId),
    db.prepare("SELECT journey.id, person.name FROM journey JOIN journey AS mine ON mine.id = journey.lit_by JOIN person ON person.id = journey.person_id WHERE mine.person_id = ?1 AND journey.person_id <> ?1 ORDER BY journey.made_at LIMIT 200").bind(personId),
    db.prepare(
      `WITH RECURSIVE chain (id, root) AS (
         SELECT journey.id, journey.id FROM journey JOIN journey AS mine ON mine.id = journey.lit_by WHERE mine.person_id = ?1 AND journey.person_id <> ?1
         UNION SELECT journey.id, chain.root FROM journey JOIN chain ON journey.lit_by = chain.id
       ) SELECT root, count(*) - 1 AS more FROM chain GROUP BY root`,
    ).bind(personId),
  ]);
  const more = new Map((reach.results as { root: string; more: number }[]).map((r) => [r.root, r.more]));
  const lit = (direct.results as { id: string; name: string }[]).map((r) => ({ name: r.name, more: more.get(r.id) ?? 0 }));
  return { by: (by.results[0]?.name as string | undefined) ?? null, lit, count: lit.reduce((sum, l) => sum + 1 + l.more, 0) };
}
