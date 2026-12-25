// Empty Pockets: the game itself.
import * as THREE from "./lib/three.module.min.js";
import { PEAK, ISLET, WASH, HEDGE, HOTEL, BUOYS, G, Batch, paint, terrain, floorAt, pushOut, solids, box, onPeak, buildIsland, depthTexture, rnd, clearance } from "./world.js";
import { makePerson, animate, GUESTS, ORDER, OTHERS, KIDS, THINGS, MAYA } from "./people.js";
import * as audio from "./audio.js";

const { clamp, lerp, damp } = THREE.MathUtils;
const sfx = audio.sfx;
const $ = (q) => document.querySelector(q);
const V3 = THREE.Vector3;
const COINS = 20, GRAVITY = 22, SAVE = "empty-pockets-1";
const touch = matchMedia("(pointer: coarse)").matches;
document.body.classList.toggle("touch-on", touch);

// ---------------------------------------------------------------- what is remembered

const fresh = () => ({ coins: COINS, thrown: 0, best: 0, lanterns: [], bells: [], quest: {}, kids: [], coat: false, bike: false, mango: false, drone: false, ended: false, at: null });
let S = fresh(), saved = false;
try {
  const old = JSON.parse(localStorage.getItem(SAVE));
  if (old) { S = { ...S, ...old }; saved = true; }
} catch { /* a broken save starts a new game */ }
function save() {
  if (mode !== "play") return;
  if (!flight && !(me.y < 0)) S.at = [me.x, me.y, me.z];
  try { localStorage.setItem(SAVE, JSON.stringify(S)); } catch { /* private window */ }
}
const came = () => ORDER.filter((k) => S.quest[k] === 2).length;

// ---------------------------------------------------------------- stage

const renderer = new THREE.WebGLRenderer({ canvas: $("#view"), antialias: true, powerPreference: "high-performance" });
let ratio = Math.min(devicePixelRatio, touch ? 1.75 : 2);
renderer.setPixelRatio(ratio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog("#ffffff", 70, 270);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
const hemi = new THREE.HemisphereLight("#ffffff", "#ffffff", 1.5), sun = new THREE.DirectionalLight("#ffffff", 2.4);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(touch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 190 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06;
scene.add(hemi, sun, sun.target);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 0.8 ? 68 : 55;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

const { buoys, buoyCount } = buildIsland(scene);

// ---------------------------------------------------------------- sky and sea

// The day moves on as people say yes to dinner.
const DAY = [
  { t: 0, top: "#3b9fd1", low: "#d3f0ea", sun: "#fff0d2", power: 2.7, sky: "#d8f1ff", ground: "#d69c78", fill: 1.55, deep: "#1d86a6", shore: "#79dcc8", stars: 0 },
  { t: 0.5, top: "#4a8fd0", low: "#ffd9a0", sun: "#ffd793", power: 2.7, sky: "#ffeccf", ground: "#d68b6e", fill: 1.35, deep: "#2678a4", shore: "#86d8bf", stars: 0 },
  { t: 0.82, top: "#5a4aa0", low: "#ff9d7d", sun: "#ff9f6b", power: 2.3, sky: "#e6b7d8", ground: "#a75d68", fill: 1.25, deep: "#3b4b95", shore: "#d99aa6", stars: 0.25 },
  { t: 1, top: "#131a4d", low: "#5c4391", sun: "#a7b6ff", power: 1.05, sky: "#7f86d8", ground: "#5a4270", fill: 1.35, deep: "#1b2562", shore: "#5e6db8", stars: 1 },
].map((d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === "string" ? new THREE.Color(v) : v])));
let day = 0, dayGoal = 0;
const now = Object.fromEntries(Object.entries(DAY[0]).map(([k, v]) => [k, v.isColor ? v.clone() : v]));

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: now.top }, low: { value: now.low }, sunCol: { value: now.sun }, sunDir: { value: new V3() }, stars: { value: 0 }, time: { value: 0 } },
  vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
  fragmentShader: `uniform vec3 top, low, sunCol, sunDir; uniform float stars, time; varying vec3 d;
    float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
    void main(){
      vec3 n = normalize(d); float h = max(n.y, 0.);
      vec3 c = mix(low, top, pow(smoothstep(0., .62, h), .75));
      float s = dot(n, sunDir);
      c += sunCol * (pow(max(s, 0.), 12.) * .22 + smoothstep(.9975, .9982, s) * .9);
      vec3 g = floor(n * 95.); float r = hash(g);
      float star = step(.988, r) * smoothstep(.45, .1, length(fract(n * 95.) - .5));
      c += star * stars * (.6 + .4 * sin(time * 2. + r * 900.)) * smoothstep(.05, .3, n.y);
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), skyMat);
sky.frustumCulled = false;
scene.add(sky);

const depth = depthTexture();
const seaMat = new THREE.ShaderMaterial({
  uniforms: { depth: { value: depth.texture }, origin: { value: depth.origin }, size: { value: depth.size }, time: { value: 0 }, deep: { value: now.deep }, shore: { value: now.shore }, low: { value: now.low }, sunCol: { value: now.sun }, sunDir: { value: skyMat.uniforms.sunDir.value }, eye: { value: camera.position } },
  vertexShader: "varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
  fragmentShader: `uniform sampler2D depth; uniform vec2 origin, size; uniform float time; uniform vec3 deep, shore, low, sunCol, sunDir, eye; varying vec3 w;
    float wave(vec2 p){ return sin(p.x * .55 + time * .9 + sin(p.y * .4)) + sin(p.y * .63 - time * .7 + sin(p.x * .5 + 1.)) + .6 * sin((p.x + p.y) * 1.1 + time * 1.4); }
    void main(){
      vec2 uv = (w.xz - origin + .5) / size;
      float inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
      float h = mix(-7., texture2D(depth, uv).r * 8. - 7., inside);
      float v = wave(w.xz), far = distance(eye, w);
      vec3 c = mix(shore, deep, smoothstep(.2, 5., -h + v * .1));
      c = mix(c, c * 1.12, step(1.35, v) * (1. - smoothstep(40., 150., far)));
      float edge = -h + v * .07;
      float foam = max(step(edge, .16), step(abs(edge - .62 - .22 * sin(time * .8)), .05));
      c = mix(c, vec3(1., .98, .93) * (low * .35 + .65), foam * .85);
      vec3 view = normalize(eye - w), n = normalize(vec3(cos(w.x * .9 + time) * .07, 1., cos(w.z * .8 - time) * .07));
      c += sunCol * step(.986, dot(reflect(-view, n), sunDir)) * .35;
      c = mix(c, low, smoothstep(80., 300., far));
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`,
});
const sea = new THREE.Mesh(new THREE.PlaneGeometry(1300, 1300).rotateX(-Math.PI / 2), seaMat);
sea.frustumCulled = false;
scene.add(sea);

const clouds = new THREE.Group();
for (let k = 0; k < 16; k++) {
  const b = new Batch(Infinity);
  for (let q = 0; q < 5; q++) b.add(G.ball, "#ffffff", (q - 2) * 5, Math.sin(q * 1.3) * 1.5, rnd() * 4, { sx: 4 + rnd() * 3, sy: 2 + rnd() * 1.6, sz: 4 + rnd() * 2 });
  const m = new THREE.Mesh(b.one().geometry, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.9 }));
  const a = rnd() * 6.28, r = 120 + rnd() * 170;
  m.position.set(Math.cos(a) * r, 42 + rnd() * 38, Math.sin(a) * r);
  clouds.add(m);
}
scene.add(clouds);

const sunDir = skyMat.uniforms.sunDir.value;
function light(dt) {
  day = dt ? damp(day, dayGoal, 0.6, dt) : dayGoal;
  let i = 0;
  while (i < DAY.length - 2 && day > DAY[i + 1].t) i++;
  const a = DAY[i], b = DAY[i + 1], t = clamp((day - a.t) / (b.t - a.t), 0, 1);
  for (const k in now) if (now[k].isColor) now[k].lerpColors(a[k], b[k], t); else now[k] = lerp(a[k], b[k], t);
  sun.color.copy(now.sun); sun.intensity = now.power;
  hemi.color.copy(now.sky); hemi.groundColor.copy(now.ground); hemi.intensity = now.fill;
  scene.fog.color.copy(now.low);
  skyMat.uniforms.stars.value = now.stars;
  // the sun sinks in the west; past dusk the moon takes over
  const high = day < 0.9 ? lerp(0.95, 0.3, day / 0.9) : 0.75, az = day < 0.9 ? lerp(0.5, 2.7, day / 0.9) : 1;
  sunDir.set(Math.cos(az) * Math.cos(high), Math.sin(high), Math.sin(az) * Math.cos(high));
  audio.mood.night = day;
}

// ---------------------------------------------------------------- sparks, rings and dust

const PUFFS = 260;
const puffs = new THREE.InstancedMesh(G.rock, new THREE.MeshBasicMaterial(), PUFFS);
puffs.frustumCulled = false;
scene.add(puffs);
const puff = Array.from({ length: PUFFS }, () => ({ life: 0, max: 1, p: new V3(), v: new V3(), s: 0, g: 0 }));
let nextPuff = 0;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), T = new V3(), U = new V3(), E = new THREE.Euler(), tint = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
for (let i = 0; i < PUFFS; i++) { puffs.setMatrixAt(i, ZERO); puffs.setColorAt(i, tint); }
function burst(x, y, z, n, colors, { speed = 4, up = 3, size = 0.14, life = 0.7, g = 9 } = {}) {
  for (let k = 0; k < n; k++) {
    const i = nextPuff = (nextPuff + 1) % PUFFS, q = puff[i], a = Math.random() * 6.28, r = Math.random() * speed;
    q.p.set(x, y, z); q.v.set(Math.cos(a) * r, up * (0.4 + Math.random()), Math.sin(a) * r);
    q.life = q.max = life * (0.6 + Math.random() * 0.8); q.s = size * (0.6 + Math.random()); q.g = g;
    puffs.setColorAt(i, tint.set(colors[k % colors.length]));
  }
  puffs.instanceColor.needsUpdate = true;
}
const CONFETTI = ["#ff6b6b", "#ffd166", "#4fc3c7", "#b8a1d9", "#ffffff"], DUST = ["#f7e2b0", "#fff3dc"], SPRAY = ["#ffffff", "#c9f3ee"];

const rings = Array.from({ length: 14 }, () => {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false }));
  m.visible = false; m.userData.t = 9; scene.add(m);
  return m;
});
let nextRing = 0;
function ripple(x, z, size = 2.4, y = 0.06) {
  const m = rings[nextRing = (nextRing + 1) % rings.length];
  m.position.set(x, y, z); m.userData.t = 0; m.userData.size = size; m.visible = true;
}
function effects(dt) {
  for (let i = 0; i < PUFFS; i++) {
    const q = puff[i];
    if (q.life <= 0) continue;
    q.life -= dt;
    if (q.life <= 0) { puffs.setMatrixAt(i, ZERO); continue; }
    q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt);
    const s = q.s * Math.min(1, (q.life / q.max) * 2);
    puffs.setMatrixAt(i, M.makeScale(s, s, s).setPosition(q.p));
  }
  puffs.instanceMatrix.needsUpdate = true;
  for (const m of rings) if (m.visible) {
    const t = m.userData.t += dt * 1.3;
    if (t > 1) m.visible = false;
    m.scale.setScalar(0.3 + t * m.userData.size); m.material.opacity = 1 - t;
  }
}

// ---------------------------------------------------------------- words on screen

let toastTimer;
function toast(text, ms = 2200) {
  const t = $("#toast");
  t.textContent = text; t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), ms);
}
function hud(bump) {
  $("#guests b").textContent = came();
  $("#lanterns b").textContent = S.lanterns.length;
  $("#coins b").textContent = S.coins;
  $("#b-throw").textContent = S.coins ? "Throw" : "Pebble";
  $("#b-bike").hidden = !S.bike;
  $("#mute").classList.toggle("off", audio.isMuted());
  if (bump) { const c = $("#coins"); c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump"); }
}

let talk = null;
/** Shows lines one by one. ">" lines are the player's. choices: [[label, function]] on the last line. */
function say(who, lines, then, choices) {
  talk = { who, lines, i: -1, then, choices, shown: 0 };
  document.body.classList.add("talking");
  $("#talk").hidden = false;
  release();
  nextLine();
}
function nextLine() {
  const t = talk;
  if (!t) return;
  if (t.i >= 0 && t.shown < t.text.length) { t.shown = t.text.length; $("#talk .line").textContent = t.text; lineDone(); return; }
  if (t.i >= t.lines.length - 1) {
    if (t.choices) return;
    talk = null; $("#talk").hidden = true; document.body.classList.remove("talking"); talkEnd = clock;
    t.then?.();
    return;
  }
  const raw = t.lines[++t.i], mine = raw.startsWith("> ");
  t.text = mine ? raw.slice(2) : raw; t.shown = 0; t.mine = mine; t.next = 0;
  $("#talk").classList.toggle("me", mine);
  $("#talk .who").textContent = mine ? "You" : t.who.name;
  $("#talk .line").textContent = "";
  $("#talk .choices").replaceChildren();
}
function lineDone() {
  if (!talk.choices || talk.i < talk.lines.length - 1) return;
  $("#talk .choices").replaceChildren(...talk.choices.map(([label, run]) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = (e) => { e.stopPropagation(); talk = null; $("#talk").hidden = true; document.body.classList.remove("talking"); talkEnd = clock; run?.(); };
    return b;
  }));
  $("#talk .choices button").focus({ preventScroll: true });
}
let talkEnd = -9;
function typing(dt) {
  if (!talk || talk.shown >= talk.text.length) return;
  talk.next += dt * 48;
  const n = Math.min(talk.text.length, Math.floor(talk.next));
  if (n > talk.shown) {
    if (Math.floor(n / 3) !== Math.floor(talk.shown / 3)) sfx.talk(talk.mine ? 260 : talk.who.pitch || 400);
    talk.shown = n;
    $("#talk .line").textContent = talk.text.slice(0, n);
    if (n === talk.text.length) lineDone();
  }
}
$("#talk").addEventListener("click", nextLine);

// ---------------------------------------------------------------- the player

const me = { x: 0, y: 1.1, z: 101, vx: 0, vy: 0, vz: 0, face: Math.PI, ground: true, swim: false, glide: false, biking: false, air: 0, glideTime: 0, top: 0, squash: 0, coyote: 0 };
const hero = makePerson({ skin: "#c98a63", shirt: "#f7f7fb", pants: "#4b5a78", hair: "#3b2618", style: "short", tie: "#e4572e" });
scene.add(hero.root);
// pockets bulge with what is in them
const pockets = [-1, 1].map((k) => { const m = new THREE.Mesh(G.ball, new THREE.MeshLambertMaterial({ color: "#5d6e90" })); m.position.set(k * 0.3, 0.5, 0.02); m.castShadow = true; hero.body.add(m); return m; });
const bulge = () => pockets.forEach((m) => { const s = 0.02 + (S.coins / COINS) * 0.27; m.scale.set(s, s * 1.15, s); });
const coat = (() => {
  const b = new Batch(Infinity);
  b.add(G.taper, "#ffb52e", 0, 0.72, -0.02, { sx: 0.45, sy: 0.75, sz: 0.36 }).add(G.taper, "#ff7a2f", 0, 0.4, -0.02, { sx: 0.48, sy: 0.12, sz: 0.39 });
  return b.one();
})();
hero.body.add(coat);
const sail = (() => {
  const s = new THREE.Shape([[-1.5, -0.9], [-1.25, 0.25], [0, 0.75], [1.25, 0.25], [1.5, -0.9], [0.75, -0.62], [0, -0.85], [-0.75, -0.62]].map(([x, y]) => new THREE.Vector2(x, y)));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: "#ff7a2f", emissive: "#8a2f08", side: THREE.DoubleSide }));
  const n = new THREE.Mesh(new THREE.CircleGeometry(0.33, 20).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: "#fff3dc", side: THREE.DoubleSide }));
  n.position.y = 0.02; m.add(n); m.position.set(0, 1.12, -0.25); m.castShadow = true;
  return m;
})();
hero.body.add(sail);
const bike = (() => {
  const g = new THREE.Group(), b = new Batch(Infinity), wheels = [];
  b.add(G.rod, "#e4572e", 0, 0.72, 0.1, { sx: 0.05, sy: 0.95, sz: 0.05, rx: Math.PI / 2 }).add(G.rod, "#e4572e", 0, 0.52, 0.05, { sx: 0.05, sy: 0.75, sz: 0.05, rx: 0.9 })
    .add(G.rod, "#e4572e", 0, 0.75, 0.62, { sx: 0.05, sy: 0.8, sz: 0.05, rx: -0.25 }).add(G.box, "#2d3142", 0, 0.9, -0.3, { sx: 0.24, sy: 0.1, sz: 0.4 })
    .add(G.rod, "#2d3142", 0, 1.12, 0.52, { sx: 0.04, sy: 0.7, sz: 0.04, rz: Math.PI / 2 }).add(G.box, "#c08a5e", 0, 0.95, 0.85, { sx: 0.45, sy: 0.3, sz: 0.35 });
  g.add(b.one());
  for (const z of [-0.6, 0.72]) {
    const w = new Batch(Infinity);
    w.add(G.ring, "#2d3142", 0, 0, 0, { sx: 0.4, sy: 0.4, sz: 0.4, ry: Math.PI / 2 });
    for (let k = 0; k < 3; k++) w.add(G.box, "#dfe3ea", 0, 0, 0, { sx: 0.03, sy: 0.78, sz: 0.03, rx: (k * Math.PI) / 3 });
    const m = w.one(); m.position.set(0, 0.44, z); g.add(m); wheels.push(m);
  }
  g.userData.wheels = wheels;
  return g;
})();
hero.root.add(bike);

const light01 = () => 1 - S.coins / COINS;
const jumpHeight = () => 1.5 + 4.7 * light01();
const camera0 = { yaw: 0, pitch: 0.42, dist: 9.5, still: 9 };

const keys = {}, stick = { x: 0, y: 0 };
let jumpHeld = false, jumpAsk = 0, charge = -1, mode = "title", clock = 0, flight = null, delivery = 0;
const release = () => { charge = -1; stick.x = stick.y = 0; jumpHeld = false; for (const k in keys) keys[k] = false; };

function moveTo(nx, nz) {
  const up = me.ground ? 0.6 : 0.45, g = floorAt(nx, nz, me.y);
  if (g.h > me.y + up) return false;
  me.x = nx; me.z = nz;
  return true;
}

function movePlayer(dt) {
  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x;
  let iz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + stick.y;
  if (talk) ix = iz = 0;
  const len = Math.hypot(ix, iz), push = Math.min(1, len);
  if (len > 1) { ix /= len; iz /= len; }
  const c = Math.cos(camera0.yaw), s = Math.sin(camera0.yaw);
  let wx = ix * c + iz * s, wz = -ix * s + iz * c;

  const soapy = me.ground && Math.abs(me.x - WASH.x) < 7 && Math.abs(me.z - WASH.z) < 5 && me.y < 5;
  const speed = me.swim ? 4.6 : me.biking ? 14 : me.glide ? 10 : 6.4 + light01() * 1.8;
  const grip = me.swim ? 4 : me.biking ? (me.ground ? 2.6 : 0.8) : soapy ? 1.1 : me.ground ? 13 : me.glide ? 2.2 : 4;
  me.vx = damp(me.vx, wx * speed * (soapy ? 1.35 : 1), grip, dt);
  me.vz = damp(me.vz, wz * speed * (soapy ? 1.35 : 1), grip, dt);
  if (push > 0.1) {
    const want = Math.atan2(wx, wz), diff = Math.atan2(Math.sin(want - me.face), Math.cos(want - me.face));
    me.face += diff * (1 - Math.exp(-(me.biking ? 6 : 14) * dt));
    // the camera drifts round to follow, unless you have just moved it
    if (camera0.still > 1.2) camera0.yaw -= ix * dt * (me.biking ? 1.3 : 0.65);
  }

  // sideways: whole step, or slide along whatever is in the way
  const ox = me.x, oz = me.z, dx = me.vx * dt, dz = me.vz * dt, reach = 0.3, v = Math.hypot(me.vx, me.vz) || 1;
  const px = (me.vx / v) * reach, pz = (me.vz / v) * reach;
  const clear = (x, z) => floorAt(x, z, me.y).h <= me.y + (me.ground ? 0.6 : 0.45) && terrain(x, z) <= me.y + (me.ground ? 0.6 : 0.45);
  if (clear(me.x + dx + px, me.z + dz + pz) && moveTo(me.x + dx, me.z + dz)) { /* free */ }
  else if (clear(me.x + dx + Math.sign(dx) * reach, me.z) && moveTo(me.x + dx, me.z)) me.vz *= 0.85;
  else if (clear(me.x, me.z + dz + Math.sign(dz) * reach) && moveTo(me.x, me.z + dz)) me.vx *= 0.85;
  else { me.vx *= 0.5; me.vz *= 0.5; }
  pushOut(me, 0.32, me.biking ? 1.9 : 1.6);
  if (terrain(me.x, me.z) > me.y + 0.7) { me.x = ox; me.z = oz; }

  // up and down
  jumpAsk -= dt; me.coyote -= dt;
  const floor = floorAt(me.x, me.z, me.y), wet = floor.h < -0.75;
  if (wet && me.y < -0.6) {
    if (!me.swim) { sfx.splash(); burst(me.x, 0.1, me.z, 14, SPRAY, { up: 5, speed: 3 }); ripple(me.x, me.z, 4); if (me.biking) { me.biking = false; toast("Bicycles don't float. It'll wait for you."); } }
    me.swim = true; me.ground = me.glide = false; me.air = 0;
    me.vy = damp(me.vy, (-0.78 + Math.sin(clock * 2.2) * 0.05 - me.y) * 6, 8, dt);
    me.coyote = 0.1;
    if (push > 0.3 && Math.random() < dt * 4) ripple(me.x, me.z, 1.6);
  } else {
    me.swim = false;
    let g = GRAVITY;
    for (const d of drafts) if (d.on && Math.hypot(me.x - d.x, me.z - d.z) < 2.5 && me.y < d.top && !me.biking) {
      if (me.ground) { me.ground = false; me.y += 0.1; me.top = me.y; }
      me.vy = damp(me.vy, 11, 5, dt); g = 0; me.coyote = 0;
    }
    if (!me.ground) me.vy -= g * dt;
    me.glide = S.coat && jumpHeld && !me.ground && !me.biking && me.vy < 1 && me.air > 0.12;
    if (me.glide) me.vy = Math.max(me.vy, damp(me.vy, -(1.2 + (S.coins / COINS) * 2.6), 7, dt));
    me.vy = Math.max(me.vy, -34);
  }
  me.y += me.vy * dt;

  const under = me.vy <= 0.01 ? floorAt(me.x, me.z, Math.max(me.y, me.y - me.vy * dt)) : null;
  if (!me.swim) {
    if (under && me.ground && under.h > me.y - 0.55 && under.h > -0.75) { me.y = under.h; me.vy = 0; }
    else if (under && me.y <= under.h && under.h > -0.75) {
      const drop = me.top - under.h, fall = -me.vy;
      me.y = under.h;
      if (under.on?.bounce && fall > 2.5) { me.vy = clamp(fall * 0.95, 13, 19); me.ground = false; me.top = me.y; me.squash = 0.5; sfx.boing(); burst(me.x, me.y, me.z, 8, CONFETTI); }
      else {
        if (!me.ground && fall > 4) { sfx.land(); me.squash = Math.min(0.45, fall * 0.022); burst(me.x, me.y + 0.1, me.z, Math.min(14, fall), DUST, { up: 1.5, speed: 3 }); if (S.coins > 4) sfx.jingle(); }
        if (!me.ground) landed(drop);
        me.vy = 0; me.ground = true;
      }
    } else if (me.ground) { me.ground = false; me.coyote = 0.13; me.top = me.y; }
  }
  if (me.ground) { me.air = 0; me.glideTime = 0; me.coyote = 0.13; } else if (!me.swim) { me.air += dt; me.top = Math.max(me.top, me.y); if (me.glide) glided(me.glideTime += dt); }

  if (jumpAsk > 0 && me.coyote > 0 && !talk) {
    const h = me.swim ? 1.5 : me.biking ? jumpHeight() * 0.7 : jumpHeight();
    me.vy = Math.sqrt(2 * GRAVITY * h);
    if (me.swim) me.y = -0.55;
    me.ground = me.swim = false; me.coyote = 0; jumpAsk = 0; me.air = 0; me.top = me.y;
    sfx.jump(light01());
    burst(me.x, me.y + 0.1, me.z, 6, me.y < 0 ? SPRAY : DUST, { up: 1, speed: 2.5 });
  }
  // the world is round: sail off one side, come back on the other
  if (Math.hypot(me.x, me.z) > 238) {
    me.x *= -0.985; me.z *= -0.985;
    toast("You swam right round the world. It's smaller than they said.", 4000);
  }
  if (!S.buoys && Math.hypot(me.x, me.z) > BUOYS + 3) { S.buoys = true; toast("That was the edge of the map. It was just some buoys.", 3600); }
}

let stepped = 0;
function poseHero(dt) {
  const v = Math.hypot(me.vx, me.vz), r = hero.root;
  r.position.set(me.x, me.y, me.z);
  r.rotation.y = me.face;
  me.squash = damp(me.squash, 0, 9, dt);
  hero.body.scale.set(1 + me.squash * 0.5, 1 - me.squash, 1 + me.squash * 0.5);
  bike.visible = me.biking; coat.visible = S.coat; sail.visible = me.glide;
  if (me.biking) {
    animate(hero, clock, 0);
    hero.body.position.set(0, 0.48, -0.3); hero.body.rotation.x = 0.22;
    const p = clock * v * 0.9;
    hero.legs[0].rotation.x = -0.8 + Math.sin(p) * 0.45; hero.legs[1].rotation.x = -0.8 - Math.sin(p) * 0.45;
    hero.arms[0].rotation.x = hero.arms[1].rotation.x = -1.25;
    bike.userData.wheels.forEach((w) => (w.rotation.x += (v * dt) / 0.44));
    r.rotation.x = me.ground ? 0 : clamp(-me.vy * 0.02, -0.4, 0.4);
  } else {
    r.rotation.x = 0; hero.body.position.x = hero.body.position.z = 0;
    animate(hero, clock, me.ground ? clamp(v / 6, 0, 1) : 0, me.ground || me.swim ? 0 : me.glide ? 0.95 : clamp(0.45 - me.vy * 0.03, 0.15, 0.9));
    hero.body.rotation.x = me.swim ? 0.9 : me.glide ? 0.75 : me.ground ? v * 0.018 : 0;
    if (me.swim) { hero.arms[0].rotation.x = Math.sin(clock * 6) * 1.4 - 1.5; hero.arms[1].rotation.x = -Math.sin(clock * 6) * 1.4 - 1.5; hero.body.position.y = -0.25; }
    if (charge >= 0) hero.arms[1].rotation.x = 1 + charge;
    if (me.ground && v > 2 && (stepped += dt * v) > 2.3) { stepped = 0; sfx.step(); if (S.coins > 9) sfx.jingle(); burst(me.x, me.y + 0.06, me.z, 2, DUST, { up: 0.8, speed: 1, size: 0.09, life: 0.4 }); }
  }
  audio.rush(me.ground || me.swim ? (me.biking ? v / 40 : 0) : clamp((v + Math.abs(me.vy)) / 26, 0, 1) * (me.glide ? 1 : 0.6));
}

const camAt = new V3(), camLook = new V3();
function moveCamera(dt, snap) {
  camera0.still += dt;
  const v = Math.hypot(me.vx, me.vz);
  const dist = camera0.dist + (me.biking ? 2 : me.glide ? 3 : 0) + (camera.aspect < 0.8 ? 1.5 : 0);
  const pitch = clamp(camera0.pitch + (me.glide ? 0.08 : 0), -0.25, 1.25);
  const tx = me.x + me.vx * 0.12, ty = me.y + 1.5, tz = me.z + me.vz * 0.12;
  T.set(tx + Math.sin(camera0.yaw) * Math.cos(pitch) * dist, ty + Math.sin(pitch) * dist, tz + Math.cos(camera0.yaw) * Math.cos(pitch) * dist);
  // come closer rather than go through a hill
  for (let k = 1; k <= 8; k++) {
    const f = k / 8, x = lerp(tx, T.x, f), y = lerp(ty, T.y, f), z = lerp(tz, T.z, f), h = Math.max(terrain(x, z), 0) + 0.5;
    if (y < h) { if (h - y > 2.5 && k > 1) { const q = (k - 1) / 8; T.set(lerp(tx, T.x, q), lerp(ty, T.y, q) + 1.2, lerp(tz, T.z, q)); break; } T.y += (h - y) / f; }
  }
  const e = snap ? 1 : 1 - Math.exp(-(7 + v * 0.3) * dt);
  camAt.lerp(T, e); camLook.lerp(U.set(tx, ty, tz), snap ? 1 : 1 - Math.exp(-14 * dt));
  camera.position.copy(camAt); camera.lookAt(camLook);
}

// ---------------------------------------------------------------- coins and pebbles

const shots = [];
const coinMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14), new THREE.MeshLambertMaterial({ color: "#ffd166", emissive: "#7a4a00" }));
const pebbleMesh = new THREE.Mesh(G.rock, new THREE.MeshLambertMaterial({ color: "#8d99a6" }));
pebbleMesh.scale.setScalar(0.15);
const gauge = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: "#ffd166", side: THREE.DoubleSide, depthTest: false, transparent: true }));
gauge.renderOrder = 5; gauge.visible = false; scene.add(gauge);
let gaugeTime = 0;

function throwIt() {
  const c = charge, coin = S.coins > 0;
  charge = -1;
  if (c < 0 || talk || flight) return;
  const mesh = (coin ? coinMesh : pebbleMesh).clone(), speed = 9 + 17 * c;
  const shot = { mesh, p: new V3(me.x + Math.sin(me.face) * 0.5, me.y + 1.1, me.z + Math.cos(me.face) * 0.5), v: new V3(Math.sin(me.face) * speed, 2.2, Math.cos(me.face) * speed), skips: 0, coin, life: 5, sweet: c > 0.78 && c < 0.97, near: 0 };
  // a little help: if you face a bell, the throw finds it
  let best = 30;
  for (const b of bells) {
    if (b.on) continue;
    U.copy(b.at).sub(shot.p);
    const d = Math.hypot(U.x, U.z), off = Math.abs(Math.atan2(Math.sin(Math.atan2(U.x, U.z) - me.face), Math.cos(Math.atan2(U.x, U.z) - me.face)));
    if (d < best && off < 0.5 && d < 9 + 20 * Math.max(c, 0.35)) { best = d; const t = Math.max(0.25, d / 21); shot.v.set(U.x / t, U.y / t + 9 * t, U.z / t); }
  }
  shots.push(shot); scene.add(mesh);
  if (coin) {
    S.coins--; S.thrown++; sfx.coin(); hud(true); bulge();
    if (S.thrown === 1) toast("Lighter already. You jump a bit higher now.", 3200);
    else if (S.coins === 10) toast("Half empty. Your knees feel wonderful.");
    else if (S.coins === 0) toast("Empty pockets! Nothing is holding you down.", 3600);
  } else sfx.pebble();
  save();
}

function moveShots(dt) {
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.v.y -= 18 * dt; s.p.addScaledVector(s.v, dt); s.life -= dt;
    s.mesh.position.copy(s.p); s.mesh.rotation.x += dt * 14; s.mesh.rotation.z += dt * 5;
    let gone = s.life < 0;
    for (const b of bells) if (!b.on && b.at.distanceTo(s.p) < 1.3) { ringBell(b); gone = true; }
    if (hitHotel(s.p, 1.1, s.v)) gone = true;
    const h = floorAt(s.p.x, s.p.z, s.p.y).h;
    if (h < 0 && s.p.y < 0) {
      const flat = Math.hypot(s.v.x, s.v.z);
      ripple(s.p.x, s.p.z, 2.6); burst(s.p.x, 0.1, s.p.z, 6, SPRAY, { up: 3, speed: 1.5 });
      if (flat > 6) {
        s.skips++; sfx.skip(s.skips); s.p.y = 0.02; s.life = 5;
        const keep = s.sweet ? 0.895 : 0.8;
        s.v.x *= keep; s.v.z *= keep; s.v.y = 3.1 * Math.pow(0.95, s.skips);
        if (s.skips > 1) toast(s.skips + (s.skips > 7 ? " skips!!" : " skips"), 1300);
      } else { gone = true; sfx.splash(); skipped(s.skips); }
    } else if (s.p.y < h || terrain(s.p.x, s.p.z) > s.p.y) { gone = true; burst(s.p.x, s.p.y + 0.2, s.p.z, 5, s.coin ? ["#ffd166"] : ["#8d99a6"]); if (s.skips) skipped(s.skips); }
    if (gone) { scene.remove(s.mesh); shots.splice(i, 1); }
  }
  if (charge >= 0) {
    gaugeTime += dt;
    charge = 0.5 - Math.cos(gaugeTime * 2.4) * 0.5;
    const good = charge > 0.78 && charge < 0.97;
    gauge.geometry.dispose();
    gauge.geometry = new THREE.RingGeometry(0.42, 0.56, 28, 1, Math.PI / 2, -Math.PI * 2 * Math.max(0.02, charge));
    gauge.material.color.set(good ? "#ff4d2e" : "#ffd166");
    gauge.position.set(me.x, me.y + 2.5, me.z); gauge.quaternion.copy(camera.quaternion);
  }
  gauge.visible = charge >= 0;
}
function skipped(n) {
  if (n > S.best) { S.best = n; if (n > 4) toast(`${n} skips! That's your record.`); }
  if (n >= 4 && S.quest.nila === 1) finish("nila");
  if (n > 11) toast(`${n} skips! Don't tell Nila.`, 3000);
}

// ---------------------------------------------------------------- bells and the wind they wake

const drafts = [];
const bellShape = (() => {
  const b = new Batch(Infinity);
  b.add(G.rod, "#8a5a44", 0, 1.6, 0, { sx: 0.12, sy: 3.4, sz: 0.12 }).add(G.rod, "#8a5a44", 0.55, 3.2, 0, { sx: 0.08, sy: 1.3, sz: 0.08, rz: Math.PI / 2 });
  return b.one().geometry;
})();
const bells = [
  [-15, 64, -20, 60, 15], [1, 13.6, 6.5, 8.6, 15.5], [16.6, -8.2, 11, -4.6, 20],
  [66, 30, 75, 25, 27], [14.7, -53.1, 8.5, -56.5, 33], [-65, 31, -71, 26, 25],
].map(([x, z, wx, wz, top], i) => {
  const y = terrain(x, z), post = new THREE.Mesh(bellShape, paint), cup = new Batch(Infinity);
  cup.add(G.taper, "#f6c244", 0, -0.45, 0, { sx: 0.42, sy: 0.7, sz: 0.42 }).add(G.rod, "#d9942e", 0, -0.8, 0, { sx: 0.47, sy: 0.12, sz: 0.47 }).add(G.ball, "#7a4a1e", 0, -0.92, 0, { sx: 0.12, sy: 0.12, sz: 0.12 });
  const bell = cup.one();
  post.position.set(x, y, z); post.castShadow = true; bell.position.set(1.1, 3.2, 0); post.add(bell); scene.add(post);
  const wy = Math.max(0, terrain(wx, wz)), wind = new THREE.Group();
  for (let k = 0; k < 7; k++) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.06, 4, 26, 4.2).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.5, depthWrite: false }));
    wind.add(m);
  }
  wind.position.set(wx, wy, wz); wind.visible = false; scene.add(wind);
  const draft = { x: wx, z: wz, y: wy, top, on: false, mesh: wind };
  drafts.push(draft);
  return { i, bell, swing: 0, on: false, at: new V3(x + 1.1, y + 2.7, z), draft };
});
function wake(b) { b.on = b.draft.on = b.draft.mesh.visible = true; }
function ringBell(b) {
  wake(b); b.swing = 1; sfx.bell();
  burst(b.at.x, b.at.y, b.at.z, 16, CONFETTI);
  if (!S.bells.length) toast("The bell woke the wind. Jump in!", 3200);
  if (!S.bells.includes(b.i)) S.bells.push(b.i);
  save();
}
function moveBells(dt) {
  for (const b of bells) {
    b.swing = damp(b.swing, 0, 0.6, dt);
    b.bell.rotation.z = Math.sin(clock * 7) * b.swing * 0.7 + Math.sin(clock * 1.3 + b.i) * 0.05;
    if (!b.on && Math.hypot(me.x - b.at.x, me.y + 1 - b.at.y, me.z - b.at.z) < 1.35) ringBell(b);
    if (b.on) b.draft.mesh.children.forEach((m, k) => {
      const t = (clock * 0.22 + k / 7) % 1;
      m.position.y = t * (b.draft.top - b.draft.y); m.rotation.y = clock * 2.4 + k; m.scale.setScalar(1 + t * 0.35); m.material.opacity = Math.sin(t * Math.PI) * 0.6;
    });
  }
}

// ---------------------------------------------------------------- lanterns

const [l1x, l1z] = onPeak(2.1, 40), [l2x, l2z] = onPeak(-1.2, 40), [l3x, l3z] = onPeak(-2.6, 33), [l4x, l4z] = onPeak(1.9, 25), [l5x, l5z] = onPeak(-0.4, 25), [l6x, l6z] = onPeak(2.9, 18.5), [l7x, l7z] = onPeak(0.4, 12.5);
const LANTERNS = [[0, 103.6], [-14, 32], [17.5, 42], [-17, 22], [-34, 78], [46.8, 92.8], [70, 26], [62, 30, 4.5], [-58, 22], [-76, 2], [84, -14], [ISLET.x + 6, ISLET.z + 3], [-8.5, 19], [l1x, l1z], [l2x, l2z], [l3x, l3z], [l4x, l4z], [l5x, l5z], [l6x, l6z], [l7x, l7z]];
const lanternShape = (() => {
  const b = new Batch(Infinity);
  b.add(G.orb, "#ffffff", 0, 0, 0, { sx: 0.34, sy: 0.42, sz: 0.34 }).add(G.rod, "#c8553d", 0, 0.42, 0, { sx: 0.16, sy: 0.08, sz: 0.16 }).add(G.rod, "#c8553d", 0, -0.42, 0, { sx: 0.16, sy: 0.08, sz: 0.16 });
  return b.one().geometry;
})();
const glowMap = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,214,120,.9)"); g.addColorStop(0.4, "rgba(255,160,70,.3)"); g.addColorStop(1, "rgba(255,140,50,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const unlit = new THREE.MeshLambertMaterial({ vertexColors: true, color: "#c3c9dd" }), lit = new THREE.MeshBasicMaterial({ vertexColors: true, color: "#ffc45e", fog: false });
const lanterns = LANTERNS.map(([x, z, up = 1.5], i) => {
  const m = new THREE.Mesh(lanternShape, unlit), glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, depthWrite: false, transparent: true }));
  const y = floorAt(x, z, 60).h + up;
  m.position.set(x, y, z); glow.scale.setScalar(3.6); glow.visible = false; m.add(glow); scene.add(m);
  return { i, m, y, glow, on: false };
});
function lightUp(l) { l.on = true; l.m.material = lit; l.glow.visible = true; }
function moveLanterns() {
  for (const l of lanterns) {
    l.m.position.y = l.y + Math.sin(clock * 1.6 + l.i) * 0.14; l.m.rotation.y = clock * 0.5 + l.i;
    if (l.on || mode !== "play" || Math.hypot(me.x - l.m.position.x, me.y + 0.9 - l.y, me.z - l.m.position.z) > 1.5) continue;
    lightUp(l); S.lanterns.push(l.i); sfx.lantern(); hud(); save();
    burst(me.x, l.y, me.z, 16, ["#ffd166", "#ff9a3c", "#ffffff"], { g: 2 });
    const n = S.lanterns.length;
    toast(n === 1 ? "You lit a lantern. There are 20 on the island." : n === LANTERNS.length ? "Every lantern is lit. Look at this place." : `Lantern ${n} of 20`, n === 1 ? 3000 : 1500);
  }
}

// ---------------------------------------------------------------- people

const folk = [];
function addPerson(id, d, y) {
  const p = makePerson(d.look), f = { id, d, p, x: d.x, z: d.z, y: y ?? floorAt(d.x, d.z, 60).h, face: d.face || 0, home: d.face || 0, gone: false, hop: 0, phase: Math.random() * 9 };
  p.root.position.set(f.x, f.y, f.z);
  scene.add(p.root); folk.push(f);
  return f;
}
for (const id of ORDER) addPerson(id, GUESTS[id]);
for (const id in OTHERS) addPerson(id, OTHERS[id]);
const kids = KIDS.map((k, i) => { const f = addPerson("kid" + i, { ...k, name: "Kid", pitch: 640 }); f.kid = i; return f; });
const person = (id) => folk.find((f) => f.id === id);

// a floating speech bubble over anyone with something new to say
const bubbleMap = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d");
  x.fillStyle = "#fff6e3"; x.beginPath(); x.ellipse(64, 54, 50, 42, 0, 0, 7); x.fill();
  x.beginPath(); x.moveTo(44, 86); x.lineTo(40, 120); x.lineTo(76, 92); x.fill();
  x.fillStyle = "#e4572e"; for (const k of [-1, 0, 1]) { x.beginPath(); x.arc(64 + k * 24, 54, 8.5, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
for (const f of folk) {
  f.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleMap, transparent: true, depthWrite: false }));
  f.bubble.scale.setScalar(0.9 / f.p.root.scale.x); f.bubble.position.y = 2.6; f.p.root.add(f.bubble);
}

// seats at the long table: yours is in the middle of the near side
const SEATS = [...Array(14).keys()].map((k) => ({ x: PEAK.x - 4.5 + (k % 7) * 1.5, z: PEAK.z + (k < 7 ? 1.55 : -1.55), face: k < 7 ? Math.PI : 0 }));
const seatOf = { you: 3, maya: 10, nila: 2, ravi: 4, tomu: 5, arjun: 9, meera: 11, dev: 1, sara: 12, kabir: 8, amma: 6, bo: 7, rao: 13, kai: 0 };
function sit(f) {
  const s = SEATS[seatOf[f.id]];
  Object.assign(f, { x: s.x, z: s.z, y: 28.4, face: s.face, home: s.face, seated: true });
  f.p.root.position.set(f.x, f.y, f.z);
}

function finish(id) {
  if (S.quest[id] === 2) return;
  S.quest[id] = 2;
  dayGoal = came() / ORDER.length * 0.84;
  sfx.guest(); hud(); save();
  burst(me.x, me.y + 2, me.z, 40, CONFETTI, { up: 6, speed: 5 });
  const f = person(id), near = Math.hypot(f.x - me.x, f.z - me.z) < 14 && Math.abs(f.y - me.y) < 8;
  f.hop = 1.2;
  if (near) say(GUESTS[id], GUESTS[id].done, () => toast(`${GUESTS[id].name} is coming to dinner!`, 2600));
  else { S.quest[id] = 2; f.owes = true; toast(`${GUESTS[id].name} is coming to dinner!`, 3000); }
}

function meet(f) {
  const id = f.id, g = GUESTS[id], q = S.quest[id] || 0;
  turnTo(f);
  if (f.kid !== undefined) return foundKid(f);
  if (id === "tomu") {
    if (S.mango) { S.mango = false; f.fed = true; return say(f.d, ["I'm not hungry.", "…", "Is that one ripe?", "Tell Ravi it was fine. Tell him it was REALLY fine."], () => finish("ravi")); }
    return say(f.d, S.quest.ravi === 2 ? ["I'm coming to dinner. For the view. Not for the mangoes."] : ["This is my rock. You can stand on it, though.", "I'm not hungry. If anybody asks. If Ravi asks."]);
  }
  if (id === "bo") {
    if (delivery > 0) { delivery = 0; $("#timer").hidden = true; return say(f.d, ["Is that… is it LUNCH time?", "They're still hot. How are they still hot?", "Tell Amma I ate every single one. I'm eating them now. I've eaten them."], () => finish("amma")); }
    return say(f.d, S.quest.amma === 2 ? ["Best Tuesday I've had. Is it Tuesday?"] : ["The mill mostly runs itself. I mostly watch it do that.", "I feel like I've forgotten something. Something round."]);
  }
  if (id === "maya") {
    const n = came(), lines = (n === 0 ? MAYA.early : n === 10 ? MAYA.all : MAYA.some).map((l) => l.replace("{n}", n));
    return say(f.d, lines, null, [["Let's eat", dinner], [n === 10 ? "One more look around" : "I'll fetch the others", null]]);
  }
  if (q === 2) { const lines = f.owes ? g.done : g.after; f.owes = false; return say(g, lines); }
  if (q === 1) return say(g, g.again, () => begin(id));
  S.quest[id] = 1; hud();
  say(g, g.ask, () => { gift(g.gift); begin(id); save(); });
}
/** What happens the moment somebody has asked, or asks again. */
function begin(id) {
  if (id === "nila" && S.best >= 4) return finish(id);
  if (id === "ravi") { S.mango = true; toast("You have a mango for Tomu."); }
  if (id === "amma") { delivery = 60; $("#timer").hidden = false; toast("Hot idlis! Get them to Bo, at the windmill."); }
  if (id === "sara" && S.kids.length === 4) return finish(id);
  if (id === "kabir" && fallen() > 0.85) return finish(id);
  if (id === "kai" && S.drone) return finish(id);
  if (id === "rao" && cut >= WEEDS - 3) return finish(id);
  if (id === "arjun" && clean >= tiles.length) return finish(id);
}
function gift(what) {
  if (what === "coat") { S.coat = true; burst(me.x, me.y + 1, me.z, 20, CONFETTI); sfx.lantern(); toast(touch ? "Hold Jump in the air to glide." : "Hold Space in the air to glide.", 3600); }
  if (what === "bike") { S.bike = true; hud(); sfx.ring(); toast(touch ? "Tap Bike to ride." : "Press B to ride.", 3600); }
}
function landed(drop) {
  if (S.quest.meera === 1 && me.glideTime > 1.5) toast(`${me.glideTime.toFixed(1)} seconds. ${S.coins > 5 ? "Lighter pockets fall slower." : "Go higher, or find some wind."}`, 3200);
  if (me.biking && S.quest.dev === 1) { if (drop > 6) finish("dev"); else if (drop > 2.5) toast("Nice! But Dev said stupid."); }
}
function glided(t) {
  if (S.quest.meera !== 1) return;
  const before = Math.ceil(t - 1 / 30), n = Math.ceil(t);
  if (t >= 4) finish("meera"); else if (n !== before && n > 1) toast(String(n - 1), 900);
}
function foundKid(f) {
  if (S.kids.includes(f.kid)) return say(f.d, ["Shh. We're meant to be learning."]);
  S.kids.push(f.kid); sfx.pop(); save();
  say(f.d, [f.d.line], () => {
    burst(f.x, f.y + 1, f.z, 16, CONFETTI); sfx.boing(); toSchool(f);
    if (S.kids.length === 4) S.quest.sara === 1 ? finish("sara") : toast("Four children found. Somebody must be looking for them.", 3000);
    else toast(`${S.kids.length} of 4 children found`);
  });
}
function toSchool(f) {
  const a = 2.4 + f.kid * 0.55;
  Object.assign(f, { x: -36 + Math.sin(a) * 2.6, z: 34 + Math.cos(a) * 2.6 }); f.y = terrain(f.x, f.z); f.home = f.face = a + Math.PI; f.back = true;
  f.p.root.position.set(f.x, f.y, f.z);
}
const turnTo = (f) => { f.look = Math.atan2(me.x - f.x, me.z - f.z); if (!me.biking) me.face = f.look + Math.PI; };

function movePeople(dt) {
  for (const f of folk) {
    const dx = me.x - f.x, dz = me.z - f.z, d = Math.hypot(dx, dz);
    // guests who said yes walk up when nobody is looking
    if (S.quest[f.id] === 2 && !f.seated && !f.owes && d > 45 && Math.hypot(me.x - PEAK.x, me.z - PEAK.z) > 11 - (me.y > 27 ? 99 : 0)) sit(f);
    if (((f.id === "tomu" && S.quest.ravi === 2) || (f.id === "bo" && S.quest.amma === 2)) && !f.seated && d > 45) sit(f);
    f.p.root.visible = d < 95 || mode === "end";
    if (!f.p.root.visible) continue;
    const want = !f.seated && d < 7 && mode === "play" ? Math.atan2(dx, dz) : f.home;
    f.face += Math.atan2(Math.sin(want - f.face), Math.cos(want - f.face)) * (1 - Math.exp(-6 * dt));
    f.p.root.rotation.y = f.face;
    animate(f.p, clock + f.phase, 0);
    f.hop = Math.max(0, f.hop - dt);
    const jump = f.hop > 0 ? Math.abs(Math.sin(f.hop * 10)) * 0.5 : 0;
    f.p.root.position.y = f.y + jump - (f.seated ? 0.05 : 0);
    if (jump || (f.seated && mode === "end")) f.p.arms[1].rotation.x = -2.4 + Math.sin(clock * 5 + f.phase) * 0.4 * (mode === "end" ? 0.4 : 1);
    if (f.id === "arjun" && !f.seated) mop.rotation.z = Math.sin(clock * 3) * 0.35;
    const q = S.quest[f.id];
    f.bubble.visible = !f.seated && mode === "play" && (f.owes || (f.kid !== undefined ? false : f.id === "tomu" ? S.mango : f.id === "bo" ? delivery > 0 : f.id === "maya" ? true : !q));
    f.bubble.position.y = 2.55 + Math.sin(clock * 3 + f.phase) * 0.08;
    // hidden children giggle when you are close
    if (f.kid !== undefined && !f.back && d < 14 && Math.random() < dt * 0.9) { sfx.talk(900); sfx.talk(1100); burst(f.x, f.y + 1.5, f.z, 2, ["#ffffff"], { g: -1, up: 1, speed: 0.6 }); }
  }
}
const mop = (() => {
  const g = new THREE.Group(), b = new Batch(Infinity);
  b.add(G.rod, "#c08a5e", 0, 0, 0, { sx: 0.035, sy: 1.5, sz: 0.035 }).add(G.box, "#ffffff", 0, -0.75, 0, { sx: 0.4, sy: 0.14, sz: 0.2 });
  g.add(b.one()); g.position.set(0.45, 0.85, 0.35); person("arjun").p.root.add(g);
  return g;
})();

// ---------------------------------------------------------------- the washhouse floor

const tiles = [], tileMesh = new THREE.InstancedMesh(G.box, new THREE.MeshLambertMaterial(), WASH.cols * WASH.rows);
let clean = 0;
for (let r = 0; r < WASH.rows; r++) for (let c = 0; c < WASH.cols; c++) {
  const i = tiles.length, x = WASH.x + (c - (WASH.cols - 1) / 2) * WASH.size, z = WASH.z + (r - (WASH.rows - 1) / 2) * WASH.size;
  tileMesh.setMatrixAt(i, M.makeScale(1.92, 0.1, 1.92).setPosition(x, 4.0, z));
  tiles.push({ x, z, i, on: false, even: (r + c) % 2 });
}
const paintTile = (t) => tileMesh.setColorAt(t.i, tint.set(t.on ? (t.even ? "#ffffff" : "#8fe3dc") : t.even ? "#9c8468" : "#8a7458"));
tiles.forEach(paintTile);
tileMesh.receiveShadow = true;
scene.add(tileMesh);
function mopFloor() {
  if (S.quest.arjun !== 1 || !me.ground || me.y > 4.6) return;
  for (const t of tiles) if (!t.on && Math.abs(t.x - me.x) < 1.15 && Math.abs(t.z - me.z) < 1.15) {
    t.on = true; clean++; paintTile(t); tileMesh.instanceColor.needsUpdate = true; sfx.skip(clean % 10);
    burst(t.x, 4.2, t.z, 5, ["#ffffff", "#c9f3ee"], { g: -1.5, up: 1, size: 0.16 });
    if (clean === tiles.length) finish("arjun"); else if (clean % 7 === 0) toast(`${tiles.length - clean} tiles to go`, 1000);
  }
}

// ---------------------------------------------------------------- the overgrown garden

const WEEDS = 64, weeds = [], weedMesh = new THREE.InstancedMesh((() => {
  const b = new Batch(Infinity);
  b.add(G.ball, "#3f9b57", 0, 0.65, 0, { sx: 0.75, sy: 0.8, sz: 0.75 }).add(G.ball, "#57b368", 0.2, 1.25, 0.1, { sx: 0.5, sy: 0.5, sz: 0.5 }).add(G.cone, "#7ccc6e", -0.25, 1.6, 0, { sx: 0.12, sy: 0.8, sz: 0.12 });
  return b.one().geometry;
})(), paint, WEEDS);
let cut = 0;
for (let i = 0; i < WEEDS; i++) {
  const r = Math.sqrt((i + 0.5) / WEEDS) * 9, a = i * 2.39996, x = HEDGE.x + Math.cos(a) * r, z = HEDGE.z + Math.sin(a) * r, s = 0.85 + ((i * 7) % 5) * 0.09;
  weeds.push({ x, z, y: terrain(x, z), s, on: true });
  weedMesh.setMatrixAt(i, M.compose(T.set(x, weeds[i].y, z), Q.setFromEuler(E.set(0, i, 0)), U.set(s, s, s)));
}
weedMesh.castShadow = weedMesh.receiveShadow = true; weedMesh.frustumCulled = false;
scene.add(weedMesh);
function cutWeeds() {
  if (!S.quest.rao || Math.hypot(me.x - HEDGE.x, me.z - HEDGE.z) > 12 || me.y > 6) return;
  weeds.forEach((w, i) => {
    if (!w.on || Math.hypot(w.x - me.x, w.z - me.z) > 1.35) return;
    w.on = false; cut++; weedMesh.setMatrixAt(i, ZERO); weedMesh.instanceMatrix.needsUpdate = true; sfx.pop();
    burst(w.x, w.y + 0.8, w.z, 9, ["#57b368", "#7ccc6e", cut % 3 ? "#3f9b57" : "#ff9ecb"], { up: 5, speed: 4, size: 0.2 });
    if (cut >= WEEDS - 3 && S.quest.rao === 1) { clearWeeds(); finish("rao"); }
  });
}
function clearWeeds() { weeds.forEach((w, i) => { w.on = false; weedMesh.setMatrixAt(i, ZERO); }); cut = WEEDS; weedMesh.instanceMatrix.needsUpdate = true; }

// ---------------------------------------------------------------- the sugar hotel

const CUBE = 1.5, cubes = [], NX = 5, NZ = 4, NY = 6;
const cubeMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(CUBE * 0.97, CUBE * 0.97, CUBE * 0.97), new THREE.MeshLambertMaterial(), NX * NZ * NY);
const hotelY = 4;
for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
  const i = cubes.length;
  cubes.push({ i, below: y ? i - NX * NZ : -1, p: new V3(HOTEL.x + (x - 2) * CUBE, hotelY + (y + 0.5) * CUBE, HOTEL.z + (z - 1.5) * CUBE), r: new THREE.Euler(), v: new V3(), w: new V3(), state: 0, rest: 0 });
  cubeMesh.setColorAt(i, tint.set(["#ffffff", "#fff3f5", "#fbeee0"][(x + y + z) % 3]));
}
cubeMesh.castShadow = cubeMesh.receiveShadow = true; cubeMesh.frustumCulled = false;
scene.add(cubeMesh);
const drawCube = (c, s = 1) => cubeMesh.setMatrixAt(c.i, M.compose(c.p, Q.setFromEuler(c.r), U.set(s, s, s)));
cubes.forEach((c) => drawCube(c));
const fallen = () => cubes.filter((c) => c.state).length / cubes.length;
const HOME = (() => { // where the cubes go afterwards: a small house with an open doorway
  const spots = [];
  for (let y = 0; y < 2; y++) for (let x = 0; x < NX; x++) for (let z = 0; z < NZ; z++) if ((x === 0 || x === NX - 1 || z === 0 || z === NZ - 1) && !(z === NZ - 1 && x === 2)) spots.push([x, y, z]);
  for (let x = 0; x < NX; x++) for (let z = 0; z < NZ; z++) spots.push([x, 2, z]);
  for (let k = 0; k < 9; k++) spots.push([-2 + k, 0, NZ + 2].map((v, q) => (q === 0 && k > 3 ? v + 0.01 : v)));
  spots.push([NX, 0, 1], [NX, 1, 1], [NX + 1, 0, 1]);
  return spots.map(([x, y, z]) => new V3(HOTEL.x + (x - 2) * CUBE, hotelY + (y + 0.5) * CUBE, HOTEL.z + (z - 1.5) * CUBE));
})();
let hotelState = 0, hotelTime = 0, hotelAwake = false;

function loosen(c, vx, vy, vz) {
  if (c.state) return;
  c.state = 1; c.rest = 0; hotelAwake = true;
  c.v.set(vx + (Math.random() - 0.5) * 2, vy + Math.random() * 2, vz + (Math.random() - 0.5) * 2);
  c.w.set(Math.random() * 6 - 3, Math.random() * 4 - 2, Math.random() * 6 - 3);
}
/** Knocks loose every cube near a point. */
function hitHotel(p, reach, v) {
  if (hotelState || Math.hypot(p.x - HOTEL.x, p.z - HOTEL.z) > 9) return false;
  if (!S.quest.kabir) return false;
  let hit = false;
  for (const c of cubes) if (!c.state && c.p.distanceTo(p) < reach + 0.55) { loosen(c, v.x * 0.55, 2.5, v.z * 0.55); hit = true; }
  if (hit) { sfx.crash(); burst(p.x, p.y, p.z, 8, ["#ffffff", "#fff3dc"]); }
  return hit;
}
function moveHotel(dt) {
  if (hotelState === 2) return;
  if (hotelState === 1) {
    hotelTime += dt;
    let busy = false;
    cubes.forEach((c, i) => {
      const goal = HOME[i], t = clamp((hotelTime - 0.8 - i * 0.035) / 0.6, 0, 1), e = t * t * (3 - 2 * t);
      if (t < 1) busy = true;
      if (!c.from) c.from = c.p.clone(), c.turn = c.r.clone();
      if (goal) { c.p.lerpVectors(c.from, goal, e); c.p.y += Math.sin(e * Math.PI) * 3; } else { c.p.copy(c.from); }
      c.r.set(c.turn.x * (1 - e), c.turn.y * (1 - e), c.turn.z * (1 - e));
      if (t >= 1 && !c.home) { c.home = true; if (i % 2) sfx.pop(); }
      drawCube(c, goal ? 1 : 1 - e);
    });
    if (!busy) { hotelState = 2; houseSolids(); if (Math.abs(me.x - HOTEL.x) < 4.5 && Math.abs(me.z - HOTEL.z) < 4) { me.y = 12; me.ground = false; me.top = 12; } }
    cubeMesh.instanceMatrix.needsUpdate = true;
    return;
  }
  // the player walks, rides or falls into it
  if (Math.hypot(me.x - HOTEL.x, me.z - HOTEL.z) < 7 && me.y < 15) {
    if (S.quest.kabir) { hitHotel(U.set(me.x, me.y + 0.8, me.z), me.biking ? 1.5 : 0.85, { x: me.vx * 1.4, z: me.vz * 1.4 }); }
    else { const s = { x: HOTEL.x, z: HOTEL.z, hx: 3.75, hz: 3 }, dx = me.x - s.x, dz = me.z - s.z, px = s.hx + 0.4 - Math.abs(dx), pz = s.hz + 0.4 - Math.abs(dz); if (px > 0 && pz > 0) px < pz ? (me.x += Math.sign(dx) * px) : (me.z += Math.sign(dz) * pz); }
  }
  if (!hotelAwake) return;
  let moving = false;
  for (const c of cubes) {
    if (!c.state && c.below >= 0 && cubes[c.below].state) loosen(c, cubes[c.below].v.x * 0.35, -1, cubes[c.below].v.z * 0.35);
    if (c.state !== 1) continue;
    moving = true;
    c.v.y -= GRAVITY * dt; c.p.addScaledVector(c.v, dt);
    c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
    const g = terrain(c.p.x, c.p.z) + CUBE * 0.5;
    if (c.p.y < g) {
      c.p.y = g;
      if (c.v.y < -5) { if (Math.random() < 0.25) sfx.crash(); burst(c.p.x, g - 0.5, c.p.z, 1, ["#ffffff"]); }
      c.v.y *= -0.32; c.v.x *= 0.62; c.v.z *= 0.62; c.w.multiplyScalar(0.55);
      if (Math.abs(c.v.y) < 1 && (c.rest += dt) > 0.12) { c.state = 2; c.r.set(Math.round(c.r.x / 1.5708) * 1.5708, c.r.y, Math.round(c.r.z / 1.5708) * 1.5708); }
    }
    drawCube(c);
  }
  cubeMesh.instanceMatrix.needsUpdate = true;
  if (S.quest.kabir === 1 && fallen() > 0.85 && !moving) { hotelState = 1; hotelTime = 0; finish("kabir"); }
}
function houseSolids() {
  const x = HOTEL.x, z = HOTEL.z, h = hotelY;
  box(x, z - 2.25, 3.75, 0.75, h - 1, h + 3); box(x - 3, z, 0.75, 3, h - 1, h + 3); box(x + 3, z, 0.75, 3, h - 1, h + 3);
  box(x - 1.875, z + 2.25, 1.125, 0.75, h - 1, h + 3); box(x + 1.875, z + 2.25, 1.125, 0.75, h - 1, h + 3);
  box(x, z, 3.75, 3, h + 3, h + 4.5);
  HOME.slice(44).forEach((p) => box(p.x, p.z, 0.75, 0.75, p.y - 0.75, p.y + 0.75));
}

// ---------------------------------------------------------------- the drone, the goats, the whale, the mill

const drone = (() => {
  const b = new Batch(Infinity), g = new THREE.Group(), blades = [];
  b.add(G.ball, "#2f6690", 0, 0, 0, { sx: 0.7, sy: 0.4, sz: 0.7 }).add(G.ball, "#bfe9ff", 0, 0.05, 0.6, { sx: 0.24, sy: 0.24, sz: 0.16 }).add(G.ball, "#1b2a3a", 0, 0.05, 0.74, { sx: 0.1, sy: 0.12, sz: 0.06 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(G.rod, "#dfe3ea", x * 0.6, 0.15, z * 0.6, { sx: 0.06, sy: 0.9, sz: 0.06, rz: Math.PI / 2, ry: x * z * 0.78 });
  g.add(b.one());
  for (const x of [-1, 1]) for (const z of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 14), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55 })); m.position.set(x * 0.95, 0.32, z * 0.95); g.add(m); blades.push(m); }
  scene.add(g);
  return g;
})();
const droneHome = new V3(ISLET.x - 2, terrain(ISLET.x - 2, ISLET.z - 3) + 0.9, ISLET.z - 3), dronePost = new V3(GUESTS.kai.x + 1.6, terrain(GUESTS.kai.x, GUESTS.kai.z) + 2.4, GUESTS.kai.z + 1);
function moveDrone(dt) {
  if (!flight) {
    drone.position.copy(S.drone ? (person("kai").seated ? T.set(PEAK.x - 6, 31.5, PEAK.z + 2) : dronePost) : droneHome);
    drone.position.y += Math.sin(clock * 2) * 0.15; drone.rotation.y = S.drone ? clock * 0.4 : Math.sin(clock) * 0.4;
    return;
  }
  const f = flight, t = Math.min(1, (f.t += dt / 9)), e = t * t * (3 - 2 * t);
  const ox = me.x, oz = me.z;
  me.x = lerp(f.from.x, f.to.x, e); me.z = lerp(f.from.z, f.to.z, e); me.y = lerp(f.from.y, f.to.y, e) + Math.sin(t * Math.PI) * 24;
  me.vx = (me.x - ox) / dt; me.vz = (me.z - oz) / dt; me.vy = 0; me.ground = me.swim = false; me.glide = false;
  me.face = Math.atan2(f.to.x - f.from.x, f.to.z - f.from.z);
  camera0.yaw += Math.atan2(Math.sin(me.face + Math.PI - camera0.yaw), Math.cos(me.face + Math.PI - camera0.yaw)) * dt * 1.5;
  drone.position.set(me.x, me.y + 2.5, me.z); drone.rotation.set(0, me.face, 0);
  if (t >= 1) { flight = null; me.vx = me.vz = 0; me.top = me.y; S.drone = true; save(); if (S.quest.kai === 1) finish("kai"); else toast("The drone lives here, it seems."); }
}

const goats = [[-20, 60], [26, 52], [-50, 30], [30, -2], [74, -2], [HEDGE.x, HEDGE.z]].map(([x, z], i) => {
  const b = new Batch(Infinity), w = i % 2 ? "#fff3dc" : "#d9c3a5";
  b.add(G.ball, w, 0, 0.75, 0, { sx: 0.42, sy: 0.4, sz: 0.62 }).add(G.ball, w, 0, 1.2, 0.62, { sx: 0.24, sy: 0.25, sz: 0.32 }).add(G.cone, "#8d7a66", 0.1, 1.52, 0.52, { sx: 0.06, sy: 0.34, sz: 0.06, rx: -0.5 }).add(G.cone, "#8d7a66", -0.1, 1.52, 0.52, { sx: 0.06, sy: 0.34, sz: 0.06, rx: -0.5 }).add(G.cone, w, 0, 0.92, 0.8, { sx: 0.08, sy: 0.3, sz: 0.08, rx: Math.PI });
  for (const kx of [-0.2, 0.2]) { b.add(G.ball, "#241a2b", kx * 1.05, 1.27, 0.72, { sx: 0.05, sy: 0.05, sz: 0.05 }); for (const kz of [-0.35, 0.35]) b.add(G.rod, w, kx, 0.25, kz, { sx: 0.07, sy: 0.55, sz: 0.07 }); }
  const m = b.one(); scene.add(m);
  return { goat: true, i, m, x, z, hx: x, hz: z, tx: x, tz: z, wait: i, face: i, pets: 0, hop: 0 };
});
function moveGoats(dt) {
  for (const g of goats) {
    if (Math.hypot(g.x - me.x, g.z - me.z) > 90) continue;
    if ((g.wait -= dt) < 0) { const a = Math.random() * 6.28; g.tx = g.hx + Math.cos(a) * 5; g.tz = g.hz + Math.sin(a) * 5; g.wait = 3 + Math.random() * 5; if (g.i === 5 && cut < WEEDS) { g.tx = g.hx; g.tz = g.hz; } }
    const dx = g.tx - g.x, dz = g.tz - g.z, d = Math.hypot(dx, dz), go = d > 0.3;
    if (go) { const nx = g.x + (dx / d) * 1.6 * dt, nz = g.z + (dz / d) * 1.6 * dt; if (Math.abs(terrain(nx, nz) - terrain(g.x, g.z)) < 0.3) { g.x = nx; g.z = nz; } else g.tx = g.x, g.tz = g.z; const w = Math.atan2(dx, dz); g.face += Math.atan2(Math.sin(w - g.face), Math.cos(w - g.face)) * 4 * dt; }
    g.hop = Math.max(0, g.hop - dt);
    g.m.position.set(g.x, floorAt(g.x, g.z, terrain(g.x, g.z)).h + (go ? Math.abs(Math.sin(clock * 9)) * 0.12 : 0) + Math.abs(Math.sin(g.hop * 9)) * 0.7, g.z); g.m.rotation.y = g.face;
  }
}

const whale = (() => {
  const b = new Batch(Infinity);
  b.add(G.orb, "#3f6fa8", 0, 0, 0, { sx: 3.2, sy: 2.4, sz: 7 }).add(G.orb, "#dff1f5", 0, -0.7, 0.8, { sx: 2.9, sy: 2, sz: 6 }).add(G.cone, "#3f6fa8", 0, 0.1, -7.6, { sx: 1.1, sy: 4, sz: 0.9, rx: -Math.PI / 2 });
  for (const k of [-1, 1]) { b.add(G.ball, "#2f5a8d", k * 1.6, 0.4, -9.2, { sx: 1.9, sy: 0.22, sz: 0.9, ry: k * 0.5 }).add(G.ball, "#1b2a3a", k * 2.75, 0.2, 3.6, { sx: 0.2, sy: 0.25, sz: 0.25 }).add(G.ball, "#2f5a8d", k * 3.4, -0.9, 1.5, { sx: 1.8, sy: 0.2, sz: 0.8, rz: -k * 0.4 }); }
  const m = b.one(); scene.add(m);
  return { m, a: 1.2, spout: 3, solid: { x: 0, z: 0, r: 2.7, y0: -5, y1: 1.7 } };
})();
solids.push(whale.solid);
function moveWhale(dt) {
  const w = whale, ox = w.solid.x, oz = w.solid.z, on = me.ground && Math.hypot(me.x - ox, me.z - oz) < 2.9 && me.y > 1;
  w.a += dt * 0.028;
  w.solid.x = Math.cos(w.a) * 150; w.solid.z = Math.sin(w.a) * 150;
  w.m.position.set(w.solid.x, -0.65 + Math.sin(clock * 0.7) * 0.1, w.solid.z); w.m.rotation.set(Math.sin(clock * 0.5) * 0.04, -w.a, 0);
  if (on) { me.x += w.solid.x - ox; me.z += w.solid.z - oz; if (!S.whale) { S.whale = true; sfx.whale(); toast("You are standing on a whale.", 3600); } }
  if ((w.spout -= dt) < 0) { w.spout = 6; burst(w.solid.x + Math.sin(-w.a) * 3.5, 2, w.solid.z + Math.cos(w.a) * 3.5, 26, SPRAY, { up: 11, speed: 2.5, size: 0.3, life: 1.3 }); if (Math.hypot(me.x - w.solid.x, me.z - w.solid.z) < 60) sfx.whale(); }
}

const mill = new THREE.Group();
{
  const b = new Batch(Infinity);
  for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; b.add(G.box, "#8a5a44", Math.cos(a) * 2.3, Math.sin(a) * 2.3, 0, { sx: 4.6, sy: 0.14, sz: 0.1, rz: a }).add(G.box, k % 2 ? "#fff3dc" : "#ff7a2f", Math.cos(a) * 2.7 - Math.sin(a) * 0.5, Math.sin(a) * 2.7 + Math.cos(a) * 0.5, 0, { sx: 3.4, sy: 0.9, sz: 0.05, rz: a }); }
  b.add(G.ball, "#7b2d43", 0, 0, 0.1, { sx: 0.35, sy: 0.35, sz: 0.35 });
  mill.add(b.one()); mill.position.set(62, terrain(62, 18) + 6.2, 20.1); scene.add(mill);
}
function moveBuoys() {
  for (let i = 0; i < buoyCount; i++) { const a = (i / buoyCount) * Math.PI * 2; buoys.setMatrixAt(i, M.makeRotationZ(Math.sin(clock * 1.4 + i) * 0.16).setPosition(Math.cos(a) * BUOYS, Math.sin(clock * 1.7 + i * 0.9) * 0.14 + 0.1, Math.sin(a) * BUOYS)); }
  buoys.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- doing things

let near = null;
function lookAround() {
  let best = 3, found = null;
  const consider = (d, y, r, label, run) => { if (d < r && d < best && Math.abs(y - me.y) < 2.6) { best = d; found = { label, run }; } };
  if (!talk && !flight && !me.swim && mode === "play" && clock - talkEnd > 0.25) {
    for (const f of folk) if (!f.seated || f.id === "maya") {
      const hiding = f.kid !== undefined && !f.back;
      consider(Math.hypot(f.x - me.x, f.z - me.z), f.y, f.id === "maya" ? 3 : 2.6, hiding ? "Found you!" : `Talk to ${f.kid !== undefined ? "the kid" : f.d.name}`, () => meet(f));
    } else consider(Math.hypot(f.x - me.x, f.z - me.z), f.y, 1.9, `Talk to ${f.d.name}`, () => say(f.d, f.id === "tomu" ? ["Did you bring mangoes? No reason."] : f.id === "bo" ? ["Is this dinner? Did I miss dinner?"] : ["I saved you a seat. Go and tell Maya we're hungry."]));
    for (const t of THINGS) consider(Math.hypot(t.x - me.x, t.z - me.z), floorAt(t.x, t.z, 60).h, t.r, S.coins || !t.broke ? t.verb : "Use", () => useThing(t));
    for (const g of goats) consider(Math.hypot(g.x - me.x, g.z - me.z), g.m.position.y, 1.8, "Pet the goat", () => { sfx.goat(); g.hop = 0.7; g.pets++; burst(g.x, g.m.position.y + 1.6, g.z, 7, ["#ff6b6b", "#ff9ecb"], { g: -2, up: 2, speed: 1 }); if (g.pets === 5) toast("This goat would die for you."); });
    if (!S.drone) consider(Math.hypot(droneHome.x - me.x, droneHome.z - me.z), droneHome.y - 0.9, 2.6, "Hold on to the drone", () => { flight = { t: 0, from: new V3(me.x, me.y, me.z), to: new V3(GUESTS.kai.x - 1.5, floorAt(GUESTS.kai.x, GUESTS.kai.z, 60).h + 0.1, GUESTS.kai.z + 1.5) }; me.biking = false; sfx.boing(); toast("It's taking you somewhere. Hold on!", 3000); });
  }
  if (found?.label !== near?.label) { $("#act").hidden = !found; if (found) $("#act").textContent = touch ? found.label : `${found.label}  [E]`; }
  near = found;
}
function useThing(t) {
  if (t.board) return openList();
  if (t.broke) {
    if (!S.coins) return say(t, t.broke);
    S.coins--; hud(true); bulge(); sfx.coin(); save();
    return say(t, t.lines, t.id === "machine" ? () => { burst(t.x, 3.6, t.z, 20, ["#e4572e", "#ff7a2f"], { up: 6 }); crab.t = 0; crab.m.visible = true; sfx.pop(); } : null);
  }
  say(t, t.lines);
}
const crab = (() => {
  const b = new Batch(Infinity);
  b.add(G.ball, "#e4572e", 0, 0.25, 0, { sx: 0.42, sy: 0.2, sz: 0.3 });
  for (const k of [-1, 1]) { b.add(G.ball, "#e4572e", k * 0.48, 0.42, 0.2, { sx: 0.15, sy: 0.13, sz: 0.13 }).add(G.ball, "#241a2b", k * 0.12, 0.5, 0.18, { sx: 0.05, sy: 0.05, sz: 0.05 }); for (let q = 0; q < 3; q++) b.add(G.rod, "#c8553d", k * 0.45, 0.12, q * 0.14 - 0.18, { sx: 0.03, sy: 0.35, sz: 0.03, rz: k * 0.9 }); }
  const m = b.one(); m.visible = false; scene.add(m);
  return { m, t: 9 };
})();

function openList() {
  release(); mode = "list";
  const ul = $("#list ul");
  ul.replaceChildren(...ORDER.map((id) => {
    const g = GUESTS[id], q = S.quest[id] || 0, li = document.createElement("li"), b = document.createElement("b");
    li.className = q === 2 ? "yes" : q ? "" : "new";
    b.textContent = q ? g.name : "Somebody";
    li.append(b, q === 2 ? " is coming." : q ? `: ${g.wish.charAt(0).toLowerCase() + g.wish.slice(1)}. ${g.where}.` : ` ${g.where.charAt(0).toLowerCase() + g.where.slice(1)}.`);
    return li;
  }));
  $("#list").hidden = false; $("#list").scrollTop = 0; $("#close-list").focus({ preventScroll: true });
}
function closeList() { $("#list").hidden = true; mode = "play"; $("#view").focus(); }

// ---------------------------------------------------------------- dinner

const RISING = 150, rising = new THREE.InstancedMesh(lanternShape, lit, RISING), glows = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: glowMap, size: 5, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
glows.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RISING * 3), 3));
rising.frustumCulled = glows.frustumCulled = false; rising.visible = glows.visible = false;
scene.add(rising, glows);
const candle = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, depthWrite: false, transparent: true, fog: false }));
candle.position.set(PEAK.x, 29.9, PEAK.z); candle.scale.setScalar(4); candle.visible = false; scene.add(candle);
const candleLight = new THREE.PointLight("#ffb765", 0, 16, 1.3); candleLight.position.copy(candle.position).setY(30.4); scene.add(candleLight);
let endTime = 0;
const cards = (n) => [
  n === 10 ? "Everybody came. They really are using the other bench." : n > 4 ? "They pass the rice without asking whose it is." : n > 0 ? "It's a small dinner. Nobody hurries it." : "Just you and Maya, and a lot of rice.",
  S.coins ? `You still have ${S.coins} ${S.coins === 1 ? "coin" : "coins"}. Dev uses ${S.coins === 1 ? "it" : "them"} to stop the table wobbling.` : "Somebody asks what you did with all that money. You tell them how far it skipped.",
  "Nobody checks the time.",
];
function dinner() {
  release(); mode = "end"; endTime = 0; $("#toast").classList.remove("on"); $("#act").hidden = true; near = null; S.ended = true; me.biking = false;
  for (const f of folk) if (seatOf[f.id] !== undefined && (f.id === "maya" || S.quest[f.id] === 2 || (f.id === "tomu" && S.quest.ravi === 2) || (f.id === "bo" && S.quest.amma === 2))) sit(f);
  const s = SEATS[seatOf.you];
  Object.assign(me, { x: s.x, y: 28.35, z: s.z, vx: 0, vy: 0, vz: 0, face: s.face, ground: true, glide: false, swim: false });
  dayGoal = 1; candle.visible = rising.visible = glows.visible = true;
  document.body.classList.add("over");
  try { localStorage.setItem(SAVE, JSON.stringify({ ...S, at: [PEAK.x, 28.4, PEAK.z + 5] })); } catch { /* private window */ }
  $("#end").hidden = false;
  $("#stay").hidden = $("#end .from").hidden = true; $("#end ul").replaceChildren(); $("#end .line").textContent = "";
}
function runDinner(dt) {
  endTime += dt;
  day = damp(day, 1, 1.1, dt);
  candleLight.intensity = Math.min(1, endTime / 3) * (34 + Math.sin(clock * 11) * 3);
  const pos = glows.geometry.attributes.position, many = 40 + S.lanterns.length * 5.5;
  for (let i = 0; i < RISING; i++) {
    const t = endTime - 3 - (i % 40) * 0.35;
    if (i > many || t < 0) { rising.setMatrixAt(i, ZERO); pos.setXYZ(i, 0, -99, 0); continue; }
    const a = i * 2.39996, r = 8 + Math.sqrt(i) * 5.2, y = 14 + (i % 9) * 2 + t * (0.9 + (i % 5) * 0.13), x = PEAK.x + Math.cos(a) * r + Math.sin(t * 0.4 + i) * 1.2, z = PEAK.z + Math.sin(a) * r;
    const s = y > 90 ? 0 : 1.1;
    rising.setMatrixAt(i, M.makeScale(s, s, s).setPosition(x, y, z)); pos.setXYZ(i, x, s ? y : -99, z);
  }
  rising.instanceMatrix.needsUpdate = pos.needsUpdate = true;
  const a = 0.35 + endTime * 0.045, r = Math.min(12.5, 9.5 + endTime * 0.12) * (camera.aspect < 0.8 ? 1.35 : 1);
  camera.position.set(PEAK.x + Math.sin(a) * r, 28.4 + 4.6 + Math.sin(endTime * 0.1), PEAK.z + Math.cos(a) * r);
  camera.lookAt(PEAK.x, 29.7 - (camera.aspect < 0.8 ? 1.5 : 0) - clamp((endTime - 14) / 3, 0, 1) * 2.2, PEAK.z);
  hero.root.position.set(me.x, me.y, me.z); hero.root.rotation.set(0, me.face, 0); bike.visible = sail.visible = false;
  hero.body.position.set(0, 0, 0); hero.body.rotation.x = 0; animate(hero, clock, 0);
  const text = cards(came()), k = Math.floor((endTime - 1.5) / 4.6), line = $("#end .line");
  if (k >= 0 && k < text.length && line.textContent !== text[k]) line.textContent = text[k];
  if (k >= text.length && $("#stay").hidden) {
    line.textContent = "Empty Pockets";
    $("#end ul").replaceChildren(...[`${came()} of 10 came to dinner`, `${S.lanterns.length} of 20 lanterns lit`, `Best throw: ${S.best} skips`, "Money spent on food: 0"].map((t) => { const li = document.createElement("li"); li.textContent = t; return li; }));
    $("#stay").hidden = $("#end .from").hidden = false;
  }
}
function wander() {
  $("#end").hidden = true; document.body.classList.remove("over"); mode = "play";
  rising.visible = glows.visible = false; candleLight.intensity = 14;
  Object.assign(me, { x: PEAK.x, y: 28.4, z: PEAK.z + 5, face: 0 }); camera0.yaw = Math.PI; camera0.still = 0; moveCamera(0, true);
  if (came() === 10 && S.lanterns.length < 20) toast("The rest of the lanterns are easy to spot at night.", 3500);
  save();
}

// ---------------------------------------------------------------- hands on the controls

const jumpDown = () => { if (talk) { nextLine(); return; } jumpHeld = true; jumpAsk = 0.14; };
const throwDown = () => { if (!talk && mode === "play" && !flight) { charge = 0; gaugeTime = 0; } };
const toggleBike = () => { if (!S.bike || talk || me.swim || flight || mode !== "play") return; me.biking = !me.biking; sfx.ring(); burst(me.x, me.y + 0.4, me.z, 8, DUST); };
const act = () => { if (talk) nextLine(); else near?.run(); };

addEventListener("keydown", (e) => {
  if (e.code === "Escape" || e.code === "Tab") { if (mode === "list") { e.preventDefault(); return closeList(); } if (mode === "play" && !talk) { e.preventDefault(); return openList(); } }
  if (mode !== "play" || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
  if (e.repeat) return;
  if (talk?.choices && talk.i === talk.lines.length - 1 && talk.shown >= talk.text.length) { if (e.code === "KeyE" || e.code === "Space") { e.preventDefault(); (document.activeElement.closest?.("#talk .choices button") || $("#talk .choices button")).click(); } return; }
  keys[e.code] = true;
  if (e.code === "Space") jumpDown();
  if (e.code === "KeyE" || e.code === "Enter") { e.preventDefault(); act(); }
  if (e.code === "KeyF") throwDown();
  if (e.code === "KeyB") toggleBike();
  if (e.code === "KeyM") { audio.toggleMute(); hud(); }
});
addEventListener("keyup", (e) => {
  keys[e.code] = false;
  if (e.code === "Space") jumpHeld = false;
  if (e.code === "KeyF") throwIt();
});
addEventListener("blur", release);

const view = $("#view"), fingers = new Map();
view.tabIndex = -1;
view.addEventListener("pointerdown", (e) => {
  if (mode !== "play") return;
  view.setPointerCapture(e.pointerId);
  if (talk) return nextLine();
  const walks = e.pointerType !== "mouse" && e.clientX < innerWidth * 0.5 && ![...fingers.values()].some((f) => f.walks);
  fingers.set(e.pointerId, { walks, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (walks) { const s = $("#stick"); s.style.left = e.clientX - 60 + "px"; s.style.bottom = innerHeight - e.clientY - 60 + "px"; }
});
view.addEventListener("pointermove", (e) => {
  const f = fingers.get(e.pointerId);
  if (!f) return;
  if (f.walks) {
    let dx = (e.clientX - f.x0) / 52, dy = (e.clientY - f.y0) / 52; const d = Math.hypot(dx, dy);
    if (d > 1) { dx /= d; dy /= d; }
    stick.x = Math.abs(dx) < 0.1 ? 0 : dx; stick.y = Math.abs(dy) < 0.1 ? 0 : dy;
    $("#stick i").style.transform = `translate(${dx * 42}px,${dy * 42}px)`;
  } else {
    camera0.yaw -= (e.clientX - f.x) * 0.0055; camera0.pitch = clamp(camera0.pitch + (e.clientY - f.y) * 0.004, -0.2, 1.2); camera0.still = 0;
  }
  f.x = e.clientX; f.y = e.clientY;
});
const lift = (e) => {
  const f = fingers.get(e.pointerId);
  fingers.delete(e.pointerId);
  if (f?.walks) { stick.x = stick.y = 0; const s = $("#stick"); s.style.left = s.style.bottom = ""; $("#stick i").style.transform = ""; }
};
view.addEventListener("pointerup", lift); view.addEventListener("pointercancel", lift);
view.addEventListener("wheel", (e) => { e.preventDefault(); camera0.dist = clamp(camera0.dist + Math.sign(e.deltaY), 5, 17); }, { passive: false });
addEventListener("contextmenu", (e) => { if (e.target.closest("#view,#pads")) e.preventDefault(); });

const hold = (id, down, up) => {
  const b = $(id);
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add("held"); down(); });
  const end = () => { if (!b.classList.contains("held")) return; b.classList.remove("held"); up?.(); };
  b.addEventListener("pointerup", end); b.addEventListener("pointercancel", end);
};
hold("#b-jump", jumpDown, () => (jumpHeld = false));
hold("#b-throw", throwDown, throwIt);
hold("#b-bike", toggleBike);
$("#act").onclick = () => { act(); view.focus(); };
$("#guests").onclick = () => { if (mode === "play" && !talk) openList(); };
$("#close-list").onclick = closeList;
$("#mute").onclick = () => { audio.toggleMute(); hud(); view.focus(); };
$("#stay").onclick = wander;
document.addEventListener("visibilitychange", () => { audio.sleep(document.hidden); if (document.hidden) save(); });

// ---------------------------------------------------------------- the clock

function restore() {
  dayGoal = came() / ORDER.length * 0.84;
  for (const i of S.lanterns) lightUp(lanterns[i]);
  for (const i of S.bells) wake(bells[i]);
  for (const i of S.kids) toSchool(kids[i]);
  if (S.quest.rao === 2) clearWeeds();
  if (S.quest.arjun === 2) tiles.forEach((t) => { t.on = true; paintTile(t); });
  if (S.quest.kabir === 2) { hotelState = 2; cubes.forEach((c, i) => { c.state = 2; if (HOME[i]) { c.p.copy(HOME[i]); drawCube(c); } else cubeMesh.setMatrixAt(i, ZERO); }); houseSolids(); }
  if (S.quest.amma === 1) S.quest.amma = 0; // the idlis have gone cold by now
  if (S.at) [me.x, me.y, me.z] = S.at;
  me.y = floorAt(me.x, me.z, me.y + 0.5).h; if (me.y < -0.7) me.y = -0.75;
  light(0); bulge(); hud();
}

export function step(dt) {
  clock += dt;
  if (mode === "play") {
    if (flight) moveDrone(dt); else { movePlayer(dt); moveDrone(dt); }
    if (delivery > 0 && !talk) {
      delivery -= dt;
      $("#timer").textContent = `Idlis: hot for ${Math.ceil(delivery)}s`;
      if (delivery <= 0) { $("#timer").hidden = true; toast("Stone cold. Amma will have more.", 3000); }
    }
    mopFloor(); cutWeeds(); lookAround();
  }
  if (mode !== "list") { moveHotel(dt); moveWhale(dt); moveGoats(dt); moveShots(dt); typing(dt); }
  moveBells(dt); moveLanterns(); movePeople(dt); effects(dt); light(dt); moveBuoys();
  if (mode !== "play") moveDrone(dt);
  if (crab.t < 6) { crab.t += dt; crab.m.position.set(-17 + Math.sin(crab.t * 5) * 0.4 + crab.t * 1.6, Math.max(-0.4, terrain(-17 + crab.t * 1.6, 171.5)), 171.5); crab.m.rotation.z = Math.sin(crab.t * 22) * 0.1; if (crab.t >= 6) crab.m.visible = false; }
  mill.rotation.z = -clock * 0.7;
  clouds.rotation.y = clock * 0.004;
  if (mode === "end") runDinner(dt);
  else if (mode === "title") {
    const a = clock * 0.05 + 0.75, wide = camera.aspect > 1;
    camera.position.set(Math.sin(a) * 118, 34, Math.cos(a) * 118); camera.lookAt(0, wide ? 12 : 4, 0);
    if (wide) camera.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.14, 0, innerWidth, innerHeight);
    hero.root.position.set(me.x, me.y, me.z); hero.root.rotation.y = me.face; bike.visible = sail.visible = false; coat.visible = S.coat;
  } else { poseHero(dt); moveCamera(dt); }
  clearance.value.set(mode === "title" || mode === "end" ? 0 : camera.position.distanceTo(T.set(me.x, me.y + 1, me.z)) - 2, me.y + 0.6);
  sky.position.copy(camera.position); sea.position.set(camera.position.x, 0, camera.position.z);
  skyMat.uniforms.time.value = seaMat.uniforms.time.value = clock;
  const f = mode === "title" ? U.set(0, 5, 40) : U.set(me.x, me.y, me.z);
  sun.target.position.copy(f); sun.position.copy(f).addScaledVector(sunDir, 90);
}
export const draw = () => renderer.render(scene, camera);

let last = 0, slow = 0, count = 0, saveIn = 5;
function frame(t) {
  const gap = (t - last) / 1000 || 0;
  last = t;
  let dt = Math.min(gap, 0.1);
  for (; dt > 0.0001; dt -= 1 / 60) step(Math.min(dt, 1 / 60));
  draw();
  if (mode === "play" && (saveIn -= gap) < 0) { saveIn = 5; save(); }
  // a slow machine gets fewer pixels, not fewer frames
  if (gap < 0.5) { slow += gap; if (++count === 90) { if (slow / count > 1 / 38 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.82); renderer.setPixelRatio(ratio); resize(); } slow = count = 0; } }
}

function begins() {
  audio.start();
  $("#start").hidden = true; document.body.classList.remove("title"); mode = "play";
  camera.clearViewOffset();
  camera0.yaw = me.z > 60 ? 0 : camera0.yaw; me.face = Math.PI; moveCamera(0, true);
  view.focus();
  if (!saved) { toast(touch ? "Walk up the jetty and say hello." : "Walk up the jetty and say hello.", 3500); save(); }
}
restore();
$("#go").disabled = false;
$("#go").textContent = saved ? "Carry on" : "Step off the boat";
$("#go").onclick = begins;
$("#fresh").hidden = !saved;
$("#fresh").onclick = () => { localStorage.removeItem(SAVE); location.reload(); };

// for trying things out from the console
export const game = { me, camera0, keys, folk, cubes, shots, bells, lanterns, get S() { return S; }, get mode() { return mode; }, get talk() { return talk; }, get near() { return near; }, say, act, finish, step, draw, dinner, jumpDown, setJump: (v) => (jumpHeld = v), throwAt: (c) => { charge = c; throwIt(); }, toggleBike, renderer };
if (!new URLSearchParams(location.search).has("still")) renderer.setAnimationLoop(frame);
globalThis.emptyPockets = game;
