import { loadModels } from "./models.ts";
import { RoadScene } from "./scene.ts";

export type Engine = "classic" | "modern";
export type Measure = { fps: number; slowest: number; worstMs: number; frames: number };
export type Road = {
  /** What is really drawing: the new engine falls back to WebGL by itself. */
  drawnBy: string;
  readyMs: number;
  setDay(day: number, kindle?: boolean): void;
  measure(seconds: number): Promise<Measure>;
  info(): { calls: number; triangles: number; pixels: string };
  stop(): void;
};

/** Frames a second overall, and in the slowest twentieth of the frames. */
export function summarise(frames: number[]): Measure {
  const sorted = [...frames].sort((a, b) => b - a);
  const slow = sorted.slice(0, Math.max(1, Math.round(sorted.length / 20)));
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  return { fps: 1000 / mean(frames), slowest: 1000 / mean(slow), worstMs: sorted[0], frames: frames.length };
}

export async function startRoad(canvas: HTMLCanvasElement, engine: Engine, day: number, still: boolean): Promise<Road> {
  const began = performance.now();
  let renderer: any;
  let drawnBy: string;
  if (engine === "modern") {
    const { WebGPURenderer } = await import("three/webgpu");
    renderer = new WebGPURenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    await renderer.init();
    drawnBy = renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL 2 (new engine)";
  } else {
    const { WebGLRenderer } = await import("three");
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    drawnBy = "WebGL 2";
  }

  const road = new RoadScene(await loadModels());
  road.setDay(day);
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    road.resize(w, h);
    if (still) draw(0);
  };
  const clock = () => (performance.now() - began) / 1000;
  let last = performance.now();
  let trip: { from: number; ms: number; frames: number[]; done: (m: Measure) => void } | null = null;

  const draw = (now: number) => {
    const at = performance.now();
    const delta = at - last;
    last = at;
    if (trip) {
      const t = (at - trip.from) / trip.ms;
      if (delta > 0 && t > 0) trip.frames.push(delta);
      if (t >= 1) {
        const { done, frames } = trip;
        trip = null;
        done(summarise(frames));
      } else road.travel(Math.max(0, t) * 100);
    }
    road.update(now, Math.min(0.1, delta / 1000), still);
    renderer.render(road.scene, road.camera);
  };

  const run = () => {
    last = performance.now();
    renderer.setAnimationLoop(still || document.hidden ? null : () => draw(clock()));
  };
  const watcher = new ResizeObserver(resize);
  watcher.observe(canvas);
  document.addEventListener("visibilitychange", run);
  resize();
  draw(clock());
  run();

  return {
    drawnBy,
    readyMs: performance.now() - began,
    setDay(next, kindle = false) {
      road.setDay(next, { kindle: kindle && !still, now: clock() });
      if (still) draw(0);
    },
    measure: (seconds) =>
      new Promise((done) => {
        // A short lead-in keeps the tap itself out of the numbers.
        trip = { from: performance.now() + 400, ms: seconds * 1000, frames: [], done };
        if (still) renderer.setAnimationLoop(() => { draw(clock()); if (!trip) renderer.setAnimationLoop(null); });
      }),
    info: () => ({
      calls: renderer.info.render.drawCalls ?? renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      pixels: `${canvas.width} × ${canvas.height}`,
    }),
    stop() {
      watcher.disconnect();
      document.removeEventListener("visibilitychange", run);
      renderer.setAnimationLoop(null);
      road.dispose();
      renderer.dispose();
    },
  };
}
