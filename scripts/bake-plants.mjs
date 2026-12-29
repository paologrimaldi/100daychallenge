/**
 * Turns detailed plants, stones and ground (CC0, Poly Haven) into light files for the road.
 * Usage: npm run plants -- <folder with models/ and tiles/> [--only=plants,stones,tiles]
 * The sources are about 500 MB, so they are not kept here; see public/road/LICENSE.txt for the names.
 */
import { createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { gzipSync } from "node:zlib";
import sharp from "sharp";

const { chromium } = createRequire(import.meta.url)("playwright");
const [source, flag = ""] = process.argv.slice(2);
if (!source) throw new Error("Give the folder that holds models/ and tiles/");
const only = flag.replace("--only=", "");
const wants = (part) => !only || only.split(",").includes(part);
const here = import.meta.dirname, out = join(here, "../public/road");
const TYPES = { ".js": "text/javascript", ".html": "text/html", ".jpg": "image/jpeg", ".png": "image/png" };

const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
  const file = path.startsWith("/three/") ? join(here, "../node_modules", path)
    : /^\/(models|tiles)\//.test(path) ? join(source, path) : join(here, path);
  if (!existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(response);
}).listen(0, "127.0.0.1");
await new Promise((done) => server.once("listening", done));
const url = `http://127.0.0.1:${server.address().port}/bake-plants.html`;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
async function open() {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error(e.message));
  page.on("console", (m) => m.type() === "error" && console.error(m.text()));
  await page.goto(url);
  await page.waitForFunction(() => document.title === "ready");
  return page;
}
const bytes = (dataUrl) => Buffer.from(dataUrl.split(",")[1], "base64");

/** Lets colour run out past the edge of a cut-out, so no dark line shows around it. */
async function bleed(image, width, height, steps) {
  const px = await image.ensureAlpha().raw().toBuffer();
  let known = new Uint8Array(width * height);
  for (let i = 0; i < known.length; i++) known[i] = px[i * 4 + 3] > 24 ? 1 : 0;
  for (let s = 0; s < steps; s++) {
    const next = known.slice();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (known[i]) continue;
      let n = 0, r = 0, g = 0, b = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy, j = Y * width + X;
        if (X < 0 || Y < 0 || X >= width || Y >= height || !known[j]) continue;
        n++; r += px[j * 4]; g += px[j * 4 + 1]; b += px[j * 4 + 2];
      }
      if (n) { px[i * 4] = r / n; px[i * 4 + 1] = g / n; px[i * 4 + 2] = b / n; next[i] = 1; }
    }
    known = next;
  }
  return sharp(px, { raw: { width, height, channels: 4 } });
}

async function plants() {
  const page = await open();
  const rows = await page.evaluate(() => bake.rows());
  const width = 2048, height = rows.reduce((a, r) => a + r.h, 0);
  const layers = [], cards = [];
  let top = 0;
  for (const [r, row] of rows.entries()) {
    let left = 0;
    for (const [c, { kind, w }] of row.cells.entries()) {
      const shot = await page.evaluate(([r, c]) => bake.picture(r, c), [r, c]);
      // Two empty pixels all round keep neighbours apart when the picture is shown small.
      const input = await sharp(bytes(shot.png)).resize(w - 4, row.h - 4, { fit: "fill" }).png().toBuffer();
      layers.push({ input, left: left + 2, top: top + 2 });
      const round = (v) => Math.round(v * 1000) / 1000;
      cards.push({ kind, at: [(left + 2) / width, 1 - (top + row.h - 2) / height, (left + w - 2) / width, 1 - (top + 2) / height].map((v) => Math.round(v * 1e5) / 1e5), wide: round(shot.wide), tall: round(shot.tall), foot: round(shot.foot) });
      console.log(kind, shot.wide.toFixed(1), shot.tall.toFixed(1));
      left += w;
    }
    top += row.h;
  }
  const sheet = sharp({ create: { width, height, channels: 4, background: "#0000" } }).composite(layers).png();
  const image = await bleed(sharp(await sheet.toBuffer()), width, height, 10);
  await image.webp({ quality: 82, alphaQuality: 80, exact: true, effort: 6 }).toFile(join(out, "plants.webp"));
  writeFileSync(join(here, "../app/road/plants.json"), JSON.stringify(cards, null, 1) + "\n");
  await page.close();
}

async function stones() {
  const page = await open();
  const size = 1024;
  const { png, stones } = await page.evaluate((s) => bake.stones(s), size * 2);
  const image = await bleed(sharp(await sharp(bytes(png)).resize(size, size).png().toBuffer()), size, size, 8);
  await image.removeAlpha().webp({ quality: 78, effort: 6 }).toFile(join(out, "rocks.webp"));
  const parts = [Buffer.from(Uint32Array.of(stones.length, ...stones.flatMap((s) => [s.points.length / 3, s.index.length])).buffer)];
  for (const s of stones) parts.push(Buffer.from(Int16Array.from([...s.points, ...s.uvs], (v) => Math.round(v * 8000)).buffer), Buffer.from(Uint16Array.from(s.index).buffer));
  writeFileSync(join(out, "rocks.bin"), gzipSync(Buffer.concat(parts), { level: 9 }));
  console.log("stones", stones.map((s) => s.index.length / 3).join(" "));
  await page.close();
}

/** Evens out light that is stronger on one side of a tile, which would show as stripes once it repeats. */
async function level(png, size) {
  const { data } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const raw = { raw: { width: size, height: size, channels: 3 } };
  const small = await sharp(data, raw).resize(64, 64, { fit: "fill" }).png().toBuffer();
  const blurred = await sharp(small).blur(7).png().toBuffer();
  const soft = await sharp(blurred).resize(size, size, { fit: "fill", kernel: "cubic" }).removeAlpha().raw().toBuffer();
  const mean = [0, 1, 2].map((c) => { let sum = 0; for (let i = c; i < soft.length; i += 3) sum += soft[i]; return (sum * 3) / soft.length; });
  for (let i = 0; i < data.length; i++) data[i] = Math.min(255, (data[i] * mean[i % 3]) / Math.max(1, soft[i]));
  return sharp(data, raw).png().toBuffer();
}

async function tiles() {
  const page = await open();
  for (const [name, file, metres, size, relief, light] of [["coast_sand_rocks_02", "ground", 4, 1024, 1.4, 150], ["concrete_rock_path", "paving", 4, 1024, 1.6, 165], ["coast_sand_01", "sand", 4, 512, 1.2, 175]]) {
    const png = await level(bytes(await page.evaluate((a) => bake.tile(...a), [name, metres, size, relief])), size);
    // The road decides how bright the ground is; the picture only brings the detail.
    const { channels } = await sharp(png).stats();
    const mean = channels.slice(0, 3).reduce((a, c) => a + c.mean, 0) / 3;
    await sharp(png).removeAlpha().linear(light / mean, 0).modulate({ saturation: 0.7 }).webp({ quality: 66, effort: 6 }).toFile(join(out, `${file}.webp`));
  }
  await page.close();
}

await Promise.all([wants("plants") && plants(), wants("stones") && stones(), wants("tiles") && tiles()]);
await browser.close();
server.close();
