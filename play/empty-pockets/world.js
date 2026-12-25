// The island: its shape, everything built on it, and what the player can stand on or bump into.
import * as THREE from "./lib/three.module.min.js";

export const PEAK = { x: 5, z: -38 };
// Each ledge of the mountain: [radius, height]. The steps get taller, so the lighter you are, the further up you get.
export const TIERS = [[44, 6.2], [36, 9.2], [28.5, 13], [21.5, 17.6], [15, 22.8], [9.5, 28.4]];
export const ISLET = { x: -20, z: 172 };
export const WASH = { x: 15, z: 26, cols: 7, rows: 5, size: 2 };
export const HEDGE = { x: -47, z: -5 };
export const HOTEL = { x: 61, z: -16 };
export const BUOYS = 124;

const clamp = THREE.MathUtils.clamp;
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

let seed = 7;
export const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const between = (a, b) => a + (b - a) * rnd();
const pick = (list) => list[Math.floor(rnd() * list.length)];

// ---------------------------------------------------------------- shape

function shape(x, z) {
  const a = Math.atan2(z, x), r = Math.hypot(x, z);
  const d = 92 + 8 * Math.sin(3 * a + 1) + 5 * Math.sin(5 * a + 0.5) - r;
  let h = d < 0 ? Math.max(-7, d * 0.3) : d < 14 ? d * 0.12 : 1.68 + 2.3 * ss(14, 19, d);
  h += 0.5 * Math.sin(x * 0.11) * Math.cos(z * 0.13) * ss(20, 30, d);
  for (const [cx, cz, r0] of [[0, 34, 21], [HOTEL.x, HOTEL.z, 10], [HEDGE.x, HEDGE.z, 10]]) {
    h = mix(4, h, ss(r0, r0 + 8, Math.hypot(x - cx, z - cz)));
  }
  h += 5 * ss(20, 0, Math.hypot(x + 58, z - 22));
  h += x > 71 ? 0 : 9 * ss(24, 4, Math.hypot(x - 62, z - 22));
  const far = Math.hypot(x - ISLET.x, z - ISLET.z);
  h = Math.max(h, 3 * ss(16, 4, far) - 7 * ss(13, 34, far));
  return h;
}

const X0 = -130, Z0 = -130, W = 261, D = 335;
const grid = new Float32Array(W * D);
for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) grid[j * W + i] = shape(X0 + i, Z0 + j);
const cell = (i, j) => grid[clamp(j, 0, D - 1) * W + clamp(i, 0, W - 1)];

function gridHeight(x, z) {
  const u = x - X0, v = z - Z0;
  if (u < 0 || v < 0 || u >= W - 1 || v >= D - 1) return -7;
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  const a = cell(i, j), b = cell(i + 1, j), c = cell(i, j + 1), d = cell(i + 1, j + 1);
  return fx + fz < 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

const wobble = (b) => 1 + 0.05 * Math.sin(3 * b) + 0.035 * Math.sin(5 * b + 2);
export function terrain(x, z) {
  let h = gridHeight(x, z);
  const dx = x - PEAK.x, dz = z - PEAK.z, r = Math.hypot(dx, dz);
  if (r < 50) {
    const rr = r / wobble(Math.atan2(dz, dx));
    for (const [R, top] of TIERS) if (rr < R) h = Math.max(h, top);
  }
  return h;
}
/** A point on the mountain, by angle and distance from the peak. */
export const onPeak = (angle, r) => [PEAK.x + Math.cos(angle) * r, PEAK.z + Math.sin(angle) * r];

// ---------------------------------------------------------------- things you can touch

export const solids = [];
export const box = (x, z, hx, hz, y0, y1, extra = {}) => { const s = { x, z, hx, hz, y0, y1, ...extra }; solids.push(s); return s; };
export const post = (x, z, r, y0, y1, extra = {}) => { const s = { x, z, r, y0, y1, ...extra }; solids.push(s); return s; };
const STEP = 0.6;

const over = (s, x, z, pad) => s.r
  ? (x - s.x) ** 2 + (z - s.z) ** 2 < (s.r + pad) ** 2
  : Math.abs(x - s.x) < s.hx + pad && Math.abs(z - s.z) < s.hz + pad;

/** The highest thing under someone at height y, and what it is. */
export function floorAt(x, z, y) {
  let h = terrain(x, z), on = null;
  for (const s of solids) {
    if (s.off || s.y1 <= h || s.y1 > y + STEP) continue;
    if (over(s, x, z, 0.12)) { h = s.y1; on = s; }
  }
  return { h, on };
}

/** Pushes a point out of walls and trunks. */
export function pushOut(p, radius, height) {
  for (const s of solids) {
    if (s.off || p.y >= s.y1 - STEP || p.y + height <= s.y0 || !over(s, p.x, p.z, radius)) continue;
    const dx = p.x - s.x, dz = p.z - s.z;
    if (s.r) {
      const d = Math.hypot(dx, dz) || 0.001, k = (s.r + radius) / d;
      p.x = s.x + dx * k; p.z = s.z + dz * k;
    } else {
      const px = s.hx + radius - Math.abs(dx), pz = s.hz + radius - Math.abs(dz);
      if (px < pz) p.x += Math.sign(dx || 1) * px; else p.z += Math.sign(dz || 1) * pz;
    }
  }
}

// ---------------------------------------------------------------- building

const land = new THREE.MeshLambertMaterial({ vertexColors: true });
// Anything between the camera and the player thins out, so a tree never hides you.
export const clearance = { value: new THREE.Vector2() }; // how far from the camera, and above what height
export const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
paint.onBeforeCompile = (shader) => {
  shader.uniforms.clearance = clearance;
  shader.fragmentShader = shader.fragmentShader
    .replace("void main() {", "uniform vec2 clearance;\nvoid main() {\n  float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));\n  if (vViewPosition.z < clearance.x * (.75 + .25 * grain) && grain > .12 && cameraPosition.y - dot(vViewPosition, vec3(viewMatrix[1][0], viewMatrix[1][1], viewMatrix[1][2])) > clearance.y) discard;");
};

/** Collects many coloured shapes into a few meshes. */
export class Batch {
  constructor(chunk = 60) { this.chunk = chunk; this.parts = new Map(); }
  add(geometry, color, x = 0, y = 0, z = 0, { sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, vary = 0 } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(sx, sy, sz)));
    g.computeVertexNormals();
    const key = Math.floor(x / this.chunk) + "," + Math.floor(z / this.chunk);
    if (!this.parts.has(key)) this.parts.set(key, { p: [], n: [], c: [] });
    const out = this.parts.get(key), c = new THREE.Color(color), P = g.attributes.position.array, N = g.attributes.normal.array;
    if (vary) c.offsetHSL((rnd() - 0.5) * vary * 0.3, 0, (rnd() - 0.5) * vary);
    for (let i = 0; i < P.length; i++) { out.p.push(P[i]); out.n.push(N[i]); }
    for (let i = 0; i < P.length / 3; i++) out.c.push(c.r, c.g, c.b);
    return this;
  }
  geometry(part) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(part.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(part.n, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(part.c, 3));
    return g;
  }
  build(material = paint) {
    const group = new THREE.Group();
    for (const part of this.parts.values()) {
      const m = new THREE.Mesh(this.geometry(part), material);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }
  /** Everything as one mesh, for something that moves. */
  one() { return this.build(land).children[0]; }
}

export const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  rod: new THREE.CylinderGeometry(1, 1, 1, 8),
  taper: new THREE.CylinderGeometry(0.6, 1, 1, 6),
  cone: new THREE.ConeGeometry(1, 1, 7),
  tuft: new THREE.ConeGeometry(1, 1, 3),
  ball: new THREE.IcosahedronGeometry(1, 1),
  orb: new THREE.IcosahedronGeometry(1, 2),
  rock: new THREE.DodecahedronGeometry(1, 0),
  ring: new THREE.TorusGeometry(1, 0.12, 6, 18),
};

const GRASS = ["#8ecb6a", "#80c267", "#9bd272", "#77b963"];
const ROCK = ["#d98d74", "#cf7f6b", "#e29f82", "#c4705f"];

function landMeshes() {
  const group = new THREE.Group(), C = {};
  for (const c of [...GRASS, ...ROCK, "#f7e2b0", "#efd49a", "#e8c98d", "#7fc8a9"]) C[c] = new THREE.Color(c);
  const size = 45;
  for (let cj = 0; cj < D - 1; cj += size) for (let ci = 0; ci < W - 1; ci += size) {
    const p = [], c = [];
    for (let j = cj; j < Math.min(cj + size, D - 1); j++) for (let i = ci; i < Math.min(ci + size, W - 1); i++) {
      const h = [cell(i, j), cell(i + 1, j), cell(i, j + 1), cell(i + 1, j + 1)];
      if (Math.max(...h) < -4) continue;
      const x = X0 + i, z = Z0 + j;
      if (Math.hypot(x - PEAK.x, z - PEAK.z) < 36) continue; // inside the mountain
      const v = [[x, h[0], z], [x + 1, h[1], z], [x, h[2], z + 1], [x + 1, h[3], z + 1]];
      for (const t of [[0, 2, 1], [1, 2, 3]]) {
        const ys = t.map((k) => h[k]), top = Math.max(...ys), low = Math.min(...ys), mean = (ys[0] + ys[1] + ys[2]) / 3;
        const patch = Math.sin(x * 0.19 + Math.sin(z * 0.13) * 2) + Math.cos(z * 0.21) + (rnd() - 0.5) * 0.9;
        const name = top - low > 1.4 ? ROCK[Math.floor(rnd() * 4)]
          : mean < 0.15 ? "#e8c98d" : mean < 2.2 + (rnd() - 0.5) * 0.3 ? (patch > 0 ? "#f7e2b0" : "#efd49a")
          : GRASS[patch > 0.9 ? 2 : patch > 0 ? 0 : patch > -1 ? 1 : 3];
        const col = C[name];
        for (const k of t) { p.push(...v[k]); c.push(col.r, col.g, col.b); }
      }
    }
    if (!p.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, land);
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

function mountain() {
  const p = [], c = [], N = 90;
  const quad = (a, b, d, e, col) => {
    for (const v of [a, b, d, b, e, d]) p.push(...v);
    for (let i = 0; i < 6; i++) c.push(col.r, col.g, col.b);
  };
  TIERS.forEach(([R, top], n) => {
    const base = n ? TIERS[n - 1][1] : 2, inner = n < TIERS.length - 1 ? TIERS[n + 1][0] - 2 : 0;
    const at = (k, r, y) => { const b = (k / N) * Math.PI * 2, q = r * wobble(b); return [PEAK.x + Math.cos(b) * q, y, PEAK.z + Math.sin(b) * q]; };
    const bands = Math.max(2, Math.round((top - base) / 1.3));
    const dent = Array.from({ length: bands + 1 }, (_, b) => Array.from({ length: N }, () => (b === bands ? 0 : b === 0 ? -0.15 : rnd() * 0.45)));
    for (let k = 0; k < N; k++) {
      const k1 = (k + 1) % N;
      for (let b = 0; b < bands; b++) {
        const y0 = mix(base, top, b / bands), y1 = mix(base, top, (b + 1) / bands);
        const col = new THREE.Color(ROCK[(b + n) % 4]).offsetHSL(0, 0, (rnd() - 0.5) * 0.05);
        quad(at(k, R - dent[b][k], y0), at(k, R - dent[b + 1][k], y1), at(k1, R - dent[b][k1], y0), at(k1, R - dent[b + 1][k1], y1), col);
      }
      const rings = inner ? 5 : 7;
      for (let q = 0; q < rings; q++) {
        const r0 = mix(R, inner, q / rings), r1 = mix(R, inner, (q + 1) / rings);
        const col = new THREE.Color(q === 0 ? "#b5dd84" : pick(GRASS)).offsetHSL(n * 0.012, 0, n * 0.012 + (rnd() - 0.5) * 0.02);
        quad(at(k, r0, top), at(k, r1, top), at(k1, r0, top), at(k1, r1, top), col);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

const LEAF = ["#2fa58c", "#3cb371", "#f2a65a", "#ef7b6c", "#58b368", "#f6c65b"];
function tree(b, x, z, s = 1, leaf = pick(LEAF), fruit = false) {
  const y = terrain(x, z);
  b.add(G.taper, "#8a5a44", x, y + 1.1 * s, z, { sx: 0.28 * s, sy: 2.4 * s, sz: 0.28 * s });
  b.add(G.ball, leaf, x, y + 3 * s, z, { sx: 1.7 * s, sy: 1.35 * s, sz: 1.7 * s, ry: rnd() * 6, vary: 0.06 });
  b.add(G.ball, leaf, x + 0.8 * s, y + 3.9 * s, z + 0.3 * s, { sx: 1.1 * s, sy: 0.95 * s, sz: 1.1 * s, ry: rnd() * 6, vary: 0.08 });
  b.add(G.ball, leaf, x - 0.9 * s, y + 3.5 * s, z - 0.4 * s, { sx: 0.95 * s, sy: 0.8 * s, sz: 0.95 * s, ry: rnd() * 6, vary: 0.08 });
  if (fruit) for (let k = 0; k < 6; k++) {
    const a = k * 1.05 + rnd();
    b.add(G.ball, "#ffb52e", x + Math.cos(a) * 1.45 * s, y + (2.2 + rnd() * 0.7) * s, z + Math.sin(a) * 1.45 * s, { sx: 0.2, sy: 0.27, sz: 0.2 });
  }
  post(x, z, 0.32 * s, y - 1, y + 2.2 * s);
}
function pine(b, x, z, s = 1) {
  const y = terrain(x, z);
  b.add(G.taper, "#7a4e3d", x, y + 0.6 * s, z, { sx: 0.25 * s, sy: 1.3 * s, sz: 0.25 * s });
  for (let k = 0; k < 3; k++) b.add(G.cone, "#23806f", x, y + (1.7 + k * 1.05) * s, z, { sx: (1.5 - k * 0.38) * s, sy: 1.7 * s, sz: (1.5 - k * 0.38) * s, ry: k + rnd(), vary: 0.05 });
  post(x, z, 0.3 * s, y - 1, y + 2 * s);
}
function palm(b, x, z, s = 1) {
  const y = terrain(x, z), lean = between(-0.5, 0.5);
  for (let k = 0; k < 5; k++) b.add(G.taper, "#b98058", x + lean * k * k * 0.09, y + 0.5 * s + k * 0.95 * s, z, { sx: 0.24 * s, sy: 1.05 * s, sz: 0.24 * s, vary: 0.05 });
  const tx = x + lean * 1.7, ty = y + 5 * s;
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    b.add(G.cone, "#3fae6c", tx + Math.cos(a) * 1.05 * s, ty - 0.1, z + Math.sin(a) * 1.05 * s, { sx: 0.14, sy: 2.4 * s, sz: 0.42 * s, ry: -a, rz: -1.85, vary: 0.08 });
  }
  b.add(G.ball, "#8a5a44", tx + 0.2, ty - 0.25, z + 0.15, { sx: 0.2, sy: 0.2, sz: 0.2 });
  post(x, z, 0.28, y - 1, y + 3);
}
function rock(b, x, z, s, tall = 1) {
  const y = terrain(x, z);
  b.add(G.rock, pick(ROCK), x, y + 0.25 * s * tall, z, { sx: s, sy: 0.75 * s * tall, sz: s * 0.9, ry: rnd() * 6, vary: 0.05 });
  if (s > 0.8) post(x, z, s * 0.8, y - 1, y + 0.9 * s * tall);
}

/** A flat-roofed house. Roofs are there to be stood on. */
function house(b, x, z, w, d, h, wall, trim, door = 1) {
  const y = terrain(x, z);
  b.add(G.box, wall, x, y + h / 2 - 0.5, z, { sx: w, sy: h + 1, sz: d });
  b.add(G.box, trim, x, y + h + 0.05, z, { sx: w + 0.35, sy: 0.22, sz: d + 0.35 });
  b.add(G.box, "#fff3dc", x, y + h + 0.17, z, { sx: w - 0.2, sy: 0.06, sz: d - 0.2 });
  b.add(G.box, trim, x, y + 1, z + (d / 2) * door, { sx: 1.1, sy: 2, sz: 0.16 });
  b.add(G.box, "#3d2b3d", x, y + 0.95, z + (d / 2 + 0.03) * door, { sx: 0.8, sy: 1.8, sz: 0.16 });
  for (const k of [-1, 1]) {
    b.add(G.box, trim, x + k * w * 0.32, y + h * 0.58, z + (d / 2) * door, { sx: 0.95, sy: 0.95, sz: 0.14 });
    b.add(G.box, "#ffe9a8", x + k * w * 0.32, y + h * 0.58, z + (d / 2 + 0.03) * door, { sx: 0.7, sy: 0.7, sz: 0.14 });
    b.add(G.box, "#b9674f", x + k * w * 0.32, y + h * 0.58 - 0.6, z + (d / 2 + 0.15) * door, { sx: 1, sy: 0.22, sz: 0.3 });
    for (let q = -1; q < 2; q++) b.add(G.ball, pick(["#ff6b6b", "#ffd166", "#ff9ecb"]), x + k * w * 0.32 + q * 0.3, y + h * 0.58 - 0.4, z + (d / 2 + 0.17) * door, { sx: 0.15, sy: 0.15, sz: 0.15 });
  }
  box(x, z, w / 2, d / 2, y - 1, y + h + 0.2);
}
/** A striped cloth awning you can bounce on. */
function awning(b, x, z, w, d, y, a, c) {
  const n = Math.round(w / 0.5);
  for (let k = 0; k < n; k++) b.add(G.box, k % 2 ? a : c, x - w / 2 + (k + 0.5) * (w / n), y, z, { sx: w / n, sy: 0.12, sz: d, rx: 0.12 });
  for (const kx of [-1, 1]) b.add(G.rod, "#8a5a44", x + kx * (w / 2 - 0.15), y - 1.25, z + d / 2 - 0.15, { sx: 0.07, sy: 2.5, sz: 0.07 });
  box(x, z, w / 2, d / 2, y - 0.3, y + 0.08, { bounce: true });
}

export function buildIsland(scene) {
  scene.add(landMeshes(), mountain());
  const b = new Batch();
  const V = 4; // the village stands at this height

  // the jetty and the boat
  for (let k = 0; k < 18; k++) b.add(G.box, k % 2 ? "#c08a5e" : "#b57f55", 0, 1, 87 + k, { sx: 3, sy: 0.18, sz: 0.92, vary: 0.04 });
  for (const kz of [88, 93, 98, 103.6]) for (const kx of [-1.4, 1.4]) b.add(G.rod, "#7a4e3d", kx, 0.1, kz, { sx: 0.16, sy: 3.4, sz: 0.16 });
  box(0, 95.4, 1.5, 9.2, 0.7, 1.09);
  b.add(G.box, "#f4f1e8", 4, 0.15, 99, { sx: 2.2, sy: 0.9, sz: 5 }).add(G.box, "#e4572e", 4, 0.62, 99, { sx: 2.4, sy: 0.18, sz: 5.2 });
  b.add(G.box, "#f4f1e8", 4, 1.2, 100.2, { sx: 1.5, sy: 1.1, sz: 1.5 }).add(G.box, "#2f6690", 4, 1.82, 100.2, { sx: 1.8, sy: 0.14, sz: 1.8 });
  box(4, 99, 1.2, 2.6, -1, 0.71); box(4, 100.2, 0.9, 0.9, 0, 1.9);

  // a turnstile, alone in a field
  const ty = terrain(0, 75);
  b.add(G.box, "#8d99a6", -1, ty + 0.55, 75, { sx: 0.5, sy: 1.1, sz: 1.3 }).add(G.box, "#c9d3dc", -1, ty + 1.12, 75, { sx: 0.55, sy: 0.08, sz: 1.35 });
  b.add(G.box, "#e4572e", -1, ty + 0.85, 75.68, { sx: 0.3, sy: 0.2, sz: 0.04 });
  box(-1, 75, 0.25, 0.65, ty - 1, ty + 1.15);

  // the welcome sign
  const wy = terrain(5, 70);
  for (const k of [-1.3, 1.3]) b.add(G.rod, "#8a5a44", 5 + k, wy + 1, 70, { sx: 0.1, sy: 2.2, sz: 0.1 });
  b.add(G.box, "#fff3dc", 5, wy + 1.7, 70, { sx: 3.4, sy: 1.2, sz: 0.14 }).add(G.box, "#e4572e", 5, wy + 2.36, 70, { sx: 3.6, sy: 0.14, sz: 0.24 });
  box(5, 70, 1.7, 0.12, wy, wy + 2.4);

  // village: paths, square, well
  for (let k = 0; k < 46; k++) {
    const t = k / 45, x = Math.sin(t * 5) * 2.2 + between(-0.7, 0.7), z = mix(72, 14, t);
    b.add(G.rod, pick(["#f3dcb4", "#e9cfa2", "#f8e6c4"]), x, terrain(x, z) + 0.03, z, { sx: between(0.5, 0.85), sy: 0.1, sz: between(0.45, 0.7), ry: rnd() * 6 });
  }
  b.add(G.rod, "#f3dcb4", 0, V + 0.03, 36, { sx: 7, sy: 0.08, sz: 7 }).add(G.rod, "#e9cfa2", 0, V + 0.06, 36, { sx: 5, sy: 0.08, sz: 5 });
  b.add(G.rod, "#d98d74", 0, V + 0.4, 36, { sx: 1.5, sy: 0.9, sz: 1.5 }).add(G.rod, "#4fc3c7", 0, V + 0.82, 36, { sx: 1.25, sy: 0.1, sz: 1.25 });
  post(0, 36, 1.5, V - 1, V + 0.86);

  house(b, -14, 32, 7, 5, 3.4, "#f7b267", "#c8553d");
  awning(b, -14, 35.6, 6.4, 2.4, V + 2.6, "#fff3dc", "#e4572e");
  house(b, -12, 47, 6, 5, 3.2, "#f4978e", "#7b2d43");
  awning(b, -7.8, 47, 2.6, 4, V + 2.4, "#ffd166", "#fff3dc");
  house(b, 10, 47, 6, 5, 3.3, "#84c7c5", "#1f5f6b");
  house(b, 17.5, 42, 5, 5, 5, "#fbe3b3", "#c8553d", -1);
  house(b, -17, 22, 5, 5, 4.6, "#b8a1d9", "#5b3f86");
  house(b, -8.5, 19, 5, 4, 3, "#fbe3b3", "#1f5f6b");
  // crates of fruit at the store
  [["#e63946", -16.3], ["#ffb52e", -14], ["#8ecb6a", -11.7]].forEach(([c, x]) => {
    b.add(G.box, "#b57f55", x, V + 0.35, 36.4, { sx: 1.5, sy: 0.7, sz: 1 });
    for (let k = 0; k < 9; k++) b.add(G.ball, c, x - 0.45 + (k % 3) * 0.45, V + 0.8, 36.1 + Math.floor(k / 3) * 0.3, { sx: 0.2, sy: 0.2, sz: 0.2, vary: 0.06 });
    b.add(G.box, "#2d3142", x, V + 1.35, 35.8, { sx: 1.2, sy: 0.55, sz: 0.08 });
    box(x, 36.4, 0.75, 0.5, V - 1, V + 0.7);
  });
  // washing lines at Meera's
  for (const [x, z] of [[-18, 50], [-18, 56]]) b.add(G.rod, "#8a5a44", x, V + 1.2, z, { sx: 0.09, sy: 2.6, sz: 0.09 });
  ["#ff6b6b", "#ffd166", "#4fc3c7", "#fff3dc", "#b8a1d9"].forEach((c, k) => b.add(G.box, c, -18, V + 1.75, 50.7 + k * 1.15, { sx: 0.05, sy: 1.1, sz: 0.85, rx: 0.05 * (k % 2) }));
  b.add(G.box, "#fff3dc", -18, V + 2.35, 53, { sx: 0.03, sy: 0.03, sz: 6 });
  // the noticeboard
  for (const k of [-1.6, 1.6]) b.add(G.rod, "#8a5a44", 5.5 + k, V + 1.2, 38, { sx: 0.12, sy: 2.6, sz: 0.12 });
  b.add(G.box, "#8a5a44", 5.5, V + 1.65, 38, { sx: 3.5, sy: 1.7, sz: 0.12 }).add(G.box, "#2d3142", 5.5, V + 1.65, 38.06, { sx: 3.2, sy: 1.4, sz: 0.1 });
  for (let k = 0; k < 5; k++) b.add(G.box, "#f4f1e8", 5.3 - (k % 2) * 0.3, V + 2.15 - k * 0.24, 38.12, { sx: 2 - (k % 3) * 0.4, sy: 0.05, sz: 0.02 });
  box(5.5, 38, 1.75, 0.15, V, V + 2.5);
  // the washhouse: open to the sky, low walls
  const w = WASH;
  b.add(G.box, "#1f5f6b", w.x, V - 0.02, w.z, { sx: 14.6, sy: 0.12, sz: 10.6 });
  for (const kz of [-1, 1]) for (const kx of [-1, 1]) {
    b.add(G.box, "#fff3dc", w.x + kx * 7.5, V + 0.5, w.z + kz * 3.6, { sx: 0.5, sy: 1.1, sz: 3.6 });
    box(w.x + kx * 7.5, w.z + kz * 3.6, 0.25, 1.8, V - 1, V + 1.05);
  }
  b.add(G.box, "#fff3dc", w.x, V + 0.5, w.z - 5.5, { sx: 15.4, sy: 1.1, sz: 0.5 }); box(w.x, w.z - 5.5, 7.7, 0.25, V - 1, V + 1.05);
  for (const k of [-5, 0, 5]) {
    b.add(G.rod, "#c8553d", w.x + k, V + 0.55, w.z - 6.6, { sx: 0.85, sy: 1.3, sz: 0.85 }).add(G.rod, "#4fc3c7", w.x + k, V + 1.18, w.z - 6.6, { sx: 0.7, sy: 0.08, sz: 0.7 });
    post(w.x + k, w.z - 6.6, 0.85, V - 1, V + 1.2);
  }

  // Dev's bicycles
  const dy = terrain(38, 32);
  b.add(G.box, "#e4572e", 38, dy + 1.3, 35.4, { sx: 5.4, sy: 3, sz: 3.2 }).add(G.box, "#fff3dc", 38, dy + 2.86, 35.4, { sx: 5.8, sy: 0.2, sz: 3.6 });
  b.add(G.box, "#3d2b3d", 38, dy + 1, 33.75, { sx: 3.4, sy: 2.2, sz: 0.1 });
  box(38, 35.4, 2.7, 1.6, dy - 1, dy + 2.96);
  for (const x of [34.2, 42]) for (const k of [-0.55, 0.55]) b.add(G.ring, "#2d3142", x + k, terrain(x, 33) + 0.45, 33, { sx: 0.42, sy: 0.42, sz: 0.42 });

  // the windmill (its sails turn in game.js)
  const my = terrain(62, 18);
  b.add(G.taper, "#fff3dc", 62, my + 3.2, 18, { sx: 2.3, sy: 7, sz: 2.3 }).add(G.cone, "#c8553d", 62, my + 7.7, 18, { sx: 1.9, sy: 2.2, sz: 1.9 });
  b.add(G.box, "#7b2d43", 62, my + 1, 20.05, { sx: 1.1, sy: 2, sz: 0.3 });
  post(62, 18, 2, my - 1, my + 6.7);

  // stepping stones out to the sea stack
  [[36, 87, 1.1, 0.7], [39, 90.5, 1.1, 1.4], [42.5, 93, 1.2, 2.1], [46.5, 94.5, 2.6, 2.9]].forEach(([x, z, r, top]) => {
    b.add(G.rod, pick(ROCK), x, top - 2.5, z, { sx: r * 1.08, sy: 5, sz: r * 1.08, ry: rnd() * 3 }).add(G.rod, "#a9d67c", x, top - 0.04, z, { sx: r * 1.05, sy: 0.12, sz: r * 1.05 });
    post(x, z, r, -7, top);
  });

  // the summit: a long table under a string of flags
  const sy = 28.4;
  b.add(G.box, "#c08a5e", PEAK.x, sy + 0.85, PEAK.z, { sx: 10.6, sy: 0.14, sz: 1.5 }).add(G.box, "#fff3dc", PEAK.x, sy + 0.94, PEAK.z, { sx: 10.8, sy: 0.05, sz: 0.8 });
  for (const kx of [-4.6, 0, 4.6]) b.add(G.box, "#8a5a44", PEAK.x + kx, sy + 0.4, PEAK.z, { sx: 0.2, sy: 0.85, sz: 1.1 });
  box(PEAK.x, PEAK.z, 5.4, 0.75, sy, sy + 0.96);
  for (const kz of [-1.55, 1.55]) b.add(G.box, "#b57f55", PEAK.x, sy + 0.42, PEAK.z + kz, { sx: 10.6, sy: 0.12, sz: 0.55 });
  for (let k = 0; k < 13; k++) {
    const x = PEAK.x - 4.9 + k * 0.82;
    b.add(G.rod, pick(["#84c7c5", "#f4978e", "#ffd166"]), x, sy + 0.99, PEAK.z + (k % 2 ? 0.45 : -0.45), { sx: 0.22, sy: 0.05, sz: 0.22 });
    if (k % 3 === 1) b.add(G.ball, pick(["#ffb52e", "#e63946", "#8ecb6a"]), x, sy + 1.1, PEAK.z, { sx: 0.25, sy: 0.18, sz: 0.25 });
  }
  for (const kx of [-6.4, 6.4]) { b.add(G.rod, "#8a5a44", PEAK.x + kx, sy + 2.2, PEAK.z, { sx: 0.13, sy: 4.4, sz: 0.13 }); post(PEAK.x + kx, PEAK.z, 0.15, sy, sy + 4.4); }
  for (let k = 0; k < 15; k++) {
    const t = (k + 0.5) / 15;
    b.add(G.tuft, pick(["#ff6b6b", "#ffd166", "#4fc3c7", "#b8a1d9"]), PEAK.x + mix(-6.4, 6.4, t), sy + 3.95 - Math.sin(t * Math.PI) * 0.9, PEAK.z, { sx: 0.28, sy: 0.55, sz: 0.05, rz: Math.PI });
  }

  // the islet past the buoys
  const iy = terrain(ISLET.x + 3, ISLET.z);
  b.add(G.box, "#2f6690", ISLET.x + 3, iy + 0.8, ISLET.z - 3, { sx: 1.1, sy: 2, sz: 0.8, rz: 0.16 }).add(G.box, "#bfe9ff", ISLET.x + 2.93, iy + 1.3, ISLET.z - 2.58, { sx: 0.7, sy: 0.45, sz: 0.06, rz: 0.16 });
  b.add(G.box, "#1b3a52", ISLET.x + 3.04, iy + 0.75, ISLET.z - 2.58, { sx: 0.7, sy: 0.2, sz: 0.06, rz: 0.16 });
  post(ISLET.x + 3, ISLET.z - 3, 0.6, iy - 1, iy + 1.7);

  // plants, kept off paths, people and buildings
  const keep = [[0, 34, 25], [HOTEL.x, HOTEL.z, 11], [HEDGE.x, HEDGE.z, 13], [38, 33, 8], [62, 20, 8], [0, 80, 9], [5, 70, 5], [-36, 34, 5], [-16, 65, 5], [-68, 26, 5], [-35, -2, 4], [52, -9, 4]];
  const free = (x, z, pad = 0) => keep.every(([kx, kz, r]) => Math.hypot(x - kx, z - kz) > r + pad) && Math.abs(Math.hypot(x - PEAK.x, z - PEAK.z) - 44) > 3.5;
  const scatter = (n, test, make) => {
    for (let k = 0, tries = 0; k < n && tries < n * 40; tries++) {
      const x = between(-100, 100), z = between(-100, 100);
      if (Math.hypot(x - PEAK.x, z - PEAK.z) < 48 || !free(x, z) || !test(terrain(x, z), x, z)) continue;
      make(x, z); keep.push([x, z, 1.6]); k++;
    }
  };
  for (let k = 0; k < 17; k++) {
    const a = k * 2.4, r = 5 + Math.sqrt(k) * 3.6, x = -60 + Math.cos(a) * r, z = 18 + Math.sin(a) * r;
    if (free(x, z)) { tree(b, x, z, between(0.95, 1.25), "#3cb371", true); keep.push([x, z, 2]); }
  }
  scatter(26, (h) => h > 1 && h < 1.75, (x, z) => palm(b, x, z, between(0.8, 1.15)));
  scatter(75, (h) => h > 3.2, (x, z) => (z < -5 ? (rnd() < 0.65 ? pine(b, x, z, between(0.9, 1.5)) : tree(b, x, z, between(0.8, 1.2))) : tree(b, x, z, between(0.8, 1.3))));
  scatter(34, (h) => h > 0.4, (x, z) => rock(b, x, z, between(0.5, 1.5)));
  // on the mountain ledges
  TIERS.slice(0, 5).forEach(([R], n) => {
    const inner = TIERS[n + 1][0], count = [16, 12, 9, 6, 3][n];
    for (let k = 0; k < count; k++) {
      const [x, z] = onPeak((k / count) * Math.PI * 2 + between(0, 0.3) + n, mix(inner, R, 0.4) + between(-0.6, 0.6));
      const near = [[20.5, -18.4], [-32.7, -24.6], [16.6, -8.2], [12, -6.8], [14.7, -53.1], [9.8, -55.3], [6, 12]].some(([a, c]) => Math.hypot(a - x, c - z) < 4);
      if (!near) (rnd() < 0.3 ? rock(b, x, z, between(0.6, 1)) : pine(b, x, z, between(0.6, 1)));
    }
  });
  palm(b, ISLET.x - 2, ISLET.z + 2, 1.2); palm(b, ISLET.x - 5, ISLET.z - 1, 0.9);
  for (let k = 0; k < 1500; k++) {
    const x = between(-95, 95), z = between(-95, 95), y = terrain(x, z);
    if (y < 3 || Math.hypot(x, z - 36) < 8 || (Math.abs(x - WASH.x) < 8 && Math.abs(z - WASH.z) < 7)) continue;
    if (k % 4) b.add(G.tuft, "#6fb85e", x, y + 0.18, z, { sx: 0.12, sy: 0.45, sz: 0.12, ry: rnd() * 6, rz: between(-0.25, 0.25), vary: 0.1 });
    else b.add(G.ball, pick(["#ff6b6b", "#ffd166", "#ffffff", "#ff9ecb", "#b8a1d9"]), x, y + 0.28, z, { sx: 0.13, sy: 0.1, sz: 0.13 });
  }
  // buoys: a line somebody drew
  const buoy = new Batch(Infinity);
  buoy.add(G.ball, "#ff7a2f", 0, 0, 0, { sx: 0.7, sy: 0.6, sz: 0.7 }).add(G.rod, "#fff3dc", 0, 0.05, 0, { sx: 0.72, sy: 0.16, sz: 0.72 });
  const n = 96, buoys = new THREE.InstancedMesh(buoy.one().geometry, paint, n);
  scene.add(b.build(), buoys);
  buoys.frustumCulled = false;
  return { buoys, buoyCount: n };
}

/** A small picture of how deep the sea is, for the water's colour and foam. */
export function depthTexture() {
  const data = new Uint8Array(W * D);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) data[j * W + i] = clamp((terrain(X0 + i, Z0 + j) + 7) / 8, 0, 1) * 255;
  const t = new THREE.DataTexture(data, W, D, THREE.RedFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return { texture: t, origin: new THREE.Vector2(X0, Z0), size: new THREE.Vector2(W, D) };
}
