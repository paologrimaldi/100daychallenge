/** Recordings: checking, storing, playing and writing them down. */
import { randomId } from "./data.ts";

const MODEL = "@cf/openai/whisper-large-v3-turbo";
export const JOURNAL_SECONDS = 180;
export const CHEER_SECONDS = 30;
/** iPhones may record at a higher quality than asked for. */
const LARGEST = { journal: 8_000_000, cheer: 1_500_000 } as const;

/** The kind of sound a file really is, whatever it claims. */
export function soundOf(head: Uint8Array): string | null {
  const text = String.fromCharCode(...head.slice(0, 12));
  if (text.slice(4, 8) === "ftyp") return "audio/mp4";
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "audio/webm";
  if (text.startsWith("OggS")) return "audio/ogg";
  return null;
}

export async function keepVoice(env: Env, file: unknown, kind: keyof typeof LARGEST): Promise<{ id: string; sound: ArrayBuffer } | null> {
  if (!file || typeof file === "string" || !(file as Blob).size || (file as Blob).size > LARGEST[kind]) return null;
  const sound = await (file as Blob).arrayBuffer();
  const contentType = soundOf(new Uint8Array(sound, 0, Math.min(12, sound.byteLength)));
  if (!contentType) return null;
  const id = randomId();
  await env.MEDIA.put(`voices/${id}`, sound, { httpMetadata: { contentType } });
  return { id, sound };
}

/** What was said, or null when it could not be written down. The language is recognised by itself. */
export async function hear(env: Env, sound: ArrayBuffer): Promise<string | null> {
  try {
    const answer = await env.AI.run(
      MODEL,
      // Without these two, silence and pauses come back as invented sentences.
      { audio: Buffer.from(sound).toString("base64"), vad_filter: true, condition_on_previous_text: false },
      { signal: AbortSignal.timeout(60_000) },
    );
    return (answer as { text?: string }).text?.trim() ?? null;
  } catch (error) {
    console.error("voice to text", error);
    return null;
  }
}

export async function eraseVoices(env: Env, ids: (string | null)[]): Promise<void> {
  const keys = ids.filter((id) => id !== null).map((id) => `voices/${id}`);
  for (let i = 0; i < keys.length; i += 1000) await env.MEDIA.delete(keys.slice(i, i + 1000));
}

/** iPhones only play sound that can be asked for in pieces. */
export async function playVoice(request: Request, env: Env, id: string): Promise<Response> {
  const key = `voices/${id}`;
  const about = await env.MEDIA.head(key);
  if (!about) return new Response("Not found", { status: 404 });
  const headers = new Headers({
    "Content-Type": about.httpMetadata?.contentType ?? "application/octet-stream",
    "Cache-Control": "private, max-age=86400", "Accept-Ranges": "bytes", ETag: about.httpEtag,
    "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex",
  });
  const piece = pieceOf(request.headers.get("range"), about.size);
  if (piece === "bad") {
    headers.set("Content-Range", `bytes */${about.size}`);
    return new Response(null, { status: 416, headers });
  }
  const { offset, length } = piece ?? { offset: 0, length: about.size };
  headers.set("Content-Length", String(length));
  if (piece) headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${about.size}`);
  const status = piece ? 206 : 200;
  if (request.method === "HEAD") return new Response(null, { status, headers });
  const object = await env.MEDIA.get(key, { range: { offset, length } });
  return object ? new Response(object.body as ReadableStream, { status, headers }) : new Response("Not found", { status: 404 });
}

export function pieceOf(range: string | null, size: number): { offset: number; length: number } | "bad" | null {
  const asked = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (!asked || (!asked[1] && !asked[2])) return null;
  const offset = asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]));
  const end = asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
  return offset >= size || end < offset ? "bad" : { offset, length: end - offset + 1 };
}
