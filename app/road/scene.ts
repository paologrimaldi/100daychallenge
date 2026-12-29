import * as THREE from "three";
import { cypressModel, oliveModel, rockModel, torchModel, type Model } from "./models.ts";
import { ARCH, ATHENS, gateZ, hash, height, hills, LAST, nextGate, roadDistance, roadTurn, roadX, smooth, STEP, torch } from "./land.ts";
import { FIRES, flameTexture, glimpseTexture, glowTexture, groundTexture, mistTexture, pavingTexture, skyTexture } from "./paint.ts";

const HAZE = new THREE.Color("#24434f");
/** How far to the side of the road the camera travels. */
const BESIDE = -13;
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Light a torch throws on the ground, by squared distance. */
const pool = (d2: number) => (d2 > 190 ? 0 : (1.55 / (1 + d2 * 0.2)) * (1 - d2 / 190));

type Lit = { geometry: THREE.BufferGeometry; base: Float32Array; near: [vertex: number, weight: number][][] };

/**
 * The road of flames. Nothing in it is lit by the phone: moonlight is worked
 * into the models once, and a torch only changes the ground close to it.
 */
export class RoadScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.3, 1500);

  private day = 0;
  /** The day the camera is at; it glides towards the real one. */
  private at = 0;
  private kindling = { day: 0, since: -10 };
  private lit: Lit[] = [];
  private gatesLit!: THREE.InstancedMesh;
  private gatesDark!: THREE.InstancedMesh;
  private warmDoors!: THREE.InstancedMesh;
  private glimpse!: THREE.Mesh;
  private torchesLit!: THREE.InstancedMesh;
  private torchesDark!: THREE.InstancedMesh;
  private glows!: THREE.InstancedMesh;
  private flameUv!: THREE.InstancedMesh[];
  private sparks!: THREE.InstancedMesh;
  private mist: THREE.Mesh[] = [];
  private torches: [number, number, number][] = [];
  private gateFrames: THREE.Matrix4[] = [];
  private athens = new THREE.Vector3();
  private bowls: THREE.Vector3[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor(private models: Model) {
    this.scene.fog = new THREE.Fog(HAZE, 45, 430);
    for (let d = 0; d <= 100; d++) this.torches.push(torch(d));
    for (let g = 1; g <= 10; g++) {
      const z = gateZ(g);
      this.gateFrames.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(roadX(z), height(roadX(z), z) - 0.1, z),
          new THREE.Quaternion().setFromAxisAngle(UP, Math.atan(roadTurn(z))),
          new THREE.Vector3(1, 1, 1),
        ),
      );
    }
    this.addSky();
    this.addGround();
    this.addRoad();
    this.addPlants();
    this.addGates();
    this.addTorches();
    this.addFire();
    this.addMist();
    this.addAthens();
  }

  /** Jumps to a day, or walks there and lights it. */
  setDay(day: number, { kindle = false, now = 0 } = {}) {
    this.day = clamp(Math.round(day), 0, 100);
    this.kindling = kindle ? { day: this.day, since: now } : { day: 0, since: -10 };
    if (!kindle) this.at = this.day;
    this.lightGround(kindle ? this.day - 1 : this.day);
    this.showGates(kindle && this.day % 10 === 0 ? this.day - 1 : this.day);
    this.showTorches(kindle ? this.day - 1 : this.day);
  }

  /** Used while measuring: puts the camera anywhere on the road. */
  travel(day: number) {
    this.at = clamp(day, 0, 100);
  }

  resize(width: number, h: number) {
    this.camera.aspect = width / h;
    this.camera.fov = width < h ? 54 : 40;
    this.camera.updateProjectionMatrix();
  }

  update(now: number, delta: number, still = false) {
    this.at += (this.day - this.at) * (still ? 1 : 1 - Math.exp(-delta * 1.8));
    this.kindle(now);
    this.placeCamera(still ? 0 : now);
    this.burn(still ? 0 : now);
    this.mist.forEach((m, i) => {
      m.position.x = m.userData.x + Math.sin(now * 0.05 + i * 1.7) * 7;
      m.quaternion.copy(this.camera.quaternion);
    });
  }

  private kindle(now: number) {
    const { day, since } = this.kindling;
    if (!day) return;
    const t = now - since;
    for (const part of this.lit) {
      const colour = part.geometry.attributes.color as THREE.BufferAttribute;
      const array = colour.array as Float32Array;
      const strength = smooth(0.35, 1.5, t) + 0.8 * Math.exp(-((t - 0.95) ** 2) * 9);
      const before = part.near[day - 1];
      for (const [i, w] of before) {
        array[i * 3] = part.base[i * 3] + w * strength;
        array[i * 3 + 1] = part.base[i * 3 + 1] + w * strength * 0.55;
        array[i * 3 + 2] = part.base[i * 3 + 2] + w * strength * 0.16;
      }
      colour.needsUpdate = true;
    }
    if (t > 0.35) this.showTorches(day);
    if (day % 10 === 0 && t > 1.1) this.showGates(day);
    if (t > 3) {
      this.kindling = { day: 0, since: -10 };
      this.lightGround(day);
    }
  }

  /** Beside the road and above it, so passed gates never come between you and your flames. */
  private placeCamera(now: number) {
    const d = this.at;
    const z = d * STEP;
    const gate = Math.min(gateZ(nextGate(Math.min(99.99, d))), z + 42);
    const from = z - 25;
    const end = smooth(96, 100, d);
    // Swing wider while the gate just passed stands between the camera and the flames.
    const past = d >= 10 ? gateZ(Math.floor(d / 10)) - from : -99;
    const aside = 11 * smooth(-8, 8, past) * (1 - smooth(18, 30, past)) * (1 - end);
    const x = roadX(from) * 0.6 + roadX(z) * 0.4 + BESIDE - aside + Math.sin(now * 0.13) * 0.3;
    const ground = Math.max(height(x, from), height(roadX(z), z));
    this.camera.position.set(x, ground + 12 + end * 5 + Math.sin(now * 0.21) * 0.15, from - end * 8);
    // Look between the newest flame and the next gate, so both stay in view.
    const aim = z + (gate - z) * 0.5;
    const wide = this.camera.aspect > 1;
    // On a phone the lower part of the screen belongs to the buttons.
    this.v.set(roadX(aim), height(roadX(aim), aim) + (wide ? 1.5 : -2.6), aim);
    if (end) this.v.lerp(this.s.copy(this.athens).setY(this.athens.y - (wide ? 4 : 9)), end);
    this.camera.lookAt(this.v);
  }

  private burn(now: number) {
    const { m, q, v, s } = this;
    q.copy(this.camera.quaternion);
    const { day: fresh, since } = this.kindling;
    const upright = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(this.camera.position.x - this.torches[Math.round(this.at)][0], this.camera.position.z - this.torches[Math.round(this.at)][2]));
    const counts = new Array(FIRES).fill(0);
    let glow = 0;
    for (let d = 1; d <= this.day; d++) {
      const [x, y, z] = this.torches[d];
      let grown = 1;
      if (d === fresh) {
        const t = now - since;
        grown = t < 0.35 ? 0 : smooth(0.35, 0.8, t) * (1 + 0.9 * Math.exp(-(t - 0.8) * 2.6) * (t > 0.8 ? 1 : 0.5));
      }
      if (!grown) continue;
      const newest = d === this.day ? 1.3 : 1;
      const beat = 1 + 0.09 * Math.sin(now * 9 + d * 2.1) + 0.06 * Math.sin(now * 17 + d);
      const kind = (d + Math.floor(now * 7 + d * 0.37)) % FIRES;
      v.set(x, y + 1.72, z);
      s.set(0.82 * grown * newest * (2 - beat), 1.62 * grown * newest * beat, 1);
      this.flameUv[kind].setMatrixAt(counts[kind]++, m.compose(v, upright, s));
      v.y += 0.6 * newest;
      const size = (d === this.day ? 7.4 : 4.6) * grown * (0.96 + 0.05 * beat);
      this.glows.setMatrixAt(glow++, m.compose(v, q, s.set(size, size, 1)));
    }
    const g = nextGate(this.day);
    if (this.day < 100) {
      v.setFromMatrixPosition(this.gateFrames[g - 1]);
      v.y += 3.6;
      v.lerp(this.camera.position, 0.18); // in front of the gate, so its stones do not cut the glow
      this.glows.setMatrixAt(glow++, m.compose(v, q, s.set(15, 15, 1)));
    }
    this.bowls.forEach((at, i) => {
      const beat = 1 + 0.08 * Math.sin(now * 8 + i * 3);
      this.flameUv[(i * 2 + Math.floor(now * 7)) % FIRES].setMatrixAt(counts[(i * 2 + Math.floor(now * 7)) % FIRES]++, m.compose(at, upright, s.set(1.7, 3.2 * beat, 1)));
      this.glows.setMatrixAt(glow++, m.compose(v.copy(at).setY(at.y + 1.1), q, s.set(11 * beat, 11 * beat, 1)));
    });
    this.flameUv.forEach((mesh, k) => { mesh.count = counts[k]; mesh.instanceMatrix.needsUpdate = true; });
    this.glows.count = glow;
    this.glows.instanceMatrix.needsUpdate = true;

    let spark = 0;
    if (fresh) {
      const t = now - since - 0.7;
      const [x, y, z] = this.torches[fresh];
      for (let i = 0; i < 48 && t > 0 && t < 2.2; i++) {
        const a = hash(i, 1) * Math.PI * 2, out = 0.6 + hash(i, 2) * 2.4, up = 2.2 + hash(i, 3) * 4.2;
        const size = 0.17 * Math.max(0, 1 - t / (1.1 + hash(i, 4)));
        if (!size) continue;
        v.set(x + Math.cos(a) * out * t, y + 2.2 + up * t - 1.5 * t * t, z + Math.sin(a) * out * t);
        this.sparks.setMatrixAt(spark++, m.compose(v, q, s.set(size, size, 1)));
      }
    }
    this.sparks.count = spark;
    this.sparks.instanceMatrix.needsUpdate = true;
  }

  private lightGround(day: number) {
    for (const part of this.lit) {
      const colour = part.geometry.attributes.color as THREE.BufferAttribute;
      const array = colour.array as Float32Array;
      // base holds everything except a torch that is being lit right now.
      const dark = part.geometry.userData.dark as Float32Array;
      part.base.set(dark);
      for (let d = 1; d <= day; d++)
        for (const [i, w] of part.near[d - 1]) {
          part.base[i * 3] += w;
          part.base[i * 3 + 1] += w * 0.55;
          part.base[i * 3 + 2] += w * 0.16;
        }
      array.set(part.base);
      colour.needsUpdate = true;
    }
  }

  /** Remembers which vertices each torch reaches, so lighting one is cheap. */
  private takesLight(geometry: THREE.BufferGeometry, gain: number) {
    const p = geometry.attributes.position;
    const near: Lit["near"] = Array.from({ length: 100 }, () => []);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const first = Math.max(1, Math.floor((z - 15) / STEP)), last = Math.min(100, Math.ceil((z + 15) / STEP));
      for (let d = first; d <= last; d++) {
        const [tx, ty, tz] = this.torches[d];
        const w = pool((x - tx) ** 2 + (y - ty) ** 2 + (z - tz) ** 2) * gain;
        if (w > 0.004) near[d - 1].push([i, w]);
      }
    }
    const dark = Float32Array.from(geometry.attributes.color.array);
    geometry.userData.dark = dark;
    this.lit.push({ geometry, base: Float32Array.from(dark), near });
  }

  private addSky() {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(820, 24, 32),
      new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }),
    );
    dome.position.z = 200;
    dome.renderOrder = -10;
    const count = 520;
    const at = new Float32Array(count * 3), tint = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = hash(i, 71) * Math.PI * 2, up = 0.16 + 0.84 * hash(i, 72), r = Math.sqrt(1 - up * up) * 780;
      at.set([Math.cos(a) * r, up * 780, 200 + Math.sin(a) * r], i * 3);
      const b = (0.25 + 0.75 * hash(i, 73) ** 3) * smooth(0.14, 0.4, up);
      tint.set([b, b * 0.95, b * (0.85 + 0.3 * hash(i, 74))], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(at, 3));
    g.setAttribute("color", new THREE.BufferAttribute(tint, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    stars.renderOrder = -9;
    stars.frustumCulled = false;
    this.scene.add(dome, stars);
  }

  private addGround() {
    const across = 96, along = 330;
    const at = new Float32Array((across + 1) * (along + 1) * 3), uv = new Float32Array((across + 1) * (along + 1) * 2);
    for (let j = 0, i = 0; j <= along; j++) {
      const z = -50 + (j / along) * 610;
      for (let k = 0; k <= across; k++, i++) {
        const u = (k / across) * 2 - 1;
        const x = roadX(z) + (0.1 * u + 0.9 * u ** 3) * 250;
        at.set([x, height(x, z), z], i * 3);
        uv.set([x / 7, z / 7], i * 2);
      }
    }
    const index: number[] = [];
    for (let j = 0; j < along; j++)
      for (let k = 0; k < across; k++) {
        const a = j * (across + 1) + k, b = a + across + 1;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(at, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    this.moonlight(g, 0.47);
    this.takesLight(g, 1.0);
    const map = groundTexture();
    map.anisotropy = 4;
    this.scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, vertexColors: true })));
  }

  private moonlight(g: THREE.BufferGeometry, gain: number) {
    const p = g.attributes.position, n = g.attributes.normal;
    const colour = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const moon = Math.max(0, n.getX(i) * -0.72 + n.getY(i) * 0.6 + n.getZ(i) * -0.34);
      const patch = 0.66 + 0.68 * hills(x * 0.09 + 4, z * 0.09 + 4, 3);
      const k = (0.2 + moon * 1.05) * patch * gain;
      const fire = 0.5 * (1 - smooth(4, 30, Math.hypot(x - ATHENS.x + 3.5, z - ATHENS.z + 25)));
      colour.set([k * 0.42 + fire, k * 0.72 + fire * 0.55, k * 0.98 + fire * 0.16], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colour, 3));
  }

  private addRoad() {
    const rows = 900, across = 6, half = 1.95;
    const at: number[] = [], uv: number[] = [], index: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const z = -30 + (j / rows) * (LAST + 60);
      const turn = roadTurn(z), l = Math.hypot(1, turn);
      for (let k = 0; k <= across; k++) {
        const o = ((k / across) * 2 - 1) * half;
        const x = roadX(z) + o / l, zz = z - (o * turn) / l;
        at.push(x, height(x, zz) + 0.07 + 0.05 * (1 - (o / half) ** 2), zz);
        uv.push(k / across, z / (half * 4));
        if (j < rows && k < across) {
          const a = j * (across + 1) + k, b = a + across + 1;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    this.moonlight(g, 0.5);
    this.takesLight(g, 0.95);
    const map = pavingTexture();
    map.anisotropy = 8;
    const road = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    road.renderOrder = 1;
    this.scene.add(road);
  }

  private addPlants() {
    const kinds = [
      { model: cypressModel(), at: [] as THREE.Matrix4[], size: [0.9, 1.7] },
      { model: oliveModel(), at: [] as THREE.Matrix4[], size: [0.9, 1.5] },
      { model: rockModel(), at: [] as THREE.Matrix4[], size: [0.35, 1.5] },
    ];
    for (let i = 0; i < 2100; i++) {
      const z = -34 + hash(i, 81) * 570;
      const away = 5 + 118 * hash(i, 82) ** 1.7;
      const x = roadX(z) + (hash(i, 83) > 0.5 ? away : -away);
      if (roadDistance(x, z) < 4.6) continue;
      if (hills(x * 0.035 + 2, z * 0.035 + 2, 3) < 0.36) continue; // groves, with open ground between
      if (this.gateFrames.some((f) => Math.hypot(f.elements[12] - x, f.elements[14] - z) < 8)) continue;
      if (Math.hypot(x - ATHENS.x, z - ATHENS.z) < 34) continue;
      // Only low things grow where the camera passes.
      const passage = x < roadX(z) && x > roadX(z) + BESIDE * 2;
      const r = passage ? 0.72 + hash(i, 84) * 0.28 : hash(i, 84);
      const kind = kinds[r < 0.46 ? 0 : r < 0.72 ? 1 : 2];
      const size = kind.size[0] + (kind.size[1] - kind.size[0]) * hash(i, 85);
      kind.at.push(new THREE.Matrix4().compose(
        new THREE.Vector3(x, height(x, z) - 0.15 * size, z),
        new THREE.Quaternion().setFromAxisAngle(UP, (hash(i, 86) - 0.5) * 1.4),
        new THREE.Vector3(size, size * (0.85 + 0.35 * hash(i, 87)), size),
      ));
    }
    // In batches along the road, so the phone skips the ones behind the camera.
    const slice = 80;
    for (const kind of kinds) {
      const material = new THREE.MeshBasicMaterial({ vertexColors: true });
      for (let from = -40; from < 560; from += slice) {
        const here = kind.at.filter((m) => m.elements[14] >= from && m.elements[14] < from + slice);
        if (!here.length) continue;
        const mesh = new THREE.InstancedMesh(kind.model, material, here.length);
        here.forEach((m, i) => mesh.setMatrixAt(i, m));
        mesh.computeBoundingSphere();
        this.scene.add(mesh);
      }
    }
  }

  private addGates() {
    const stone = new THREE.MeshBasicMaterial({ map: this.models.stoneMap, vertexColors: true });
    this.gatesLit = new THREE.InstancedMesh(this.models.gateLit, stone, 10);
    this.gatesDark = new THREE.InstancedMesh(this.models.gateDark, stone, 10);
    const { half, spring } = ARCH;
    const door = new THREE.Shape();
    door.moveTo(-half, 0);
    door.lineTo(half, 0);
    door.lineTo(half, spring);
    door.absarc(0, spring, half, 0, Math.PI, false);
    door.closePath();
    const opening = new THREE.ShapeGeometry(door, 20);
    const uv = opening.attributes.uv, p = opening.attributes.position;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - p.getX(i) / (half * 2), p.getY(i) / (spring + half));
    this.glimpse = new THREE.Mesh(opening, new THREE.MeshBasicMaterial({ map: glimpseTexture(), side: THREE.DoubleSide, fog: false }));
    this.glimpse.matrixAutoUpdate = false;
    this.warmDoors = new THREE.InstancedMesh(
      opening,
      new THREE.MeshBasicMaterial({ color: "#ff9a4a", side: THREE.DoubleSide, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }),
      10,
    );
    for (const mesh of [this.gatesLit, this.gatesDark, this.warmDoors]) mesh.frustumCulled = false;
    this.scene.add(this.gatesLit, this.gatesDark, this.glimpse, this.warmDoors);
  }

  private showGates(day: number) {
    const passed = Math.floor(day / 10);
    let lit = 0, dark = 0, warm = 0;
    this.gateFrames.forEach((frame, i) => {
      if (i <= passed) this.gatesLit.setMatrixAt(lit++, frame);
      else this.gatesDark.setMatrixAt(dark++, frame);
      if (i < passed) this.warmDoors.setMatrixAt(warm++, frame);
    });
    this.gatesLit.count = lit;
    this.gatesDark.count = dark;
    this.warmDoors.count = warm;
    for (const mesh of [this.gatesLit, this.gatesDark, this.warmDoors]) mesh.instanceMatrix.needsUpdate = true;
    this.glimpse.visible = passed < 10;
    if (passed < 10) {
      this.glimpse.matrix.copy(this.gateFrames[passed]);
      this.glimpse.matrixWorldNeedsUpdate = true;
    }
  }

  private addTorches() {
    const material = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.torchesLit = new THREE.InstancedMesh(torchModel(true), material, 100);
    this.torchesDark = new THREE.InstancedMesh(torchModel(false), material, 100);
    // Lit ones count up from day 1 and dark ones down from day 100, so a new day only changes two counts.
    for (let d = 1; d <= 100; d++) {
      const at = new THREE.Matrix4().makeTranslation(...this.torches[d]);
      this.torchesLit.setMatrixAt(d - 1, at);
      this.torchesDark.setMatrixAt(100 - d, at);
    }
    for (const mesh of [this.torchesLit, this.torchesDark]) mesh.frustumCulled = false;
    this.scene.add(this.torchesLit, this.torchesDark);
  }

  private showTorches(day: number) {
    this.torchesLit.count = day;
    this.torchesDark.count = 100 - day;
  }

  private addFire() {
    const bright = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false } as const;
    const glow = glowTexture();
    const map = flameTexture();
    this.flameUv = Array.from({ length: FIRES }, (_, k) => {
      const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.45, 0);
      const uv = plane.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i)) / FIRES);
      return new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map, ...bright, blending: THREE.NormalBlending, side: THREE.DoubleSide }), 102);
    });
    this.glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glow, ...bright, opacity: 0.72 }), 104);
    this.sparks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glow, ...bright }), 48);
    this.glows.renderOrder = 5;
    this.sparks.renderOrder = 7;
    for (const mesh of [...this.flameUv, this.glows, this.sparks]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (this.flameUv.includes(mesh)) mesh.renderOrder = 6;
      this.scene.add(mesh);
    }
  }

  private addMist() {
    const map = mistTexture();
    for (let i = 0; i < 26; i++) {
      const z = 10 + i * 19;
      const x = roadX(z) + (hash(i, 91) - 0.5) * 90;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(95, 17), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.32, fog: false }));
      mesh.position.set(x, height(x, z) + 3.5, z);
      mesh.userData.x = x;
      mesh.renderOrder = 3;
      this.mist.push(mesh);
      this.scene.add(mesh);
    }
  }

  private addAthens() {
    const { x, z, turn } = ATHENS;
    const { stone, blocks, stoneMap, blocksMap } = this.models;
    const temple = new THREE.Group();
    for (const [geometry, map] of [[stone, stoneMap], [blocks, blocksMap]] as const)
      temple.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, vertexColors: true, fog: false })));
    temple.position.set(x, height(x, z) + 1.95, z);
    temple.rotation.y = turn;
    this.athens.copy(temple.position);
    temple.updateMatrixWorld();
    for (const side of [-1, 1]) this.bowls.push(temple.localToWorld(new THREE.Vector3(side * 5, 1.55, -23.35)));
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 110),
      new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.4 }),
    );
    halo.position.set(x, temple.position.y + 6, z + 34);
    halo.rotation.y = Math.PI;
    halo.renderOrder = -5;
    this.scene.add(temple, halo);
  }

  dispose() {
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material as THREE.MeshBasicMaterial | undefined;
      material?.map?.dispose();
      material?.dispose();
    });
  }
}
