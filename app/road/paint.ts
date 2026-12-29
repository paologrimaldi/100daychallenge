import * as THREE from "three";
import { hash } from "./land.ts";

function sheet(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d")!, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export const glowTexture = () =>
  sheet(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,190,110,1)");
    g.addColorStop(0.18, "rgba(255,170,80,.5)");
    g.addColorStop(0.5, "rgba(255,150,64,.13)");
    g.addColorStop(1, "rgba(255,140,50,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

/** Soft random clouds that repeat without a seam: the raw material of fire, water and sky. */
export function noiseTexture() {
  const size = 128, data = new Uint8Array(size * size * 4);
  const cell = (n: number, x: number, y: number, f: number) => hash((((x % f) + f) % f) + n * 17 + 1, (((y % f) + f) % f) + n * 31 + 1);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let sum = 0, part = 0.53;
    for (let o = 0; o < 4; o++) {
      const f = 6 << o, u = (x / size) * f, v = (y / size) * f, i = Math.floor(u), j = Math.floor(v);
      const a = (u - i) ** 2 * (3 - 2 * (u - i)), b = (v - j) ** 2 * (3 - 2 * (v - j));
      const top = cell(o, i, j, f) * (1 - a) + cell(o, i + 1, j, f) * a, low = cell(o, i, j + 1, f) * (1 - a) + cell(o, i + 1, j + 1, f) * a;
      sum += part * (top * (1 - b) + low * b);
      part *= 0.5;
    }
    data.fill(Math.min(255, Math.max(0, 128 + (sum - 0.5) * 400)), (y * size + x) * 4, (y * size + x) * 4 + 4);
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** What waits past the next gate: morning over the sea. */
export const glimpseTexture = () =>
  sheet(256, 384, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, "#7fb2c4");
    sky.addColorStop(0.55, "#f6cf96");
    sky.addColorStop(1, "#fff1c9");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(140, h * 0.52, 0, 140, h * 0.52, 120);
    sun.addColorStop(0, "rgba(255,252,232,1)");
    sun.addColorStop(0.16, "rgba(255,240,200,.85)");
    sun.addColorStop(1, "rgba(255,214,140,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(112,136,132,.75)";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.62);
    for (let x = 0; x <= w; x += 4) ctx.lineTo(x, h * (0.6 - 0.07 * Math.abs(Math.sin(x * 0.021 + 1)) - 0.014 * Math.sin(x * 0.13)));
    ctx.lineTo(w, h * 0.62);
    ctx.fill();
    const sea = ctx.createLinearGradient(0, h * 0.62, 0, h);
    sea.addColorStop(0, "#c8c9a4");
    sea.addColorStop(0.3, "#5f9aa0");
    sea.addColorStop(1, "#2b6474");
    ctx.fillStyle = sea;
    ctx.fillRect(0, h * 0.62, w, h);
    for (let i = 0; i < 150; i++) {
      const y = h * 0.625 + Math.pow(hash(i, 40), 1.5) * h * 0.37;
      const spread = 12 + (y - h * 0.62) * 0.9;
      ctx.fillStyle = `rgba(255,240,196,${0.25 + hash(i, 41) * 0.5})`;
      ctx.fillRect(140 + (hash(i, 42) - 0.5) * spread * 2, y, 4 + hash(i, 43) * 16, 1.6);
    }
  });

export const mistTexture = () =>
  sheet(256, 64, (ctx, w, h) => {
    for (let i = 0; i < 26; i++) {
      const x = 40 + hash(i, 60) * (w - 80), y = h * 0.5 + (hash(i, 61) - 0.5) * 16, r = 14 + hash(i, 62) * 22;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(170,200,200,.16)");
      g.addColorStop(1, "rgba(170,200,200,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });
