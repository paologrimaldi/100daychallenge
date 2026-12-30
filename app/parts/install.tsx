import { useEffect, useState } from "react";
import { useWords } from "../i18n/index.ts";

type Kind = "safari" | "android" | "samsung" | "inside" | "button";
type Phones = "iphone" | "android";
/** Android offers its own install window once, often before the guide is on screen. */
let offer: any = null;
if (typeof window !== "undefined") window.addEventListener("beforeinstallprompt", (event) => { event.preventDefault(); offer = event; window.dispatchEvent(new Event("install-ready")); });

function kindNow(): Kind | null {
  if (installed()) return null;
  if (offer) return "button";
  const agent = navigator.userAgent;
  const apple = /iPhone|iPad/.test(agent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // Android browsers that ask for the desktop page call themselves Linux.
  const android = /Android/.test(agent) || (/Linux/.test(agent) && navigator.maxTouchPoints > 0);
  if ((apple || android) && /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview|Line\//.test(agent)) return "inside";
  return apple ? "safari" : /SamsungBrowser/.test(agent) ? "samsung" : android ? "android" : null;
}

const LATER = "install-later";

const installed = () => matchMedia("(display-mode: standalone)").matches || !!(navigator as any).standalone;

/** How to put the app on the Home Screen: first for the phone in hand, with the other kind one tap away. Shows nothing once it is there. */
export function InstallGuide({ always = false }: { always?: boolean }) {
  const { t } = useWords();
  const [own, setKind] = useState<Kind | null>(null);
  const [picked, pick] = useState<Phones | null>(null);
  useEffect(() => {
    try { if (!always && localStorage.getItem(LATER)) return; } catch { /* private window */ }
    // On a computer the settings still explain it, for the phone that is not in hand.
    const look = () => setKind(kindNow() ?? (always && !installed() ? "safari" : null));
    look();
    window.addEventListener("install-ready", look);
    window.addEventListener("appinstalled", look);
    return () => { window.removeEventListener("install-ready", look); window.removeEventListener("appinstalled", look); };
  }, [always]);
  if (!own) return null;
  const apple = own === "safari" || (own === "inside" && !/Android/.test(navigator.userAgent));
  const mine: Phones = apple ? "iphone" : "android";
  const shown = picked ?? mine;
  const kind: Kind = shown === mine ? own : shown === "iphone" ? "safari" : "android";

  async function install() {
    const asked = offer;
    offer = null;
    asked.prompt();
    const { outcome } = await asked.userChoice;
    setKind(outcome === "accepted" ? null : kindNow());
  }
  function later() {
    try { localStorage.setItem(LATER, "1"); } catch { /* private window */ }
    setKind(null);
  }

  return (
    <section className="stack install">
      <h2>{t.install.title}</h2>
      <p className="soft">{t.install.why}</p>
      <fieldset className="choice">
        <legend className="soft">{t.install.phone}</legend>
        {(["iphone", "android"] as const).map((one) => (
          <label key={one}><input type="radio" name="phone" checked={shown === one} onChange={() => pick(one)} /><span>{one === "iphone" ? t.install.iphone : t.install.androidName}</span></label>
        ))}
      </fieldset>
      {kind === "button"
        ? <button type="button" className="button quiet" onClick={install}>{t.install.button}</button>
        : (
          <>
            {kind === "inside" && <p>{t.install.insideNote}</p>}
            <div className="guide">
              <Phone kind={kind} />
              <ol>{t.install[kind].map((step) => <li key={step}>{step}</li>)}</ol>
            </div>
            {kind === "safari" && <p className="soft">{t.install.safariNote}</p>}
            {kind === "android" && <p className="soft">{t.install.androidNote}</p>}
          </>
        )}
      {!always && <button type="button" className="plain start" onClick={later}>{t.install.later}</button>}
    </section>
  );
}

/** A small phone that plays the three steps in a loop, in time with the list beside it. */
function Phone({ kind }: { kind: Exclude<Kind, "button"> }) {
  const top = kind === "android" || kind === "inside";
  return (
    <svg className="phone" viewBox="0 0 90 160" aria-hidden="true">
      <rect className="case" x="2" y="2" width="86" height="156" rx="13" />
      <path className="page-lines" d="M18 48H72M18 60H72M18 72H54" />
      <g className="act one" transform={top ? "translate(74 20)" : "translate(72 142)"}><circle className="tap" r="9" /><path className="dots" d={kind === "samsung" ? "M-4 -3.5h8M-4 0h8M-4 3.5h8" : kind === "safari" ? "M-4 0h.01M0 0h.01M4 0h.01" : "M0 -4v.01M0 0v.01M0 4v.01"} /></g>
      <g className="act two">
        <rect className="sheet" x="8" y={top ? 14 : 86} width="74" height="62" rx="8" />
        <path className="page-lines" d={top ? "M18 28H60M18 60H60" : "M18 100H60M18 132H60"} />
        <g transform={top ? "translate(0 44)" : "translate(0 116)"}><rect className="pick" x="13" y="-9" width="64" height="18" rx="5" /><path className="plus" d="M22 0h8M26 -4v8M38 0h28" /></g>
      </g>
      <g className="act three" transform="translate(45 78)"><rect className="icon" x="-17" y="-17" width="34" height="34" rx="8" /><path d="M0 -11C5 -4 8 -1 7 4C5 11 -5 11 -7 4C-8 -1 -5 -4 0 -11Z" fill="#ff9d3c" /></g>
    </svg>
  );
}
