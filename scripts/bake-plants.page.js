// Runs in a headless browser for scripts/bake-plants.mjs. It photographs heavy
// models once, under the light of the road, so a phone only draws flat pictures.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";

const MOON = new THREE.Vector3(-0.72, 0.6, -0.34).normalize();
const COLD = new THREE.Color(0.42, 0.72, 0.98);
const OVER = 3; // drawn larger, then made smaller for clean edges
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
renderer.setClearColor(0, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);

const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const kept = new Map();
async function model(name) {
  if (!kept.has(name)) kept.set(name, new GLTFLoader().loadAsync(`/models/${name}/${name}.gltf`).then((g) => {
    g.scene.updateMatrixWorld(true);
    return g.scene;
  }));
  return kept.get(name);
}
export function forget() { kept.clear(); }

const cuts = new Map();
const leafCut = (name) => {
  if (!cuts.has(name)) cuts.set(name, new THREE.TextureLoader().loadAsync(`/models/${name}/alpha.png`).then((t) => {
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }).catch(() => null));
  return cuts.get(name);
};

/** One plant out of a file, standing on the ground at the middle. */
async function plant(file, node, { yaw = 0, tint, glow = 1, scale = 1 } = {}) {
  const scene = await model(file);
  const source = node ? scene.getObjectByName(node) : scene.children[0];
  // Leaves are cut out by a separate picture that comes beside the model.
  const cut = await leafCut(file);
  const copy = source.clone();
  copy.position.set(0, 0, 0);
  copy.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.material = o.material.clone();
    Object.assign(o.material, { side: THREE.DoubleSide, roughness: 1, metalness: 0, roughnessMap: null, metalnessMap: null, transparent: false, alphaTest: o.material.transparent || o.material.alphaTest ? 0.4 : 0, depthWrite: true });
    if (o.material.alphaTest) o.material.alphaMap = cut;
    if (tint) o.material.color.set(tint).multiplyScalar(glow);
  });
  const group = new THREE.Group();
  group.add(copy);
  group.rotation.y = yaw;
  group.scale.setScalar(scale);
  return group;
}

/** No free cypress was found, so this one is grown from many thousand small sprays. */
function cypress(seed, tall, wide) {
  const r = random(seed), group = new THREE.Group();
  const spray = new THREE.ConeGeometry(0.017, 0.17, 3, 1).translate(0, 0.07, 0);
  const count = 150000;
  const leaves = new THREE.InstancedMesh(spray, new THREE.MeshStandardMaterial({ roughness: 1 }), count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const tufts = Array.from({ length: 170 }, () => ({ a: r() * 6.283, t: r(), out: 0.62 + r() * 0.5 }));
  for (let i = 0; i < count; i++) {
    const tuft = tufts[Math.floor(r() * tufts.length)];
    const t = Math.min(1, Math.max(0, tuft.t + (r() - 0.5) * 0.11));
    const a = tuft.a + (r() - 0.5) * 0.8;
    const shape = Math.min(1, (t + 0.05) * 5) ** 0.6 * Math.pow(Math.max(0, 1 - t), 0.62) * 1.12;
    const out = wide * shape * tuft.out * Math.sqrt(0.35 + 0.65 * r());
    const at = new THREE.Vector3(Math.cos(a) * out, 0.5 + t * (tall - 0.7), Math.sin(a) * out);
    const way = new THREE.Vector3(Math.cos(a) * 0.5 + (r() - 0.5) * 0.5, 1.1, Math.sin(a) * 0.5 + (r() - 0.5) * 0.5).normalize();
    const size = 0.8 + r() * 0.9;
    leaves.setMatrixAt(i, m.compose(at, q.setFromUnitVectors(up, way), new THREE.Vector3(size, size, size)));
    leaves.setColorAt(i, c.setHSL(0.25 + r() * 0.07, 0.2 + r() * 0.12, 0.05 + r() * 0.1));
  }
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, 1.3, 8).translate(0, 0.6, 0), new THREE.MeshStandardMaterial({ color: "#5d5143", roughness: 1 }));
  leaves.castShadow = leaves.receiveShadow = trunk.castShadow = true;
  leaves.frustumCulled = false;
  group.add(leaves, trunk);
  group.userData.box = new THREE.Box3(new THREE.Vector3(-wide * 1.25, 0, -wide * 1.25), new THREE.Vector3(wide * 1.25, tall + 0.2, wide * 1.25));
  return group;
}

/** A handful of blades from a grass set, spread like a natural clump. */
async function clump(seed, { file, nodes, count, spread, scale, tints }) {
  const r = random(seed), group = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const g = await plant(file, nodes[Math.floor(r() * nodes.length)], { yaw: r() * 6.28, tint: tints[Math.floor(r() * tints.length)], scale: scale * (0.7 + r() * 0.6) });
    const a = r() * 6.28, far = Math.sqrt(r());
    g.position.set(Math.cos(a) * spread * far, 0, Math.sin(a) * spread * 0.6 * far);
    group.add(g);
  }
  return group;
}

function lights(scene, reach, middle) {
  const moon = new THREE.DirectionalLight(COLD, 1.55 * Math.PI);
  moon.position.copy(middle).addScaledVector(MOON, reach * 3);
  moon.target.position.copy(middle);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 6 });
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.01;
  moon.shadow.radius = 2;
  const sky = new THREE.HemisphereLight(new THREE.Color(0.3, 0.5, 0.62), new THREE.Color(0.07, 0.1, 0.09), 0.62 * Math.PI);
  // The last light of dusk ahead catches the far edge of the leaves.
  const dusk = new THREE.DirectionalLight(new THREE.Color(1, 0.62, 0.28), 0.32 * Math.PI);
  dusk.position.set(0.5, 0.35, 1).multiplyScalar(reach * 3).add(middle);
  dusk.target.position.copy(middle);
  scene.add(moon, moon.target, sky, dusk, dusk.target);
}

/** Seen from where the road is walked: looking along +z and a little down. */
async function photograph({ px, py, make }) {
  const thing = await make();
  const scene = new THREE.Scene();
  scene.add(thing);
  thing.updateMatrixWorld(true);
  const box = thing.userData.box ?? new THREE.Box3().setFromObject(thing, true);
  const middle = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  lights(scene, size.length() * 0.55, middle);
  const pitch = 0.17, far = 60;
  // Tight around what is really there: every corner of the box, seen from the camera.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, far * 2);
  camera.position.set(middle.x, middle.y + Math.sin(pitch) * far, middle.z - Math.cos(pitch) * far);
  camera.lookAt(middle);
  camera.updateMatrixWorld();
  let w = Math.max(size.x, 0.01) / 2 * 1.02, h = (size.y * Math.cos(pitch) + size.z * Math.sin(pitch) * 0.5) / 2 * 1.02;
  if (w / h > px / py) h = (w * py) / px; else w = (h * px) / py;
  Object.assign(camera, { left: -w, right: w, top: h, bottom: -h });
  camera.updateProjectionMatrix();
  renderer.setSize(px * OVER, py * OVER, false);
  renderer.render(scene, camera);
  // How far below the picture's middle the ground is, in metres.
  const ground = new THREE.Vector3(middle.x, 0, middle.z).applyMatrix4(camera.matrixWorldInverse).y;
  scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
  return { png: renderer.domElement.toDataURL("image/png"), wide: w * 2, tall: h * 2, foot: h + ground };
}

const GRASS = ["grass_medium_01_tall_a_LOD0", "grass_medium_01_tall_b_LOD0", "grass_medium_01_tall_c_LOD0", "grass_medium_01_mid_a_LOD0", "grass_medium_01_mid_b_LOD0"];
const DRY = ["#e8d9a0", "#d8c487", "#b9c08a"], GREEN = ["#a9bd8c", "#8fa878", "#c4bd86"];
const grass = (seed, tints, scale, count = 26, spread = 0.55) => () => clump(seed, { file: "grass_medium_01", nodes: GRASS, count, spread, scale, tints });
const one = (file, node, options) => () => plant(file, node, options);
const JACARANDA = { tint: "#9fb089", scale: 0.52 };
/** Rows of the sheet, left to right. */
export const ROWS = [
  [512, ["olive", 512, one("island_tree_01", null, { yaw: 0.3, tint: "#dfe6cf" })], ["olive", 512, one("island_tree_01", null, { yaw: 2.6, tint: "#dfe6cf" })],
    ["olive", 512, one("island_tree_02", null, { yaw: 0, tint: "#dfe6cf" })], ["olive", 512, one("island_tree_02", null, { yaw: 3.4, tint: "#dfe6cf" })]],
  [512, ["pine", 640, one("jacaranda_tree", null, { yaw: 0.4, ...JACARANDA })], ["pine", 640, one("jacaranda_tree", null, { yaw: 2.2, ...JACARANDA })],
    ["cypress", 192, () => cypress(11, 7.6, 0.85)], ["cypress", 192, () => cypress(29, 6.6, 0.95)], ["tall", 384, one("tree_small_02", null, { yaw: 1, scale: 1.5, tint: "#c9d4b4" })]],
  [256, ...["a", "b", "c"].map((k) => ["bush", 256, one("searsia_lucida", `searsia_lucida_${k}_LOD0`, { yaw: 0.5 })]),
    ...["large", "medium", "small"].map((k) => ["bush", 256, one("searsia_burchellii", `searsia_burchellii_${k}_LOD0`, { yaw: 1 })]),
    ["low", 256, one("wild_rooibos_bush", "wild_rooibos_bush_a", {})], ["low", 256, one("wild_rooibos_bush", "wild_rooibos_bush_b", {})]],
  [256, ["grass", 384, grass(3, DRY, 2.4)], ["grass", 384, grass(5, GREEN, 2.3)], ["grass", 384, grass(9, [...DRY, ...GREEN], 2.6, 34, 0.7)], ["grass", 384, grass(14, GREEN, 1.8, 20, 0.5)],
    ["flower", 256, one("flower_heliophila", "flower_heliophila_medium", { yaw: 1 })], ["flower", 256, one("flower_heliophila", "flower_heliophila_small", { yaw: 0 })]],
];

/** Stones keep their shape, made simple, with moonlight and small relief drawn into their picture. */
function flatten(material) {
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n gl_Position = vec4(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.0, 1.0);");
  };
  material.side = THREE.DoubleSide;
  return material;
}

window.bake = {
  rows: () => ROWS.map(([h, ...cells]) => ({ h, cells: cells.map(([kind, w]) => ({ kind, w })) })),
  picture: (row, cell) => { const [py, ...cells] = ROWS[row]; return photograph({ px: cells[cell][1], py, make: cells[cell][2] }); },
  forget,
  async stones(size) {
    const source = await model("rock_moss_set_01");
    await MeshoptSimplifier.ready;
    const scene = new THREE.Scene();
    const out = [];
    let n = 0;
    source.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().rotateY([0.4, 1.9, 0, 2.4, 1.2, 0.9][n++]);
      const material = flatten(o.material.clone());
      Object.assign(material, { roughness: 1, metalness: 0, roughnessMap: null, metalnessMap: null, aoMapIntensity: 1.3 });
      const mesh = new THREE.Mesh(g, material);
      mesh.frustumCulled = false;
      scene.add(mesh);
      const p = new Float32Array(g.attributes.position.array), uv = new Float32Array(g.attributes.uv.array);
      const [index] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(g.index.array), p, 3, uv, 2, [0.6, 0.6], null, 480 * 3, 0.2);
      const renamed = new Map(), points = [], uvs = [];
      const list = Array.from(index, (i) => {
        if (!renamed.has(i)) { renamed.set(i, renamed.size); points.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); uvs.push(uv[i * 2], uv[i * 2 + 1]); }
        return renamed.get(i);
      });
      out.push({ points, uvs, index: list });
    });
    lights(scene, 6, new THREE.Vector3());
    scene.traverse((o) => { if (o.isLight) o.castShadow = false; });
    renderer.setSize(size, size, false);
    renderer.render(scene, new THREE.PerspectiveCamera());
    return { png: renderer.domElement.toDataURL("image/png"), stones: out };
  },
  /** A tile of ground, x to the right and the way of the road upwards. */
  async tile(name, metres, size, relief) {
    const load = (n) => new THREE.TextureLoader().loadAsync(`/tiles/${name}/${n}.jpg`);
    const [map, normalMap, aoMap] = await Promise.all(["Diffuse", "nor_gl", "AO"].map(load));
    map.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.PlaneGeometry(metres, metres).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / metres + 0.5, p.getZ(i) / metres + 0.5);
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(g, flatten(new THREE.MeshStandardMaterial({ map, normalMap, aoMap, roughness: 1, normalScale: new THREE.Vector2(relief, relief) })));
    mesh.frustumCulled = false;
    const moon = new THREE.DirectionalLight("#ffffff", 1.25 * Math.PI);
    moon.position.copy(MOON);
    scene.add(mesh, moon, new THREE.AmbientLight("#ffffff", 0.4 * Math.PI));
    renderer.setSize(size, size, false);
    renderer.render(scene, new THREE.PerspectiveCamera());
    return renderer.domElement.toDataURL("image/png");
  },
};
document.title = "ready";
