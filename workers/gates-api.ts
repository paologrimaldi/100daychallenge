/** The addresses for the oath, gates, circles, calls and safety. Called from api.ts once the request is known to come from our own pages. */
import { isDay } from "../app/days/rules.ts";
import { renewBook } from "./book/order.ts";
import * as data from "./data.ts";
import * as gates from "./gates.ts";
import { take } from "./limits.ts";
import { tellCalled, tellKeeper } from "./reminders.ts";
import { eraseVoices, hear, JOURNAL_SECONDS, keepVoice } from "./voice.ts";

const no = (status: number, why: string) => Response.json({ why }, { status });
const yes = (more: object = {}) => Response.json({ ok: true, ...more });
type Body = Record<string, unknown>;

export const line = (value: unknown, most: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, most) : "");
/** Longer writing keeps its paragraphs. */
export const pages = (value: unknown, most: number) =>
  typeof value === "string" ? value.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, most) : "";

/** For people who may not have an account: witnesses and anyone reporting a page. */
export async function handleOpen(request: Request, env: Env, path: string, me: string | null, origin: string): Promise<Response | null> {
  if (path !== "/api/sign" && path !== "/api/report") return null;
  const body = await request.json<Body>().catch(() => ({}) as Body);
  const from = me ?? request.headers.get("cf-connecting-ip") ?? "here";
  if (path === "/api/sign") {
    const name = line(body.name, 40);
    const words = line(body.words, 280);
    if (!name || !words) return no(400, "words");
    if (!(await take(env.DB, `sign:${from}`, 20, 3600))) return no(429, "slow-down");
    const journeyId = await gates.sign(env.DB, String(body.token), name, words);
    if (!journeyId) return no(404, "witness");
    await renew(env, journeyId, origin);
    return yes();
  }
  const words = line(body.words, 500);
  if (!words || !isDay(body.day)) return no(400, "words");
  if (!(await take(env.DB, `report:${from}`, 5, 3600))) return no(429, "slow-down");
  const road = await data.roadAt(env.DB, String(body.slug));
  if (!road) return no(404, "road");
  await report(env, me, `day ${road.journey.id} ${body.day}`, words);
  return yes();
}

/** A finished book is made again. If that fails, what was written is still kept. */
const renew = (env: Env, journeyId: string, origin: string) => renewBook(env, journeyId, origin).catch((e) => console.error("book", e));

async function report(env: Env, me: string | null, about: string, words: string): Promise<void> {
  await gates.addReport(env.DB, me, about, words);
  await tellKeeper(env, about, words);
}

export async function uploadJournal(request: Request, env: Env, me: string): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const road = await data.roadOf(env.DB, me);
  if (!form || !road) return no(400, "form");
  const gate = gates.gateAt(road.standing, Number(form.get("stage")), String(form.get("first")));
  if (!gate) return no(409, "gate");
  if (!(await take(env.DB, `voice:${me}`, 20, 3600))) return no(429, "slow-down");
  const kept = await keepVoice(env, form.get("sound"), "journal");
  if (!kept) return no(400, "sound");
  const seconds = Math.min(JOURNAL_SECONDS, Math.max(1, Math.round(Number(form.get("seconds")) || 1)));
  // Kept before it is written down, so a failure there never costs the recording.
  const old = await gates.setVoice(env.DB, road.journey.id, gate, kept.id, seconds);
  await eraseVoices(env, [old]);
  const heard = pages(await hear(env, kept.sound), 6000);
  if (heard) await gates.setHeard(env.DB, road.journey.id, gate, heard);
  return yes({ voice: kept.id, seconds, heard: heard || null });
}

/** What a signed-in person with a road can do. */
export async function handleGates(env: Env, path: string, body: Body, mine: data.Road, origin: string): Promise<Response | null> {
  const db = env.DB;
  const me = mine.person.id;
  const { journey } = mine;
  switch (path) {
    case "/api/oath":
      await gates.saveOath(db, journey.id, { reason: line(body.reason, 400), moment: line(body.moment, 80), minimum: line(body.minimum, 120) });
      return yes();
    case "/api/letter": {
      const letter = pages(body.letter, 3000);
      if (!letter) return no(400, "words");
      return (await gates.sealLetter(db, mine, letter)) ? yes() : no(409, "open");
    }
    case "/api/witness": {
      const name = line(body.name, 40);
      if (!name) return no(400, "words");
      const witness = await gates.addWitness(db, journey.id, name);
      return witness ? yes({ witness }) : no(409, "enough");
    }
    case "/api/witness/remove":
      await gates.removeWitness(db, journey.id, String(body.id));
      return yes();

    case "/api/journal": {
      const gate = gates.gateAt(mine.standing, Number(body.stage), String(body.first));
      if (!gate) return no(409, "gate");
      const words = pages(body.words, 6000);
      const mood = gates.isMood(body.mood) ? body.mood : null;
      if (!words && !mood && !(await gates.journalAt(db, journey.id, gate))?.voice) return no(400, "empty");
      await gates.saveJournal(db, journey.id, gate, { words, mood, shared: body.shared === true });
      if (mine.standing.complete) await renew(env, journey.id, origin);
      return yes();
    }
    case "/api/journal/silence":
    case "/api/journal/hear": {
      const gate = gates.gateAt(mine.standing, Number(body.stage), String(body.first));
      const old = gate && (await gates.journalAt(db, journey.id, gate));
      if (!gate || !old?.voice) return no(409, "gate");
      if (path === "/api/journal/silence") {
        await eraseVoices(env, [await gates.setVoice(db, journey.id, gate, null, null)]);
        return yes();
      }
      if (!(await take(db, `voice:${me}`, 20, 3600))) return no(429, "slow-down");
      const sound = await env.MEDIA.get(`voices/${old.voice}`);
      const heard = sound && pages(await hear(env, await sound.arrayBuffer()), 6000);
      if (heard) await gates.setHeard(db, journey.id, gate, heard);
      return yes({ heard: heard || null });
    }

    case "/api/cheer/block":
    case "/api/cheer/report": {
      const cheer = await db.prepare("SELECT id, person_id, name, words, voice FROM cheer WHERE id = ? AND journey_id = ?").bind(String(body.id), journey.id).first<{ id: string; person_id: string | null; name: string; words: string; voice: string | null }>();
      if (!cheer) return no(404, "cheer");
      if (path === "/api/cheer/block") {
        if (!cheer.person_id) return no(409, "unknown");
        await gates.block(db, journey, cheer.person_id);
        await eraseVoices(env, [await data.removeCheer(db, journey.id, cheer.id)]);
        return yes();
      }
      // The recording stays in storage, because the report points to it.
      await report(env, me, `cheer ${cheer.id} from ${cheer.person_id ?? "a visitor"} on ${journey.id}${cheer.voice ? ` voice ${cheer.voice}` : ""}`, `${cheer.name}: ${cheer.words}`);
      await data.removeCheer(db, journey.id, cheer.id);
      return yes();
    }
    case "/api/unblock":
      await gates.unblock(db, me, String(body.id));
      return yes();

    case "/api/call": {
      const road = await data.roadAt(db, String(body.slug));
      const result = road ? await gates.addCall(db, road, me) : "no";
      if (result === "no") return no(409, "call");
      if (result === "called") await tellCalled(env, road!, origin).catch((e) => console.error("call", e));
      return yes();
    }
    case "/api/mail-warning":
      await db.prepare("UPDATE person SET mail_warning = ? WHERE id = ?").bind(body.on === true ? 1 : 0, me).run();
      return yes();

    case "/api/circle": {
      const name = line(body.name, 40);
      if (!name) return no(400, "words");
      if (!(await take(db, `circle:${me}`, 10, 86_400))) return no(429, "slow-down");
      const slug = await gates.makeCircle(db, me, name);
      return slug ? yes({ slug }) : no(409, "too-many");
    }
  }
  if (!path.startsWith("/api/circle/")) return null;
  const circle = await gates.circleBy(db, String(body.slug));
  if (!circle) return no(404, "circle");
  if (path === "/api/circle/join") {
    const result = await gates.joinCircle(db, circle, me);
    return result === "in" ? yes() : no(409, result);
  }
  if (path === "/api/circle/leave") {
    await gates.leaveCircle(db, circle, me);
    return yes();
  }
  if (circle.made_by !== me) return no(403, "maker");
  if (path === "/api/circle/remove") {
    await gates.leaveCircle(db, circle, String(body.id));
    return yes();
  }
  if (path === "/api/circle/address") return yes({ slug: await gates.newCircleAddress(db, circle.id) });
  return null;
}
