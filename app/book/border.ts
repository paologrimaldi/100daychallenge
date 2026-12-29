/** The painted border of the book, drawn as lines and shapes so it prints sharp at any size. */
const RED = "#8f2a1b", BLUE = "#1b4a63", GREEN = "#3f5a2c", GOLD = "#d9a63a", INK = "#3a2412", PALE = "#f6dc8e";
const FLOWERS = [RED, BLUE, GOLD];

const f = (n: number) => +n.toFixed(1);

function flower(x: number, y: number, r: number, colour: string): string {
  const petals = Array.from({ length: 5 }, (_, i) =>
    `<ellipse cy="${f(-r * 0.62)}" rx="${f(r * 0.36)}" ry="${f(r * 0.42)}" transform="rotate(${i * 72})"/>`).join("");
  return `<g transform="translate(${f(x)} ${f(y)})"><g fill="${colour}" stroke="${INK}" stroke-width="1">${petals}</g><circle r="${f(r * 0.27)}" fill="${colour === GOLD ? RED : PALE}" stroke="${INK}" stroke-width=".8"/></g>`;
}

const leaf = (x: number, y: number, turn: number, colour: string) =>
  `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)})" d="M0 0C5-7 13-6 18 0C13 6 5 7 0 0Z" fill="${colour}" stroke="${INK}" stroke-width=".8"/>`;

/** A stem that waves along the x axis, with a flower in every bend and leaves between. */
function vine(length: number, flip: number): string {
  const bends = Math.round(length / 62), step = length / bends, tall = 11;
  let stem = "M0 0", rest = "";
  for (let i = 0; i < bends; i++) {
    const side = (i % 2 ? 1 : -1) * flip, x = i * step;
    stem += `Q${f(x + step / 2)} ${f(side * tall * 2)} ${f(x + step)} 0`;
    rest += leaf(x + step * 0.08, 0, side * 58, GREEN) + leaf(x + step * 0.08, 0, 180 + side * 58, GREEN);
    rest += flower(x + step / 2, -side * 4, 9.5, FLOWERS[i % 3]);
    rest += `<path d="M${f(x + step / 2)} ${f(side * tall)}V${f(-side * 4)}" stroke="${GREEN}" stroke-width="1.6"/>`;
    for (const o of [-0.24, 0.24]) rest += `<circle cx="${f(x + step * (0.5 + o))}" cy="${f(-side * 7)}" r="2.6" fill="${GOLD}" stroke="${INK}" stroke-width=".7"/>`;
  }
  return `<path d="${stem}" fill="none" stroke="${GREEN}" stroke-width="2.6"/>${rest}`;
}

/** Points are 1/100 inch. */
export function borderSvg(width: number, height: number): string {
  const W = width * 100, H = height * 100, m = 44, gap = 26;
  const along = W - m * 2 - gap * 2, down = H - m * 2 - gap * 2;
  const corners = [[m, m, BLUE], [W - m, m, RED], [m, H - m, RED], [W - m, H - m, BLUE]] as const;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="border" aria-hidden="true">
<g transform="translate(${m + gap} ${m})">${vine(along, 1)}</g>
<g transform="translate(${m + gap} ${H - m})">${vine(along, -1)}</g>
<g transform="translate(${m} ${m + gap}) rotate(90)">${vine(down, -1)}</g>
<g transform="translate(${W - m} ${m + gap}) rotate(90)">${vine(down, 1)}</g>
${corners.map(([x, y, c]) => flower(x, y, 21, c)).join("")}</svg>`;
}

/** The one small flower on a day page. */
export const dayFlower = (day: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-22 -22 44 44" class="flower" aria-hidden="true">${flower(0, 0, 19, day % 2 ? BLUE : RED)}</svg>`;

/** The gate and flame of the app, for the first and last page. */
export const emblem = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 124" class="emblem" aria-hidden="true">
<path d="M10 118V50a40 40 0 0 1 80 0V118" fill="none" stroke="${INK}" stroke-width="11"/><path d="M10 117V50a40 40 0 0 1 80 0V117" fill="none" stroke="${GOLD}" stroke-width="8.6"/>
<g transform="translate(24 40) scale(2.6)" stroke="${INK}" stroke-width=".4"><path d="M10 0C15 9 20 13 18 21C16 28 4 28 2 21C0 13 5 9 10 0Z" fill="${RED}"/><path d="M10 12C13 17 14 19 13 23C12 26 8 26 7 23C6 19 7 17 10 12Z" fill="${PALE}"/></g></svg>`;
