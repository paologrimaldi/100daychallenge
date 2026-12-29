import type { Words } from "../i18n/en.ts";
import type { BookWords } from "../i18n/book.en.ts";
import { flame, glow, STORY, wrap } from "./draw.ts";

/** The three story pictures for days that are more than a day. */
export type Kind = "gate" | "restart" | "arrival";

export function kindFor(day: number, before: number): Kind | null {
  if (day === 100) return "arrival";
  if (day % 10 === 0) return "gate";
  return day === 1 && before > 0 ? "restart" : null;
}

export type Special = {
  kind: Kind; day: number; line: string; address: string;
  /** Days lit in earlier attempts. */
  before: number;
  photo: ImageBitmap | null;
  /** For the arrival: the hundred days in order, null where a day had only words. */
  tiles: (ImageBitmap | null)[];
  words: BookWords["story"]; common: Words["story"];
};

const { width: W, height: H } = STORY;
const MARBLE = "#fff3df", MIST = "#b9c8cc", WARM = "#ffd9a6", GOLD = "#ffb347";
const TITLE = "Marcellus", TEXT = '"Alegreya Sans"';

function cover(ctx: CanvasRenderingContext2D, image: ImageBitmap, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.width, h / image.height);
  const sw = w / scale, sh = h / scale;
  ctx.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, x, y, w, h);
}

/** Centered words, made smaller until they fit on their line. */
function centered(ctx: CanvasRenderingContext2D, words: string, y: number, size: number, font: string, color: string, weight = 400) {
  let now = size;
  do ctx.font = `${weight} ${now}px ${font}`; while (ctx.measureText(words).width > W - 160 && (now -= 2) > 20);
  ctx.fillStyle = color;
  ctx.fillText(words, W / 2, y);
}

function night(ctx: CanvasRenderingContext2D) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#0b1a26");
  sky.addColorStop(0.6, "#1d4654");
  sky.addColorStop(1, "#0b1a26");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // The same stars every time, so the same day always gives the same picture.
  for (let i = 1; i <= 130; i++) {
    ctx.fillStyle = `rgba(255,243,223,${0.15 + ((i * 37) % 50) / 100})`;
    ctx.beginPath();
    ctx.arc((i * 397) % W, (i * 211) % 1100, 1 + (i % 3) * 0.7, 0, 7);
    ctx.fill();
  }
}

function arch(ctx: CanvasRenderingContext2D, half: number, top: number, base: number) {
  ctx.beginPath();
  ctx.moveTo(W / 2 - half, base);
  ctx.lineTo(W / 2 - half, top + half);
  ctx.arc(W / 2, top + half, half, Math.PI, 0);
  ctx.lineTo(W / 2 + half, base);
  ctx.closePath();
}

function drawGate(ctx: CanvasRenderingContext2D, s: Special) {
  night(ctx);
  glow(ctx, W / 2, 760, 700, 0.42);
  const base = 1190, top = 330, open = 300, stone = 372;
  arch(ctx, stone, top - (stone - open), base);
  const marble = ctx.createLinearGradient(W / 2 - stone, 0, W / 2 + stone, 0);
  marble.addColorStop(0, "#a98f68");
  marble.addColorStop(0.5, "#ffe9c4");
  marble.addColorStop(1, "#a98f68");
  ctx.fillStyle = marble;
  ctx.fill();
  // The joints between the stones: spread around the curve, level down the sides.
  ctx.strokeStyle = "rgba(58,36,18,.45)";
  ctx.lineWidth = 3;
  const cy = top + open;
  ctx.beginPath();
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI + (Math.PI * i) / 12;
    ctx.moveTo(W / 2 + Math.cos(a) * open, cy + Math.sin(a) * open);
    ctx.lineTo(W / 2 + Math.cos(a) * stone, cy + Math.sin(a) * stone);
  }
  for (let y = cy + 112; y < base; y += 112)
    for (const side of [-1, 1]) { ctx.moveTo(W / 2 + side * open, y); ctx.lineTo(W / 2 + side * stone, y); }
  ctx.stroke();
  ctx.save();
  arch(ctx, open, top, base);
  ctx.clip();
  if (s.photo) cover(ctx, s.photo, W / 2 - open, top, open * 2, base - top);
  else {
    ctx.fillStyle = "#132a39";
    ctx.fillRect(W / 2 - open, top, open * 2, base - top);
    glow(ctx, W / 2, 860, 420, 0.8);
    flame(ctx, W / 2, 980, 330);
  }
  ctx.restore();
  ctx.fillStyle = "#c9ad80";
  ctx.fillRect(W / 2 - stone - 34, base, (stone + 34) * 2, 26);
  ctx.fillStyle = "#8f7752";
  ctx.fillRect(W / 2 - stone - 70, base + 26, (stone + 70) * 2, 26);
  // Ten flames, one for each day of the stage.
  for (let i = 0; i < 10; i++) {
    const x = W / 2 + (i - 4.5) * 84;
    glow(ctx, x, base + 2, 60, 0.5);
    flame(ctx, x, base + 12, 44);
  }
  ctx.textAlign = "center";
  centered(ctx, `${s.words.gate(s.day / 10)} ${s.words.gateOpen}`, 1390, 128, TEXT, MARBLE, 700);
  centered(ctx, s.words.ofDays(s.day), 1472, 58, TEXT, WARM);
}

function drawRestart(ctx: CanvasRenderingContext2D, s: Special) {
  night(ctx);
  if (s.photo) {
    ctx.globalAlpha = 0.5;
    cover(ctx, s.photo, 0, 0, W, H);
    ctx.globalAlpha = 1;
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, "rgba(11,26,38,.55)");
    shade.addColorStop(0.45, "rgba(11,26,38,.35)");
    shade.addColorStop(0.66, "rgba(11,26,38,.9)");
    shade.addColorStop(1, "rgba(11,26,38,1)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
  }
  // The days already walked stay on the road as embers, and lead to the new flame.
  const kept = Math.min(60, s.before);
  for (let i = 0; i < kept; i++) {
    const t = (i + 1) / (kept + 1), x = 60 + (W / 2 - 150) * t, y = 1105 - 105 * t + Math.sin(t * 7) * 24;
    glow(ctx, x, y, Math.min(34, 560 / kept), 0.45);
    ctx.fillStyle = "#e0843c";
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, 7);
    ctx.fill();
  }
  glow(ctx, W / 2, 840, 560, 0.75);
  flame(ctx, W / 2, 1010, 420);
  ctx.textAlign = "center";
  centered(ctx, s.words.restart, 1255, 118, TITLE, MARBLE);
  centered(ctx, `${s.common.day(1)} ${s.common.of}`, 1350, 72, TEXT, GOLD, 700);
  centered(ctx, s.words.restartKept(s.before), 1430, 54, TEXT, WARM);
}

function drawArrival(ctx: CanvasRenderingContext2D, s: Special) {
  night(ctx);
  const side = W / 10;
  for (let i = 0; i < 100; i++) {
    const x = (i % 10) * side, y = Math.floor(i / 10) * side, tile = s.tiles[i];
    if (tile) cover(ctx, tile, x, y, side, side);
    else {
      ctx.fillStyle = "#132a39";
      ctx.fillRect(x, y, side, side);
      glow(ctx, x + side / 2, y + side / 2, side / 2, 0.5);
      flame(ctx, x + side / 2, y + side * 0.72, side * 0.5);
    }
  }
  const dawn = ctx.createLinearGradient(0, 640, 0, 1120);
  dawn.addColorStop(0, "rgba(255,179,71,0)");
  dawn.addColorStop(0.55, "rgba(255,179,71,.42)");
  dawn.addColorStop(1, "rgba(255,217,166,.9)");
  ctx.fillStyle = dawn;
  ctx.fillRect(0, 640, W, side * 10 - 640);
  // The temple at the end of the road, dark against the light.
  ctx.fillStyle = "#0b1a26";
  const x = W / 2, floor = side * 10 + 4;
  ctx.beginPath();
  ctx.moveTo(x - 300, floor - 262);
  ctx.lineTo(x, floor - 372);
  ctx.lineTo(x + 300, floor - 262);
  ctx.fill();
  ctx.fillRect(x - 282, floor - 262, 564, 34);
  for (let i = 0; i < 8; i++) ctx.fillRect(x - 268 + i * 71.4, floor - 228, 36, 200);
  ctx.fillRect(x - 300, floor - 34, 600, 16);
  ctx.fillRect(x - 330, floor - 18, 660, 18);
  ctx.textAlign = "center";
  centered(ctx, s.words.arrival, 1255, 132, TITLE, MARBLE);
  centered(ctx, s.words.arrivalDays, 1365, 96, TEXT, GOLD, 700);
  centered(ctx, s.words.arrivalLine, 1440, 54, TEXT, WARM);
}

export async function drawSpecial(s: Special): Promise<Blob> {
  await Promise.all([
    document.fonts.load("80px Marcellus", "Día"),
    document.fonts.load('400 40px "Alegreya Sans"', "Día"),
    document.fonts.load('700 40px "Alegreya Sans"', "Día 1"),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ({ gate: drawGate, restart: drawRestart, arrival: drawArrival })[s.kind](ctx, s);
  // Instagram covers the top and bottom 250 pixels with its own buttons.
  ctx.font = `400 46px ${TEXT}`;
  ctx.fillStyle = MARBLE;
  wrap((text) => ctx.measureText(text).width, s.line, W - 200, 2).forEach((part, i) => ctx.fillText(part, W / 2, 1556 + i * 54));
  ctx.font = `400 38px ${TEXT}`;
  ctx.fillStyle = MIST;
  ctx.fillText(`${s.common.follow}: ${s.address}`, W / 2, 1680);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("no picture"))), "image/jpeg", 0.92));
}
