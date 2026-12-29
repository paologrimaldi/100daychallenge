import type { Mood } from "../../workers/gates.ts";
import { useWords } from "../i18n/index.ts";

const MOODS = ["hard", "steady", "strong"] as const;

/** Storm, clear night or sunrise. */
export function MoodIcon({ mood }: { mood: Mood }) {
  return (
    <svg className="mood-icon" viewBox="0 0 40 28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {mood === "hard" && <><path d="M11 17a6 6 0 0 1 .6-12A8 8 0 0 1 27 7a5 5 0 0 1 1 10" /><path d="M21 12L16.5 19H22L18.5 26" /><path d="M11 21l-2 4M29 21l-2 4" /></>}
      {mood === "steady" && <><path d="M24.5 18.5A9 9 0 1 1 17 5a7.5 7.5 0 0 0 7.5 13.5Z" /><path d="M30 6v4M28 8h4M33 16v2M32 17h2" /></>}
      {mood === "strong" && <><path d="M4 22h32M11 22a9 9 0 0 1 18 0" /><path d="M20 4v4M8 9l2.5 2.5M32 9l-2.5 2.5M4 17h2M34 17h2" /></>}
    </svg>
  );
}

export function MoodPicker({ mood, onMood }: { mood: Mood | null; onMood: (mood: Mood) => void }) {
  const { t } = useWords();
  return (
    <fieldset className="choice moods">
      <legend>{t.mood.title}</legend>
      {MOODS.map((m) => (
        <label key={m}>
          <input type="radio" name="mood" value={m} checked={mood === m} onChange={() => onMood(m)} />
          <span><MoodIcon mood={m} />{t.mood[m]}</span>
        </label>
      ))}
    </fieldset>
  );
}
