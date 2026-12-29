/**
 * Days are saved on the phone first and sent afterwards, so a bad connection
 * never costs anyone a day. One entry per date; saving again replaces it.
 */
import { zoneHere } from "./here.ts";
import type { Photos } from "./photo.ts";
import type { Day } from "./rules.ts";

export type Entry = { day: Day; line: string; photos: Photos | null; madeAt: number };
export type Draft = { habit: string; from: string | null; circle?: string | null; line: string; photos: Photos | null; name: string; email: string; madeAt: number; step: number };
type Stores = { days: Entry; draft: Draft };

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const asked = indexedDB.open("road", 1);
    asked.onupgradeneeded = () => {
      asked.result.createObjectStore("days", { keyPath: "day" });
      asked.result.createObjectStore("draft");
    };
    asked.onsuccess = () => done(asked.result);
    asked.onerror = () => fail(asked.error);
  });
}

async function use<S extends keyof Stores, T>(store: S, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((done, fail) => {
      const change = db.transaction(store, mode);
      const asked = work(change.objectStore(store));
      change.oncomplete = () => done(asked.result);
      change.onerror = change.onabort = () => fail(change.error);
    });
  } finally {
    db.close();
  }
}

export const keepDay = (entry: Entry) => use("days", "readwrite", (s) => s.put(entry));
export const waitingDays = () => use("days", "readonly", (s) => s.getAll() as IDBRequest<Entry[]>).catch(() => [] as Entry[]);
const dropDay = (day: Day) => use("days", "readwrite", (s) => s.delete(day));

export const readDraft = () => use("draft", "readonly", (s) => s.get("me") as IDBRequest<Draft | undefined>).catch(() => undefined);
export const keepDraft = (draft: Draft) => use("draft", "readwrite", (s) => s.put(draft, "me")).catch(() => undefined);
export const dropDraft = () => use("draft", "readwrite", (s) => s.delete("me")).catch(() => undefined);

export async function forgetEverything(): Promise<void> {
  await Promise.all([
    use("days", "readwrite", (s) => s.clear()).catch(() => {}),
    dropDraft(),
    caches?.delete("pages").catch(() => {}),
  ]);
}

export type Sent = { state: "sent"; number: number; slug: string } | { state: "waiting" | "signed-out" | "too-late" | "failed" };

export async function send(entry: Entry): Promise<Sent> {
  const form = new FormData();
  form.set("day", entry.day);
  form.set("line", entry.line);
  form.set("madeAt", String(entry.madeAt));
  form.set("zone", zoneHere());
  for (const [size, blob] of Object.entries(entry.photos ?? {})) form.set(size, blob, `${size}.jpg`);
  const response = await fetch("/api/log", { method: "POST", body: form }).catch(() => null);
  if (!response || response.status >= 500) return { state: "waiting" };
  if (response.ok) {
    await dropDay(entry.day);
    return { state: "sent", ...(await response.json<{ number: number; slug: string }>()) };
  }
  if (response.status === 401) return { state: "signed-out" };
  const { why } = await response.json<{ why: string }>().catch(() => ({ why: "" }));
  // The rules said no, so waiting longer cannot help.
  if (why === "too-late" || why === "complete") {
    await dropDay(entry.day);
    return { state: "too-late" };
  }
  return { state: "failed" };
}

let sending: Promise<Sent[]> | null = null;
/** Sends whatever is still on the phone, oldest first. */
export function sendWaiting(): Promise<Sent[]> {
  sending ??= (async () => {
    const results: Sent[] = [];
    for (const entry of (await waitingDays()).sort((a, b) => (a.day < b.day ? -1 : 1))) {
      const result = await send(entry);
      results.push(result);
      if (result.state === "waiting" || result.state === "signed-out") break;
    }
    return results;
  })().finally(() => { sending = null; });
  return sending;
}

/** Keeps the road, the log page and the code they need, so both open without a connection. */
export async function keepPages(): Promise<void> {
  if (!("caches" in window) || !navigator.serviceWorker) return;
  const [pages, files] = await Promise.all([caches.open("pages"), caches.open("files")]);
  await Promise.all(["/", "/log"].map(async (path) => {
    const page = await fetch(path);
    if (!page.ok || page.redirected) return;
    const copy = page.clone();
    const needed = new Set((await page.text()).match(/\/assets\/[\w./-]+\.(?:js|css)/g));
    await Promise.all([...needed].map(async (file) => { if (!(await files.match(file, { ignoreVary: true }))) await files.add(file); }));
    // The page goes in last, so a kept page always has its code.
    await pages.put(path, copy);
  }));
}
