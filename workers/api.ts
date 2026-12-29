/** The app's own addresses under /api and /photo. */
import { isDay, isZone } from "../app/days/rules.ts";
import { pickLang } from "../app/i18n/index.ts";
import { personIdOf } from "./auth.ts";
import * as data from "./data.ts";
import { circleBy, isBlocked, joinCircle, leaveAllCircles, voicesOf } from "./gates.ts";
import { handleGates, handleOpen, uploadJournal } from "./gates-api.ts";
import { bookFilesOf } from "./book/order.ts";
import { isPushService, publicKeyOf, type Subscription } from "./lab/push.ts";
import { take } from "./limits.ts";
import { eraseVoices, hear, keepVoice, playVoice } from "./voice.ts";

export const SIZES = { print: 6_000_000, screen: 2_000_000, thumb: 300_000 } as const;
export type Size = keyof typeof SIZES;

export const no = (status: number, why: string) => Response.json({ why }, { status });
export const text = (value: unknown, most: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, most) : "");

export async function handleApi(request: Request, url: URL, env: Env): Promise<Response | null> {
  const path = url.pathname;
  const photo = path.match(/^\/photo\/([\w-]{22})\/(print|screen|thumb)\.jpg$/);
  if (photo && (request.method === "GET" || request.method === "HEAD")) return showPhoto(request, env, photo[1], photo[2] as Size);
  const voice = path.match(/^\/voice\/([\w-]{22})$/);
  if (voice && (request.method === "GET" || request.method === "HEAD")) return playVoice(request, env, voice[1]);
  if (!path.startsWith("/api/")) return null;
  if (path === "/api/push-key") return Response.json({ key: publicKeyOf(JSON.parse(env.VAPID_PRIVATE_JWK)) });
  if (request.method !== "POST") return no(405, "method");
  // Forms on other sites cannot act for a signed-in person.
  if (request.headers.get("origin") !== url.origin) return no(403, "origin");
  if (Number(request.headers.get("content-length") ?? 0) > 9_000_000) return no(413, "size");

  const me = await personIdOf(request, env);
  if (path === "/api/cheer") return cheer(request, env, me);
  const open = await handleOpen(request, env, path, me, url.origin);
  if (open) return open;
  if (!me) return no(401, "signed-out");
  if (path === "/api/log") return log(request, env, me);
  if (path === "/api/journal/voice") return uploadJournal(request, env, me);

  const body = await request.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
  if (path === "/api/journey") return start(env, me, body);
  if (path === "/api/leave") {
    const [photos, voices, books] = await Promise.all([data.photosOf(env.DB, me), voicesOf(env.DB, me), bookFilesOf(env.DB, me)]);
    await leaveAllCircles(env.DB, me);
    await data.removePerson(env.DB, me);
    await Promise.all([erase(env, photos), eraseVoices(env, voices), books.length && env.MEDIA.delete(books)]);
    return Response.json({ ok: true });
  }

  const person = await data.personOf(env.DB, me);
  if (!person) return no(409, "no-journey");
  switch (path) {
    case "/api/here": // the phone says where it is and which language it shows
      if (isZone(body.zone)) await data.arriveIn(env.DB, person, body.zone, Date.now());
      if (body.lang) await env.DB.prepare("UPDATE person SET lang = ? WHERE id = ?").bind(pickLang(String(body.lang)), me).run();
      return Response.json({ ok: true });
    case "/api/remind": {
      const time = body.time === null ? null : String(body.time);
      if (time !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return no(400, "time");
      const s = body.subscription as Subscription | undefined;
      if (s) {
        if (!isPushService(String(s.endpoint)) || !s.keys?.p256dh || !s.keys.auth) return no(400, "device");
        await data.addDevice(env.DB, me, s);
      }
      await data.setReminder(env.DB, person, time);
      return Response.json({ ok: true });
    }
    case "/api/follow": {
      const road = await data.roadAt(env.DB, String(body.slug));
      if (!road || (await isBlocked(env.DB, road.person.id, me))) return no(404, "road");
      await data.setFollow(env.DB, me, road.journey, body.on !== false);
      return Response.json({ ok: true });
    }
  }

  const mine = await data.roadOf(env.DB, me);
  if (!mine) return no(409, "no-journey");
  switch (path) {
    case "/api/missed":
      if (!isDay(body.day)) return no(400, "day");
      return (await data.missDay(env.DB, mine, body.day)) ? Response.json({ ok: true }) : no(409, "day");
    case "/api/uncheer":
      await eraseVoices(env, [await data.removeCheer(env.DB, mine.journey.id, String(body.id))]);
      return Response.json({ ok: true });
    case "/api/address":
      return Response.json({ slug: await data.newAddress(env.DB, mine.journey.id) });
  }
  return (await handleGates(env, path, body, mine, url.origin)) ?? no(404, "address");
}

async function start(env: Env, me: string, body: Record<string, unknown>): Promise<Response> {
  const habit = text(body.habit, 80);
  const name = text(body.name, 40);
  const known = await data.personOf(env.DB, me);
  if (!habit || (!name && !known) || !isZone(body.zone)) return no(400, "words");
  if (!known) await data.savePerson(env.DB, me, name, pickLang(String(body.lang)), body.zone);
  const from = typeof body.from === "string" ? await data.roadAt(env.DB, body.from) : null;
  const inviter = from && from.person.id !== me && !(await isBlocked(env.DB, from.person.id, me)) ? from : null;
  const road = await data.startJourney(env.DB, me, habit, Date.now(), inviter?.journey.id ?? null);
  const circle = typeof body.circle === "string" ? await circleBy(env.DB, body.circle) : null;
  if (circle) await joinCircle(env.DB, circle, me);
  // Whoever invited you and you see each other's roads from the start.
  if (inviter) {
    await data.setFollow(env.DB, me, inviter.journey, true);
    await data.setFollow(env.DB, inviter.person.id, road.journey, true);
  }
  return Response.json({ slug: road.journey.slug });
}

async function log(request: Request, env: Env, me: string): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const date = form?.get("day");
  if (!form || !isDay(date)) return no(400, "day");
  let mine = await data.roadOf(env.DB, me);
  if (!mine) return no(409, "no-journey");
  const zone = form.get("zone");
  if (isZone(zone)) mine = { ...mine, person: await data.arriveIn(env.DB, mine.person, zone, Date.now()) };

  const files = await photosIn(form);
  if (files === "bad") return no(400, "photo");
  const line = text(form.get("line"), 280);
  if (!files && !line && !mine.days.some((d) => d.date === date && d.photo)) return no(400, "empty");

  const photo = files ? await keepPhoto(env, files) : null;
  const result = await data.logDay(env.DB, mine, { date, line, photo, madeAt: Number(form.get("madeAt")) || Date.now() });
  if (!result.ok) {
    if (photo) await erase(env, [photo]);
    return no(409, result.why);
  }
  if (result.oldPhoto) await erase(env, [result.oldPhoto]);
  return Response.json({ number: result.number, slug: result.road.journey.slug, complete: result.road.standing.complete });
}

/** The three copies of a photo from a form, nothing, or "bad" when they are not what the app sends. */
export async function photosIn(form: FormData): Promise<Record<Size, Blob> | null | "bad"> {
  const files = {} as Record<Size, Blob>;
  for (const size of Object.keys(SIZES) as Size[]) {
    const file = form.get(size) as File | string | null;
    if (!file || typeof file === "string") continue;
    const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
    if (file.size > SIZES[size] || head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return "bad";
    files[size] = file;
  }
  const sent = Object.keys(files).length;
  return sent === 3 ? files : sent ? "bad" : null;
}

export async function keepPhoto(env: Env, files: Record<Size, Blob>): Promise<string> {
  const photo = data.randomId();
  await Promise.all(
    Object.entries(files).map(([size, file]) =>
      env.MEDIA.put(`photos/${photo}/${size}.jpg`, file, { httpMetadata: { contentType: "image/jpeg" } }),
    ),
  );
  return photo;
}

async function cheer(request: Request, env: Env, me: string | null): Promise<Response> {
  // A voice note comes as a form, written words as plain data.
  const form = request.headers.get("content-type")?.startsWith("multipart/form-data") ? await request.formData().catch(() => null) : null;
  const body: Record<string, unknown> = form ? Object.fromEntries(form) : await request.json<Record<string, unknown>>().catch(() => ({}));
  const said = form ? "" : text(body.words, 200);
  const person = me ? await data.personOf(env.DB, me) : null;
  const name = person?.name ?? text(body.name, 40);
  if ((!said && !form) || !name || !isDay(body.day)) return no(400, "words");
  const from = request.headers.get("cf-connecting-ip") ?? "here";
  if (!(await take(env.DB, `cheer:${me ?? from}`, 30, 3600))) return no(429, "slow-down");
  if (!person && !(await isHuman(env, String(body.check ?? ""), from))) return no(403, "check");
  const road = await data.roadAt(env.DB, String(body.slug));
  if (!road || !road.days.some((d) => d.date === body.day) || (await isBlocked(env.DB, road.person.id, me))) return no(404, "day");
  const kept = form && (await keepVoice(env, form.get("sound"), "cheer"));
  if (form && !kept) return no(400, "sound");
  // Written down as well, so it can stand in the margin of the book.
  const words = kept ? text(await hear(env, kept.sound), 400) : said;
  const sent = await data.addCheer(env.DB, { journeyId: road.journey.id, date: body.day, personId: person?.id ?? null, name, words, voice: kept?.id });
  return Response.json(sent);
}

async function isHuman(env: Env, token: string, ip: string): Promise<boolean> {
  if (!token) return false;
  const answer = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, ...(ip !== "here" && { remoteip: ip }) }),
  });
  return !!(await answer.json<{ success: boolean }>().catch(() => null))?.success;
}

async function showPhoto(request: Request, env: Env, id: string, size: Size): Promise<Response> {
  const object = await env.MEDIA.get(`photos/${id}/${size}.jpg`, { onlyIf: request.headers });
  if (!object) return new Response("Not found", { status: 404 });
  // The address is long and random and only appears on the road it belongs to.
  const headers = { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", ETag: object.httpEtag, "X-Robots-Tag": "noindex" };
  return "body" in object && object.body ? new Response(object.body as ReadableStream, { headers }) : new Response(null, { status: 304, headers });
}

export async function erase(env: Env, photos: string[]): Promise<void> {
  const keys = photos.flatMap((id) => Object.keys(SIZES).map((size) => `photos/${id}/${size}.jpg`));
  for (let i = 0; i < keys.length; i += 1000) await env.MEDIA.delete(keys.slice(i, i + 1000));
}
