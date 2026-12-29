import { esc } from "../../app/book/safe.ts";
import { numberOf } from "../../app/days/rules.ts";
import { bookWords } from "../../app/i18n/book.ts";
import { personOf, roadAt, type Person, type Road } from "../data.ts";
import { streamOf, zip, type ZipEntry } from "./zip.ts";

type Row = Record<string, any>;
const ENDINGS: Record<string, string> = { "audio/mp4": "m4a", "audio/webm": "webm", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav" };

/** Everything a person kept, as one ZIP: a page to read, the data for other programs, photos and recordings. */
export async function everything(env: Env, me: string, origin: string): Promise<Response> {
  const { DB } = env;
  const person = await personOf(DB, me);
  if (!person) return Response.json({ why: "no-journey" }, { status: 409 });
  const all = async (sql: string) => (await DB.prepare(sql).bind(me).all<Row>()).results;
  const mine = "journey_id IN (SELECT id FROM journey WHERE person_id = ?)";
  const [journeys, journals, cheers, witnesses, sent, following, circles, user] = await Promise.all([
    all("SELECT * FROM journey WHERE person_id = ? ORDER BY made_at"),
    all(`SELECT * FROM journal WHERE ${mine} ORDER BY first, stage`),
    all(`SELECT journey_id, date, name, words, voice, made_at FROM cheer WHERE ${mine} ORDER BY made_at`),
    all(`SELECT journey_id, name, words, signed_at FROM witness WHERE ${mine} ORDER BY made_at`),
    all("SELECT date, words, made_at FROM cheer WHERE person_id = ? ORDER BY made_at"),
    all("SELECT person.name, journey.habit FROM follow JOIN journey ON journey.id = follow.journey_id JOIN person ON person.id = journey.person_id WHERE follow.person_id = ?"),
    all("SELECT circle.name FROM circle_member JOIN circle ON circle.id = circle_member.circle_id WHERE circle_member.person_id = ?"),
    DB.prepare('SELECT email FROM "user" WHERE id = ?').bind(me).first<{ email: string }>(),
  ]);
  const roads = (await Promise.all(journeys.map((j) => roadAt(DB, j.slug)))).filter((r) => r !== null);

  async function* entries(): AsyncGenerator<ZipEntry> {
    const names = new Map<string, string>();
    const load = async (key: string) => {
      const object = await env.MEDIA.get(key);
      return object && { bytes: new Uint8Array(await object.arrayBuffer()), type: object.httpMetadata?.contentType?.split(";")[0] ?? "" };
    };
    for (const [r, road] of roads.entries())
      for (const day of road.days) {
        const photo = day.photo && (await load(`photos/${day.photo}/print.jpg`));
        if (!photo) continue;
        const name = `photos/${roads.length > 1 ? `${r + 1}-` : ""}${day.date}.jpg`;
        names.set(day.photo!, name);
        yield { name, bytes: photo.bytes };
      }
    for (const { voice, date, first, stage } of [...journals, ...cheers]) {
      const sound = voice && (await load(`voices/${voice}`));
      if (!sound) continue;
      const name = `voices/${stage ? `journal-${first}-${stage}` : `cheer-${date}-${names.size}`}.${ENDINGS[sound.type] ?? "audio"}`;
      names.set(voice, name);
      yield { name, bytes: sound.bytes };
    }
    const encode = (words: string) => new TextEncoder().encode(words);
    yield { name: "index.html", bytes: encode(readable(person!, roads, journals, cheers, names)) };
    const file = (id: string | null) => (id && names.get(id)) ?? null;
    const data = {
      person: { name: person!.name, email: user?.email, language: person!.lang, timeZone: person!.zone, remindAt: person!.remind_at },
      roads: roads.map((road) => {
        const { id, person_id, slug, lit_by, ...journey } = road.journey as Row;
        const own = (rows: Row[]) => rows.filter((x) => x.journey_id === id).map(({ journey_id, ...rest }) => ("voice" in rest ? { ...rest, voice: file(rest.voice) } : rest));
        return { ...journey, link: `${origin}/r/${slug}`, days: road.days.map((d) => ({ ...d, photo: file(d.photo) })), missed: road.missed, journals: own(journals), cheers: own(cheers), witnesses: own(witnesses) };
      }),
      cheersSent: sent, following, circles: circles.map((c) => c.name),
    };
    yield { name: "data.json", bytes: encode(JSON.stringify(data, null, 2)) };
  }

  return new Response(streamOf(zip(entries())), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="100-day-challenge.zip"', "Cache-Control": "private, no-store" },
  });
}

/** A plain page that opens anywhere, also in ten years. */
function readable(person: Person, roads: Road[], journals: Row[], cheers: Row[], names: Map<string, string>): string {
  const t = bookWords[person.lang].everything;
  const lines = (words: string) => esc(words).replace(/\n+/g, "<br>");
  const sound = (id: string | null) => (id && names.has(id) ? `<p><a href="${esc(names.get(id)!)}">${t.recording}</a></p>` : "");
  const parts = roads.map((road) => {
    const own = (rows: Row[]) => rows.filter((x) => x.journey_id === road.journey.id);
    const days = road.days.map((d) => `<article><h3>${t.day} ${numberOf(d.date, road.standing.attempts)?.number} · ${d.date}</h3>
${d.photo && names.has(d.photo) ? `<img src="${names.get(d.photo)}" alt="" loading="lazy">` : ""}<p>${lines(d.line)}</p>
${own(cheers).filter((c) => c.date === d.date).map((c) => `<p><b>${esc(c.name)}</b>: ${lines(c.words)}</p>${sound(c.voice)}`).join("")}</article>`);
    const written = own(journals).map((j) => `<article><h3>${t.journal(j.stage)} · ${j.first}</h3><p>${lines(j.words)}</p>${sound(j.voice)}</article>`);
    return `<h2>${esc(road.journey.habit)}</h2>${written.join("")}${days.join("")}`;
  });
  return `<!doctype html><html lang="${person.lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t.fileTitle}</title>
<style>body{max-width:42rem;margin:2rem auto;padding:0 1rem;font:1.1rem/1.5 Georgia,serif;color:#241a12;background:#f7efdc}img{max-width:100%}h1,h2{color:#8f2a1b}h3{color:#1b4a63}article{margin:2rem 0}</style>
<h1>${t.fileTitle}</h1><p>${esc(person.name)}</p>${parts.join("")}</html>`;
}
