import { words } from "../app/i18n/index.ts";
import { EVENING, LAST_CALL, nextAt, roadOf, timesOf, type Person, type Road } from "./data.ts";
import { callersOf, friendsToTell } from "./gates.ts";
import { sendPush, type Notice } from "./lab/push.ts";
import { take } from "./limits.ts";

/** What to tell someone now, if anything. A finished day is never nagged about. */
export function noticeFor(road: Road, lastCall: boolean, origin: string): Notice | null {
  const { standing, person } = road;
  const { next, open, complete, current } = standing;
  if (complete || !next) return null;
  const t = words[person.lang].notice;
  const lang = person.lang;
  if (open.length) return { title: t.lateTitle, body: t.lateBody(next.number), navigate: `${origin}/log?day=${open[0]}`, lang };
  if (lastCall) return null;
  const navigate = `${origin}/log`;
  // The last two days of a stage are about the gate.
  const gate = words[lang].gateNotice;
  const stage = Math.ceil(next.number / 10);
  if (current && next.number % 10 === 9) return { title: gate.nearTitle(stage), body: gate.nearBody(next.number), navigate, lang };
  if (current && next.number % 10 === 0) return { title: gate.openTitle(stage), body: gate.openBody(next.number), navigate, lang };
  return { title: t.dailyTitle(next.number), body: current ? t.dailyBody(10 - ((next.number - 1) % 10)) : t.startBody, navigate, lang };
}

export async function sendDueReminders(env: Env, now: number, origin: string): Promise<void> {
  const [due, unplanned] = await env.DB.batch<Person>([
    env.DB.prepare("SELECT * FROM person WHERE remind_next <= ? ORDER BY remind_next LIMIT 200").bind(now),
    env.DB.prepare("SELECT * FROM person WHERE remind_next IS NULL LIMIT 200"),
  ]);
  await Promise.all(due.results.map((person) => remind(env, person, now, origin).catch((e) => console.error("reminder", e))));
  if (unplanned.results.length)
    await env.DB.batch(unplanned.results.map((p) => env.DB.prepare("UPDATE person SET remind_next = ? WHERE id = ? AND remind_next IS NULL").bind(nextAt(timesOf(p), p.zone, now), p.id)));
}

/** What a moment on someone's clock is for. */
export function dutiesAt(moment: number, person: Pick<Person, "zone" | "remind_at">) {
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: person.zone, hour: "2-digit", minute: "2-digit" }).format(moment);
  // A time that does not exist on the day clocks change arrives as another one, and is still theirs.
  const own = !!person.remind_at && (clock === person.remind_at || (clock !== EVENING && clock !== LAST_CALL));
  return { own, evening: clock === EVENING, last: clock === LAST_CALL };
}

async function remind(env: Env, person: Person, now: number, origin: string): Promise<void> {
  const moment = person.remind_next!;
  const next = nextAt(timesOf(person), person.zone, now);
  // Moved on first, so a crash or a second run can skip a reminder but never repeat it.
  const { meta } = await env.DB.prepare("UPDATE person SET remind_next = ? WHERE id = ? AND remind_next = ?").bind(next, person.id, moment).run();
  if (!meta.changes || now - moment > 2 * 3_600_000) return;
  const road = await roadOf(env.DB, person.id, now);
  if (!road) return;
  const { own, evening, last } = dutiesAt(moment, person);
  const late = road.standing.open.length > 0;
  await Promise.all([
    evening && late && tellFriends(env, road, now, origin),
    last && late && person.mail_warning && mailWarning(env, road, origin),
    (own || (last && person.remind_at)) && pushTo(env, person.id, noticeFor(road, last && !own, origin), origin),
  ]);
}

/** Sends to every device a person has allowed. */
async function pushTo(env: Env, personId: string, notice: Notice | null, origin: string): Promise<void> {
  if (!notice) return;
  const { results } = await env.DB.prepare("SELECT endpoint, p256dh, auth FROM device WHERE person_id = ?").bind(personId).all<{ endpoint: string; p256dh: string; auth: string }>();
  await Promise.all(
    results.map(async ({ endpoint, p256dh, auth }) => {
      const { status } = await sendPush({ endpoint, keys: { p256dh, auth } }, notice, JSON.parse(env.VAPID_PRIVATE_JWK), origin);
      // The phone's service says this device is gone for good.
      if (status === 404 || status === 410) await env.DB.prepare("DELETE FROM device WHERE endpoint = ?").bind(endpoint).run();
      else if (status < 200 || status >= 300) console.error("push refused", status);
    }),
  );
}

/** Tells friends that a flame is going out: one message a day for each friend, and never at night. */
async function tellFriends(env: Env, road: Road, now: number, origin: string): Promise<void> {
  for (const friend of await friendsToTell(env.DB, road.person.id)) {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: friend.zone, hour: "2-digit" }).format(now));
    if (hour < 8 || hour >= 22 || !(await take(env.DB, `risk:${friend.id}`, 1, 20 * 3600))) continue;
    const t = words[friend.lang].call;
    await pushTo(env, friend.id, { title: t.riskTitle(road.person.name), body: t.riskBody, navigate: `${origin}/friends`, lang: friend.lang, tag: "risk" }, origin);
  }
}

/** Several calls on one day replace each other on the screen instead of piling up. */
export async function tellCalled(env: Env, road: Road, origin: string): Promise<void> {
  const { person, standing, journey } = road;
  const date = standing.open[0];
  if (!person.remind_at || !date || !standing.next) return;
  const [name, ...others] = await callersOf(env.DB, journey.id, date);
  const t = words[person.lang].call;
  const title = others.length ? t.titleMore(name, others.length) : t.title(name);
  await pushTo(env, person.id, { title, body: t.body(standing.next.number), navigate: `${origin}/log?day=${date}`, lang: person.lang, tag: "call" }, origin);
}

async function mailWarning(env: Env, road: Road, origin: string): Promise<void> {
  const { person, standing } = road;
  const user = await env.DB.prepare('SELECT email FROM "user" WHERE id = ?').bind(person.id).first<{ email: string }>();
  if (!user || !standing.next) return;
  const t = words[person.lang].lateMail;
  const { number } = standing.next;
  await env.EMAIL.send({
    to: user.email,
    from: { email: "codes@100daychallenge.app", name: words[person.lang].name },
    subject: t.subject(number),
    text: `${t.body(person.name, number)}\n\n${t.link} ${origin}/log\n\n${t.why} ${origin}/settings`,
  });
}

/** Reports go to whoever keeps the site. Without an address they still wait in the report table. */
export async function tellKeeper(env: Env, about: string, said: string): Promise<void> {
  if (!env.KEEPER_EMAIL) return console.error("report", about);
  await env.EMAIL.send({
    to: env.KEEPER_EMAIL,
    from: { email: "codes@100daychallenge.app", name: "100 Day Challenge" },
    subject: "A report on 100 Day Challenge",
    text: `${about}\n\n${said}`,
  }).catch((e) => console.error("report", e));
}
