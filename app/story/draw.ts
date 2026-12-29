import type { Words } from "../i18n/en.ts";

export const STORY = { width: 1080, height: 1920 };

export type Story = { photo: ImageBitmap; day: number; line: string; address: string; words: Words["story"] };

/** The road on the picture: one mark a day, winding up from the bottom left to Athens. */
function roadPoint(day: number): [number, number] {
  const t = (day - 1) / 99;
  return [110 + 860 * t, 1590 - 120 * t + Math.sin(t * Math.PI * 3) * 46];
}

export function flame(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const s = size / 30;
  ctx.save();
  ctx.translate(x - 10 * s, y - 28 * s);
  ctx.scale(s, s);
  ctx.fillStyle = "#ff9d3c";
  ctx.fill(new Path2D("M10 0C15 9 20 13 18 21C16 28 4 28 2 21C0 13 5 9 10 0Z"));
  ctx.fillStyle = "#fff0c4";
  ctx.fill(new Path2D("M10 12C13 17 14 19 13 23C12 26 8 26 7 23C6 19 7 17 10 12Z"));
  ctx.restore();
}

export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, strength: number) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, `rgba(255,170,80,${strength})`);
  light.addColorStop(1, "rgba(255,150,60,0)");
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function gate(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, lit: boolean) {
  ctx.strokeStyle = lit ? "#ffe2b0" : "rgba(255,243,223,.6)";
  ctx.lineWidth = size * 0.16;
  ctx.beginPath();
  ctx.moveTo(x - size / 2, y);
  ctx.lineTo(x - size / 2, y - size * 0.7);
  ctx.arc(x, y - size * 0.7, size / 2, Math.PI, 0);
  ctx.lineTo(x + size / 2, y);
  ctx.stroke();
}

export function wrap(measure: (text: string) => number, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && measure(longer) > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && measure(`${last}…`) > width) last = last.slice(0, -1).trimEnd();
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

export async function drawStory(story: Story): Promise<Blob> {
  const { photo, day, line, address, words } = story;
  const { width: W, height: H } = STORY;
  await Promise.all([
    document.fonts.load('80px Marcellus', "Día"),
    document.fonts.load('400 40px "Alegreya Sans"', "Día"),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  const scale = Math.max(W / photo.width, H / photo.height);
  ctx.drawImage(photo, (W - photo.width * scale) / 2, (H - photo.height * scale) / 2, photo.width * scale, photo.height * scale);

  const night = ctx.createLinearGradient(0, 700, 0, H);
  night.addColorStop(0, "rgba(11,26,38,0)");
  night.addColorStop(0.42, "rgba(11,26,38,.78)");
  night.addColorStop(0.7, "rgba(11,26,38,.94)");
  night.addColorStop(1, "rgba(11,26,38,1)");
  ctx.fillStyle = night;
  ctx.fillRect(0, 700, W, H - 700);

  // Instagram covers the top and bottom 250 pixels with its own buttons, so words stay between.
  ctx.fillStyle = "#fff3df";
  ctx.textBaseline = "alphabetic";
  ctx.font = "190px Marcellus";
  const title = words.day(day);
  ctx.fillText(title, 90, 1235);
  const after = 90 + ctx.measureText(title).width + 32;
  ctx.font = "54px Marcellus";
  ctx.fillStyle = "#ffd9a6";
  if (after + ctx.measureText(words.of).width < W - 90) ctx.fillText(words.of, after, 1235);

  ctx.font = '400 52px "Alegreya Sans"';
  ctx.fillStyle = "#fff3df";
  wrap((text) => ctx.measureText(text).width, line, W - 180, 2).forEach((part, i) => ctx.fillText(part, 90, 1325 + i * 64));

  for (let d = 1; d <= 100; d++) {
    const [x, y] = roadPoint(d);
    if (d <= day) glow(ctx, x, y, d === day ? 110 : 30, d === day ? 0.75 : 0.28);
    else {
      ctx.fillStyle = "rgba(185,200,204,.55)";
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, 7);
      ctx.fill();
    }
  }
  for (let d = 10; d <= 100; d += 10) {
    const [x, y] = roadPoint(d);
    gate(ctx, x, y + 8, d === 100 ? 44 : 30, d <= day);
  }
  for (let d = 1; d <= day; d++) {
    const [x, y] = roadPoint(d);
    flame(ctx, x, y + 6, d === day ? 62 : 17);
  }

  const next = day >= 100 ? words.arrived : day % 10 === 0 ? words.gate(day / 10) : words.toGate(10 - (day % 10));
  ctx.font = "44px Marcellus";
  ctx.fillStyle = "#ffd9a6";
  ctx.fillText(next, 90, 1700);
  ctx.font = '400 38px "Alegreya Sans"';
  ctx.fillStyle = "#b9c8cc";
  ctx.fillText(`${words.follow}: ${address}`, 90, 1760);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no picture"))), "image/jpeg", 0.92),
  );
}
