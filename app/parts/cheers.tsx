import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Cheer } from "../../workers/data.ts";
import { post } from "../days/here.ts";
import { useWords } from "../i18n/index.ts";
import { Player, Recorder, type Sound } from "./recorder.tsx";
import { RobotCheck } from "./robot-check.tsx";

/** The owner can delete a cheer, block who sent it, or report it. */
export function CheerList({ cheers, mine, onGone }: { cheers: Cheer[]; mine: boolean; onGone: (id: string) => void }) {
  const { t } = useWords();
  const box = useRef<HTMLDialogElement>(null);
  const [about, setAbout] = useState<Cheer | null>(null);
  const [failed, setFailed] = useState(false);
  const ask = (c: Cheer) => { setAbout(c); setFailed(false); box.current?.showModal(); };

  async function act(path: string) {
    if (!about) return;
    const { ok } = await post(path, { id: about.id });
    setFailed(!ok);
    if (ok) { box.current?.close(); onGone(about.id); }
  }

  return (
    <>
      <ul className="cheers">
        {cheers.map((c) => (
          <li key={c.id}>
            <div className="said"><strong>{c.name}</strong>{c.voice && <Player voice={c.voice} label={t.voice.of(c.name)} />}{c.words && <p>{c.words}</p>}</div>
            {mine && <button type="button" className="plain" aria-label={t.safety.moreOf(c.name)} onClick={() => ask(c)}>{t.safety.more}</button>}
          </li>
        ))}
      </ul>
      {mine && (
        <dialog ref={box} aria-labelledby="about-cheer">
          <div className="stack">
            <h2 id="about-cheer">{about && t.safety.title(about.name)}</h2>
            <button type="button" className="button quiet" onClick={() => act("/api/uncheer")}>{t.safety.remove}</button>
            <button type="button" className="button quiet" onClick={() => act("/api/cheer/report")}>{t.safety.report}</button>
            <p className="soft">{t.safety.reportHint}</p>
            {!!about?.known && <><button type="button" className="button quiet" onClick={() => act("/api/cheer/block")}>{t.safety.block(about.name)}</button><p className="soft">{t.safety.blockHint}</p></>}
            <p role="alert">{failed && t.safety.failed}</p>
            <button type="button" className="plain" onClick={() => box.current?.close()}>{t.safety.cancel}</button>
          </div>
        </dialog>
      )}
    </>
  );
}

export function CheerForm({ slug, day, myName, onSent }: { slug: string; day: string; myName: string | null; onSent: (c: Cheer) => void }) {
  const { t } = useWords();
  const [said, setSaid] = useState("");
  const [name, setName] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [check, setCheck] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const [sound, setSound] = useState<(Sound & { url: string }) | null>(null);
  useEffect(() => { try { setName(localStorage.getItem("cheer-name") ?? ""); } catch { /* private window */ } }, []);
  useEffect(() => () => { if (sound) URL.revokeObjectURL(sound.url); }, [sound]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState("sending");
    try { localStorage.setItem("cheer-name", name); } catch { /* private window */ }
    let sent: Cheer | null = null;
    if (sound) {
      const form = new FormData();
      for (const [key, value] of Object.entries({ slug, day, name, check: check ?? "" })) form.set(key, value);
      form.set("sound", sound.blob, "voice");
      const answer = await fetch("/api/cheer", { method: "POST", body: form }).catch(() => null);
      sent = answer?.ok ? await answer.json<Cheer>() : null;
    } else {
      const { ok, data } = await post("/api/cheer", { slug, day, words: said, name, check });
      sent = ok ? data : null;
    }
    setTurn((n) => n + 1); // a check can be used once
    setCheck(null);
    setState(sent ? "sent" : "failed");
    if (sent) { onSent(sent); setSaid(""); setSound(null); }
  }

  return (
    <form className="stack" onSubmit={submit}>
      {sound
        ? <><Player voice={sound.url} label={t.voice.yours} /><button type="button" className="plain start" onClick={() => setSound(null)}>{t.voice.discard}</button></>
        : (
          <>
            <div className="chips">
              {t.cheer.ready.map((r) => <button key={r} type="button" aria-pressed={said === r} onClick={() => setSaid(r)}>{r}</button>)}
            </div>
            <label className="field"><span>{t.cheer.write}</span><input type="text" maxLength={200} value={said} onChange={(e) => setSaid(e.target.value)} /></label>
            <Recorder most={30} disabled={state === "sending"} onStart={() => setState("idle")} onSound={(s) => setSound({ ...s, url: URL.createObjectURL(s.blob) })} />
          </>
        )}
      {!myName && <label className="field"><span>{t.cheer.name}</span><input type="text" required maxLength={40} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} /></label>}
      {!myName && <RobotCheck key={turn} onPass={setCheck} />}
      <p role="status">{state === "sent" ? t.cheer.sent : state === "failed" ? t.cheer.failed : ""}</p>
      <button className="button" disabled={state === "sending" || (!said.trim() && !sound) || (!myName && (!name.trim() || !check))}>{sound ? t.voice.send : t.cheer.send}</button>
    </form>
  );
}

/** For visitors who see something that should not be there. */
export function ReportPage({ slug, day }: { slug: string; day: string }) {
  const { t } = useWords();
  const [words, setWords] = useState("");
  const [state, setState] = useState<"" | "reported" | "failed">("");
  if (state === "reported") return <p role="status">{t.safety.reported}</p>;
  return (
    <details>
      <summary>{t.safety.reportPage}</summary>
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); setState((await post("/api/report", { slug, day, words })).ok ? "reported" : "failed"); }}>
        <label className="field"><span>{t.safety.reportAsk}</span><textarea rows={2} required maxLength={500} value={words} onChange={(e) => setWords(e.target.value)} /></label>
        <p role="alert">{state === "failed" && t.safety.failed}</p>
        <button className="button quiet" disabled={!words.trim()}>{t.safety.reportSend}</button>
      </form>
    </details>
  );
}
