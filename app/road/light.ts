import * as THREE from "three";
import { smooth } from "./land.ts";

/** Shared by everything on the road, so the hour of the night changes in one place. */
export const air = {
  time: { value: 0 },
  /** Tint of the light already worked into the models. */
  moon: { value: new THREE.Color(1, 1, 1) },
  haze: { value: new THREE.Color() },
  /** Haze in front of the light on the horizon. */
  glow: { value: new THREE.Color() },
  towards: { value: new THREE.Vector3(0.34, 0.02, 1).normalize() },
  /** Where haze begins and is complete, and how much it gathers low down. */
  depth: { value: new THREE.Vector4(30, 430, 0.5, 8) },
  zenith: { value: new THREE.Color() },
  middle: { value: new THREE.Color() },
  low: { value: new THREE.Color() },
  sun: { value: new THREE.Color() },
  stars: { value: 1 },
  noise: { value: null as THREE.Texture | null },
};

export type Weather = "hard" | "steady" | "strong";
type Hour = { day: number; zenith: string; middle: string; low: string; sun: string; haze: string; glow: string; moon: [number, number, number]; stars: number };

/** Dusk on the first day, deep night half way, sunrise over Athens on the last. */
const HOURS: Hour[] = [
  { day: 0, zenith: "#0a2233", middle: "#1f5061", low: "#a9875a", sun: "#ffb45e", haze: "#2b5058", glow: "#a8824e", moon: [1.2, 1.12, 1.02], stars: 0.55 },
  { day: 12, zenith: "#071b2a", middle: "#184355", low: "#6f7355", sun: "#e59a48", haze: "#244852", glow: "#7d7048", moon: [1.08, 1.06, 1.02], stars: 0.8 },
  { day: 35, zenith: "#04121e", middle: "#0f3244", low: "#2c5757", sun: "#7c7a4e", haze: "#1c3c48", glow: "#3f5b52", moon: [0.95, 1, 1.04], stars: 1 },
  { day: 62, zenith: "#04121e", middle: "#0f3345", low: "#2f5c5c", sun: "#8f7f4d", haze: "#1c3d49", glow: "#4a6050", moon: [0.95, 1, 1.04], stars: 1 },
  { day: 85, zenith: "#0a2436", middle: "#25576a", low: "#b08f5f", sun: "#ffb861", haze: "#31555c", glow: "#a98753", moon: [1.12, 1.08, 1.02], stars: 0.6 },
  { day: 100, zenith: "#1c4a60", middle: "#5a8c8d", low: "#f1c983", sun: "#ffe2a6", haze: "#6e8a80", glow: "#e6bd7c", moon: [1.7, 1.42, 1.1], stars: 0.15 },
];

const a = new THREE.Color(), b = new THREE.Color();
export function setHour(day: number, weather: Weather = "steady") {
  const next = Math.max(1, HOURS.findIndex((h) => h.day >= day));
  const from = HOURS[next - 1], to = HOURS[next];
  const t = smooth(from.day, to.day, day);
  for (const key of ["zenith", "middle", "low", "sun", "haze", "glow"] as const) air[key].value.copy(a.set(from[key]).lerp(b.set(to[key]), t));
  const light = weather === "hard" ? 0.72 : weather === "strong" ? 1.18 : 1;
  air.moon.value.setRGB(...(from.moon.map((v, i) => (v + (to.moon[i] - v) * t) * light) as [number, number, number]));
  air.stars.value = (from.stars + (to.stars - from.stars) * t) * (weather === "hard" ? 0.1 : weather === "strong" ? 1.15 : 1);
  if (weather === "hard") {
    for (const key of ["zenith", "middle", "low", "sun", "glow"] as const) air[key].value.multiplyScalar(key === "sun" || key === "glow" || key === "low" ? 0.5 : 0.8);
    air.haze.value.multiplyScalar(0.85);
  }
  air.towards.value.set(0.34 - 0.26 * smooth(20, 90, day), 0.02, 1).normalize();
  air.depth.value.set(weather === "hard" ? 14 : 30, weather === "hard" ? 250 : 430, weather === "hard" ? 0.75 : 0.5, 8);
}

const HAZE_CODE = /* glsl */ `
uniform vec3 uHaze; uniform vec3 uGlow; uniform vec3 uTowards; uniform vec4 uDepth;
vec3 hazed(vec3 colour, vec3 world) {
  vec3 ray = world - cameraPosition;
  float far = length(ray);
  float amount = smoothstep(uDepth.x, uDepth.y, far);
  amount = max(amount, uDepth.z * exp(-max(0.0, world.y) / uDepth.w) * smoothstep(20.0, 150.0, far));
  float facing = pow(max(0.0, dot(ray / far, uTowards)), 14.0);
  return mix(colour, mix(uHaze, uGlow, facing), amount);
}`;

/**
 * One way of lighting for everything: the picture, times the light worked in
 * beforehand, plus fire. "fire" says how strongly flames reach a point.
 */
export function lit(material: THREE.MeshBasicMaterial, { fire = false, sway = false, sand, cards = false, worn = false, bare = new THREE.Vector4(1.12, 1.05, 0.92, 1), grown = new THREE.Vector3(0.92, 1.03, 0.86) }: { grown?: THREE.Vector3;  bare?: THREE.Vector4;  worn?: boolean;  fire?: boolean; sway?: boolean; sand?: THREE.Texture; cards?: boolean } = {}) {
  material.fog = false;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: air.time, uMoon: air.moon, uHaze: air.haze, uGlow: air.glow, uTowards: air.towards, uDepth: air.depth, uSand: { value: sand ?? null }, uBare: { value: bare }, uGrown: { value: grown }, uNoise: air.noise });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        uniform float uTime; varying vec3 vWorld;
        ${fire ? "attribute float fire; varying float vFire;" : ""}
        ${sand ? "attribute float sand; varying float vSand;" : ""}
        ${cards ? "attribute vec4 rect;" : ""}`)
      .replace("#include <uv_vertex>", cards ? "#include <uv_vertex>\n vMapUv = mix(rect.xy, rect.zw, uv);" : "#include <uv_vertex>")
      .replace("#include <project_vertex>", `
        vec4 placed = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
        #endif
        placed = modelMatrix * placed;
        ${sway ? "placed.x += uv.y * uv.y * (sin(uTime * 1.1 + placed.z * 0.23 + placed.x * 0.4) + 0.5 * sin(uTime * 2.7 + placed.x)) * 0.07;" : ""}
        vWorld = placed.xyz;
        ${fire ? "vFire = fire;" : ""} ${sand ? "vSand = sand;" : ""}
        vec4 mvPosition = viewMatrix * placed;
        gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uTime; uniform vec3 uMoon; varying vec3 vWorld;
        ${fire ? "varying float vFire;" : ""} ${sand ? "varying float vSand; uniform sampler2D uSand; uniform sampler2D uNoise; uniform vec4 uBare; uniform vec3 uGrown;" : ""}
        ${HAZE_CODE}`)
      .replace("#include <map_fragment>", sand ? `
        vec4 grown = texture2D(map, vMapUv);
        vec4 bare = texture2D(uSand, vMapUv * 1.3);
        // Far away the tile would show as a pattern, so it melts into its own average.
        float away = smoothstep(25.0, 130.0, distance(vWorld, cameraPosition));
        grown.rgb *= 0.72 + 0.56 * texture2D(uNoise, vMapUv * 0.052).r;
        grown = mix(grown, vec4(0.30, 0.31, 0.25, 1.0), away * 0.7);
        grown.rgb *= uGrown;
        diffuseColor *= mix(grown, bare * uBare, smoothstep(0.25, 0.75, vSand + (grown.g - 0.45) * 0.6));` : "#include <map_fragment>")
      .replace("#include <color_fragment>", `
        vec3 skin = diffuseColor.rgb;
        ${worn ? "diffuseColor.a = smoothstep(0.0, 0.10, 0.5 - abs(vMapUv.x) + (texture2D(map, vMapUv * 0.5).g - 0.5) * 0.35);" : ""}
        #include <color_fragment>
        diffuseColor.rgb *= uMoon;
        ${fire ? `float beat = 1.0 + 0.10 * sin(uTime * 8.3 + vWorld.z * 0.9) + 0.07 * sin(uTime * 13.7 + vWorld.z * 1.7 + vWorld.x);
        diffuseColor.rgb += skin * vFire * beat * vec3(1.0, 0.52, 0.17);` : ""}`)
      .replace("#include <opaque_fragment>", "outgoingLight = hazed(outgoingLight, vWorld);\n#include <opaque_fragment>");
  };
  material.customProgramCacheKey = () => `road${+fire}${+sway}${+!!sand}${+cards}${+worn}`;
  return material;
}

const NOISE_CODE = "uniform sampler2D uNoise; float n2(vec2 p) { return texture2D(uNoise, p).r; }";

/** Night sky with a light on the horizon, slow clouds and stars. */
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uTime: air.time, uZenith: air.zenith, uMiddle: air.middle, uLow: air.low, uSun: air.sun, uTowards: air.towards, uHaze: air.haze, uStars: air.stars, uNoise: air.noise },
    vertexShader: "varying vec3 vRay; void main() { vRay = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }",
    fragmentShader: `${NOISE_CODE}
      uniform float uTime, uStars; uniform vec3 uZenith, uMiddle, uLow, uSun, uTowards, uHaze; varying vec3 vRay;
      void main() {
        vec3 ray = normalize(vRay);
        float up = ray.y;
        float facing = max(0.0, dot(normalize(vec3(ray.x, 0.0, ray.z)), normalize(vec3(uTowards.x, 0.0, uTowards.z))));
        vec3 edge = mix(uMiddle, uLow, 0.25 + 0.75 * pow(facing, 5.0));
        vec3 c = mix(edge, uMiddle, smoothstep(0.0, 0.17, up));
        c = mix(c, uZenith, smoothstep(0.1, 0.55, up));
        c += uSun * 0.55 * pow(facing, 24.0) * exp(-max(0.0, up) * 15.0);
        // Long thin clouds, lit from below near the horizon.
        vec2 at = ray.xz / (max(up, 0.0) + 0.16);
        float cloud = n2(at * vec2(0.06, 0.15) + uTime * 0.0007) * 0.65 + n2(at * vec2(0.17, 0.4) - uTime * 0.0011) * 0.35;
        cloud = smoothstep(0.52, 0.78, cloud) * smoothstep(0.015, 0.1, up);
        c = mix(c, mix(uMiddle * 0.75, uSun * 0.8, pow(facing, 6.0) * exp(-up * 6.0)), cloud * 0.55);
        // Stars: one in a few cells, each with its own brightness and slow twinkle.
        vec2 cell = vec2(atan(ray.x, ray.z) * 42.0, asin(up) * 48.0);
        vec2 id = floor(cell), f = fract(cell) - 0.5;
        float h = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5);
        vec2 off = (vec2(fract(h * 91.7), fract(h * 37.3)) - 0.5) * 0.7;
        float star = step(0.72, h) * smoothstep(0.085, 0.0, length(f - off)) * (0.25 + 0.75 * fract(h * 13.1) * fract(h * 13.1));
        star *= 0.8 + 0.2 * sin(uTime * (1.0 + h * 2.0) + h * 60.0);
        c += vec3(1.0, 0.95, 0.86) * star * uStars * smoothstep(0.1, 0.35, up) * (1.0 - cloud);
        c = mix(uHaze, c, smoothstep(-0.06, 0.03, up));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Quiet water that carries the light of the horizon, with a soft edge of foam at the shore. */
export function waterMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: air.time, uNoise: air.noise, uMiddle: air.middle, uZenith: air.zenith, uLow: air.low, uSun: air.sun, uHaze: air.haze, uGlow: air.glow, uTowards: air.towards, uDepth: air.depth },
    vertexShader: "attribute float deep; varying float vDeep; varying vec3 vWorld; void main() { vDeep = deep; vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }",
    fragmentShader: `${NOISE_CODE}
      uniform float uTime; uniform vec3 uMiddle, uZenith, uLow, uSun; varying float vDeep; varying vec3 vWorld;
      ${HAZE_CODE}
      void main() {
        vec3 ray = vWorld - cameraPosition; float far = length(ray); ray /= far;
        vec2 p = vWorld.xz;
        float calm = 1.0 / (1.0 + far * 0.012);
        float a = n2(p * 0.021 + uTime * vec2(0.010, 0.006)) - 0.5, b = n2(p * 0.057 - uTime * vec2(0.008, 0.017)) - 0.5;
        float c = n2(p.yx * vec2(0.13, 0.05) + uTime * 0.022) - 0.5;
        vec3 normal = normalize(vec3((a * 0.55 + b * 0.5 + c * 0.3) * calm, 1.0, (b * 0.5 - a * 0.45 + c * 0.6) * calm));
        vec3 back = reflect(ray, normal); back.y = abs(back.y);
        float facing = max(0.0, dot(normalize(vec3(back.x, 0.0, back.z)), normalize(vec3(uTowards.x, 0.0, uTowards.z))));
        vec3 sky = mix(mix(uMiddle, uLow, 0.2 + 0.8 * pow(facing, 5.0)), uZenith, smoothstep(0.03, 0.5, back.y));
        float mirror = 0.10 + 0.90 * pow(1.0 - max(0.0, dot(-ray, normal)), 2.6);
        vec3 colour = mix(vec3(0.010, 0.050, 0.062), sky, mirror);
        // Sparks of the low light on the small waves.
        float spark = pow(facing, 40.0) * smoothstep(0.30, 0.0, back.y) * smoothstep(0.08, 0.32, b + c * 0.8);
        colour += uSun * spark * 1.5;
        float shallow = 1.0 - smoothstep(0.0, 1.5, vDeep);
        colour = mix(colour, vec3(0.05, 0.15, 0.16), shallow * 0.4);
        float wave = vDeep + 0.16 * sin(uTime * 0.7 + p.y * 0.09 + a * 6.0) + b * 0.45;
        float foam = smoothstep(0.42, 0.2, abs(wave - 0.22)) * (0.45 + n2(p * 0.31 + uTime * 0.01) * 0.9);
        colour += vec3(0.20, 0.30, 0.32) * foam * (1.0 - smoothstep(0.2, 1.1, vDeep));
        gl_FragColor = vec4(hazed(colour, vWorld), smoothstep(-0.12, 0.5, wave) * 0.97);
        #include <colorspace_fragment>
      }`,
  });
}

/** Fire drawn afresh for every pixel, so no two flames ever look alike. */
export function flameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uTime: air.time, uNoise: air.noise },
    vertexShader: "attribute float phase; varying vec2 vUv; varying float vPhase; void main() { vUv = uv; vPhase = phase; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
    fragmentShader: `${NOISE_CODE}
      uniform float uTime; varying vec2 vUv; varying float vPhase;
      void main() {
        float y = vUv.y, t = uTime * 0.85 + vPhase * 7.3;
        float slow = n2(vec2(vPhase + vUv.x * 0.16, y * 0.22 - t * 0.42)) - 0.5;
        float fast = n2(vec2(vPhase * 1.7 + vUv.x * 0.42, y * 0.5 - t * 1.05)) - 0.5;
        float x = (vUv.x - 0.5) * 2.0 + (slow * 1.15 + fast * 0.6) * smoothstep(0.04, 0.75, y);
        float tall = 0.80 + 0.32 * slow + 0.10 * sin(t * 5.0);
        float up = y / tall;
        float wide = 0.60 * sqrt(clamp(up * 5.5, 0.0, 1.0)) * pow(max(0.0, 1.0 - up), 0.72);
        float body = 1.0 - abs(x) / max(wide, 0.001);
        body = clamp(body + fast * 0.55 * up, 0.0, 1.0) * step(0.001, wide);
        float heat = smoothstep(0.0, 0.85, body) * (1.25 - up * 0.75);
        vec3 c = mix(vec3(0.75, 0.10, 0.01), vec3(1.0, 0.36, 0.05), smoothstep(0.02, 0.35, heat));
        c = mix(c, vec3(1.0, 0.70, 0.26), smoothstep(0.3, 0.66, heat));
        c = mix(c, vec3(1.0, 0.93, 0.72), smoothstep(0.62, 1.05, heat));
        float alpha = smoothstep(0.0, 0.24, body);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * 0.75);
      }`,
  });
}

/** Rain in front of the eyes, for a stage that was hard. */
export function rainMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { uTime: air.time, uHaze: air.haze },
    vertexShader: "varying vec2 vUv; void main() { vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float uTime; uniform vec3 uHaze; varying vec2 vUv;
      float drops(vec2 p, float scale, float speed) {
        p = vec2(p.x + p.y * 0.12, p.y) * scale;
        float column = floor(p.x * 9.0), h = fract(sin(column * 91.7) * 4375.5);
        float y = fract(p.y * 0.55 + uTime * speed * (0.8 + 0.4 * h) + h * 7.0);
        return smoothstep(0.16, 0.0, abs(fract(p.x * 9.0) - 0.5)) * smoothstep(0.80, 0.97, y) * step(0.35, h) * step(y, 0.985);
      }
      void main() {
        float a = drops(vUv, 3.0, 1.5) * 0.5 + drops(vUv + 3.1, 5.5, 1.2) * 0.35 + drops(vUv + 7.7, 9.0, 0.9) * 0.25;
        gl_FragColor = vec4(uHaze * 2.6 + 0.12, a * 0.30);
        #include <colorspace_fragment>
      }`,
  });
}
