import { useEffect, useRef, useState } from "react";
import { useWords } from "../i18n/index.ts";
import type { Weather } from "../road/light.ts";
import type { Friend, Road } from "../road/start.ts";

type Props = { day: number; kindle?: boolean; moods?: (Weather | null)[]; past?: number[]; friends?: Friend[] };

/**
 * The road behind the words. A finished picture of the right day is part of the
 * page, and the living road takes its place when it is ready. The page works
 * the same if it never appears.
 */
export function RoadView({ day, kindle = false, moods, past, friends }: Props) {
  const { t } = useWords();
  const canvas = useRef<HTMLCanvasElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const road = useRef<Road | null>(null);
  const latest = useRef(day);
  const [ready, setReady] = useState(false);
  const [opening, setOpening] = useState(false);
  const [first] = useState(kindle ? Math.max(0, day - 1) : day);
  latest.current = day;

  useEffect(() => {
    if (import.meta.env.SSR) return; // keeps three.js out of the server bundle
    let gone = false;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let wait: ReturnType<typeof setTimeout>;
    const place = (seen: { name: string; x: number; y: number }[]) => {
      for (const label of names.current?.children ?? []) {
        const at = seen.find((s) => s.name === label.textContent);
        (label as HTMLElement).style.cssText = at ? `left:${(at.x * 100).toFixed(2)}%;top:${(at.y * 100).toFixed(2)}%` : "display:none";
      }
    };
    import("../road/start.ts")
      .then(({ startRoad }) => (gone ? null : startRoad(canvas.current!, { day: first, still, moods, past, friends, onOpening: setOpening, onCompany: place })))
      .then((started) => {
        if (!started) return;
        if (gone) return started.stop();
        road.current = started;
        setReady(true);
        if (latest.current !== first) wait = setTimeout(() => started.setDay(latest.current, true), still ? 0 : 900);
      })
      .catch((e) => console.error(e));
    return () => { gone = true; clearTimeout(wait); road.current?.stop(); road.current = null; };
  }, []);

  useEffect(() => { if (!kindle) road.current?.setDay(day); }, [day, kindle]);

  return (
    <>
      <picture>
        <source media="(orientation: landscape)" srcSet={`/road/still/wide-${first}.webp`} />
        <img className="scene-still" src={`/road/still/tall-${first}.webp`} alt="" fetchPriority="high" />
      </picture>
      <canvas ref={canvas} className="scene" data-ready={ready || undefined} role="img" aria-label={t.road.canvas} />
      {friends && friends.length > 0 && <div ref={names} className="company" aria-hidden="true">{friends.map((f) => <span key={f.name} style={{ display: "none" }}>{f.name}</span>)}</div>}
      {opening && <button type="button" className="skip" onClick={() => road.current?.skip()}>{t.road.skip}</button>}
    </>
  );
}
