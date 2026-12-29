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

export function height(x: number, z: number): number {
  const out = Math.hypot(x - ATHENS.x, z - ATHENS.z);
  // The hilltop is levelled, so the temple stands on ground and not on air.
  const level = 1 - smooth(24, 46, out);
  return level === 1 ? hillTop : wilds(x, z) * (1 - level) + hillTop * level;
}

function wilds(x: number, z: number): number {
  const away = roadDistance(x, z);
  const wild = smooth(3, 48, away);
  let h = wild * (hills(x * 0.022 + 3, z * 0.022 + 3) * 30 - 6) + hills(x * 0.006, z * 0.006, 3) * 14;
  h += smooth(55, 190, away) * hills(x * 0.011 + 9, z * 0.011 + 9) * 62;
  const ax = x - ATHENS.x;
  const az = z - ATHENS.z;
  return h + 30 * Math.exp(-(ax * ax + az * az) / 1500); // the hill of Athens
}
const hillTop = wilds(ATHENS.x, ATHENS.z);

/** The torch of a day, alternating sides of the road. */
export function torch(day: number): [x: number, y: number, z: number] {
  const z = day * STEP;
  const side = day % 2 ? 1 : -1;
  const turn = roadTurn(z);
  const k = 2.5 / Math.hypot(1, turn);
  const x = roadX(z) + side * k;
  const tz = z - side * k * turn;
  return [x, height(x, tz), tz];
}

export const gateZ = (gate: number) => gate * 10 * STEP + 2;
export const nextGate = (day: number) => Math.min(10, Math.floor(day / 10) + 1);
