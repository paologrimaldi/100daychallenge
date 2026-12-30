import { useEffect, useRef, useState } from "react";
import { redirect, useRevalidator } from "react-router";
import type { Route } from "./+types/book";
import { paperFor, type Paper } from "../book/contents.ts";
import { contentsOf, markOf } from "../../workers/book/contents.ts";
import { ownRoad } from "../../workers/book/api.ts";
import { booksOf, underWay } from "../../workers/book/order.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { useBookWords } from "../i18n/book.ts";
import { langOf, useWords } from "../i18n/index.ts";
import { Tabs } from "../parts/nav.tsx";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) throw redirect("/in");
  const road = await ownRoad(env.DB, me, new URL(request.url).searchParams.get("road"));
  if (!road) throw redirect((await ownRoad(env.DB, me, null)) ? "/book" : "/start");
  const [contents, books, others] = await Promise.all([
    contentsOf(env.DB, road),
    booksOf(env.DB, road.journey.id),
    env.DB.prepare("SELECT slug, habit FROM journey WHERE person_id = ? AND id <> ? ORDER BY made_at DESC").bind(me, road.journey.id).all<{ slug: string; habit: string }>(),
  ]);
  const ready = books.filter((b) => b.state === "ready");
  const newest = ready[0];
  const paper = newest?.paper ?? paperFor(road.person.zone);
  return {
    slug: road.journey.slug, complete: contents.complete, written: contents.days.length, paper, latest: Math.max(0, ...contents.days.map((d) => d.number)),
    hasBefore: contents.earlierTries > 0,
    noJournal: contents.complete && !contents.chapters[10],
    // Compared in the language and on the paper it was printed in, so switching either is not a change.
    changed: !!newest && newest.mark !== (await markOf(contents, newest.paper, newest.lang)),
    newest: newest ? { paper: newest.paper, lang: newest.lang } : null,
    making: books.some((b) => underWay(b)),
    failed: !!books[0] && books[0].state !== "ready" && !underWay(books[0]),
    versions: ready.map(({ id, version, pages, bytes, made_at }) => ({ id, version, pages: pages ?? 0, bytes: bytes ?? 0, made_at })),
    zone: road.person.zone, lang: langOf(request), others: others.results,
  };
}

export default function Book({ loaderData: d }: Route.ComponentProps) {
  const { t: app, lang } = useWords();
  const t = useBookWords();
  const { revalidate } = useRevalidator();
  const frame = useRef<HTMLIFrameElement>(null);
  const [place, setPlace] = useState<{ at: number; of: number } | null>(null);
  const [paper, setPaper] = useState<Paper>(d.paper);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const tell = (message: object) => frame.current?.contentWindow?.postMessage(message, location.origin);
  useEffect(() => {
    const hear = ({ origin, source, data }: MessageEvent) => {
      if (origin === location.origin && source === frame.current?.contentWindow && data?.book === "page") setPlace({ at: data.at, of: data.of });
    };
    addEventListener("message", hear);
    tell({ ask: true }); // it may have been ready before this page was
    return () => removeEventListener("message", hear);
  }, []);
  useEffect(() => {
    if (!d.making) return;
    const timer = setInterval(() => { if (!document.hidden) revalidate(); }, 5000);
    return () => clearInterval(timer);
  }, [d.making, revalidate]);

  async function make() {
    setBusy(true);
    setProblem("");
    const { ok, status } = await post("/api/book/order", { road: d.slug, paper, lang });
    await revalidate();
    setBusy(false);
    if (!ok) setProblem(status === 429 ? t.tooMany : t.failed);
  }

  const places: [string, string][] = [
    ["cover", t.cover], ["oath", t.print.oath], ...(d.hasBefore ? [["before", t.print.before] as [string, string]] : []), ["map", t.print.mapTitle],
    ...(d.latest ? [[`day-${d.latest}`, t.today] as [string, string]] : []),
    ...Array.from({ length: 10 }, (_, i): [string, string] => [`stage-${i + 1}`, t.print.stage(i + 1)]), ["end", t.last],
  ];
  const same = d.newest && !d.changed && d.newest.paper === paper && d.newest.lang === lang;
  const size = (bytes: number) => (bytes / 1e6).toLocaleString(lang, { maximumFractionDigits: bytes < 1e7 ? 1 : 0 });
  const when = (at: number) => new Date(at).toLocaleDateString(lang, { day: "numeric", month: "long", timeZone: d.zone });

  return (
    <main className="page roomy">
      <Tabs here="book" />
      <header className="stack"><h1>{t.title}</h1><p className="soft">{t.filled(d.written)}</p></header>
      <section className="book" aria-label={t.frame}>
        <iframe ref={frame} title={t.frame} data-paper={paper} src={`/api/book/preview?road=${d.slug}&paper=${paper}&lang=${lang}`} />
        <div className="turn">
          <button type="button" aria-label={t.prev} disabled={!place || place.at === 0} onClick={() => tell({ turn: -1 })}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 4L7 12L15 20" /></svg>
          </button>
          <span className="soft">{place ? t.page(place.at + 1, place.of) : ""}</span>
          <button type="button" aria-label={t.next} disabled={!place || place.at === place.of - 1} onClick={() => tell({ turn: 1 })}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 4L17 12L9 20" /></svg>
          </button>
        </div>
        <label className="field">
          <select aria-label={t.jump} value="" onChange={(e) => tell({ go: e.target.value })}>
            <option value="" disabled hidden>{t.jump}</option>
            {places.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </section>

      {d.versions.length > 0 && (
        <section className="stack">
          <h2>{t.versions}</h2>
          <ul className="cheers">
            {d.versions.map((v, i) => (
              <li key={v.id}>
                <p><strong>{t.version(v.version)}</strong><br /><span className="soft">{t.about(when(v.made_at), v.pages, size(v.bytes))}</span></p>
                <a className={i ? "button quiet" : "button"} style={{ flex: "none" }} href={`/api/book/${v.id}.pdf`} download aria-label={t.downloadOf(v.version)}>{t.download}</a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="stack">
        <h2>{t.pdfTitle}</h2>
        {!d.complete && <p className="soft">{t.pdfLater}</p>}
        <fieldset className="choice" disabled={d.making}>
          <legend>{t.paper}</legend>
          {(["letter", "a4"] as const).map((p) => (
            <label key={p}><input type="radio" name="paper" checked={paper === p} onChange={() => setPaper(p)} /><span>{t[p]}</span></label>
          ))}
        </fieldset>
        {d.complete && (
          <>
            {d.changed && <p>{t.changed}</p>}
            {d.noJournal && !d.making && <p className="soft">{t.noJournal}</p>}
            {!same && !d.making && <button type="button" className={d.versions.length ? "button quiet" : "button"} disabled={busy} onClick={make}>{d.versions.length ? t.remake : t.make}</button>}
          </>
        )}
        <p role="status">{d.making ? t.making : ""}</p>
        <p role="alert">{problem || (d.failed && !d.making && !busy ? t.failed : "")}</p>
      </section>

      <section className="stack thanks">
        <h2>{t.thanks.title}</h2>
        <p>{t.thanks.text}</p>
        <a className="button" href="https://buymeacoffee.com/paologrimaldi" target="_blank" rel="noopener">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5ZM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2.5M12.5 3v2.5" /></svg>
          {t.thanks.give}
        </a>
      </section>

      {d.others.length > 0 && (
        <section className="stack">
          <h2>{t.others}</h2>
          {d.others.map((o) => <a key={o.slug} className="button quiet" href={`/book?road=${o.slug}`}>{o.habit}</a>)}
        </section>
      )}
    </main>
  );
}
