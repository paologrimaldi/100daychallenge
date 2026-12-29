import { useEffect, useState, type FormEvent } from "react";
import { post } from "../days/here.ts";
import { useWords } from "../i18n/index.ts";

type Stage = "checking" | "install" | "unsupported" | "denied" | "ready";

function stageNow(): Stage {
  const standalone = matchMedia("(display-mode: standalone)").matches;
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (apple && !standalone) return "install";
  if (!("PushManager" in window) || !("serviceWorker" in navigator)) return "unsupported";
  return Notification.permission === "denied" ? "denied" : "ready";
}

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export function Reminder({ time: saved }: { time: string | null }) {
  const { t } = useWords();
  const [stage, setStage] = useState<Stage>("checking");
  const [on, setOn] = useState(saved);
  const [time, setTime] = useState(saved ?? "19:00");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  useEffect(() => { setStage(stageNow()); navigator.serviceWorker?.register("/sw.js").catch(() => {}); }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    // Asked straight from the tap, which iPhone requires.
    const answer = await Notification.requestPermission();
    if (answer !== "granted") return setStage(stageNow());
    setBusy(true);
    setSaid("");
    try {
      const registration = await navigator.serviceWorker.ready;
      const { key } = await (await fetch("/api/push-key")).json<{ key: string }>();
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
      const { ok } = await post("/api/remind", { time, subscription });
      if (!ok) throw new Error("refused");
      setOn(time);
      setSaid(t.settings.saved);
    } catch {
      setSaid(t.settings.failed);
    }
    setBusy(false);
  }

  async function off() {
    const { ok } = await post("/api/remind", { time: null });
    if (ok) setOn(null);
    setSaid(ok ? "" : t.settings.failed);
  }

  return (
    <section className="stack">
      <h2>{t.settings.reminder}</h2>
      {on && <p>{t.settings.on(on)}</p>}
      {stage === "install" && <><p>{t.reminders.install}.</p><p className="soft">{t.reminders.installSteps}</p></>}
      {stage === "unsupported" && <p>{t.reminders.unsupported}</p>}
      {stage === "denied" && <p>{t.reminders.denied}</p>}
      {stage === "ready" && (
        <form className="stack" onSubmit={save}>
          <label className="field"><span>{t.settings.time}</span><input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></label>
          <button className="button quiet" disabled={busy}>{t.settings.save}</button>
        </form>
      )}
      {on && <button type="button" className="plain" onClick={off}>{t.settings.off}</button>}
      <p role="status">{said}</p>
    </section>
  );
}
