import { useEffect, useRef, useState, type FormEvent } from "react";
import { redirect } from "react-router";
import type { Route } from "./+types/gate";
import { roadOf } from "../../workers/data.ts";
import { gateAt, journalAt, type Mood } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { useWords } from "../i18n/index.ts";
import { MoodPicker } from "../parts/mood.tsx";
import { BackBar } from "../parts/nav.tsx";
import { Player, Recorder, type Sound } from "../parts/recorder.tsx";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) throw redirect("/in");
  const road = await roadOf(env.DB, me);
  if (!road) throw redirect("/start");
  const gate = gateAt(road.standing, Number(params.stage), new URL(request.url).searchParams.get("first"));
  if (!gate) throw redirect("/");
  const j = await journalAt(env.DB, road.journey.id, gate);
  return {
    gate, slug: road.journey.slug, reason: road.journey.reason, minimum: road.journey.minimum,
    journal: j && { words: j.words, mood: j.mood, voice: j.voice, shared: !!j.shared },
  };
}

type Saving = "idle" | "sending" | "written" | "notWritten" | "failed";

export default function GatePage({ loaderData: d }: Route.ComponentProps) {
  const { t } = useWords();
  const { stage, first, date } = d.gate;
  const [words, setWords] = useState(d.journal?.words ?? "");
  const [mood, setMood] = useState<Mood | null>(d.journal?.mood ?? null);
  const [shared, setShared] = useState(d.journal?.shared ?? false);
  const [voice, setVoice] = useState(d.journal?.voice ?? null);
  const [saving, setSaving] = useState<Saving>("idle");
  const [busy, setBusy] = useState(true);
  useEffect(() => setBusy(false), []);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);
  const unsent = useRef<Sound | null>(null);
  const at = { stage, first };

  const write = (heard: string | null) => {
    if (heard) setWords((old) => (old.trim() ? `${old.trim()}\n\n${heard}` : heard));
    setSaving(heard ? "written" : "notWritten");
  };

  // Sent the moment it ends, so closing the page afterwards loses nothing.
  async function upload(sound: Sound) {
    unsent.current = sound;
    setSaving("sending");
    const form = new FormData();
    form.set("stage", String(stage));
    form.set("first", first);
    form.set("seconds", String(sound.seconds));
    form.set("sound", sound.blob, "voice");
    const answer = await fetch("/api/journal/voice", { method: "POST", body: form }).catch(() => null);
    if (!answer?.ok) return setSaving("failed");
    unsent.current = null;
    const kept = await answer.json<{ voice: string; heard: string | null }>();
    setVoice(kept.voice);
    write(kept.heard);
  }

  async function hearAgain() {
    setSaving("sending");
    const { ok, data } = await post("/api/journal/hear", at);
    write(ok ? data.heard : null);
  }

  async function silence() {
    if ((await post("/api/journal/silence", at)).ok) { setVoice(null); setSaving("idle"); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!words.trim() && !mood && !voice) return setProblem(t.gate.empty);
    setBusy(true);
    setProblem("");
    const { ok } = await post("/api/journal", { ...at, words, mood, shared });
    setBusy(false);
    if (!ok) return setProblem(t.gate.failed);
    setDone(true);
    window.scrollTo(0, 0);
  }

  if (done) {
    const why = mood === "hard" && d.reason;
    return (
      <main className="page roomy gate-page">
        <BackBar to="/" />
        {why ? (
          <section className="stack roomy">
            <h1>{t.gate.whyTitle}</h1>
            <blockquote className="oath-words">{d.reason}</blockquote>
            {d.minimum && <p><span className="soft">{t.gate.leastTitle}</span><br />{d.minimum}</p>}
          </section>
        ) : <h1>{t.gate.saved}</h1>}
        <div className="stack">
          <a className="button" href="/">{t.gate.onward}</a>
          <a className="button quiet numbered" href={`/r/${d.slug}/${date}`}>{t.gate.shareDay(stage * 10)}</a>
          <button type="button" className="plain" onClick={() => setDone(false)}>{t.gate.edit}</button>
        </div>
      </main>
    );
  }

  const sending = saving === "sending";
  return (
    <main className="page gate-page">
      <BackBar to="/" />
      <form className="stack roomy" onSubmit={save}>
        <header className="stack">
          <h1>{t.gate.title(stage)}</h1>
          <p>{t.gate.ask(stage * 10 - 9, stage * 10)}</p>
          <p className="soft">{t.gate.ideas}</p>
        </header>
        <Recorder most={180} again={!!voice} disabled={sending} onSound={upload} />
        <div className="stack">
          <p role="status">{sending ? t.voice.saving : saving === "written" ? t.voice.written : saving === "notWritten" ? t.voice.notWritten : saving === "failed" ? t.voice.failed : ""}</p>
          {saving === "failed" && <button type="button" className="button quiet" onClick={() => unsent.current && upload(unsent.current)}>{t.voice.retry}</button>}
          {saving === "notWritten" && <button type="button" className="button quiet" onClick={hearAgain}>{t.voice.tryWriting}</button>}
          {voice && (
            <>
              <Player voice={voice} label={t.voice.yours} />
              <button type="button" className="plain" disabled={sending} onClick={silence}>{t.voice.remove}</button>
            </>
          )}
        </div>
        <label className="field">
          <span>{t.gate.words}</span>
          <textarea rows={7} readOnly={busy} maxLength={6000} value={words} placeholder={t.gate.wordsHint} onChange={(e) => setWords(e.target.value)} />
        </label>
        <div className="stack"><MoodPicker mood={mood} onMood={setMood} /><p className="soft">{t.mood.hint}</p></div>
        <label className="switch">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          <span>{t.gate.share}<span className="soft">{t.gate.private}</span></span>
        </label>
        <p role="alert">{problem}</p>
        <button className="button" disabled={busy || sending}>{t.gate.save}</button>
      </form>
    </main>
  );
}
