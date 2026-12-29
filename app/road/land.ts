/** The shape of the country: one source of truth for the ground, the road and everything on it. */
export const STEP = 4; // metres on screen between two days
export const LAST = 100 * STEP;

const fract = (v: number) => v - Math.floor(v);
export function hash(a: number, b: number): number {
  let p = fract(a * 0.1031);
  let q = fract(b * 0.103);
  const d = p * (q + 33.33) + q * (p + 33.33);
  p += d;
  q += d;
  return fract((p + q) * p);
}

export function noise(a: number, b: number): number {
  const i = Math.floor(a);
  const j = Math.floor(b);
  let f = a - i;
  let g = b - j;
  f = f * f * (3 - 2 * f);
  g = g * g * (3 - 2 * g);
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * f;
  const low = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * f;
  return top + (low - top) * g;
}

export function hills(a: number, b: number, octaves = 5): number {
  let sum = 0;
  let size = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += size * noise(a, b);
    [a, b] = [1.6 * a - 1.2 * b, 1.2 * a + 1.6 * b];
    size *= 0.5;
  }
  return sum;
}

export const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Where the middle of the road is, z metres in. */
export const roadX = (z: number) => Math.sin(z * 0.043 + 0.4) * (9 + z * 0.02) + Math.sin(z * 0.017) * 8;
export const roadTurn = (z: number) => roadX(z + 0.5) - roadX(z - 0.5);

/** Distance to the middle of the road, close to it. */
export const roadDistance = (x: number, z: number) => Math.abs(x - roadX(z)) / Math.hypot(1, roadTurn(z));

/** The opening of a gate: half its width, and where the arch begins. */
export const ARCH = { half: 2.5, spring: 4.6 };

/** Where the temple of Athens stands, facing back down the road. */
export const ATHENS = { x: roadX(LAST + 30) + 3.9, z: LAST + 56, turn: 0.16 };

export const gateZ = (gate: number) => gate * 10 * STEP + 2;
export const nextGate = (day: number) => Math.min(10, Math.floor(day / 10) + 1);
/** The stretch of road you stand on, 0 to 9. Lighting day 10 opens the gate to the second one. */
export const stageOf = (day: number) => Math.min(9, Math.floor(day / 10));

/** The first stage from which the temple can be seen. */
export const TEMPLE_FROM = 6;

/** Surface of the sea, a lake or a river. */
export const WATER = 0;

/** The country around one stretch of road. The road runs the same way through all of them. */
export type Country = {
  height(x: number, z: number): number;
  torch(day: number): [x: number, y: number, z: number];
  /** How sandy the ground is, 0 to 1. */
  sand(x: number, z: number): number;
  water: boolean;
};

type Shape = {
  ground(x: number, z: number, away: number, side: number): number;
  water?: boolean;
  /** Where the ground is bare: sand, or white stone in the quarries. Shores are sandy by themselves. */
  bare?(x: number, z: number, away: number): number;
};

const rolling = (x: number, z: number, away: number, tall = 1) => {
  const wild = smooth(3, 48, away);
  return wild * (hills(x * 0.022 + 3, z * 0.022 + 3) * 30 - 6) * tall + hills(x * 0.006, z * 0.006, 3) * 14
    + smooth(55, 190, away) * hills(x * 0.011 + 9, z * 0.011 + 9) * 62 * tall;
};

const SHAPES: Shape[] = [
  {
    // Marathon: the road keeps to a low shelf above the bay, with pine hills inland.
    water: true,
    ground(x, z, away, side) {
      const shelf = 3.1 + 1.5 * noise(z * 0.021 + 2, 7);
      const rough = smooth(2.5, 16, away) * (hills(x * 0.06 + 3, z * 0.06 + 3, 4) - 0.45) * 3.2;
      if (side > 0) {
        const shore = 17 + 9 * noise(z * 0.027 + 5, 3) + 26 * smooth(120, 330, z) * noise(z * 0.013, 11);
        const beach = shelf + rough * (1 - smooth(shore - 8, shore, away));
        const down = smooth(shore - 9, shore + 9, away);
        const bed = beach * (1 - down) - 1.5 * down - smooth(shore + 6, shore + 60, away) * 7;
        // The far side of the bay closes the view with a long headland.
        const cape = smooth(290, 400, z) * smooth(60, 150, away) * (12 + 62 * hills(x * 0.012 + 2, z * 0.012 + 4));
        return bed + cape;
      }
      return shelf + rough + smooth(14, 80, away) * (hills(x * 0.02 + 3, z * 0.02 + 3) * 30 - 5) + smooth(60, 200, away) * hills(x * 0.011 + 9, z * 0.011 + 9) * 58;
    },
  },
  {
    // The plain of Marathon, wide and flat, with the burial mound of the runners' army.
    ground(x, z, away, side) {
      const flat = hills(x * 0.01, z * 0.01, 3) * 5 + smooth(2.5, 14, away) * (hills(x * 0.07 + 3, z * 0.07 + 3, 3) - 0.45) * 1.6;
      const mound = side > 0 ? 10.5 * Math.exp(-((((x - roadX(122) - 30) ** 2 + (z - 122) ** 2) / 150) ** 1.4)) : 0;
      return flat + mound + smooth(90, 230, away) * hills(x * 0.011 + 9, z * 0.011 + 9) * 74;
    },
  },
  {
    // Olive groves on terraces, held by low banks.
    ground(x, z, away) {
      const slope = smooth(4, 70, away) * (hills(x * 0.016 + 3, z * 0.016 + 3, 3) * 44 - 6);
      const step = 2.6, k = slope / step, f = k - Math.floor(k);
      const terraces = (Math.floor(k) + smooth(0.62, 1, f)) * step;
      return hills(x * 0.006, z * 0.006, 3) * 12 + terraces + smooth(80, 200, away) * hills(x * 0.011 + 9, z * 0.011 + 9) * 60;
    },
    bare: (x, z, away) => 0.35 * smooth(6, 14, away) * hills(x * 0.12, z * 0.12, 3),
  },
  {
    // The foothills of Pentelikon close in under pines.
    ground: (x, z, away, side) => hills(x * 0.006, z * 0.006, 3) * 12 + smooth(3, 40, away) * (hills(x * 0.02 + 3, z * 0.02 + 3) * 42 - (side > 0 ? 13 : 5)) + smooth(50, 170, away) * hills(x * 0.012 + 9, z * 0.012 + 9) * 90,
  },
  {
    // The marble quarries: the mountain is cut in tall white steps.
    ground(x, z, away, side) {
      const base = hills(x * 0.006, z * 0.006, 3) * 11 + smooth(3, 16, away) * (hills(x * 0.08, z * 0.08, 3) - 0.4) * 3;
      const line = away + 9 * (noise(z * 0.035, 3) - 0.5) + 3 * noise(z * 0.2, 9);
      const cut = (at: number, tall: number) => tall * smooth(at, at + 1.6, line);
      const steps = side > 0 ? cut(15, 5.5) + cut(24, 7) + cut(37, 9) + cut(55, 12) + cut(80, 16) : smooth(20, 90, away) * hills(x * 0.02, z * 0.02) * 24;
      return base + steps + smooth(90, 200, away) * hills(x * 0.011 + 9, z * 0.011 + 9) * 60;
    },
    bare: (x, z, away) => (x > roadX(z) ? smooth(9, 16, away) : 0.5 * smooth(6, 30, away)) * (0.55 + 0.7 * hills(x * 0.1, z * 0.1, 3)),
  },
  {
    // The pass, high and narrow, between bare ridges.
    ground: (x, z, away) => hills(x * 0.006, z * 0.006, 3) * 12 + smooth(5, 46, away) ** 1.2 * (14 + hills(x * 0.03 + 3, z * 0.03 + 3) * 40) + smooth(30, 130, away) * (1 - Math.abs(2 * noise(x * 0.018, z * 0.018) - 1)) * 62 - smooth(10, 30, away) * 7 * noise(z * 0.03, 5),
    bare: (x, z, away) => smooth(8, 40, away) * (0.2 + 0.9 * hills(x * 0.07, z * 0.07, 3)),
  },
  {
    // Down again, beside a river.
    water: true,
    ground(x, z, away, side) {
      const shelf = 1.9 + 1.1 * noise(z * 0.03, 7) + smooth(2.5, 14, away) * (hills(x * 0.07 + 3, z * 0.07 + 3, 3) - 0.45) * 2;
      const far = smooth(55, 180, away) * hills(x * 0.012 + 9, z * 0.012 + 9) * 70;
      if (side < 0) return shelf + smooth(12, 80, away) * (hills(x * 0.02 + 3, z * 0.02 + 3) * 26 - 4) + far;
      const middle = 19 + 6 * Math.sin(z * 0.045) + 4 * noise(z * 0.05, 2);
      const bed = 1 - smooth(4, 10.5, Math.abs(away - middle));
      return shelf * (1 - bed) - 1.5 * bed + smooth(middle + 10, middle + 60, away) * hills(x * 0.02 + 5, z * 0.02 + 5) * 24 + far;
    },
  },
  {
    // Fields and an avenue of cypresses at the edge of the city.
    ground: (x, z, away) => hills(x * 0.007, z * 0.007, 3) * 10 + smooth(4, 50, away) * (hills(x * 0.02 + 3, z * 0.02 + 3, 3) * 12 - 3) + smooth(80, 210, away) * hills(x * 0.011 + 9, z * 0.011 + 9) * 62,
  },
  {
    // The street of tombs before the walls of Athens.
    ground: (x, z, away) => hills(x * 0.007, z * 0.007, 3) * 9 + smooth(4, 40, away) * (hills(x * 0.03 + 3, z * 0.03 + 3, 3) * 9 - 2) + smooth(70, 200, away) * hills(x * 0.011 + 9, z * 0.011 + 9) * 58,
    bare: (x, z, away) => 0.7 * (1 - smooth(5, 16, away)) * hills(x * 0.12, z * 0.12, 3) * 1.4,
  },
  // Up to the Acropolis.
  { ground: (x, z, away) => rolling(x, z, away, 0.8), bare: (x, z, away) => 0.5 * smooth(6, 30, away) * hills(x * 0.1, z * 0.1, 3) },
];

export function country(stage: number): Country {
  const shape = SHAPES[stage];
  const near = stage >= TEMPLE_FROM;
  const wilds = (x: number, z: number) => {
    const ax = x - ATHENS.x, az = z - ATHENS.z;
    return shape.ground(x, z, roadDistance(x, z), Math.sign(x - roadX(z))) + (near ? 30 * Math.exp(-(ax * ax + az * az) / 1500) : 0); // the hill of Athens
  };
  const hillTop = wilds(ATHENS.x, ATHENS.z);
  const height = (x: number, z: number) => {
    if (!near) return wilds(x, z);
    // The hilltop is levelled, so the temple stands on ground and not on air.
    const level = 1 - smooth(24, 46, Math.hypot(x - ATHENS.x, z - ATHENS.z));
    return level === 1 ? hillTop : wilds(x, z) * (1 - level) + hillTop * level;
  };
  return {
    height,
    water: !!shape.water,
    sand: (x, z) => shape.bare?.(x, z, roadDistance(x, z)) ?? (shape.water ? 1 - smooth(0.9, 1.9, height(x, z) + 1.4 * (noise(x * 0.3, z * 0.3) - 0.5)) : 0),
    /** The torch of a day, alternating sides of the road. */
    torch(day) {
      const z = day * STEP;
      const side = day % 2 ? 1 : -1;
      const turn = roadTurn(z);
      const k = 2.5 / Math.hypot(1, turn);
      const x = roadX(z) + side * k;
      const tz = z - side * k * turn;
      return [x, height(x, tz), tz];
    },
  };
}
