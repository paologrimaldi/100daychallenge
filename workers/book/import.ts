import { addDays, dayAt, isDay } from "../../app/days/rules.ts";
import { erase, keepPhoto, no, photosIn, text } from "../api.ts";
import { personIdOf } from "../auth.ts";
import { roadOf, zonesOf } from "../data.ts";

/** How far back a day may lie. */
export const REACH = 200;

/**
 * Brings in one day from before the app was used. It skips the rule about
 * saving on time, so it only answers behind the key of the test pages.
 */
export async function importDay(request: Request, url: URL, env: Env): Promise<Response> {
  if (request.headers.get("origin") !== url.origin) return no(403, "origin");
  const me = await personIdOf(request, env);
  const road = me && (await roadOf(env.DB, me));
  if (!road) return no(401, "signed-out");
  const form = await request.formData().catch(() => null);
  const date = form?.get("day");
  const now = Date.now();
  const today = dayAt(now, zonesOf(road.person, now)[0]);
  if (!form || !isDay(date) || date > today || date < addDays(today, -REACH)) return no(400, "day");
  const files = await photosIn(form);
  if (files === "bad") return no(400, "photo");
  const line = text(form.get("line"), 280);
  if (!files && !line) return no(400, "empty");
  // A day that is already there was logged by its owner and is never replaced.
  if (road.standing.complete || road.days.some((d) => d.date === date)) return no(409, "exists");
  const photo = files ? await keepPhoto(env, files) : null;
  const [added] = await env.DB.batch([
    env.DB
      .prepare("INSERT OR IGNORE INTO day (journey_id, date, line, photo, late, made_at, arrived_at) VALUES (?, ?, ?, ?, 0, ?, ?)")
      .bind(road.journey.id, date, line, photo, Date.parse(`${date}T18:00:00Z`), now),
    env.DB.prepare("DELETE FROM missed WHERE journey_id = ? AND date = ?").bind(road.journey.id, date),
  ]);
  if (!added.meta.changes) {
    if (photo) await erase(env, [photo]);
    return no(409, "exists");
  }
  return Response.json({ ok: true });
}
