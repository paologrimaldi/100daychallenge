import { WebGLRenderer } from "three";
import type { Weather } from "./light.ts";
import { loadModels, loadTemple } from "./models.ts";
import { RoadScene } from "./scene.ts";

/** Everything, fewer plants and pixels, or a picture that does not move. */
export type Level = "full" | "light" | "still";
export type Measure = { fps: number; slowest: number; worstMs: number; frames: number };
export type Road = {
  readyMs: number;
  setDay(day: number, kindle?: boolean): void;
  setMoods(moods: (Weather | null)[]): void;
  /** Ends the opening of a gate at once. */
  skip(): void;
  measure(seconds: number): Promise<Measure>;
  info(): { calls: number; triangles: number; pixels: string; level: Level };
  stop(): void;
};
/** Another road you follow, shown as a torch on yours. */
export type Friend = { name: string; day: number };
export type Options = { day: number; still: boolean; moods?: (Weather | null)[]; past?: number[]; friends?: Friend[]; level?: Level; onOpening?: (open: boolean) => void; onCompany?: (friends: { name: string; x: number; y: number }[]) => void };

/** Frames a second overall, and in the slowest twentieth of the frames. */
export function summarise(frames: number[]): Measure {
  const sorted = [...frames].sort((a, b) => b - a);
  const slow = sorted.slice(0, Math.max(1, Math.round(sorted.length / 20)));
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  return { fps: 1000 / mean(frames), slowest: 1000 / mean(slow), worstMs: sorted[0], frames: frames.length };
}

const KEY = "road-level";
const remembered = (): Level | null => { try { return localStorage.getItem(KEY) as Level | null; } catch { return null; } };
const remember = (level: Level) => { try { localStorage.setItem(KEY, level); } catch { /* private mode */ } };

export async function startRoad(canvas: HTMLCanvasElement, options: Options): Promise<Road> {
  const began = performance.now();
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  const road = new RoadScene(await loadModels());
  let level: Level = options.still ? "still" : options.level ?? remembered() ?? "full";
  let stopped = false, inView = true;
  if (options.moods) road.setWeather(options.moods);
  if (options.past?.length) road.setPast(options.past);
  if (options.friends?.length) road.setFriends(options.friends);
  road.onReady = () => { if (level === "still" && !stopped) draw(); };
  road.setDay(options.day);

  const clock = () => (performance.now() - began) / 1000;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, level === "full" ? 2 : level === "light" ? 1.25 : 1.5));
    renderer.setSize(w, h, false);
    road.resize(w, h);
    if (level === "still") draw();
  };
  const setLevel = (next: Level) => {
    level = next;
    road.setPlain(level === "light");
    resize();
    run();
  };
  const fetchTemple = () => {
    if (road.needsTemple) loadTemple().then((t) => { if (!stopped) { road.setTemple(t); if (level === "still") draw(); } }).catch(() => {});
  };

  let last = performance.now(), odd = false, opening = false;
  let trip: { from: number; ms: number; frames: number[]; done: (m: Measure) => void } | null = null;
  // The first moments decide how much this phone can carry.
  let trial: number[] | null = options.level ? null : [];
  const judge = (delta: number) => {
    if (!trial || clock() < 1.5) return;
    trial.push(delta);
    if (trial.length < 50) return;
    const usual = trial.sort((a, b) => a - b)[25];
    trial = null;
    if (level === "full" && usual > 23) { trial = []; setLevel("light"); }
    else if (level === "light" && usual > 40) setLevel("still");
    remember(level);
  };

  function draw() {
    const at = performance.now(), delta = at - last;
    last = at;
    if (trip) {
      const t = (at - trip.from) / trip.ms;
      if (delta > 0 && t > 0) trip.frames.push(delta);
      if (t >= 1) {
        const { done, frames } = trip;
        trip = null;
        done(summarise(frames));
      } else road.travel(Math.max(0, t) * 99);
    }
    road.update(clock(), Math.min(0.1, delta / 1000), level === "still");
    renderer.render(road.scene, road.camera);
    if (options.friends?.length) options.onCompany?.(road.opening ? [] : road.company());
    if (road.opening !== opening) { opening = road.opening; options.onOpening?.(opening); if (!opening) fetchTemple(); }
  }
  const frame = () => {
    // Flames look the same at half the pace, and the battery lasts longer.
    odd = !odd;
    if (odd && !trial && !trip && road.resting) return;
    const delta = performance.now() - last;
    draw();
    judge(delta);
  };
  function run() {
    last = performance.now();
    renderer.setAnimationLoop(stopped || document.hidden || !inView || (level === "still" && !trip) ? null : frame);
  }

  const watcher = new ResizeObserver(resize);
  watcher.observe(canvas);
  const viewer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; run(); });
  viewer.observe(canvas);
  document.addEventListener("visibilitychange", run);
  setLevel(level);
  draw();
  fetchTemple();

  return {
    readyMs: performance.now() - began,
    setDay(next, kindle = false) {
      road.setDay(next, { kindle: kindle && level !== "still", now: clock() });
      fetchTemple();
      if (level === "still") draw();
    },
    setMoods(moods) { road.setWeather(moods); if (level === "still") draw(); },
    skip() { road.skip(); },
    measure: (seconds) =>
      new Promise((done) => {
        trial = null;
        // A short lead-in keeps the tap itself out of the numbers.
        trip = { from: performance.now() + 400, ms: seconds * 1000, frames: [], done: (m) => { done(m); run(); } };
        run();
      }),
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, pixels: `${canvas.width} × ${canvas.height}`, level }),
    stop() {
      stopped = true;
      watcher.disconnect();
      viewer.disconnect();
      document.removeEventListener("visibilitychange", run);
      renderer.setAnimationLoop(null);
      road.dispose();
      renderer.dispose();
    },
  };
}
