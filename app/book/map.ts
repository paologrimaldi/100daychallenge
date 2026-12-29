import type { Mood } from "./contents.ts";

/** The whole road on one page: five bends from Marathon up to Athens, with the weather of every stage. */
const RED = "#8f2a1b", BLUE = "#1b4a63", GREEN = "#3f5a2c", GOLD = "#d9a63a", INK = "#3a2412", PALE = "#f6dc8e", CLOUD = "#a9bcc2";
const f = (n: number) => +n.toFixed(1);
const LEFT = 185, RIGHT = 665, GAP = 150, R = GAP / 2, FLOOR = 905;

/** Two stages to a bend. Whole turns fall on days 20, 40, 60 and 80. */
export function mapPoint(day: number): [number, number] {
  const bend = Math.min(4, Math.floor(day / 20)), t = (day - bend * 20) / 20;
  const y = FLOOR - bend * GAP, turn = (Math.PI * R) / 2;
  const before = bend > 0 ? turn : 0, after = bend < 4 ? turn : 0, straight = RIGHT - LEFT;
  let along = t * (before + straight + after), x: number, up = 0;
  if (along < before) {
    const a = along / R;
    x = LEFT - R * Math.cos(a);
    up = -(R - R * Math.sin(a));
  } else if (along <= before + straight) {
    x = LEFT + along - before;
    up = Math.sin(((along - before) / straight) * Math.PI * 4) * 7;
  } else {
    const a = (along - before - straight) / R;
    x = RIGHT + R * Math.sin(a);
    up = R - R * Math.cos(a);
  }
  return [bend % 2 ? LEFT + RIGHT - x : x, y - up];
}

const path = (from: number, to: number) => {
  let d = "";
  for (let day = from; day <= to + 0.001; day += 0.25) { const [x, y] = mapPoint(Math.min(day, to)); d += `${d ? "L" : "M"}${f(x)} ${f(y)}`; }
  return d;
};

const cloud = (fill: string) => `<path d="M-30 12a13 13 0 0 1 3-25a18 18 0 0 1 33-6a15 15 0 0 1 24 12a10 10 0 0 1 0 19z" fill="${fill}" stroke="${INK}" stroke-width="1.6"/>`;
export const weather: Record<Mood, string> = {
  hard: `${cloud(BLUE)}<path d="M-18 18l-5 12M-6 18l-5 12M20 18l-5 12" stroke="${BLUE}" stroke-width="2"/><path d="M8 8L-1 22H6L1 36L16 17H9L14 8Z" fill="${GOLD}" stroke="${INK}" stroke-width="1.2"/>`,
  steady: `<g transform="translate(0 6)">${cloud(CLOUD)}</g>`,
  strong: `<g stroke="${GOLD}" stroke-width="3.4" stroke-linecap="round">${[-80, -53, -27, 0, 27, 53, 80].map((a) => `<path d="M0 -24V-34" transform="translate(0 16) rotate(${a})"/>`).join("")}</g><path d="M-19 16a19 19 0 0 1 38 0z" fill="${GOLD}" stroke="${INK}" stroke-width="1.6"/><path d="M-34 16H34" stroke="${RED}" stroke-width="2.4"/>`,
};

const gate = (x: number, y: number, open: boolean) =>
  `<g transform="translate(${f(x)} ${f(y)})"><path d="M-13 5V-16a13 13 0 0 1 26 0V5" fill="none" stroke="${INK}" stroke-width="8"/><path d="M-13 4V-16a13 13 0 0 1 26 0V4" fill="none" stroke="${open ? GOLD : "#e9dfc6"}" stroke-width="5.4"/></g>`;
const flame = (x: number, y: number) =>
  `<path transform="translate(${f(x - 3.6)} ${f(y - 9.5)}) scale(.36)" d="M10 0C15 9 20 13 18 21C16 28 4 28 2 21C0 13 5 9 10 0Z" fill="${RED}"/>`;
const cypress = (x: number, y: number, s: number) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0V-6M0 -44C8 -30 9 -14 0 -4C-9 -14 -8 -30 0 -44Z" fill="${GREEN}" stroke="${INK}" stroke-width="1.3"/>`;
const temple = `<g fill="#fffaf0" stroke="${INK}" stroke-width="1.8"><path d="M-46 0H46V-6H-46Z"/><path d="M-42 -42H42V-49H-42Z"/><path d="M-46 -49L0 -70L46 -49Z" fill="${GOLD}"/>${[-36, -21.5, -7, 7.5, 22].map((x) => `<path d="M${x} -6V-42H${x + 14 * 0.6}V-6Z"/>`).join("")}</g>`;
const waves = [0, 1, 2].map((i) => `<path d="M${-46 + i * 8} ${i * 11}q8 -8 16 0t16 0t16 0t16 0" fill="none" stroke="${BLUE}" stroke-width="2.2"/>`).join("");

export type MapWords = { start: string; end: string; stage: (n: number) => string };

export function mapSvg(lit: ReadonlySet<number>, moods: (Mood | null)[], words: MapWords): string {
  const furthest = Math.max(0, ...lit);
  let marks = "";
  for (let day = 1; day <= 100; day++) {
    if (day % 10 === 0) continue;
    const [x, y] = mapPoint(day);
    marks += lit.has(day) ? flame(x, y + 3) : `<circle cx="${f(x)}" cy="${f(y)}" r="1.9" fill="${INK}" opacity=".45"/>`;
  }
  let stages = "";
  for (let s = 1; s <= 10; s++) {
    // The middle of the straight part, clear of the gates and the turns.
    const [x, y] = mapPoint(s * 10 - (s % 2 ? (s === 1 ? 5 : 4) : (s === 10 ? 5 : 6)));
    const mood = moods[s - 1];
    if (mood) stages += `<g transform="translate(${f(x)} ${f(y - 48)}) scale(.95)">${weather[mood]}</g>`;
    stages += `<text x="${f(x)}" y="${f(y + 32)}" text-anchor="middle">${words.stage(s)}</text>`;
    const [gx, gy] = mapPoint(s * 10);
    if (s < 10) stages += gate(gx, gy, furthest >= s * 10);
  }
  const [sx, sy] = mapPoint(0), [ex, ey] = mapPoint(100);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 180 730 800" class="map" aria-hidden="true">
<path d="${path(0, 100)}" fill="none" stroke="${INK}" stroke-width="15" stroke-linejoin="round"/><path d="${path(0, 100)}" fill="none" stroke="#e9dfc6" stroke-width="12.4" stroke-linejoin="round"/>
${furthest ? `<path d="${path(0, furthest)}" fill="none" stroke="${PALE}" stroke-width="12.4" stroke-linejoin="round"/>` : ""}
${[[430, 972, .8], [450, 976, .6], [742, 960, 1], [764, 966, .75], [92, 640, .9], [112, 646, .7], [770, 500, .95], [104, 330, .9], [124, 336, .7]].map(([x, y, s]) => cypress(x, y, s)).join("")}
${marks}${stages}
<g transform="translate(${sx - 62} ${sy + 30})">${waves}</g><text class="place" x="${f(sx - 95)}" y="${f(sy - 26)}">${words.start}</text>
<g transform="translate(${f(ex + 48)} ${f(ey + 6)}) scale(1.15)">${temple}</g><text class="place" x="${f(ex + 48)}" y="${f(ey - 88)}" text-anchor="middle">${words.end}</text></svg>`;
}
