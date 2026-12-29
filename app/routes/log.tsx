import { useEffect, useRef, useState, type FormEvent } from "react";
import { redirect } from "react-router";
import type { Route } from "./+types/log";
import { roadOf, zonesOf } from "../../workers/data.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { keepDay, send } from "../days/outbox.ts";
import type { Photos } from "../days/photo.ts";
import { show, useOwnRoad } from "../days/view.ts";
import { useWords } from "../i18n/index.ts";
import { BackBar } from "../parts/nav.tsx";
import { PhotoAndLine } from "../parts/photo-line.tsx";

export async function loader({ context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) throw redirect("/in");
  const now = Date.now();
  const road = await roadOf(env.DB, me, now);
  if (!road) throw redirect("/start");
  return { ...show(road, zonesOf(road.person, now), now), minimum: road.journey.minimum };
}

export default function Log({ loaderData }: Route.ComponentProps) {
  const { t, lang } = useWords();
  const { standing: s } = useOwnRoad(loaderData);
  const [photos, setPhotos] = useState<Photos | null>(null);
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(true); // until the page can really save
  useEffect(() => setBusy(false), []);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const ask = useRef<HTMLDialogElement>(null);
  const { next } = s;

  if (!next && !saving) return <main className="page"><BackBar to="/" /><p>{t.log.nothing}</p></main>;
  const late = !!next && next.day < s.today;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!next || saving) return;
    if (!photos && !line.trim()) return setProblem(t.log.needed);
    setSaving(true);
    setProblem("");
    const entry = { day: next.day, line: line.trim(), photos, madeAt: Date.now() };
    const kept = await keepDay(entry).then(() => true, () => false); // private windows may refuse to store
    const result = await send(entry);
    if (result.state === "sent" || (kept && (result.state === "waiting" || result.state === "signed-out"))) {
      return location.replace(`/?lit=${entry.day}`);
    }
    setSaving(false);
    setProblem(result.state === "too-late" ? t.log.tooLate : t.log.failed);
  }

  async function missed() {
    ask.current?.close();
    if (!next) return;
    const { ok } = await post("/api/missed", { day: next.day });
    if (ok) location.replace("/");
    else setProblem(t.settings.failed);
  }

  return (
    <main className="page log">
      <BackBar to="/" />
      <form className="stack roomy" onSubmit={save}>
        <header className="stack">
          <h1>{late ? t.log.lateTitle(next!.number) : t.log.title(next?.number ?? 1)}</h1>
          <p className="soft">
            {late ? t.log.lateHint(new Date(`${next!.day}T12:00:00Z`).toLocaleDateString(lang, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })) : loaderData.habit}
          </p>
        </header>
        {loaderData.minimum && <p className="soft">{t.oath.minimumToday(loaderData.minimum)}</p>}
        <PhotoAndLine photos={photos} line={line} onPhotos={setPhotos} onLine={setLine} onBusy={setBusy} />
        <p role="alert">{problem}</p>
        <button className="button" disabled={busy || saving}>{saving ? t.log.saving : late ? t.log.saveLate : t.log.save}</button>
        {s.current && <button type="button" className="plain" onClick={() => ask.current?.showModal()}>{t.log.didnt}</button>}
      </form>
      <dialog ref={ask} aria-labelledby="ask">
        <div className="stack">
          <h2 id="ask">{t.log.didntAsk}</h2>
          <p>{t.log.didntText}</p>
          <button type="button" className="button" onClick={() => ask.current?.close()}>{t.log.didntNo}</button>
          <button type="button" className="button quiet" onClick={missed}>{t.log.didntYes}</button>
        </div>
      </dialog>
    </main>
  );
}
