import * as THREE from "three";
import { picture, ruinModels, torchModel, type Model, type Temple } from "./models.ts";
import { ARCH, ATHENS, country, gateZ, hash, hills, LAST, nextGate, roadTurn, roadX, smooth, stageOf, STEP, TEMPLE_FROM, WATER, type Country } from "./land.ts";
import { air, flameMaterial, lit, rainMaterial, setHour, skyMaterial, waterMaterial, type Weather } from "./light.ts";
import { glimpseTexture, glowTexture, mistTexture, noiseTexture } from "./paint.ts";
import { planting, ruins } from "./planting.ts";

/** How far to the side of the road the camera travels. */
const BESIDE = -13;
const UP = new THREE.Vector3(0, 1, 0);
/** Flat plants lean back a little, because they are seen from above. */
const LEAN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Colour of the bare ground: marble in the quarries, grey stone in the pass. */
const BARE: Record<number, THREE.Vector4> = { 4: new THREE.Vector4(2.5, 2.4, 2.2, 1), 5: new THREE.Vector4(1.15, 1.2, 1.2, 1) };
/** Colour of what grows: dry gold on the plains, green by the river, grey up high. */
const GROWN: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(1.28, 1.08, 0.68), 2: new THREE.Vector3(1.1, 1.04, 0.76), 4: new THREE.Vector3(1.05, 1.04, 0.92), 5: new THREE.Vector3(0.92, 0.98, 0.96),
  6: new THREE.Vector3(0.82, 1.1, 0.78), 7: new THREE.Vector3(1.3, 1.08, 0.66), 8: new THREE.Vector3(1.08, 1.02, 0.84), 9: new THREE.Vector3(1.12, 1.04, 0.84),
};
/** Friends whose torches are shown at once. */
const COMPANY = 12;
/** Seconds after lighting a tenth day when the walk through its gate begins and ends. */
const WALK = [2.6, 5.4] as const;

/** Light a torch throws on the ground, by squared distance. */
const pool = (d2: number) => (d2 > 190 ? 0 : (1.55 / (1 + d2 * 0.2)) * (1 - d2 / 190));

/** Something fire can reach: how strongly each torch reaches each of its points. */
type Lit = { fire: THREE.BufferAttribute; still: Float32Array; base: Float32Array; near: [point: number, strength: number][][] };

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
  private stage = -1;
  private weather: (Weather | null)[] = [];
  private land!: Country;
  private world = new THREE.Group();
  private kindling = { day: 0, since: -10 };
  private lit: Lit[] = [];
  private gatesLit!: THREE.InstancedMesh;
  private gatesDark!: THREE.InstancedMesh;
  private warmDoors!: THREE.InstancedMesh;
  private glimpse!: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  private veil!: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private rain!: THREE.Mesh;
  private torchesLit!: THREE.InstancedMesh;
  private torchesDark!: THREE.InstancedMesh;
  private glows!: THREE.InstancedMesh;
  private flames!: THREE.InstancedMesh;
  private sparks!: THREE.InstancedMesh;
  private mist: THREE.Mesh[] = [];
  private torches: [number, number, number][] = [];
  private gateFrames: THREE.Matrix4[] = [];
  private athens = new THREE.Vector3();
  private bowls: THREE.Vector3[] = [];
  private plain = false;
  private past: number[] = [];
  private friends: { name: string; day: number }[] = [];
  private ruinShapes: THREE.BufferGeometry[] | null = null;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(private models: Model, private temple: Temple | null = null) {
    air.noise.value ??= noiseTexture();
    this.scene.add(this.world);
    this.addSky();
    this.addGates();
    this.addTorches();
    this.addFire();
  }

  /** The temple arrives later than the rest, and only when it can be seen. */
  setTemple(temple: Temple) {
    this.temple = temple;
    if (this.stage >= 0) this.enter(this.stage, true);
  }

  get needsTemple() { return !this.temple && this.stage >= TEMPLE_FROM; }

  /** Fewer plants and no mist, for phones that cannot keep up. */
  setPlain(plain: boolean) {
    this.plain = plain;
    this.world.traverse((o) => {
      if (o.userData.extra) o.visible = !plain;
      o.userData.thin?.(plain);
    });
  }

  /** Days walked in each earlier try, which leave ruins beside the road. */
  setPast(past: number[]) {
    this.past = past;
    if (this.stage >= 0) this.enter(this.stage, true);
  }

  setFriends(friends: { name: string; day: number }[]) {
    this.friends = friends.filter((f) => f.day > 0).slice(0, COMPANY);
  }

  /** Where a friend walks: beside the torch of their day, or waiting in Athens at the end. */
  private friendAt(i: number, out: THREE.Vector3) {
    const { day } = this.friends[i];
    if (this.day === 100) {
      const [x, z] = [ATHENS.x + (i - (this.friends.length - 1) / 2) * 1.7 - 3.8, ATHENS.z - 27.5 - (i % 2) * 1.6];
      return out.set(x, this.land.height(x, z) + 1.6, z);
    }
    const z = day * STEP + 1.4, x = roadX(z) + ((i % 5) - 2) * 0.62;
    return out.set(x, this.land.height(x, z) + 1.5, z);
  }

  /** Places on the screen, from 0 to 1, of the friends who are in view. */
  company(): { name: string; x: number; y: number }[] {
    return this.friends.flatMap(({ name }, i) => {
      const p = this.friendAt(i, this.v);
      const far = p.distanceTo(this.camera.position);
      p.y += 1.1;
      p.project(this.camera);
      return p.z < 1 && far < 95 && Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.9 ? [{ name, x: p.x / 2 + 0.5, y: 0.5 - p.y / 2 }] : [];
    });
  }

  setWeather(moods: (Weather | null)[]) {
    this.weather = moods;
    this.hour();
  }

  private hour() {
    const weather = this.weather[this.stage] ?? "steady";
    setHour(this.at, weather);
    this.rain.visible = weather === "hard" && !this.plain;
  }

  /** A picture of the next country stands in the closed gate. */
  private async fillGate() {
    const stage = this.stage;
    const map = await picture(`glimpse-${stage + 1}.webp`).catch(() => null);
    if (!map || stage !== this.stage) return map?.dispose();
    this.glimpse.material.map?.dispose();
    this.glimpse.material.map = map;
    this.onReady?.();
  }
  /** Called when something arrives late and a still picture should be drawn again. */
  onReady: (() => void) | null = null;

  /** Builds the country of one stage around the same road. */
  private enter(stage: number, again = false) {
    if (stage === this.stage && !again) return;
    this.stage = stage;
    this.world.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || o.userData.kept) return;
      mesh.geometry.dispose();
      (mesh as THREE.InstancedMesh).isInstancedMesh && (mesh as THREE.InstancedMesh).dispose();
      (mesh.material as THREE.Material).dispose();
    });
    this.world.clear();
    this.lit = [];
    this.mist = [];
    this.bowls = [];
    this.land = country(stage);
    this.torches = Array.from({ length: 101 }, (_, d) => this.land.torch(d));
    this.gateFrames = Array.from({ length: 10 }, (_, i) => {
      const z = gateZ(i + 1);
      return new THREE.Matrix4().compose(new THREE.Vector3(roadX(z), this.land.height(roadX(z), z) - 0.1, z), this.q.clone().setFromAxisAngle(UP, Math.atan(roadTurn(z))), new THREE.Vector3(1, 1, 1));
    });
    for (let d = 1; d <= 100; d++) {
      const at = new THREE.Matrix4().makeTranslation(...this.torches[d]);
      this.torchesLit.setMatrixAt(d - 1, at);
      this.torchesDark.setMatrixAt(100 - d, at);
    }
    this.torchesLit.instanceMatrix.needsUpdate = this.torchesDark.instanceMatrix.needsUpdate = true;
    const from = stage * 10 * STEP - 45, to = Math.min(560, from + 420);
    const growing = planting(stage, this.land, from, to);
    this.addGround(from, to, growing.plants);
    this.addRoad(from, Math.min(LAST + 30, to), growing.plants);
    this.addPlants(growing.plants);
    this.addRocks(growing.rocks);
    this.addRuins();
    if (this.land.water) this.addWater(from, to);
    this.addMist(from);
    this.addAthens();
    this.setPlain(this.plain);
    this.hour();
    if (stage < 9 && !again) this.fillGate();
  }

  /** Jumps to a day, or walks there and lights it. */
  setDay(day: number, { kindle = false, now = 0 } = {}) {
    this.day = clamp(Math.round(day), 0, 100);
    this.kindling = kindle ? { day: this.day, since: now } : { day: 0, since: -10 };
    if (!kindle) this.at = this.day;
    this.enter(stageOf(kindle ? this.day - 1 : this.day));
    this.lightGround(kindle ? this.day - 1 : this.day);
    this.showGates(kindle && this.day % 10 === 0 ? this.day - 1 : this.day);
    this.showTorches(kindle ? this.day - 1 : this.day);
    this.veil.visible = false;
  }

  /** True while a gate is being opened. */
  get opening() { return this.kindling.day > 0 && this.kindling.day % 10 === 0 && this.kindling.day < 100; }

  /** Nothing moves but fire, water and leaves. */
  get resting() { return !this.kindling.day && Math.abs(this.at - this.day) < 0.02; }

  /** Ends the walk through a gate at once. */
  skip() {
    if (this.opening) this.setDay(this.day);
  }

  /** Used while measuring: puts the camera anywhere on the road. */
  travel(day: number) {
    this.at = clamp(day, 0, 100);
    this.enter(stageOf(this.at));
  }

  resize(width: number, h: number) {
    this.camera.aspect = width / h;
    this.camera.fov = width < h ? 54 : 40;
    this.camera.updateProjectionMatrix();
  }

  update(now: number, delta: number, still = false) {
    air.time.value = still ? 3 : now;
    this.at += (this.day - this.at) * (still ? 1 : 1 - Math.exp(-delta * 1.8));
    this.kindle(now);
    this.hour();
    this.placeCamera(still ? 0 : now);
    this.burn(still ? 3 : now);
    this.mist.forEach((m, i) => {
      m.position.x = m.userData.x + Math.sin(now * 0.05 + i * 1.7) * 7;
      m.quaternion.copy(this.camera.quaternion);
    });
  }

  private kindle(now: number) {
    const { day, since } = this.kindling;
    if (!day) return;
    const t = now - since;
    const strength = smooth(0.35, 1.5, t) + 0.8 * Math.exp(-((t - 0.95) ** 2) * 9);
    for (const { fire, base, near } of this.lit) {
      if (!near[day - 1].length) continue;
      for (const [i, w] of near[day - 1]) fire.array[i] = base[i] + w * strength;
      fire.needsUpdate = true;
    }
    if (t > 0.35) this.showTorches(day);
    if (day % 10 === 0 && t > 1.1) this.showGates(day, this.opening);
    if (this.opening) {
      // The next country grows brighter in the arch, and the walk ends in its light.
      const [from, to] = WALK;
      this.glimpse.material.color.setScalar(0.8 + 1.5 * smooth(1.1, to, t));
      this.veil.visible = t > to - 1;
      if (t < to + 0.05) this.veil.material.opacity = smooth(to - 0.9, to, t);
      else {
        if (this.stage !== stageOf(day)) {
          this.enter(stageOf(day));
          this.lightGround(day);
          this.showGates(day);
        }
        this.veil.material.opacity = 1 - smooth(to + 0.15, to + 1.6, t);
      }
      if (t < to + 1.7) return;
    } else if (t < (day === 100 ? 9 : 3)) return;
    this.veil.visible = false;
    this.kindling = { day: 0, since: -10 };
    this.lightGround(day);
  }

  /** Beside the road and above it, so passed gates never come between you and your flames. */
  private placeCamera(now: number) {
    const d = this.at;
    const z = d * STEP;
    const wide = this.camera.aspect > 1;
    const gate = Math.min(gateZ(nextGate(Math.min(99.99, d))), z + 42);
    const from = z - 25;
    const end = smooth(98.7, 100, d);
    // Swing wider while the gate just passed stands between the camera and the flames.
    const past = d >= 10 ? gateZ(Math.floor(d / 10)) - from : -99;
    const aside = 11 * smooth(-8, 8, past) * (1 - smooth(18, 30, past)) * (1 - end);
    const x = roadX(from) * 0.6 + roadX(z) * 0.4 + BESIDE - aside + Math.sin(now * 0.13) * 0.3;
    const ground = Math.max(this.land.height(x, from), this.land.height(roadX(z), z));
    this.camera.position.set(x, ground + 12 + Math.sin(now * 0.21) * 0.15, from);
    // Arriving, the road climbs to the foot of the temple.
    if (end) this.camera.position.lerp(this.s.set(this.athens.x - 15, this.athens.y + 0.8 + Math.sin(now * 0.21) * 0.15, this.athens.z - (wide ? 58 : 70)), end);
    // Look between the newest flame and the next gate, so both stay in view.
    const aim = z + (gate - z) * 0.5;
    // On a phone the lower part of the screen belongs to the buttons.
    this.v.set(roadX(aim), this.land.height(roadX(aim), aim) + (wide ? 1.5 : -2.6), aim);
    if (end) this.v.lerp(this.s.copy(this.athens).setY(this.athens.y - (wide ? -3 : 1)), end);
    this.camera.lookAt(this.v);
    const { day, since } = this.kindling;
    const t = now - since;
    if (!this.opening || t < WALK[0] || t > WALK[1] + 0.05) return;
    // Down to the road and through the arch.
    const walked = smooth(WALK[0], WALK[1] + 0.7, t), frame = this.gateFrames[day / 10 - 1];
    this.s.set(0, 2.3, -1.5 - 14 * (1 - walked)).applyMatrix4(frame);
    this.camera.position.lerp(this.s, smooth(0, 0.75, walked));
    this.s.set(0, 2.9, 6).applyMatrix4(frame);
    this.v.lerp(this.s, smooth(0, 0.5, walked));
    this.camera.lookAt(this.v);
  }

  private burn(now: number) {
    const { m, q, v, s } = this;
    q.copy(this.camera.quaternion);
    const { day: fresh, since } = this.kindling;
    const upright = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(this.camera.position.x - this.torches[Math.round(this.at)][0], this.camera.position.z - this.torches[Math.round(this.at)][2]));
    const phase = this.flames.geometry.attributes.phase as THREE.InstancedBufferAttribute;
    let count = 0;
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
      v.set(x, y + 1.7, z);
      s.set(1.15 * grown * newest, 1.95 * grown * newest, 1);
      phase.setX(count, d * 0.37);
      this.flames.setMatrixAt(count++, m.compose(v, upright, s));
      v.y += 0.6 * newest;
      const size = (d === this.day ? 7.4 : 4.6) * grown * (0.96 + 0.05 * beat);
      this.glows.setMatrixAt(glow++, m.compose(v, q, s.set(size, size, 1)));
    }
    this.friends.forEach((f, i) => {
      this.friendAt(i, v);
      v.y += 0.05 * Math.sin(now * 2.2 + i);
      phase.setX(count, 40 + i * 0.7);
      this.flames.setMatrixAt(count++, m.compose(v, upright, s.set(0.6, 1.05, 1)));
      v.y += 0.35;
      this.glows.setMatrixAt(glow++, m.compose(v, q, s.set(3, 3, 1)));
    });
    const g = nextGate(this.day);
    if (this.day < 100) {
      v.setFromMatrixPosition(this.gateFrames[g - 1]);
      v.y += 3.6;
      v.lerp(this.camera.position, 0.18); // in front of the gate, so its stones do not cut the glow
      this.glows.setMatrixAt(glow++, m.compose(v, q, s.set(15, 15, 1)));
    }
    this.bowls.forEach((at, i) => {
      const beat = 1 + 0.08 * Math.sin(now * 8 + i * 3);
phase.setX(count, i * 0.61);
      this.flames.setMatrixAt(count++, m.compose(at, upright, s.set(2.2, 3.4, 1)));
      this.glows.setMatrixAt(glow++, m.compose(v.copy(at).setY(at.y + 1.1), q, s.set(11 * beat, 11 * beat, 1)));
    });
    this.flames.count = count;
    this.flames.instanceMatrix.needsUpdate = phase.needsUpdate = true;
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
    // On the last day the fires of the temple answer.
    if (fresh === 100) this.bowls.forEach((bowl, b) => {
      for (let i = 0; i < 90; i++) {
        const t = (now - since - 1.4 - hash(i, 11 + b) * 4) % 7, a = hash(i, 12 + b) * Math.PI * 2, out = 0.5 + hash(i, 13 + b) * 2.6, up = 7 + hash(i, 14 + b) * 7;
        const size = 0.95 * Math.max(0, 1 - t / (1.8 + hash(i, 15)));
        if (t < 0 || !size) continue;
        v.set(bowl.x + Math.cos(a) * out * t, bowl.y + 1 + up * t - 3.2 * t * t, bowl.z + Math.sin(a) * out * t);
        this.sparks.setMatrixAt(spark++, m.compose(v, q, s.set(size, size, 1)));
      }
    });
    this.sparks.count = spark;
    this.sparks.instanceMatrix.needsUpdate = true;
  }

  private lightGround(day: number) {
    for (const { fire, still, base, near } of this.lit) {
      // base holds everything except a torch that is being lit right now.
      base.set(still);
      for (let d = 1; d <= day; d++) for (const [i, w] of near[d - 1]) base[i] += w;
      fire.array.set(base);
      fire.needsUpdate = true;
    }
  }

  /** Remembers which points each torch reaches, so lighting one is cheap. */
  private takesLight(fire: THREE.BufferAttribute, count: number, point: (i: number) => [number, number, number], gain: number) {
    const near: Lit["near"] = Array.from({ length: 100 }, () => []);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = point(i);
      const first = Math.max(1, Math.floor((z - 15) / STEP)), last = Math.min(100, Math.ceil((z + 15) / STEP));
      for (let d = first; d <= last; d++) {
        const [tx, ty, tz] = this.torches[d];
        const w = pool((x - tx) ** 2 + (y - ty) ** 2 + (z - tz) ** 2) * gain;
        if (w > 0.004) near[d - 1].push([i, w]);
      }
    }
    fire.setUsage(THREE.DynamicDrawUsage);
    this.lit.push({ fire, still: Float32Array.from(fire.array), base: Float32Array.from(fire.array), near });
  }

  private addSky() {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 24), skyMaterial());
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: "#fff1cf", transparent: true, depthTest: false, depthWrite: false, fog: false }));
    this.veil.position.z = -1;
    this.veil.renderOrder = 99;
    this.veil.visible = false;
    this.rain = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), rainMaterial());
    this.rain.position.z = -1;
    this.rain.renderOrder = 90;
    this.camera.add(this.rain, this.veil);
    this.scene.add(dome, this.camera);
  }

  private addGround(from: number, to: number, plants: ReturnType<typeof planting>["plants"]) {
    const across = 116, along = Math.round((to - from) / 1.35);
    const count = (across + 1) * (along + 1);
    const at = new Float32Array(count * 3), uv = new Float32Array(count * 2), sand = new Float32Array(count);
    for (let j = 0, i = 0; j <= along; j++) {
      const z = from + (j / along) * (to - from);
      for (let k = 0; k <= across; k++, i++) {
        const u = (k / across) * 2 - 1;
        const x = roadX(z) + (0.1 * u + 0.9 * u ** 3) * 300;
        at.set([x, this.land.height(x, z), z], i * 3);
        uv.set([x / 6, z / 6], i * 2);
        sand[i] = this.land.sand(x, z);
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
    g.setAttribute("sand", new THREE.BufferAttribute(sand, 1));
    g.setIndex(index);
    g.computeVertexNormals();
    this.moonlight(g, 0.5, this.shade(plants));
    this.takesFire(g, 1);
    this.world.add(new THREE.Mesh(g, lit(new THREE.MeshBasicMaterial({ map: this.models.groundMap, vertexColors: true }), { fire: true, sand: this.models.sandMap, bare: BARE[this.stage], grown: GROWN[this.stage] })));
  }

  /** Soft shadow on the ground under a tree and away from the moon. */
  private shade(plants: ReturnType<typeof planting>["plants"]) {
    const cells = new Map<string, [number, number, number][]>();
    for (const p of plants) {
      if (p.low) continue;
      const tall = p.card.tall * p.size;
      const r = Math.max(1.1, p.card.wide * p.size * 0.32);
      for (const [far, size] of [[0.25, r * 0.8], [0.75, r]] as const) {
        const spot: [number, number, number] = [p.x + 0.72 * tall * far * 1.1, p.z + 0.34 * tall * far * 1.1, size];
        const key = `${Math.floor(spot[0] / 12)},${Math.floor(spot[1] / 12)}`;
        cells.set(key, [...(cells.get(key) ?? []), spot]);
      }
    }
    return (x: number, z: number) => {
      let light = 1;
      const i = Math.floor(x / 12), j = Math.floor(z / 12);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++)
        for (const [sx, sz, r] of cells.get(`${i + a},${j + b}`) ?? []) light *= 1 - 0.55 * Math.exp(-((x - sx) ** 2 + (z - sz) ** 2) / (r * r));
      return Math.max(0.3, light);
    };
  }

  private takesFire(g: THREE.BufferGeometry, gain: number) {
    const p = g.attributes.position;
    const fire = new Float32Array(p.count);
    // Fires burning at the foot of the temple, whatever the day.
    if (this.stage >= TEMPLE_FROM) for (let i = 0; i < p.count; i++) fire[i] = 0.5 * (1 - smooth(4, 30, Math.hypot(p.getX(i) - ATHENS.x + 3.5, p.getZ(i) - ATHENS.z + 25)));
    const attribute = new THREE.BufferAttribute(fire, 1);
    g.setAttribute("fire", attribute);
    this.takesLight(attribute, p.count, (i) => [p.getX(i), p.getY(i), p.getZ(i)], gain);
  }

  private moonlight(g: THREE.BufferGeometry, gain: number, shade: (x: number, z: number) => number) {
    const p = g.attributes.position, n = g.attributes.normal;
    const colour = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const moon = Math.max(0, n.getX(i) * -0.72 + n.getY(i) * 0.6 + n.getZ(i) * -0.34);
      const patch = 0.7 + 0.6 * hills(x * 0.09 + 4, z * 0.09 + 4, 3);
      const wet = this.land.water ? 0.45 + 0.55 * smooth(-0.1, 0.55, p.getY(i) - WATER) : 1;
      const k = (0.18 + moon * 1.05 * shade(x, z)) * patch * gain * wet;
      colour.set([k * 0.42, k * 0.72, k * 0.98], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colour, 3));
  }

  private addRoad(from: number, to: number, plants: ReturnType<typeof planting>["plants"]) {
    const rows = Math.round((to - from) / 0.5), across = 8, half = 2.05;
    const at: number[] = [], uv: number[] = [], index: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const z = from + (j / rows) * (to - from);
      const turn = roadTurn(z), l = Math.hypot(1, turn);
      for (let k = 0; k <= across; k++) {
        const o = ((k / across) * 2 - 1) * half;
        const x = roadX(z) + o / l, zz = z - (o * turn) / l;
        at.push(x, this.land.height(x, zz) + 0.06 + 0.07 * (1 - (o / half) ** 2), zz);
        uv.push(o / 4.1, z / 4.1);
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
    this.moonlight(g, 0.98, this.shade(plants));
    this.takesFire(g, 1.05);
    const material = lit(new THREE.MeshBasicMaterial({ map: this.models.pavingMap, vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { fire: true, worn: true });
    const road = new THREE.Mesh(g, material);
    road.renderOrder = 1;
    this.world.add(road);
  }

  private addPlants(plants: ReturnType<typeof planting>["plants"]) {
    const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const colour = new THREE.Color();
    // In batches along the road, so the phone skips the ones behind the camera.
    const batches = new Map<string, typeof plants>();
    for (const p of plants) {
      const key = `${p.low ? "low" : "tall"}${Math.floor(p.z / (p.low ? 24 : 48))}`;
      batches.set(key, [...(batches.get(key) ?? []), p]);
    }
    for (const [key, here] of batches) {
      const low = key.startsWith("low");
      if (low) here.sort((a, b) => hash(a.x, a.z) - hash(b.x, b.z)); // so that any part of a batch is spread evenly
      const g = plane.clone();
      const rect = new Float32Array(here.length * 4), fire = new THREE.InstancedBufferAttribute(new Float32Array(here.length), 1);
      const mesh = new THREE.InstancedMesh(g, lit(new THREE.MeshBasicMaterial({ map: this.models.plantMap, alphaTest: 0.42, side: THREE.DoubleSide }), { fire: true, sway: true, cards: true }), here.length);
      here.forEach((p, i) => {
        const [u0, v0, u1, v1] = p.card.at;
        rect.set(p.flip ? [u1, v0, u0, v1] : [u0, v0, u1, v1], i * 4);
        // Flat pictures turned to where the camera stands when they are in view.
        const turn = Math.atan2(roadX(p.z - 30) + BESIDE - p.x, -34);
        this.v.set(p.x, p.y - (p.card.foot + 0.06) * p.size, p.z);
        mesh.setMatrixAt(i, this.m.compose(this.v, this.q.setFromAxisAngle(UP, turn + Math.PI).multiply(LEAN), this.s.set(p.card.wide * p.size, p.card.tall * p.size, 1)));
        mesh.setColorAt(i, colour.setRGB(...p.tint));
      });
      g.setAttribute("rect", new THREE.InstancedBufferAttribute(rect, 4));
      g.setAttribute("fire", fire);
      this.takesLight(fire, here.length, (i) => [here[i].x, here[i].y + (low ? 0.3 : 1.6), here[i].z], low ? 2.2 : 1.7);
      mesh.computeBoundingSphere();
      this.world.add(mesh);
      if (low) {
        const all = here.length;
        mesh.userData.thin = (plain: boolean) => { mesh.count = plain ? Math.ceil(all * 0.45) : all; };
      }
    }
  }

  private addRocks(rocks: ReturnType<typeof planting>["rocks"]) {
    const material = lit(new THREE.MeshBasicMaterial({ map: this.models.rockMap, color: "#a8a8a0" }), { fire: true });
    this.models.rocks.forEach((shape, model) => {
      const here = rocks.filter((r) => r.model === model);
      if (!here.length) return;
      const g = new THREE.BufferGeometry();
      for (const name of ["position", "uv"]) g.setAttribute(name, shape.attributes[name]);
      g.setIndex(shape.index);
      const fire = new THREE.InstancedBufferAttribute(new Float32Array(here.length), 1);
      g.setAttribute("fire", fire);
      const mesh = new THREE.InstancedMesh(g, material, here.length);
      here.forEach((r, i) => mesh.setMatrixAt(i, this.m.compose(this.v.set(r.x, r.y, r.z), this.q.setFromAxisAngle(UP, r.turn), this.s.setScalar(r.size))));
      this.takesLight(fire, here.length, (i) => [here[i].x, here[i].y + 0.4, here[i].z], 1.3);
      mesh.frustumCulled = false;
      this.world.add(mesh);
    });
  }

  private addRuins() {
    const list = ruins(this.stage, this.past);
    if (!list.length) return;
    this.ruinShapes ??= ruinModels();
    const material = lit(new THREE.MeshBasicMaterial({ map: this.models.stoneMap, vertexColors: true }), { fire: true });
    this.ruinShapes.forEach((shape, model) => {
      const here = list.filter((r) => r.model === model);
      if (!here.length) return;
      const fire = new THREE.InstancedBufferAttribute(new Float32Array(here.length), 1);
      const g = shape.clone().setAttribute("fire", fire);
      const mesh = new THREE.InstancedMesh(g, material, here.length);
      here.forEach((r, i) => mesh.setMatrixAt(i, this.m.compose(this.v.set(r.x, this.land.height(r.x, r.z) - 0.1, r.z), this.q.setFromAxisAngle(UP, r.turn), this.s.setScalar(r.size))));
      this.takesLight(fire, here.length, (i) => [here[i].x, this.land.height(here[i].x, here[i].z) + 1.2, here[i].z], 1.1);
      mesh.frustumCulled = false;
      this.world.add(mesh);
    });
  }

  private addWater(from: number, to: number) {
    const across = 90, along = Math.round((to - from) / 2.6), side = 420;
    const g = new THREE.PlaneGeometry(1, 1, across, along);
    const p = g.attributes.position, deep = new Float32Array(p.count);
    for (let j = 0, i = 0; j <= along; j++) for (let k = 0; k <= across; k++, i++) {
      const z = from + (j / along) * (to - from);
      const x = roadX(z) + 6 + (k / across) ** 1.8 * side;
      p.setXYZ(i, x, WATER, z);
      deep[i] = WATER - this.land.height(x, z);
    }
    g.setAttribute("deep", new THREE.BufferAttribute(deep, 1));
    const water = new THREE.Mesh(g, waterMaterial());
    (water.material as THREE.ShaderMaterial).side = THREE.DoubleSide;
    water.frustumCulled = false;
    water.renderOrder = 2;
    this.world.add(water);
  }

  private addGates() {
    const stone = lit(new THREE.MeshBasicMaterial({ map: this.models.stoneMap, vertexColors: true }));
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

  private showGates(day: number, stay = false) {
    const passed = Math.floor(day / 10);
    let lit = 0, dark = 0, warm = 0;
    this.gateFrames.forEach((frame, i) => {
      if (i <= passed) this.gatesLit.setMatrixAt(lit++, frame);
      else this.gatesDark.setMatrixAt(dark++, frame);
      if (i < passed - (stay ? 1 : 0)) this.warmDoors.setMatrixAt(warm++, frame);
    });
    this.gatesLit.count = lit;
    this.gatesDark.count = dark;
    this.warmDoors.count = warm;
    for (const mesh of [this.gatesLit, this.gatesDark, this.warmDoors]) mesh.instanceMatrix.needsUpdate = true;
    // While a gate opens, the view stays in that gate.
    if (stay) return;
    this.glimpse.visible = passed < 10;
    this.glimpse.material.color.setScalar(0.8);
    if (passed < 10) {
      this.glimpse.matrix.copy(this.gateFrames[passed]);
      this.glimpse.matrixWorldNeedsUpdate = true;
    }
  }

  private addTorches() {
    const material = lit(new THREE.MeshBasicMaterial({ vertexColors: true }));
    // Lit ones count up from day 1 and dark ones down from day 100, so a new day only changes two counts.
    this.torchesLit = new THREE.InstancedMesh(torchModel(true), material, 100);
    this.torchesDark = new THREE.InstancedMesh(torchModel(false), material, 100);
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
    const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.48, 0);
    plane.setAttribute("phase", new THREE.InstancedBufferAttribute(new Float32Array(102 + COMPANY), 1).setUsage(THREE.DynamicDrawUsage));
    this.flames = new THREE.InstancedMesh(plane, flameMaterial(), 102 + COMPANY);
    this.glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glow, ...bright, opacity: 0.62 }), 104 + COMPANY);
    this.sparks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glow, ...bright }), 48 + 180);
    this.glows.renderOrder = 5;
    this.flames.renderOrder = 6;
    this.sparks.renderOrder = 7;
    for (const mesh of [this.flames, this.glows, this.sparks]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
    }
  }

  private addMist(from: number) {
    const map = mistTexture();
    for (let i = 0; i < 16; i++) {
      const z = from + 60 + i * 21;
      const x = roadX(z) + (hash(i, 91) - 0.5) * 90;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(95, 17), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.2, fog: false }));
      mesh.position.set(x, Math.max(WATER, this.land.height(x, z)) + 3, z);
      mesh.userData.extra = true;
      mesh.userData.x = x;
      mesh.renderOrder = 3;
      this.mist.push(mesh);
      this.world.add(mesh);
    }
  }

  private addAthens() {
    const { x, z, turn } = ATHENS;
    const { stoneMap, blocksMap } = this.models;
    const temple = new THREE.Group();
    if (this.temple && this.stage >= TEMPLE_FROM)
      for (const [geometry, map] of [[this.temple.stone, stoneMap], [this.temple.blocks, blocksMap]] as const) {
        const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, vertexColors: true, fog: false }));
        mesh.userData.kept = true;
        temple.add(mesh);
      }
    temple.position.set(x, this.land.height(x, z) + 1.95, z);
    temple.rotation.y = turn;
    this.athens.copy(temple.position);
    temple.updateMatrixWorld();
    if (this.stage < TEMPLE_FROM) return;
    for (const side of [-1, 1]) this.bowls.push(temple.localToWorld(new THREE.Vector3(side * 5, 1.55, -23.35)));
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 110),
      new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.4 }),
    );
    halo.position.set(x, temple.position.y + 6, z + 34);
    halo.rotation.y = Math.PI;
    halo.renderOrder = -5;
    this.world.add(temple, halo);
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
