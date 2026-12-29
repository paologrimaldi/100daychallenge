import cards from "./plants.json" with { type: "json" };
import { ATHENS, gateZ, hash, hills, roadDistance, roadX, smooth, WATER, type Country } from "./land.ts";

export type Card = { kind: string; at: number[]; wide: number; tall: number; foot: number };
export type Plant = { card: Card; x: number; y: number; z: number; size: number; tint: [number, number, number]; flip: boolean; low: boolean };
/** 0 a gravestone, 1 a column, 2 a broken column, 3 a fallen drum. */
export type Ruin = { model: 0 | 1 | 2 | 3; x: number; z: number; turn: number; size: number };
export type Rock = { model: number; x: number; y: number; z: number; size: number; turn: number };

/** What grows in a stage: how much of each kind, on the hill side and on the open side of the road. */
type Mix = { count: number; hill: Record<string, number>; open: Record<string, number>; gap: number; grass: number; dry: number; rocks: number; /** Cypresses in two rows: how far from the road, and how far apart. */ avenue?: [number, number] };
const MIXES: Mix[] = [
  { count: 1300, hill: { pine: 5, olive: 3, tall: 2, bush: 4 }, open: { pine: 0.35, bush: 3, olive: 0.6, low: 4 }, gap: 0.34, grass: 5200, dry: 0.65, rocks: 260 },
  { count: 700, hill: { cypress: 2, olive: 3, bush: 4 }, open: { cypress: 1, olive: 2, bush: 4, low: 3 }, gap: 0.42, grass: 8500, dry: 0.95, rocks: 90 },
  { count: 1900, hill: { olive: 9, bush: 1, cypress: 0.4 }, open: { olive: 9, bush: 2, low: 1 }, gap: 0.3, grass: 4200, dry: 0.6, rocks: 260 },
  { count: 2200, hill: { pine: 7, tall: 3, bush: 2 }, open: { pine: 6, tall: 4, bush: 3 }, gap: 0.3, grass: 3600, dry: 0.3, rocks: 420 },
  { count: 700, hill: { pine: 3, tall: 2, bush: 4 }, open: { bush: 4, low: 5, tall: 1 }, gap: 0.42, grass: 2600, dry: 0.6, rocks: 900 },
  { count: 420, hill: { bush: 5, low: 5, tall: 1 }, open: { bush: 5, low: 5, tall: 1 }, gap: 0.42, grass: 3200, dry: 0.7, rocks: 1000 },
  { count: 1500, hill: { tall: 6, olive: 3, pine: 3, bush: 4 }, open: { tall: 3, bush: 6, low: 3, pine: 1 }, gap: 0.32, grass: 8000, dry: 0.25, rocks: 420 },
  { count: 900, hill: { olive: 5, cypress: 2, bush: 3 }, open: { olive: 5, cypress: 2, bush: 3 }, gap: 0.4, grass: 7000, dry: 0.85, rocks: 120, avenue: [7.2, 9] },
  { count: 800, hill: { cypress: 5, olive: 3, bush: 3 }, open: { cypress: 4, olive: 2, bush: 4 }, gap: 0.36, grass: 4200, dry: 0.6, rocks: 260, avenue: [11, 13] },
  { count: 1100, hill: { cypress: 4, olive: 5, bush: 3 }, open: { cypress: 3, olive: 5, bush: 3 }, gap: 0.36, grass: 4200, dry: 0.5, rocks: 420 },
];
const SIZES: Record<string, [number, number]> = { pine: [0.85, 1.5], olive: [0.85, 1.45], tall: [0.8, 1.2], cypress: [0.9, 1.6], bush: [0.5, 1], low: [1, 1.9], grass: [0.45, 0.85], flower: [0.8, 1.3] };

const ALL = cards as Card[];
const ofKind = (kind: string) => ALL.filter((c) => c.kind === kind);

/** Only low things grow where the camera passes. */
const inPassage = (x: number, z: number) => x < roadX(z) && x > roadX(z) - 28;

export function planting(stage: number, land: Country, from: number, to: number): { plants: Plant[]; rocks: Rock[] } {
  const mix = MIXES[stage];
  const plants: Plant[] = [], rocks: Rock[] = [];
  const free = (x: number, z: number, gate: number) => {
    for (let g = 1; g <= 10; g++) if (Math.hypot(roadX(gateZ(g)) - x, gateZ(g) - z) < gate) return false;
    // Nothing stands before the temple.
    return Math.hypot(x - ATHENS.x, z - ATHENS.z) > 34 && !(z > 402 && Math.abs(x - ATHENS.x + 6) < 17);
  };
  const add = (i: number, kind: string, x: number, z: number, light = 1) => {
    const choice = ofKind(kind);
    const card = choice[Math.floor(hash(i, 131) * choice.length)];
    const [least, most] = SIZES[kind];
    const warm = (hash(i, 137) - 0.5) * 0.16, k = light * (0.85 + 0.4 * hash(i, 139));
    plants.push({ card, x, y: land.height(x, z), z, size: least + (most - least) * hash(i, 85), tint: [k * (1 + warm), k, k * (1 - warm)], flip: hash(i, 141) > 0.5, low: card.tall < 1.4 });
  };

  for (let i = 0; i < mix.count; i++) {
    const z = from + hash(i, 81) * (to - from);
    const away = 5.5 + 110 * hash(i, 82) ** 1.6;
    const open = hash(i, 83) > 0.5;
    const x = roadX(z) + (open ? away : -away);
    if (roadDistance(x, z) < 5 || !free(x, z, 9)) continue;
    if (hills(x * 0.035 + 2, z * 0.035 + 2, 3) < mix.gap) continue; // groves, with open ground between
    if (land.water && land.height(x, z) < WATER + 1.6) continue;
    const weights = Object.entries(open ? mix.open : mix.hill).filter(([kind]) => !inPassage(x, z) || kind === "low" || (kind === "bush" && away < 9));
    let r = hash(i, 84) * weights.reduce((a, [, w]) => a + w, 0);
    const kind = weights.find(([, w]) => (r -= w) < 0)?.[0];
    if (kind) add(i, kind, x, z, 1.25);
  }

  if (mix.avenue) {
    const [aside, apart] = mix.avenue;
    for (let i = 0; i < 260 / apart; i++) for (const side of aside < 9 ? [1] : [1, -1.9]) {
      const z = from + 20 + i * apart + (hash(i, 191) - 0.5), x = roadX(z) + side * (aside + hash(i, side > 0 ? 193 : 192));
      if (free(x, z, 7) && !(side < 0 && inPassage(x, z))) add(i * 2 + (side > 0 ? 1 : 0) + 20000, "cypress", x, z, 1.3);
    }
  }

  // Grass gathers in patches along the road, where the firelight finds it.
  for (let i = 0; i < mix.grass; i++) {
    const z = from + 6 + hash(i, 181) * Math.min(130, to - from);
    const away = 2.35 + 27 * hash(i, 182) ** 2.1;
    const x = roadX(z) + (hash(i, 183) > 0.5 ? away : -away);
    if (roadDistance(x, z) < 2.25 || !free(x, z, 4.4)) continue;
    const thick = hills(x * 0.16 + 9, z * 0.16 + 9, 3);
    if (thick < 0.36 + 0.24 * hash(i, 184) || land.sand(x, z) > 0.45) continue;
    add(i + 9000, hash(i, 185) < 0.03 ? "flower" : hash(i, 186) < 0.03 ? "low" : "grass", x, z, 2.1);
    const p = plants[plants.length - 1];
    if (hash(i, 187) < mix.dry) p.tint = [p.tint[0] * 1.2, p.tint[1] * 1.06, p.tint[2] * 0.8];
    p.size *= 0.75 + 0.5 * smooth(2.3, 7, away);
  }

  for (let i = 0; i < mix.rocks; i++) {
    const z = from + hash(i, 281) * Math.min(230, to - from);
    const away = 3.1 + 60 * hash(i, 282) ** 1.9;
    const x = roadX(z) + (hash(i, 283) > 0.5 ? away : -away);
    if (roadDistance(x, z) < 3 || !free(x, z, 5.5)) continue;
    const y = land.height(x, z);
    if (land.water && y < WATER - 0.9) continue;
    const shore = land.water && y < 1.4;
    const size = (0.16 + 0.75 * hash(i, 284) ** 2.6) * (shore ? 1.5 : 1) * (away < 6 ? 0.55 : 1);
    rocks.push({ model: Math.floor(hash(i, 285) * 6), x, y: y - size * 0.12, z, size, turn: (hash(i, 286) - 0.5) * 0.9 });
  }
  return { plants, rocks };
}

/** What people built along the way, and what is left of earlier tries at the same road. */
export function ruins(stage: number, past: number[]): Ruin[] {
  const list: Ruin[] = [];
  const at = (model: Ruin["model"], z: number, away: number, i: number, size = 1) => {
    for (let g = 1; g <= 10; g++) if (Math.abs(gateZ(g) - z) < 5) return;
    list.push({ model, x: roadX(z) + away, z, turn: Math.PI + (hash(i, 301) - 0.5) * 0.5, size });
  };
  if (stage === 8) for (let i = 0; i < 46; i++) {
    const z = 316 + i * 3.3, near = hash(i, 311) > 0.35;
    at(hash(i, 312) < 0.66 ? 0 : hash(i, 313) < 0.4 ? 1 : 2, z, near ? 5 + hash(i, 314) * 4 : -4.4 - hash(i, 315), i, 0.8 + 0.5 * hash(i, 316));
  }
  if (stage === 9) for (let i = 0; i < 7; i++) at(([1, 2, 3, 1] as const)[i % 4], 366 + i * 5.6, (i % 2 ? 1 : -1) * (6.5 + hash(i, 317) * 3), i, 1.05);
  // The old road stays beside the new one: one broken column for each three days that were walked.
  past.slice(-3).forEach((days, k) => {
    for (let d = 1; d <= days; d += 3) at(hash(d, 321 + k) < 0.6 ? 2 : 3, d * 4 + 1.6, 6 + k * 2.6 + hash(d, 325), d + k * 100, 0.85);
  });
  return list;
}
