import { useEffect, useRef, useState } from "react";
import { useWords } from "../i18n/index.ts";
import type { Road } from "../road/start.ts";

/** The road in 3D behind the words. The page works the same if it never appears. */
export function RoadView({ day, kindle = false }: { day: number; kindle?: boolean }) {
  const { t } = useWords();
  const canvas = useRef<HTMLCanvasElement>(null);
  const road = useRef<Road | null>(null);
  const latest = useRef(day);
  const [ready, setReady] = useState(false);
  latest.current = day;

  useEffect(() => {
    if (import.meta.env.SSR) return; // keeps three.js out of the server bundle
    let gone = false;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = kindle ? Math.max(0, latest.current - 1) : latest.current;
    let wait: ReturnType<typeof setTimeout>;
    import("../road/start.ts")
      .then(({ startRoad }) => startRoad(canvas.current!, "classic", from, still))
      .then((started) => {
        if (gone) return started.stop();
        road.current = started;
        setReady(true);
        if (latest.current !== from) wait = setTimeout(() => started.setDay(latest.current, true), still ? 0 : 900);
      })
      .catch((e) => console.error(e));
    return () => { gone = true; clearTimeout(wait); road.current?.stop(); road.current = null; };
  }, []);

  useEffect(() => { if (!kindle) road.current?.setDay(day); }, [day, kindle]);

  return <canvas ref={canvas} className="scene" data-ready={ready || undefined} role="img" aria-label={t.road.canvas} />;
}
