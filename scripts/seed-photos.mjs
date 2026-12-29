// Fills storage with 100 different photos at print size (1,800 × 2,400, about 1 MB each).
// Usage: node --env-file=.env scripts/seed-photos.mjs http://localhost:5173
import sharp from "sharp";

const [origin = "http://localhost:5173"] = process.argv.slice(2);
const W = 1800;
const H = 2400;
const source = new URL("./assets/sample-photo.jpg", import.meta.url).pathname;
const base = await sharp(source).resize(Math.round(W * 1.3), Math.round(H * 1.3), { fit: "cover" }).toBuffer();
let total = 0;

async function make(n) {
  const crop = {
    left: Math.floor(W * 0.3 * (((n * 37) % 100) / 100)),
    top: Math.floor(H * 0.3 * (((n * 61) % 100) / 100)),
    width: W,
    height: H,
  };
  // Fine grain stands in for the detail of a real camera photo, which sets the file size.
  const grain = await sharp({
    create: { width: W, height: H, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 22 } },
  }).png({ compressionLevel: 0 }).toBuffer();
  return sharp(await sharp(base).extract(crop).modulate({ hue: (n * 23) % 360, brightness: 0.85 + (n % 7) * 0.05 }).png({ compressionLevel: 0 }).toBuffer())
    .composite([{ input: grain, blend: "soft-light" }])
    .jpeg({ quality: 88 })
    .toBuffer();
}

async function send(n, tries = 4) {
  const photo = await make(n);
  const response = await fetch(`${origin}/api/lab/photo/${n}`, {
    method: "PUT",
    body: photo,
    headers: { "x-lab-key": process.env.LAB_KEY ?? "" },
  });
  if (response.status >= 500 && tries > 1) {
    await new Promise((done) => setTimeout(done, 3000)); // a fresh deployment takes a moment to reach everywhere
    return send(n, tries - 1);
  }
  if (!response.ok) throw new Error(`Photo ${n}: ${response.status} ${await response.text()}`);
  total += photo.length;
}

let next = 1;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next <= 100) await send(next++);
}));
console.log(`100 photos, ${(total / 1e6).toFixed(0)} MB`);
