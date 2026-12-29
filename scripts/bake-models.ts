/**
 * Builds the marble buildings of the road and works out their light in advance:
 * moonlight, shadow in the corners, and fire glowing between the columns.
 * Run with `npm run models`; the results are kept in public/road.
 */
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import * as THREE from "three";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshBVH } from "three-mesh-bvh";
import { ARCH } from "../app/road/land.ts";

type G = THREE.BufferGeometry;
type Fire = { at: [number, number, number]; power: number; reach: number };
const MOON = new THREE.Vector3(-0.72, 0.6, -0.34).normalize();

const box = (w: number, h: number, d: number, x: number, y: number, z: number): G => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const flat = (g: G): G => {
  const f = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(f.attributes)) if (name !== "position" && name !== "normal") f.deleteAttribute(name);
  return f;
};
/** Long flat faces get enough points to carry a gradient of light. */
const fine = (g: G, edge: number): G => new TessellateModifier(edge, 7).modify(flat(g));

/** A Doric column: tapering with a slight swell, twenty sharp flutes, cushion and slab. */
function column(x: number, y: number, z: number, h: number, r: number, detail = 1): G[] {
  const flutes = 20, around = flutes * 2 * detail, up = 7;
  const shaftH = h - r * 1.05;
  const shaft = new THREE.CylinderGeometry(1, 1, shaftH, around, up, true);
  const p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / shaftH + 0.5;
    const radius = r * (1 - 0.21 * t + 0.045 * Math.sin(t * Math.PI));
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const cut = 1 - 0.09 * Math.abs(Math.sin((a * flutes) / 2)) ** 0.7;
    p.setX(i, Math.cos(a) * radius * cut);
    p.setZ(i, Math.sin(a) * radius * cut);
  }
  shaft.computeVertexNormals();
  const cushion = [[0.79, 0], [0.82, 0.05], [0.81, 0.1], [0.98, 0.3], [1.16, 0.48], [1.2, 0.56], [1.14, 0.62]].map(([a, b]) => new THREE.Vector2(a * r, b * r));
  return [
    shaft.translate(x, y + shaftH / 2, z),
    new THREE.LatheGeometry(cushion, 28).translate(x, y + shaftH, z),
    fine(box(r * 2.55, r * 0.43, r * 2.55, x, y + shaftH + r * 0.83, z), 1),
  ].map(flat);
}

function prism(points: [number, number][], depth: number, z: number): G {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, z);
}

/** Fan of carved leaves for the corners of a roof. */
function palmette(x: number, y: number, z: number, size: number): G[] {
  const out = [box(0.5 * size, 0.22 * size, 0.4 * size, x, y + 0.08 * size, z)];
  for (let i = -3; i <= 3; i++) {
    const long = 1.15 - Math.abs(i) * 0.17;
    out.push(new THREE.SphereGeometry(0.5, 6, 5).scale(0.17 * size, long * size, 0.15 * size).translate(0, long * 0.5 * size, 0).rotateZ(-i * 0.36).translate(x, y + 0.12 * size, z));
  }
  return out;
}

/* ------------------------------------------------------------------ temple */

/** Heights are measured from the top of the terrace; the front faces -z. */
function temple(): { stone: G[]; blocks: G[]; fires: Fire[] } {
  const stone: G[] = [], blocks: G[] = [], fires: Fire[] = [];
  const W = 15.4, L = 27.5; // between the outer column centres
  const nx = 8, nz = 13, r = 0.8, colH = 8.2;
  const put = (e: number, ...g: G[]) => stone.push(...g.map((x) => fine(x, e)));

  for (let s = 0; s < 3; s++) put(1.1, box(W + 5.2 - s * 1.1, 0.46, L + 5.2 - s * 1.1, 0, 0.2 + s * 0.45, 0));
  const floor = 1.33;
  for (let i = 0; i < nx; i++) for (const z of [-L / 2, L / 2]) stone.push(...column(-W / 2 + (i * W) / (nx - 1), floor, z, colH, r));
  for (let i = 1; i < nz - 1; i++) for (const x of [-W / 2, W / 2]) stone.push(...column(x, floor, -L / 2 + (i * L) / (nz - 1), colH, r));
  // The second row across the porch, then the walls of the inner room with its tall door.
  for (let i = 0; i < 6; i++) stone.push(...column(-4.9 + i * 1.96, floor, -L / 2 + 3.2, colH - 0.3, 0.64));
  const roomW = 10.6, front = -L / 2 + 6.2, back = L / 2 - 3.4;
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => blocks.push(fine(box(w, h, d, x, y, z), 0.9));
  for (const s of [-1, 1]) {
    wall(0.7, colH, back - front + 3, (s * roomW) / 2, floor + colH / 2, (front + back) / 2 - 1.5);
    wall((roomW - 3.6) / 2, colH, 0.7, s * (1.8 + (roomW - 3.6) / 4), floor + colH / 2, front);
  }
  wall(roomW, colH, 0.7, 0, floor + colH / 2, back);
  wall(3.6, colH - 6.4, 0.7, 0, floor + 6.4 + (colH - 6.4) / 2, front);

  // Architrave, frieze and cornice, as four beams so the inside stays open to the light.
  const top = floor + colH;
  const ring = (out: number, h: number, y: number, t: number, e: number) => {
    const w = W + out * 2, l = L + out * 2;
    for (const s of [-1, 1]) put(e, box(w, h, t, 0, y + h / 2, s * (l / 2 - t / 2)), box(t, h, l - t * 2, s * (w / 2 - t / 2), y + h / 2, 0));
  };
  ring(0.78, 1.15, top, 1.55, 0.9);
  ring(0.88, 0.13, top + 1.15, 1.6, 1.4);
  ring(0.72, 1.15, top + 1.28, 1.4, 0.9);
  ring(1.35, 0.2, top + 2.43, 2.1, 1);
  ring(1.6, 0.26, top + 2.63, 2.3, 1);
  const triglyph = (x: number, z: number, along: "x" | "z") => {
    for (const o of [-0.27, 0, 0.27]) stone.push(flat(along === "x" ? box(0.19, 1.05, 0.17, x + o, top + 1.86, z) : box(0.17, 1.05, 0.19, x, top + 1.86, z + o)));
    stone.push(flat(along === "x" ? box(0.84, 0.12, 0.24, x, top + 2.37, z) : box(0.24, 0.12, 0.84, x, top + 2.37, z)));
    stone.push(flat(along === "x" ? box(0.84, 0.09, 0.62, x, top + 2.41, z * 1.028) : box(0.62, 0.09, 0.84, x * 1.05, top + 2.41, z)));
  };
  const fx = (nx - 1) * 2, fz = (nz - 1) * 2;
  for (let i = 0; i <= fx; i++) for (const s of [-1, 1]) triglyph(-W / 2 + (i * W) / fx, s * (L / 2 + 0.78), "x");
  for (let i = 0; i <= fz; i++) for (const s of [-1, 1]) triglyph(s * (W / 2 + 0.78), -L / 2 + (i * L) / fz, "z");

  // Pediments: a recessed wall with figures, under a projecting raking cornice.
  const base = top + 2.89, half = W / 2 + 1.6, rise = 3.15, end = L / 2 + 1.6;
  const slope = Math.atan2(rise, half), slant = Math.hypot(rise, half);
  for (const s of [-1, 1]) {
    put(0.8, prism([[-half + 0.5, 0], [half - 0.5, 0], [0, rise - 0.18]], 0.5, 0).translate(0, base, s * (end - 1.3) - 0.25));
    for (const k of [-1, 1]) {
      put(0.9, box(slant, 0.3, 1.5, 0, 0, 0).rotateZ(-k * slope).translate((k * half) / 2, base + rise / 2 + 0.1, s * (end - 0.72)));
      put(1.2, box(slant + 0.1, 0.12, 1.7, 0, 0, 0).rotateZ(-k * slope).translate((k * half) / 2, base + rise / 2 + 0.31, s * (end - 0.78)));
    }
    for (let i = -6; i <= 6; i++) {
      const x = i * 1.14, room = rise * (1 - Math.abs(x) / half) - 0.42;
      if (room < 0.4) continue;
      const lean = i * 0.09, z = s * (end - 0.82);
      const body = (rx: number, ry: number, ox: number, oy: number) => stone.push(flat(new THREE.SphereGeometry(1, 12, 9).scale(rx, ry, 0.24).rotateZ(-lean).translate(x + ox, base + oy, z)));
      body(0.27, room * 0.3, 0, room * 0.28);
      body(0.22, room * 0.24, lean * 0.3, room * 0.6);
      body(0.13 + room * 0.02, 0.13 + room * 0.02, lean * 0.6, room * 0.9);
      stone.push(flat(new THREE.CapsuleGeometry(0.07, room * 0.36, 3, 7).rotateZ(i % 2 ? 1.0 : -0.8).translate(x + (i % 2 ? 0.26 : -0.26), base + room * 0.62, z)));
    }
    stone.push(...palmette(0, base + rise + 0.25, s * (end - 0.6), 1.35).map(flat));
    for (const k of [-1, 1]) stone.push(...palmette(k * (half - 0.2), base + 0.25, s * (end - 0.6), 0.95).map(flat));
  }
  // Marble roof with raised tile joints and a small upright leaf at the foot of each row.
  const roofL = end * 2 - 1.2, rows = 30;
  for (const k of [-1, 1]) {
    put(1.6, box(slant, 0.2, roofL, 0, 0, 0).rotateZ(-k * slope).translate((k * half) / 2, base + rise / 2 + 0.12, 0));
    for (let i = 1; i < rows; i++) {
      const z = -roofL / 2 + (i * roofL) / rows;
      put(2.2, box(slant, 0.13, 0.17, 0, 0, 0).rotateZ(-k * slope).translate((k * half) / 2, base + rise / 2 + 0.28, z));
      stone.push(flat(new THREE.SphereGeometry(0.2, 6, 5).scale(0.6, 1.5, 1).translate(k * (half - 0.05), base + 0.24, z)));
    }
  }
  put(1.6, box(0.36, 0.3, roofL, 0, base + rise + 0.28, 0));

  // The terrace it stands on goes deep into the hill, so no edge can hang in the air.
  blocks.push(fine(box(W + 12, 9, L + 12, 0, -4.5, 0), 1.3));
  put(1.3, box(W + 12.6, 0.35, 0.7, 0, 0.0, -(L + 12) / 2), box(W + 12.6, 0.35, 0.7, 0, 0.0, (L + 12) / 2));
  for (const k of [-1, 1]) put(1.3, box(0.7, 0.35, L + 12, (k * (W + 12)) / 2, 0.0, 0));
  const lip = -(L + 12) / 2;
  for (let s = 0; s < 8; s++) put(1, box(8.5, 4, 0.62, 0, -2.02 - s * 0.26, lip - 0.3 - s * 0.58));
  for (const k of [-1, 1]) {
    blocks.push(fine(box(1.5, 5, 5.4, k * 5, -2.35, lip - 2.4), 1));
    // Fire bowls either side of the stairs.
    stone.push(...[new THREE.CylinderGeometry(0.42, 0.62, 1.1, 14), new THREE.LatheGeometry([[0.2, 0], [0.32, 0.12], [0.75, 0.42], [0.82, 0.55], [0.6, 0.5], [0, 0.36]].map(([a, b]) => new THREE.Vector2(a, b)), 18).translate(0, 0.55, 0)].map((g) => flat(g.translate(k * 5, 0.7, lip - 3.6))));
    fires.push({ at: [k * 5, 2.7, lip - 3.8], power: 5, reach: 0.045 });
  }

  // Lamps on the floor between the columns and the walls, and a great fire inside.
  for (let i = 0; i < 7; i++) fires.push({ at: [-6.6 + i * 2.2, floor + 0.7, -L / 2 + 1.55], power: 1.35, reach: 0.13 });
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) fires.push({ at: [s * (W / 2 - 1.15), floor + 0.7, -L / 2 + 3 + i * 2.9], power: 1.35, reach: 0.13 });
  fires.push({ at: [0, floor + 3.4, front + 4], power: 15, reach: 0.06 }, { at: [0, floor + 2.5, front - 1.6], power: 3.2, reach: 0.1 });
  return { stone, blocks, fires };
}

/* -------------------------------------------------------------------- gate */



function gate(): G[] {
  const { half, spring } = ARCH;
  const parts: G[] = [];
  const wall = new THREE.Shape();
  wall.moveTo(-4.3, -1.5);
  wall.lineTo(-4.3, 8);
  wall.lineTo(4.3, 8);
  wall.lineTo(4.3, -1.5);
  wall.lineTo(half, -1.5);
  wall.lineTo(half, spring);
  wall.absarc(0, spring, half, 0, Math.PI, false);
  wall.lineTo(-half, -1.5);
  wall.closePath();
  parts.push(fine(new THREE.ExtrudeGeometry(wall, { depth: 1.3, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -0.65), 1.1));
  for (const s of [-1, 1]) {
    parts.push(flat(box(2.6, 2.2, 3.6, s * 3.72, -0.9, 0)), flat(box(2.3, 0.28, 3.2, s * 3.72, 0.34, 0)));
    for (const z of [-1.14, 1.14]) parts.push(...column(s * 3.72, 0.48, z, 7.05, 0.5));
    parts.push(flat(box(0.9, 0.28, 1.72, s * (half + 0.38), spring - 0.12, 0)));
  }
  const wedges = 13;
  for (let i = 0; i < wedges; i++) {
    const a = (Math.PI * (i + 0.5)) / wedges, key = i === (wedges - 1) / 2, r = half + (key ? 0.46 : 0.34);
    parts.push(flat(new THREE.BoxGeometry(key ? 0.98 : 0.7, 0.535, 1.6 + (key ? 0.26 : 0.07 * (i % 2))).rotateZ(a).translate(Math.cos(a) * r, spring + Math.sin(a) * r, 0)));
  }
  const y = 7.5;
  parts.push(...[box(9.4, 0.6, 3.3, 0, y + 0.3, 0), box(9.55, 0.1, 3.45, 0, y + 0.65, 0), box(9.2, 0.8, 3.1, 0, y + 1.1, 0), box(10.3, 0.16, 4.1, 0, y + 1.6, 0), box(10.6, 0.2, 4.4, 0, y + 1.78, 0)].map((g) => fine(g, 1.6)));
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
    const x = -4.2 + i * 1.05;
    for (const o of [-0.17, 0, 0.17]) parts.push(flat(box(0.115, 0.72, 0.1, x + o, y + 1.1, s * 1.58)));
    parts.push(flat(box(0.54, 0.07, 0.4, x, y + 1.5, s * 1.8)));
  }
  const b = y + 1.88, w = 5.3, rise = 1.95, slope = Math.atan2(rise, w), slant = Math.hypot(rise, w);
  parts.push(fine(prism([[-w + 0.3, 0], [w - 0.3, 0], [0, rise - 0.1]], 3.1, -1.55).translate(0, b, 0), 1.5));
  for (const k of [-1, 1]) parts.push(fine(box(slant, 0.22, 4.4, 0, 0, 0).rotateZ(-k * slope).translate((k * w) / 2, b + rise / 2 + 0.08, 0), 1.6));
  // A flame in a wreath, carved in the pediment.
  for (const s of [-1, 1]) parts.push(flat(new THREE.TorusGeometry(0.52, 0.1, 6, 18).translate(0, b + 0.72, s * 1.58)), flat(new THREE.SphereGeometry(0.2, 8, 7).scale(1, 1.6, 0.6).translate(0, b + 0.74, s * 1.58)));
  for (const s of [-1, 1]) {
    parts.push(...palmette(0, b + rise + 0.12, s * 1.9, 0.8).map(flat));
    for (const k of [-1, 1]) parts.push(...palmette(k * (w - 0.2), b + 0.12, s * 1.9, 0.62).map(flat));
  }
  return parts;
}

/* ------------------------------------------------------------------- light */

/** The same directions for every point keep the shading smooth. */
const RAYS = Array.from({ length: 72 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 72, a = i * 2.399963;
  return new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
});

function light(part: G, everything: MeshBVH, fires: Fire[], moonPower: number) {
  const g = mergeVertices(part, 1e-3);
  const p = g.attributes.position, n = g.attributes.normal;
  const colour = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2);
  const at = new THREE.Vector3(), up = new THREE.Vector3(), to = new THREE.Vector3(), ray = new THREE.Ray();
  const blocked = (dir: THREE.Vector3, far: number) => {
    ray.origin.copy(at);
    ray.direction.copy(dir);
    const hit = everything.raycastFirst(ray, THREE.DoubleSide);
    return !!hit && hit.distance < far;
  };
  for (let i = 0; i < p.count; i++) {
    up.fromBufferAttribute(n, i).normalize();
    at.fromBufferAttribute(p, i).addScaledVector(up, 0.045);
    let open = 0, sum = 0;
    for (const d of RAYS) {
      const c = d.dot(up);
      if (c <= 0.02) continue;
      sum += c;
      if (!blocked(d, 7)) open += c * (0.55 + 0.45 * d.y);
    }
    const sky = open / sum;
    const facing = MOON.dot(up);
    const moon = facing > 0 && !blocked(MOON, 80) ? facing * moonPower : 0;
    let warm = 0;
    for (const f of fires) {
      to.set(...f.at).sub(at);
      const far = to.length();
      to.divideScalar(far);
      const c = to.dot(up) * 0.85 + 0.15;
      const w = (f.power * c) / (1 + far * far * f.reach * 6);
      if (c > 0 && w > 0.004 && !blocked(to, far)) warm += w;
    }
    warm = warm / (1 + warm * 0.42); // bright spots roll off instead of burning out
    colour.set([
      0.022 + sky * 0.17 + moon * 0.29 + warm * 0.95,
      0.036 + sky * 0.29 + moon * 0.5 + warm * 0.55,
      0.048 + sky * 0.4 + moon * 0.68 + warm * 0.15,
    ], i * 3);
    // Stone is wrapped from whichever side the surface faces.
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(up.x), ay = Math.abs(up.y), az = Math.abs(up.z);
    if (ay >= ax && ay >= az) uv.set([x / 4, z / 4], i * 2);
    else if (ax > az) uv.set([z / 4, y / 4], i * 2);
    else uv.set([x / 4, y / 4], i * 2);
  }
  return { position: p.array as Float32Array, uv, colour, index: g.index!.array };
}

/** Count of points and corners, then positions and stone in 16 bits, light in 8, corners in 32. */
function save(name: string, { position, uv, colour, index }: ReturnType<typeof light>) {
  const points = position.length / 3;
  const size = 8 + points * 6 + points * 4 + points * 3;
  const start = Math.ceil(size / 4) * 4;
  const file = Buffer.alloc(start + index.length * 4);
  file.writeUInt32LE(points, 0);
  file.writeUInt32LE(index.length, 4);
  const clamp = (v: number) => Math.max(-32767, Math.min(32767, Math.round(v)));
  for (let i = 0; i < points * 3; i++) file.writeInt16LE(clamp(position[i] * 1000), 8 + i * 2);
  for (let i = 0; i < points * 2; i++) file.writeInt16LE(clamp(uv[i] * 1000), 8 + points * 6 + i * 2);
  for (let i = 0; i < points * 3; i++) file[8 + points * 10 + i] = Math.round(255 * Math.sqrt(Math.min(1, colour[i] / 2)));
  for (let i = 0; i < index.length; i++) file.writeUInt32LE(index[i], start + i * 4);
  const small = gzipSync(file, { level: 9 });
  writeFileSync(new URL(`../public/road/${name}.bin`, import.meta.url), small);
  console.log(`${name}: ${points} points, ${index.length / 3} triangles, ${(small.length / 1024).toFixed(0)} KB`);
}

const ground = flat(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2));
const t = temple();
const stone = mergeGeometries(t.stone)!, blocks = mergeGeometries(t.blocks)!;
const all = new MeshBVH(mergeGeometries([stone, blocks, ground.clone().translate(0, -2.2, 0)])!);
save("temple-stone", light(stone, all, t.fires, 0.85));
save("temple-blocks", light(blocks, all, t.fires, 0.85));

const g = mergeGeometries(gate())!;
const around = new MeshBVH(mergeGeometries([g, ground])!);
const torches: Fire[] = [-1, 1].flatMap((s) => [{ at: [s * 2.6, 2.2, -3.2], power: 1.5, reach: 0.05 }] as Fire[]);
const doorway: Fire[] = [[-1.2, 1.5], [1.2, 1.5], [0, 4.2], [0, 6]].flatMap(([x, y]) => [-0.3, 0.3].map((z) => ({ at: [x, y, z] as [number, number, number], power: 0.55, reach: 0.08 })));
save("gate-lit", light(g, around, [...torches, ...doorway], 0.8));
save("gate-dark", light(g, around, [], 0.8));
