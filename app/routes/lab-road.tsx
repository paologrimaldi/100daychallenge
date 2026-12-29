import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useWords } from "../i18n/index.ts";
import { LabBar, Report } from "../lab/ui.tsx";
import type { Engine, Road } from "../road/start.ts";

export default function LabRoad() {
  const { t } = useWords();
  const [params] = useSearchParams();
  const engine: Engine = params.get("engine") === "modern" ? "modern" : "classic";
  const canvas = useRef<HTMLCanvasElement>(null);
  const road = useRef<Road | null>(null);
  const [day, setDay] = useState(() => Math.min(100, Math.max(0, Number(params.get("day") ?? 34) || 0)));
  const [stage, setStage] = useState<"loading" | "ready" | "measuring" | "failed">("loading");
  const [result, setResult] = useState<{ fps: string; slow: string } | null>(null);
  const [facts, setFacts] = useState<Record<string, unknown>>({});
  const firstDay = useRef(day);

  useEffect(() => {
    if (import.meta.env.SSR) return; // keeps three.js out of the server bundle
    let gone = false;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    setFacts({ phone: navigator.userAgent, "less motion asked for": still, "WebGPU offered": "gpu" in navigator });
    import("../road/start.ts")
      .then(({ startRoad }) => startRoad(canvas.current!, engine, firstDay.current, still))
      .then((started) => {
        if (gone) return started.stop();
        road.current = started;
        setStage("ready");
        setFacts((old) => ({ ...old, "drawn by": started.drawnBy, "ready in": `${Math.round(started.readyMs)} ms` }));
      })
      .catch((e) => {
        console.error(e);
        if (gone) return;
        setStage("failed");
        setFacts((old) => ({ ...old, problem: String(e) }));
      });
    return () => { gone = true; road.current?.stop(); road.current = null; };
  }, [engine]);

  function go(next: number, kindle: boolean) {
    setDay(next);
    road.current?.setDay(next, kindle);
  }

  async function measure() {
    if (!road.current) return;
    setStage("measuring");
    const m = await road.current.measure(10);
    const { calls, triangles, pixels } = road.current?.info() ?? {};
    setStage("ready");
    setResult({ fps: m.fps.toFixed(0), slow: m.slowest.toFixed(0) });
    setFacts((old) => ({
      ...old, "frames a second": m.fps.toFixed(1), "slowest 5%": m.slowest.toFixed(1), "longest frame": `${m.worstMs.toFixed(0)} ms`,
      "draw calls": calls, triangles, pixels,
    }));
  }

  const left = 10 - (day % 10);
  const busy = stage !== "ready";
  return (
    <main className="road">
      {stage !== "failed" && <canvas ref={canvas} role="img" aria-label={t.road.canvas} />}
      <div className="road-top"><LabBar /></div>
      <div className="road-bottom">
        <div role="status">
          {stage === "failed" ? <p>{t.road.failed}</p>
            : stage === "loading" ? <p>{t.road.loading}</p>
            : stage === "measuring" ? <p>{t.road.measuring}</p>
            : result ? <p>{t.road.result(result.fps, result.slow)}</p> : null}
          <p className="road-title">{day >= 100 ? t.road.arrived : t.road.toGate(left)}</p>
        </div>
        <button type="button" className="button" disabled={busy || day >= 100} onClick={() => go(day + 1, true)}>
          {t.road.light(Math.min(100, day + 1))}
        </button>
        <label className="field">
          <span className="soft">{t.road.day} {day}</span>
          <input type="range" min={0} max={100} value={day} disabled={busy} onChange={(e) => go(Number(e.target.value), false)} />
        </label>
        <details>
          <summary>{t.road.measure}</summary>
          <div className="stack">
            <fieldset className="choice" disabled={stage === "measuring"}>
              <legend>{t.road.engine}</legend>
              {(["classic", "modern"] as const).map((e) => (
                <label key={e}>
                  {/* A canvas cannot change engine, so the page starts again. */}
                  <input type="radio" name="engine" checked={engine === e} onChange={() => { location.search = `?engine=${e}&day=${day}`; }} />
                  <span>{t.road[e]}</span>
                </label>
              ))}
            </fieldset>
            <button type="button" className="button quiet" disabled={busy} onClick={measure}>{t.road.start}</button>
            <Report facts={facts} />
          </div>
        </details>
      </div>
    </main>
  );
}
