import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { noise } from "./land.ts";

const MOON = new THREE.Vector3(-0.72, 0.6, -0.34).normalize();
type Light = { keepUv?: boolean; base: THREE.ColorRepresentation; warm?: (p: THREE.Vector3, n: THREE.Vector3) => number; grain?: number };

/** Works the light into the model once, so the phone does not have to every frame. */
function bake(geometry: THREE.BufferGeometry, { base, warm, grain = 0.12, keepUv }: Light): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (!keepUv) g.deleteAttribute("uv");
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal;
  const out = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), b = new THREE.Color(base);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    const moon = Math.max(0, n.dot(MOON)) * 1.15;
    const sky = 0.32 + 0.24 * n.y;
    const speck = 1 - grain + grain * 2 * noise(p.x * 3.1 + p.z * 2.3, p.y * 3.7);
    c.setRGB((sky * 0.29 + moon * 0.29) * speck, (sky * 0.5 + moon * 0.5) * speck, (sky * 0.68 + moon * 0.68) * speck);
    const w = warm ? warm(p, n) : 0;
    c.r += w * 2.1;
    c.g += w * 1.22;
    c.b += w * 0.34;
    out[i * 3] = c.r * b.r;
    out[i * 3 + 1] = c.g * b.g;
    out[i * 3 + 2] = c.b * b.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return g;
}

/** Until its day comes a torch is cold bronze, so the road still ahead looks unlit. */
export function torchModel(lit: boolean): THREE.BufferGeometry {
  const profile = [[0.34, 0], [0.34, 0.12], [0.2, 0.2], [0.11, 0.3], [0.085, 1.25], [0.15, 1.33], [0.1, 1.4], [0.2, 1.52], [0.4, 1.74], [0.43, 1.84], [0.34, 1.84], [0.1, 1.7]];
  const pole = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 12);
  if (!lit) return bake(pole, { base: "#7b8584" });
  return bake(pole, { base: "#a5784f", warm: (p, n) => Math.max(0, p.y - 0.9) * 0.32 * (0.5 + 0.5 * Math.max(0, n.y)) + (p.y > 1.66 ? 0.5 : 0) });
}

/** Weathered marble beside the road: a gravestone, a standing column, a broken one and a fallen drum. */
export function ruinModels(): THREE.BufferGeometry[] {
  const flutes = 16;
  const shaft = (tall: number, foot: number, broken: number) => {
    const g = new THREE.CylinderGeometry(1, 1, tall, flutes * 2, 5).translate(0, tall / 2, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i), far = Math.hypot(x, z);
      const a = Math.atan2(z, x);
      const r = far < 0.01 ? 0 : foot * (1 - 0.05 * y) * (1 - 0.1 * Math.abs(Math.sin((a * flutes) / 2)));
      const top = y > tall - 0.01 ? broken * (0.6 * Math.cos(a - 1) + 0.5 * noise(a * 2 + 9, 3)) * (far < 0.01 ? 0.3 : 1) : 0;
      p.setXYZ(i, Math.cos(a) * r, y - top, Math.sin(a) * r);
    }
    g.computeVertexNormals();
    return g;
  };
  const block = (w: number, h: number, d: number, y: number) => new THREE.BoxGeometry(w, h, d, 3, 3, 1).translate(0, y + h / 2, 0);
  const roof = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.72, 0], [0.72, 0], [0, 0.42]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.36, bevelEnabled: false }).translate(0, 2.32, -0.18);
  const join = (...parts: THREE.BufferGeometry[]) => bake(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!, { base: "#ffffff", grain: 0.2, keepUv: true });
  return [
    join(block(1.5, 0.3, 0.7, -0.05), block(1.14, 2.1, 0.26, 0.25), roof),
    join(block(1.35, 0.28, 1.35, -0.05), shaft(4.1, 0.46, 0).translate(0, 0.22, 0), new THREE.CylinderGeometry(0.66, 0.44, 0.26, 20).translate(0, 4.4, 0), block(1.4, 0.24, 1.4, 4.5)),
    join(block(1.35, 0.28, 1.35, -0.05), shaft(1.9, 0.46, 0.5).translate(0, 0.22, 0)),
    join(shaft(1.1, 0.46, 0.12).rotateZ(Math.PI / 2).translate(0.5, 0.36, 0)),
  ];
}

export type Model = {
  gateLit: THREE.BufferGeometry; gateDark: THREE.BufferGeometry; rocks: THREE.BufferGeometry[];
  stoneMap: THREE.Texture; blocksMap: THREE.Texture; rockMap: THREE.Texture; plantMap: THREE.Texture;
  groundMap: THREE.Texture; pavingMap: THREE.Texture; sandMap: THREE.Texture;
};
export type Temple = { stone: THREE.BufferGeometry; blocks: THREE.BufferGeometry };

async function unpack(name: string): Promise<ArrayBuffer> {
  const response = await fetch(`/road/${name}.bin`);
  if (!response.ok || !response.body) throw new Error(`${name}: ${response.status}`);
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

/** Reads a building made by scripts/bake-models.ts, with its light already worked in. */
async function building(name: string): Promise<THREE.BufferGeometry> {
  const data = await unpack(name);
  const [points, corners] = new Uint32Array(data, 0, 2);
  const metres = (from: number, count: number) => Float32Array.from(new Int16Array(data, from, count), (v) => v / 1000);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(metres(8, points * 3), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(metres(8 + points * 6, points * 2), 2));
  const light = Float32Array.from(new Uint8Array(data, 8 + points * 10, points * 3), (v) => 2 * (v / 255) ** 2);
  g.setAttribute("color", new THREE.BufferAttribute(light, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(data, Math.ceil((8 + points * 13) / 4) * 4, corners), 1));
  return g;
}

/** Six stones in one file: counts first, then points, picture places and corners of each. */
async function stones(): Promise<THREE.BufferGeometry[]> {
  const data = await unpack("rocks");
  const [count] = new Uint32Array(data, 0, 1);
  const sizes = new Uint32Array(data, 4, count * 2);
  let at = 4 + count * 8;
  return Array.from({ length: count }, (_, i) => {
    const points = sizes[i * 2], corners = sizes[i * 2 + 1];
    const numbers = Float32Array.from(new Int16Array(data, at, points * 5), (v) => v / 8000);
    at += points * 10;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(numbers.slice(0, points * 3), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(numbers.slice(points * 3), 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(data, at, corners), 1));
    at += corners * 2;
    return g;
  });
}

/** Unpacked away from the page's own work, so loading a stage does not make taps wait. */
export async function picture(name: string, { repeat = false, flip = true, sharp = 4 } = {}) {
  const response = await fetch(`/road/${name}`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const image = await createImageBitmap(await response.blob(), { imageOrientation: flip ? "flipY" : "from-image", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const map = new THREE.Texture(image);
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.flipY = false; // already turned
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = sharp;
  map.needsUpdate = true;
  return map;
}

export async function loadModels(): Promise<Model> {
  const tile = { repeat: true };
  const [gateLit, gateDark, rocks, stoneMap, blocksMap, rockMap, plantMap, groundMap, pavingMap, sandMap] = await Promise.all([
    building("gate-lit"), building("gate-dark"), stones(), picture("stone.jpg", tile), picture("blocks.jpg", tile),
    picture("rocks.webp", { flip: false }), picture("plants.webp"), picture("ground.webp", { ...tile, flip: false }), picture("paving.webp", { ...tile, flip: false, sharp: 8 }), picture("sand.webp", { ...tile, flip: false }),
  ]);
  return { gateLit, gateDark, rocks, stoneMap, blocksMap, rockMap, plantMap, groundMap, pavingMap, sandMap };
}

/** Nearly 1 MB, and only visible in the last stages. */
export async function loadTemple(): Promise<Temple> {
  const [stone, blocks] = await Promise.all([building("temple-stone"), building("temple-blocks")]);
  return { stone, blocks };
}
