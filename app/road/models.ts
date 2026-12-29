import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hash, noise } from "./land.ts";

const MOON = new THREE.Vector3(-0.72, 0.6, -0.34).normalize();
type Light = { base: THREE.ColorRepresentation; warm?: (p: THREE.Vector3, n: THREE.Vector3) => number; grain?: number };

/** Works the light into the model once, so the phone does not have to every frame. */
function bake(geometry: THREE.BufferGeometry, { base, warm, grain = 0.12 }: Light): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute("uv");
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

export function cypressModel(): THREE.BufferGeometry {
  const cones: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const cone = new THREE.ConeGeometry(0.92 * Math.pow(1 - t * 0.8, 0.8), 2.3 - t * 0.5, 9, 2, true);
    const p = cone.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const k = 0.78 + 0.44 * hash(Math.round(p.getX(v) * 9) + i * 7 + 20, Math.round(p.getZ(v) * 9) + 20);
      p.setX(v, p.getX(v) * k);
      p.setZ(v, p.getZ(v) * k);
    }
    cones.push(cone.rotateY(i * 1.3).translate((hash(i, 3) - 0.5) * 0.12, 1.4 + i * 0.86, 0));
  }
  const g = mergeGeometries(cones)!;
  g.computeVertexNormals();
  return bake(g, { base: "#4f6f58", grain: 0.35 });
}

export function oliveModel(): THREE.BufferGeometry {
  const blobs: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.14, 0.26, 1.5, 7, 1, true).translate(0, 0.7, 0).toNonIndexed()];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.IcosahedronGeometry(0.72 + hash(i, 9) * 0.4, 1);
    const p = g.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const k = 0.8 + 0.4 * hash(Math.round(p.getX(v) * 7) + 30 + i, Math.round(p.getY(v) * 7) + Math.round(p.getZ(v) * 5) + 40);
      p.setXYZ(v, p.getX(v) * k, p.getY(v) * k * 0.78, p.getZ(v) * k);
    }
    const a = i * 0.9;
    blobs.push(g.translate(Math.cos(a) * 0.85 * (i ? 1 : 0), 1.8 + hash(i, 12) * 0.75, Math.sin(a) * 0.85 * (i ? 1 : 0)));
  }
  const g = mergeGeometries(blobs)!;
  g.computeVertexNormals();
  return bake(g, { base: "#7f8c66", grain: 0.35 });
}

export function rockModel(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  for (let v = 0; v < p.count; v++) {
    const k = 0.68 + 0.6 * noise(p.getX(v) * 1.6 + 5, p.getY(v) * 1.6 + p.getZ(v) * 1.9 + 5);
    p.setXYZ(v, p.getX(v) * k * 1.25, p.getY(v) * k * 0.72, p.getZ(v) * k);
  }
  g.computeVertexNormals();
  return bake(g, { base: "#a3a59c", grain: 0.25 });
}

export type Model = { stone: THREE.BufferGeometry; blocks: THREE.BufferGeometry; gateLit: THREE.BufferGeometry; gateDark: THREE.BufferGeometry; stoneMap: THREE.Texture; blocksMap: THREE.Texture };

/** Reads a building made by scripts/bake-models.ts, with its light already worked in. */
async function building(name: string): Promise<THREE.BufferGeometry> {
  const response = await fetch(`/road/${name}.bin`);
  if (!response.ok || !response.body) throw new Error(`${name}: ${response.status}`);
  const data = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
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

export async function loadModels(): Promise<Model> {
  const stoneFrom = async (name: string) => {
    const map = await new THREE.TextureLoader().loadAsync(`/road/${name}.jpg`);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  };
  const [stone, blocks, gateLit, gateDark, stoneMap, blocksMap] = await Promise.all([
    building("temple-stone"), building("temple-blocks"), building("gate-lit"), building("gate-dark"), stoneFrom("stone"), stoneFrom("blocks"),
  ]);
  return { stone, blocks, gateLit, gateDark, stoneMap, blocksMap };
}
