import { words } from "../app/i18n/index.ts";
import { LAST_CALL, nextAt, roadOf, type Person, type Road } from "./data.ts";
import { sendPush, type Notice } from "./lab/push.ts";

/** What to tell someone now, if anything. A finished day is never nagged about. */
export function noticeFor(road: Road, lastCall: boolean, origin: string): Notice | null {
  const { standing, person } = road;
  const { next, open, complete, current } = standing;
  if (complete || !next) return null;
  const t = words[person.lang].notice;
  const lang = person.lang;
  if (open.length) return { title: t.lateTitle, body: t.lateBody(next.number), navigate: `${origin}/log?day=${open[0]}`, lang };
  if (lastCall) return null;
  return { title: t.dailyTitle(next.number), body: current ? t.dailyBody(10 - ((next.number - 1) % 10)) : t.startBody, navigate: `${origin}/log`, lang };
}

export async function sendDueReminders(env: Env, now: number, origin: string): Promise<void> {
  const { results } = await env.DB.prepare("SELECT * FROM person WHERE remind_next <= ? ORDER BY remind_next LIMIT 200").bind(now).all<Person>();
  await Promise.all(results.map((person) => remind(env, person, now, origin).catch((e) => console.error("reminder", e))));
}

async function remind(env: Env, person: Person, now: number, origin: string): Promise<void> {
  const time = person.remind_at;
  const next = time ? nextAt([time, LAST_CALL], person.zone, now) : null;
  // Moved on first, so a crash or a second run can skip a reminder but never repeat it.
  const { meta } = await env.DB.prepare("UPDATE person SET remind_next = ? WHERE id = ? AND remind_next = ?").bind(next, person.id, person.remind_next).run();
  if (!time || !meta.changes || now - person.remind_next! > 2 * 3_600_000) return;
  const road = await roadOf(env.DB, person.id, now);
  if (!road) return;
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: person.zone, hour: "2-digit", minute: "2-digit" }).format(person.remind_next!);
  const notice = noticeFor(road, clock === LAST_CALL && time !== LAST_CALL, origin);
  if (!notice) return;
  const { results } = await env.DB.prepare("SELECT endpoint, p256dh, auth FROM device WHERE person_id = ?").bind(person.id).all<{ endpoint: string; p256dh: string; auth: string }>();
  await Promise.all(
    results.map(async ({ endpoint, p256dh, auth }) => {
      const { status } = await sendPush({ endpoint, keys: { p256dh, auth } }, notice, JSON.parse(env.VAPID_PRIVATE_JWK), origin);
      // The phone's service says this device is gone for good.
      if (status === 404 || status === 410) await env.DB.prepare("DELETE FROM device WHERE endpoint = ?").bind(endpoint).run();
      else if (status < 200 || status >= 300) console.error("push refused", status);
    }),
  );
}
