import { useEffect, useState } from "react";
import type { Mood } from "../../workers/gates.ts";
import { useWords } from "../i18n/index.ts";
import { Flame } from "../lab/ui.tsx";
import { MoodIcon } from "./mood.tsx";
import { Player } from "./recorder.tsx";

export type OwnGate = { stage: number; first: string; attempt: number; mood: Mood | null; told: boolean; shared: boolean };
export type SharedJournal = { stage: number; first: string; mood: Mood | null; words: string; voice: string | null };

const SKIP = "skip-steps";

/** What makes a journey hold, offered after the first day and easy to put away. */
export function FirstSteps({ oath, witness, reminder, circle }: { oath: boolean; witness: boolean; reminder: boolean; circle: boolean }) {
  const { t } = useWords();
  const [shown, setShown] = useState(false);
  useEffect(() => { try { setShown(!localStorage.getItem(SKIP)); } catch { setShown(true); } }, []);
  const steps = [
    [oath, "/oath", t.steps.oath, t.steps.oathWhy],
    [witness, "/oath", t.steps.witness, t.steps.witnessWhy],
    [reminder, "/settings", t.steps.remind, t.steps.remindWhy],
    [circle, "/friends", t.steps.circle, t.steps.circleWhy],
  ] as const;
  if (!shown || steps.every(([done]) => done)) return null;
  return (
    <section className="stack">
      <h2>{t.steps.title}</h2>
      <ul className="steps">
        {steps.map(([done, to, title, why]) => !done && <li key={title}><a href={to}><Flame /><span><strong>{title}</strong><span className="soft">{why}</span></span></a></li>)}
      </ul>
      <button type="button" className="plain start" onClick={() => { try { localStorage.setItem(SKIP, "1"); } catch { /* private window */ } setShown(false); }}>{t.steps.skip}</button>
    </section>
  );
}

/** The gates passed so far, each with its journal or an invitation to tell it. */
export function OwnGates({ gates }: { gates: OwnGate[] }) {
  const { t } = useWords();
  if (!gates.length) return null;
  const several = new Set(gates.map((g) => g.first)).size > 1;
  return (
    <section className="stack">
      <h2>{t.gate.list}</h2>
      <ul className="steps">
        {[...gates].reverse().map((g) => (
          <li key={`${g.first} ${g.stage}`}>
            <a href={`/gate/${g.stage}?first=${g.first}`}>
              {g.mood ? <MoodIcon mood={g.mood} /> : <Flame />}
              <span>
                <strong className="numbered">{t.gate.name(g.stage)}</strong>
                <span className="soft">{several && `${t.days.attempt(g.attempt)} · `}{t.gate.days(g.stage * 10 - 9, g.stage * 10)}</span>
                <span>{!g.told ? t.gate.tell : `${g.mood ? `${t.mood[g.mood]} · ` : ""}${g.shared ? t.gate.shared : t.gate.onlyYou}`}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Journals a friend chose to share. */
export function SharedJournals({ journals, name }: { journals: SharedJournal[]; name: string }) {
  const { t } = useWords();
  if (!journals.length) return null;
  return (
    <section className="stack roomy">
      <h2>{t.gate.listOf}</h2>
      {[...journals].reverse().map((j) => (
        <article key={`${j.first} ${j.stage}`} className="stack journal">
          <h3 className="numbered">{t.gate.name(j.stage)}{j.mood && <span> · {t.mood[j.mood]} <MoodIcon mood={j.mood} /></span>}</h3>
          {j.voice && <Player voice={j.voice} label={t.voice.of(name)} />}
          {j.words && <p className="written">{j.words}</p>}
        </article>
      ))}
    </section>
  );
}
