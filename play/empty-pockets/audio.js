// All sound is made here, live: no recordings.
let ctx, out, wind, windGain, muted = localStorage.getItem("empty-pockets-mute") === "1";
const NOTES = [0, 2, 4, 7, 9]; // a major pentatonic: nothing can sound wrong
const hz = (step, base = 220) => base * 2 ** ((NOTES[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

export function start() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  out = ctx.createGain();
  out.gain.value = muted ? 0 : 0.8;
  const squash = ctx.createDynamicsCompressor();
  out.connect(squash).connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = noise.getChannelData(0);
  for (let i = 0, last = 0; i < d.length; i++) d[i] = last = last * 0.96 + (Math.random() * 2 - 1) * 0.08;
  const loop = (freq, gain) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = "bandpass"; f.frequency.value = freq; g.gain.value = gain;
    s.connect(f).connect(g).connect(out); s.start();
    return [f, g];
  };
  [wind, windGain] = loop(500, 0);
  const [, sea] = loop(320, 0.12), lfo = ctx.createOscillator(), depth = ctx.createGain();
  lfo.frequency.value = 0.11; depth.gain.value = 0.07; lfo.connect(depth).connect(sea.gain); lfo.start();
  setTimeout(music, 600);
}

function tone(freq, { at = 0, len = 0.3, vol = 0.2, type = "sine", to = freq, attack = 0.005 } = {}) {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + len + 0.05);
}

let bar = 0;
export const mood = { night: 0 };
function music() {
  const beat = mood.night > 0.8 ? 0.62 : 0.46, roots = [0, 3, -2, 2], root = roots[bar % 4];
  for (const k of [0, 2, 4]) tone(hz(root + k, 110), { len: beat * 8, vol: 0.035, type: "triangle", attack: 1 });
  let step = root + 5 + Math.floor(Math.random() * 3);
  for (let i = 0; i < 8; i++) {
    if (Math.random() < 0.42) continue;
    step += Math.floor(Math.random() * 5) - 2;
    step = Math.max(root + 3, Math.min(root + 11, step));
    const at = i * beat + Math.random() * 0.02;
    tone(hz(step), { at, len: 1.1, vol: 0.05, type: "triangle" });
    tone(hz(step) * 2, { at, len: 0.5, vol: 0.018 });
  }
  if (bar % 2 === 0) tone(hz(root, 55), { len: beat * 5, vol: 0.1, attack: 0.03 });
  bar++;
  setTimeout(music, beat * 8000);
}

export const sfx = {
  jump: (light) => tone(200 + light * 120, { to: 420 + light * 300, len: 0.18, vol: 0.12, type: "triangle" }),
  land: () => tone(140, { to: 60, len: 0.12, vol: 0.2 }),
  step: () => tone(170 + Math.random() * 60, { to: 90, len: 0.05, vol: 0.035, type: "triangle" }),
  boing: () => { tone(160, { to: 620, len: 0.3, vol: 0.2 }); tone(320, { to: 900, len: 0.2, vol: 0.06, type: "square" }); },
  coin: () => { tone(1900, { len: 0.25, vol: 0.07, type: "square" }); tone(2500, { at: 0.06, len: 0.35, vol: 0.06, type: "square" }); },
  jingle: () => { for (let i = 0; i < 2; i++) tone(2600 + Math.random() * 1200, { at: i * 0.04, len: 0.08, vol: 0.012, type: "square" }); },
  pebble: () => tone(300, { to: 180, len: 0.1, vol: 0.15, type: "triangle" }),
  skip: (n) => { tone(hz(n + 5, 330), { len: 0.35, vol: 0.2 }); tone(hz(n + 5, 660), { len: 0.2, vol: 0.06, type: "triangle" }); },
  splash: () => tone(420, { to: 90, len: 0.3, vol: 0.18 }),
  bell: () => [1, 2.01, 2.76, 5.4].forEach((k, i) => tone(392 * k, { len: 2.6 / (i + 1), vol: 0.16 / (i + 1) })),
  lantern: () => [0, 2, 4, 7].forEach((s, i) => tone(hz(s + 5, 330), { at: i * 0.07, len: 0.6, vol: 0.1, type: "triangle" })),
  guest: () => [0, 2, 4, 5, 7, 9].forEach((s, i) => tone(hz(s, 330), { at: i * 0.1, len: 0.9, vol: 0.13, type: "triangle" })),
  pop: () => tone(500 + Math.random() * 500, { to: 1100, len: 0.07, vol: 0.1 }),
  crash: () => { tone(240 + Math.random() * 200, { to: 70, len: 0.12, vol: 0.09, type: "square" }); },
  talk: (pitch) => tone(pitch * (0.9 + Math.random() * 0.25), { len: 0.05, vol: 0.045, type: "triangle" }),
  goat: () => { for (let i = 0; i < 5; i++) tone(520 - i * 20, { at: i * 0.07, to: 430, len: 0.08, vol: 0.06, type: "sawtooth" }); },
  ring: () => { tone(2100, { len: 0.5, vol: 0.09 }); tone(2100, { at: 0.18, len: 0.5, vol: 0.09 }); },
  whale: () => tone(110, { to: 230, len: 2.4, vol: 0.22, attack: 0.7 }),
};

/** How hard the air rushes past, 0 to 1. */
export function rush(v) {
  if (!windGain) return;
  windGain.gain.setTargetAtTime(v * 0.9, ctx.currentTime, 0.15);
  wind.frequency.setTargetAtTime(350 + v * 900, ctx.currentTime, 0.15);
}
export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  localStorage.setItem("empty-pockets-mute", muted ? "1" : "0");
  if (out) out.gain.setTargetAtTime(muted ? 0 : 0.8, ctx.currentTime, 0.05);
}
export const sleep = (hidden) => { if (ctx) hidden ? ctx.suspend() : ctx.resume(); };
