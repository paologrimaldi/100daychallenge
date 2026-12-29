import { useWords } from "../i18n/index.ts";
import { cameBackAtOnce, daysBetween, STAGE, type Standing } from "../days/rules.ts";
import type { SeenRoad } from "../days/view.ts";
import { Flame } from "../lab/ui.tsx";

/** Every lit day, newest attempt first, ten to a stage. */
export function DaysGrid({ road, standing }: { road: SeenRoad; standing: Standing }) {
  const { t } = useWords();
  const byDate = new Map(road.days.map((d) => [d.date, d]));
  const several = standing.attempts.length > 1;
  return (
    <>
      {[...standing.attempts].reverse().map((attempt) => {
        const days = attempt.days.map((date) => ({ day: byDate.get(date), number: daysBetween(attempt.first, date) + 1 })).filter((d) => d.day);
        const stages = Array.from({ length: STAGE }, (_, i) => days.filter((d) => Math.ceil(d.number / 10) === i + 1)).filter((s) => s.length);
        return (
          <section key={attempt.first} className="stack">
            {several && <h3>{t.days.attempt(attempt.number)}</h3>}
            {cameBackAtOnce(attempt, standing.attempts) && <p className="mark"><Flame />{t.days.cameBack}</p>}
            {stages.reverse().map((stage) => (
              <ol key={stage[0].number} className="tiles">
                {stage.map(({ day, number }) => (
                  <li key={number}>
                    <a href={`/r/${road.slug}/${day!.date}`} aria-label={t.days.day(number)}>
                      {day!.photo ? <img src={`/photo/${day!.photo}/thumb.jpg`} alt="" loading="lazy" decoding="async" /> : <Flame />}
                      <span>{number}</span>
                    </a>
                  </li>
                ))}
              </ol>
            ))}
          </section>
        );
      })}
    </>
  );
}
