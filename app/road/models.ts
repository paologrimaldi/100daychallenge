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
    c.setRGB((sky * 0.36 + moon * 0.36) * speck, (sky * 0.4 + moon * 0.44) * speck, (sky * 0.74 + moon * 0.74) * speck);
    const w = warm ? warm(p, n) : 0;
    c.r += w * 2.1;
    c.g += w * 1.15;
    c.b += w * 0.42;
    out[i * 3] = c.r * b.r;
    out[i * 3 + 1] = c.g * b.g;
    out[i * 3 + 2] = c.b * b.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return g;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function column(x: number, z: number, h: number, r: number, y = 0) {
  const flutes = 16;
  const shaft = new THREE.CylinderGeometry(r * 0.84, r, h, flutes * 2, 5, true);
  const p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const cut = 1 - 0.085 * (0.5 - 0.5 * Math.cos(a * flutes));
    p.setX(i, p.getX(i) * cut);
    p.setZ(i, p.getZ(i) * cut);
  }
  shaft.computeVertexNormals();
  return [
    shaft.translate(x, y + h / 2, z),
    new THREE.CylinderGeometry(r * 1.32, r * 0.86, r * 0.55, 20).translate(x, y + h + r * 0.27, z),
    box(r * 2.9, r * 0.42, r * 2.9, x, y + h + r * 0.74, z),
  ];
}

export const ARCH = { half: 2.5, spring: 4.6 };

/** A marble gate: stepped base, carved arch, fluted columns, frieze and pediment. */
export function gateModel(lit: boolean): THREE.BufferGeometry {
  const { half, spring } = ARCH;
  const wall = new THREE.Shape();
  wall.moveTo(-4.3, 0);
  wall.lineTo(-4.3, 8.1);
  wall.lineTo(4.3, 8.1);
  wall.lineTo(4.3, 0);
  wall.lineTo(half, 0);
  wall.lineTo(half, spring);
  wall.absarc(0, spring, half, 0, Math.PI, false);
  wall.lineTo(-half, 0);
  wall.closePath();
  const parts: THREE.BufferGeometry[] = [
    new THREE.ExtrudeGeometry(wall, { depth: 1.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 22 }).translate(0, 0, -0.65),
  ];
  for (const s of [-1, 1]) {
    parts.push(box(2.5, 0.36, 3.5, s * 3.72, 0.02, 0), box(2.2, 0.3, 3.1, s * 3.72, 0.32, 0));
    for (const z of [-1.12, 1.12]) parts.push(...column(s * 3.72, z, 6.5, 0.47, 0.45));
  }
  // Wedge stones around the arch, each standing a little proud of the wall.
  const wedges = 13;
  for (let i = 0; i < wedges; i++) {
    const a = (Math.PI * (i + 0.5)) / wedges;
    const key = i === (wedges - 1) / 2;
    const r = half + (key ? 0.44 : 0.33);
    parts.push(
      new THREE.BoxGeometry(key ? 0.95 : 0.7, 0.53, 1.62 + (key ? 0.22 : 0.05 * (i % 2)))
        .rotateZ(a).translate(Math.cos(a) * r, spring + Math.sin(a) * r, 0),
    );
  }
  for (const s of [-1, 1]) parts.push(box(0.85, 0.28, 1.7, s * (half + 0.36), spring - 0.1, 0));
  parts.push(box(9.5, 0.62, 3.2, 0, 8.02, 0), box(9.2, 0.85, 2.95, 0, 8.72, 0), box(10.1, 0.28, 3.65, 0, 9.28, 0));
  for (let i = 0; i < 9; i++) for (const z of [-1.5, 1.5]) for (const o of [-0.17, 0, 0.17]) parts.push(box(0.11, 0.72, 0.1, -4.2 + i * 1.05 + o, 8.72, z));
  const roof = new THREE.Shape();
  roof.moveTo(-5.05, 0);
  roof.lineTo(0, 2);
  roof.lineTo(5.05, 0);
  roof.closePath();
  const inner = new THREE.Path();
  inner.moveTo(-3.7, 0.24);
  inner.lineTo(3.7, 0.24);
  inner.lineTo(0, 1.62);
  inner.closePath();
  const rim = roof.clone();
  rim.holes.push(inner);
  parts.push(
    new THREE.ExtrudeGeometry(roof, { depth: 2.9, bevelEnabled: false }).translate(0, 9.42, -1.45),
    new THREE.ExtrudeGeometry(rim, { depth: 3.6, bevelEnabled: false }).translate(0, 9.42, -1.8),
  );
  for (const [x, y] of [[0, 11.4], [-4.95, 9.5], [4.95, 9.5]]) {
    // Carved palmettes: a small fan of leaves on each corner of the roof.
    for (let i = -2; i <= 2; i++) parts.push(new THREE.ConeGeometry(0.15, 1.15 - Math.abs(i) * 0.2, 6).scale(1, 1, 0.7).translate(0, 0.5, 0).rotateZ(i * 0.38).translate(x, y - 0.05, 0));
  }

  const model = mergeGeometries(parts.map((g) => { const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute("uv"); return f; }))!;
  const fire = new THREE.Vector3(), to = new THREE.Vector3();
  return bake(model, {
    base: "#f2e6d4",
    warm: (p, n) => {
      // Torches either side of the road, and light spilling out of the opening.
      let w = 0;
      for (const s of [-1, 1]) {
        to.copy(fire.set(s * 2.6, 2.2, -3.4)).sub(p);
        const d = to.length();
        w += (lit ? 0.8 : 0.03) * Math.max(0, n.dot(to) / d) / (1 + d * d * 0.16);
      }
      to.set(-p.x, 3.6 - p.y, -p.z);
      const d = to.length();
      return w + (lit ? 0.62 : 0.03) * Math.max(0.04, n.dot(to) / d) / (1 + d * d * 0.09);
    },
  });
}

export function torchModel(): THREE.BufferGeometry {
  const profile = [[0.34, 0], [0.34, 0.12], [0.2, 0.2], [0.11, 0.3], [0.085, 1.25], [0.15, 1.33], [0.1, 1.4], [0.2, 1.52], [0.4, 1.74], [0.43, 1.84], [0.34, 1.84], [0.1, 1.7]];
  const pole = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 12);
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
  return bake(g, { base: "#54705a", grain: 0.35 });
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
  return bake(g, { base: "#7d8a68", grain: 0.35 });
}

export function rockModel(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  for (let v = 0; v < p.count; v++) {
    const k = 0.68 + 0.6 * noise(p.getX(v) * 1.6 + 5, p.getY(v) * 1.6 + p.getZ(v) * 1.9 + 5);
    p.setXYZ(v, p.getX(v) * k * 1.25, p.getY(v) * k * 0.72, p.getZ(v) * k);
  }
  g.computeVertexNormals();
  return bake(g, { base: "#a59c94", grain: 0.25 });
}

/** The temple on the hill, lit from within. */
export function templeModel(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [box(19, 0.7, 31, 0, 0.35, 0), box(18, 0.7, 30, 0, 1, 0), box(17, 0.7, 29, 0, 1.6, 0), box(11, 8, 22, 0, 6, 0)];
  for (let i = 0; i < 8; i++) for (const z of [-13.4, 13.4]) parts.push(...column(-7.4 + (i * 14.8) / 7, z, 8, 0.72, 1.95));
  for (let i = 1; i < 14; i++) for (const x of [-7.4, 7.4]) parts.push(...column(x, -13.4 + (i * 26.8) / 14, 8, 0.72, 1.95));
  parts.push(box(17, 2.2, 29, 0, 11.7, 0), box(18, 0.45, 30, 0, 13, 0));
  const roof = new THREE.Shape();
  roof.moveTo(-9, 0);
  roof.lineTo(0, 3.7);
  roof.lineTo(9, 0);
  parts.push(new THREE.ExtrudeGeometry(roof, { depth: 30, bevelEnabled: false }).translate(0, 13.2, -15));
  const model = mergeGeometries(parts.map((g) => { const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute("uv"); return f; }))!;
  return bake(model, { base: "#fff0d2", warm: (p, n) => 0.13 + 0.2 * Math.max(0, -n.z) + (Math.abs(p.x) < 5.6 && Math.abs(p.z) < 11.2 ? 0.3 : 0) - Math.max(0, n.y) * 0.1 });
}
