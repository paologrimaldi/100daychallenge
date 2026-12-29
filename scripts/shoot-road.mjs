/**
 * Takes the pictures that stand in for the road before it loads, one for each day,
 * and the views through the closed gates. Run the app, then: npm run stills [-- first last]
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import sharp from "sharp";

const { chromium } = createRequire(import.meta.url)("playwright");
const [first = 0, last = 100] = process.argv.slice(2).map(Number);
const origin = process.env.ORIGIN ?? "http://localhost:5173";
const road = join(import.meta.dirname, "../public/road"), out = join(road, "still");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

async function shoot(name, viewport, deviceScaleFactor, days) {
  const context = await browser.newContext({ viewport, deviceScaleFactor });
  const page = await context.newPage();
  await page.goto(`${origin}/lab?key=${process.env.LAB_KEY}`);
  await page.goto(`${origin}/lab/road?level=still&day=${days[0]}`);
  await page.addStyleTag({ content: ".road-top, .road-bottom { display: none !important }" });
  await page.waitForFunction(() => window.road, null, { timeout: 60_000 });
  for (const day of days) {
    await page.evaluate((d) => window.road.setDay(d), day);
    await page.waitForTimeout(day % 10 === 0 || day === days[0] ? 1500 : 120); // a new country brings its own pictures
    const shot = await page.screenshot();
    if (name) await sharp(shot).webp({ quality: 58, effort: 5 }).toFile(join(out, `${name}-${day}.webp`));
    else {
      // The view through a gate: the country behind it, brighter than the night on this side.
      const glow = Buffer.from('<svg width="320" height="480"><radialGradient id="g" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="#ffe9bd" stop-opacity=".75"/><stop offset=".5" stop-color="#ffcf88" stop-opacity=".28"/><stop offset="1" stop-color="#ffcf88" stop-opacity="0"/></radialGradient><rect width="320" height="480" fill="url(#g)"/></svg>');
      await sharp(shot).resize(320, 480).modulate({ brightness: 1.55, saturation: 1.1 }).composite([{ input: glow, blend: "screen" }]).webp({ quality: 74 }).toFile(join(road, `glimpse-${(day - 2) / 10}.webp`));
    }
  }
  await context.close();
}

const days = Array.from({ length: last - first + 1 }, (_, i) => first + i);
const half = Math.ceil(days.length / 2);
if (process.argv.length < 4) await shoot("", { width: 400, height: 600 }, 1, [12, 22, 32, 42, 52, 62, 72, 82, 92]);
for (const [name, viewport, scale] of [["tall", { width: 390, height: 844 }, 1.4], ["wide", { width: 1280, height: 760 }, 1]])
  await Promise.all([shoot(name, viewport, scale, days.slice(0, half)), days.length > 1 && shoot(name, viewport, scale, days.slice(half))]);
await browser.close();
