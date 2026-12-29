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

/** Four moments of one fire, side by side, so neighbours never burn in step. */
export const FIRES = 4;
export const flameTexture = () =>
  sheet(128 * FIRES, 256, (ctx) => {
    for (let f = 0; f < FIRES; f++) {
      const layers: [string, number, number][] = [
        ["rgba(255,92,18,.55)", 1, 12], ["rgba(255,140,36,.9)", 0.8, 6], ["rgba(255,196,92,1)", 0.56, 5], ["rgba(255,246,214,1)", 0.33, 4],
      ];
      for (const [colour, size, blur] of layers) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(f * 128, 0, 128, 256);
        ctx.clip();
        // Safari has no canvas blur filter, so only the soft shadow of an off-screen shape is drawn.
        ctx.shadowBlur = blur * 2;
        ctx.shadowColor = colour;
        ctx.shadowOffsetX = 2000;
        ctx.translate(f * 128 + 64 - 2000, 236);
        ctx.scale(size, size);
        const lean = [-13, 10, 5, -6][f];
        const tall = [206, 190, 212, 180][f];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-58, -8, -50, -78, -22 + lean * 0.4, -112);
        ctx.bezierCurveTo(-12 + lean, -140, -4 + lean, -168, lean, -tall);
        ctx.bezierCurveTo(14 + lean, -160, 30 + lean, -128, 38 - lean * 0.5, -96);
        ctx.bezierCurveTo(56, -52, 46, -6, 0, 0);
        ctx.fillStyle = "#000";
        ctx.fill();
        ctx.restore();
      }
    }
  });

/** Irregular paving, drawn as cells around scattered points; it tiles in both directions. */
export const pavingTexture = () =>
  sheet(256, 512, (ctx, w, h) => {
    const cols = 5, rows = 11;
    const pts: [number, number, number][] = [];
    for (let r = -1; r <= rows; r++)
      for (let c = -1; c <= cols; c++) {
        const cc = (c + cols) % cols, rr = (r + rows) % rows;
        pts.push([
          (c + 0.5 + (r & 1 ? 0.25 : -0.25) + (hash(cc + 3, rr + 5) - 0.5) * 0.5) * (w / cols),
          (r + 0.5 + (hash(cc + 11, rr + 7) - 0.5) * 0.55) * (h / rows),
          hash(cc + 21, rr + 17),
        ]);
      }
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let a = 1e9, b = 1e9, tone = 0;
        for (const [px, py, t] of pts) {
          const d = Math.hypot(x - px, (y - py) * 1.05);
          if (d < a) { b = a; a = d; tone = t; } else if (d < b) b = d;
        }
        const edge = Math.min(1, (b - a) / 7);
        const round = 0.8 + 0.2 * Math.min(1, (b - a) / 22);
        const grain = 0.9 + 0.2 * hash(x * 1.7 + 1, y * 1.3 + 1);
        const v = (0.24 + 0.76 * edge * edge) * round * grain * (0.74 + 0.3 * tone);
        const side = Math.min(x, w - x) / w;
        const i = (y * w + x) * 4;
        img.data[i] = 232 * v;
        img.data[i + 1] = 220 * v;
        img.data[i + 2] = 197 * v;
        img.data[i + 3] = 255 * Math.min(1, Math.max(0, (side - 0.012 - 0.05 * hash(Math.floor(y / 9), x < w / 2 ? 1 : 2)) * 26));
      }
    ctx.putImageData(img, 0, 0);
  }, true);

export const groundTexture = () =>
  sheet(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#86897a";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 15000; i++) {
      const x = hash(i, 1) * w, y = hash(i, 2) * h, v = hash(i, 3);
      ctx.strokeStyle = v > 0.5 ? `rgba(226,218,176,${0.1 + v * 0.22})` : `rgba(28,34,24,${0.12 + v * 0.4})`;
      ctx.lineWidth = 0.6 + hash(i, 4) * 1.3;
      const lean = (hash(i, 5) - 0.5) * 7, tall = 3 + hash(i, 6) * 9;
      for (const ox of [0, x > w - 8 ? -w : x < 8 ? w : 0])
        for (const oy of [0, y > h - 14 ? -h : y < 14 ? h : 0]) {
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.lineTo(x + ox + lean, y + oy - tall);
          ctx.stroke();
        }
    }
  }, true);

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

/** Night overhead, the last light of dusk behind Athens. The sand-green step keeps blue and gold from mixing into mauve. */
export const skyTexture = () =>
  sheet(16, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#06131f");
    g.addColorStop(0.26, "#0c2435");
    g.addColorStop(0.4, "#1d485a");
    g.addColorStop(0.46, "#87866c");
    g.addColorStop(0.495, "#e3a75c");
    g.addColorStop(0.53, "#46665f");
    g.addColorStop(1, "#173a40");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
