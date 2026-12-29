import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useWords } from "../i18n/index.ts";
import { LabPage, Report } from "../lab/ui.tsx";

type Stage = "checking" | "install" | "unsupported" | "ask" | "denied" | "ready";
type State = { state: "none" | "waiting" | "sent" | "refused"; at: number; status: number; detail: string };

const SAVED = "lab-reminder";
const fromBase64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function currentStage(): Stage {
  const standalone = matchMedia("(display-mode: standalone)").matches;
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (apple && !standalone) return "install";
  if (!("PushManager" in window) || !("serviceWorker" in navigator)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" ? "ready" : "ask";
}

export default function LabReminders() {
  const { t, lang } = useWords();
  const [params] = useSearchParams();
  const [stage, setStage] = useState<Stage>("checking");
  const [reminder, setReminder] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [facts, setFacts] = useState<Record<string, unknown>>({});

  const refresh = useCallback(async () => {
    const id = localStorage.getItem(SAVED);
    if (!id) return;
    const response = await fetch(`/api/lab/push/${id}`).catch(() => null);
    if (!response?.ok) return;
    const state: State = await response.json();
    setReminder(state);
    if (state.state === "sent" || state.state === "refused") {
      setFacts((old) => ({ ...old, "push service answered": state.status, "push service said": state.detail }));
    }
  }, []);

  useEffect(() => {
    setStage(currentStage());
    setFacts({
      phone: navigator.userAgent,
      "opened from Home Screen": matchMedia("(display-mode: standalone)").matches,
      permission: "Notification" in window ? Notification.permission : "none",
      "works without a service worker": "pushManager" in window,
    });
    navigator.serviceWorker?.register("/sw.js").catch((e) => setFacts((old) => ({ ...old, "service worker": String(e) })));
    (navigator as any).clearAppBadge?.().catch(() => {});
    refresh();
    const seen = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [refresh]);

  useEffect(() => {
    if (reminder?.state !== "waiting") return;
    const timer = setTimeout(refresh, Math.max(1500, reminder.at - Date.now() + 1500));
    return () => clearTimeout(timer);
  }, [reminder, refresh]);

  async function allow() {
    // Asked directly from the tap, which iPhone requires.
    const answer = await Notification.requestPermission();
    setFacts((old) => ({ ...old, permission: answer }));
    setStage(currentStage());
  }

  async function schedule(delay: number) {
    setFailed(false);
    try {
      const registration = await navigator.serviceWorker.ready;
      const { key }: { key: string } = await (await fetch("/api/lab/push/key")).json();
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(key) }));
      const response = await fetch("/api/lab/push/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription, delay, lang }),
      });
      if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
      const { id, ...state }: State & { id: string } = await response.json();
      localStorage.setItem(SAVED, id);
      setReminder(state);
      setFacts((old) => ({ ...old, "push service": new URL(subscription.endpoint).hostname, problem: undefined }));
    } catch (e) {
      setFailed(true);
      setFacts((old) => ({ ...old, problem: String(e) }));
    }
  }

  const clock = (at: number) =>
    new Date(at).toLocaleTimeString(lang, { hour: "numeric", minute: "2-digit", second: "2-digit" });

  return (
    <LabPage title={t.lab.reminders} why={t.lab.remindersWhy}>
      {params.has("opened") && <p>{t.reminders.opened}</p>}
      {stage === "install" && (
        <section className="stack"><h2>{t.reminders.install}</h2><p>{t.reminders.installSteps}</p></section>
      )}
      {stage === "unsupported" && <p>{t.reminders.unsupported}</p>}
      {stage === "denied" && <p>{t.reminders.denied}</p>}
      {stage === "ask" && <button type="button" className="button" onClick={allow}>{t.reminders.allow}</button>}
      {stage === "ready" && (
        <section className="stack">
          <p>{t.reminders.ready}</p>
          <button type="button" className="button" onClick={() => schedule(60)}>{t.reminders.in60}</button>
          <div className="row">
            <button type="button" className="button quiet" onClick={() => schedule(10)}>{t.reminders.in10}</button>
            <button type="button" className="button quiet" onClick={() => schedule(600)}>{t.reminders.in600}</button>
          </div>
        </section>
      )}
      <div role="status" className="stack">
        {failed && <p>{t.reminders.failed}</p>}
        {reminder?.state === "waiting" && <p>{t.reminders.waiting(clock(reminder.at))}</p>}
        {reminder?.state === "sent" && <p>{t.reminders.sent(clock(reminder.at))}</p>}
        {reminder?.state === "refused" && <p>{t.reminders.refused(reminder.status)}</p>}
      </div>
      <Report facts={facts} />
    </LabPage>
  );
}
