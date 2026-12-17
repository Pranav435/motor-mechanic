// Every sound in the game is synthesised with the Web Audio API.
// Nothing is loaded from files.

import { TAU, wait } from "./util.js";

let ac = null;
let noiseBuffer = null;
let hum = null;

// Browsers only allow audio after a click or key press, so this is called
// lazily from the first sound the player triggers.
export function audio() {
  if (!ac) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ac = new Ctx();
  }
  if (ac.state === "suspended") ac.resume();
  return ac;
}

function tone(freq, t, dur, vol, type = "sine", slideTo) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noiseSource() {
  if (!noiseBuffer) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const n = ac.createBufferSource();
  n.buffer = noiseBuffer;
  return n;
}

function noise(t, dur, vol, freq) {
  const n = noiseSource();
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = freq;
  bp.Q.value = 0.8;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(bp).connect(g).connect(ac.destination);
  n.start(t);
  n.stop(t + dur + 0.05);
}

const now = () => ac.currentTime + 0.02;

export const sfx = {
  coin() {
    if (!audio()) return;
    const t = now();
    tone(1568, t, 0.09, 0.12, "square");
    tone(2093, t + 0.08, 0.35, 0.12, "square");
    noise(t + 0.08, 0.25, 0.08, 7000);
  },
  spend() {
    if (!audio()) return;
    const t = now();
    tone(660, t, 0.08, 0.07, "triangle");
    tone(440, t + 0.07, 0.12, 0.07, "triangle");
  },
  fanfare() {
    if (!audio()) return;
    const t = now();
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.09, 0.45, 0.12, "triangle"));
  },
  fail() {
    if (!audio()) return;
    const t = now();
    tone(330, t, 0.25, 0.07, "square", 300);
    tone(262, t + 0.22, 0.45, 0.07, "square", 190);
  },
  groan() {
    if (!audio()) return;
    tone(180, now(), 0.9, 0.12, "sawtooth", 70);
  },
  burn() {
    if (!audio()) return;
    const t = now();
    tone(110, t, 0.6, 0.4, "sine", 40);
    noise(t, 1, 0.6, 2200);
    for (let i = 0; i < 9; i++) noise(t + 0.1 + Math.random() * 0.7, 0.05, 0.3, 4200);
  },
  thunk() {
    if (!audio()) return;
    const t = now();
    tone(120, t, 0.3, 0.45, "sine", 50);
    noise(t, 0.08, 0.25, 700);
  },
  ping() {
    if (!audio()) return;
    tone(1320, now(), 0.12, 0.06);
  },
  click() {
    if (!audio()) return;
    tone(900, now(), 0.04, 0.05, "triangle");
  },
};

// The motor hum. Pitch follows speed, and a hiss underneath follows current,
// so a stalled motor goes quiet on top and loud underneath.
export function humStart() {
  if (!audio() || hum) return;
  const saw = ac.createOscillator();
  saw.type = "sawtooth";
  const sub = ac.createOscillator();
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 900;
  const g = ac.createGain();
  g.gain.value = 0;
  const n = noiseSource();
  n.loop = true;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1400;
  bp.Q.value = 0.7;
  const hiss = ac.createGain();
  hiss.gain.value = 0;
  saw.connect(lp);
  sub.connect(lp);
  lp.connect(g).connect(ac.destination);
  n.connect(bp).connect(hiss).connect(ac.destination);
  saw.start();
  sub.start();
  n.start();
  hum = { saw, sub, g, hiss };
}

export function humSet(rpm, amps, on) {
  if (!hum) return;
  const t = ac.currentTime;
  const f = 45 + (Math.min(Math.abs(rpm), 6500) / 6000) * 330;
  hum.saw.frequency.setTargetAtTime(f, t, 0.04);
  hum.sub.frequency.setTargetAtTime(f / 2, t, 0.04);
  hum.g.gain.setTargetAtTime(on && Math.abs(rpm) > 20 ? 0.07 : 0, t, 0.06);
  hum.hiss.gain.setTargetAtTime(on ? 0.16 * Math.sqrt(Math.min(1, Math.abs(amps) / 6)) : 0, t, 0.06);
}

// Torque around one turn for a motor with 1 or 3 coils, with or without a
// commutator. Coils sit 60 degrees apart, as in the PDF's own formula.
export const motorCurve = (coils, commutator) => (theta) => {
  let sum = 0;
  for (let k = 0; k < coils; k++) {
    const v = Math.sin(theta + (k * Math.PI) / 3);
    sum += commutator ? Math.abs(v) : v;
  }
  return sum;
};

// Read by the stage so the drawn rotor rocks or turns in time with the sound.
export const curvePlayback = { active: null };

// Plays two turns of torque as pitch. A short note at 220 Hz first marks
// zero twist; higher is a forward push and lower is pulling backwards.
// A tick marks each half turn.
export function playCurve(fn, rocks) {
  if (!audio()) return wait(400);
  const zero = 220;
  const t0 = ac.currentTime + 0.05;
  const start = t0 + 0.55;
  const dur = 3;
  tone(zero, t0, 0.4, 0.14, "triangle");
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = "triangle";
  const curve = new Float32Array(400);
  for (let k = 0; k < curve.length; k++) curve[k] = zero * 2 ** fn((k / (curve.length - 1)) * 2 * TAU);
  o.frequency.setValueAtTime(curve[0], t0);
  o.frequency.setValueCurveAtTime(curve, start, dur);
  g.gain.setValueAtTime(0, start);
  g.gain.linearRampToValueAtTime(0.15, start + 0.04);
  g.gain.setValueAtTime(0.15, start + dur - 0.08);
  g.gain.linearRampToValueAtTime(0, start + dur);
  o.connect(g).connect(ac.destination);
  o.start(t0);
  o.stop(start + dur + 0.05);
  for (let k = 0; k <= 4; k++) tone(1900, start + (k * dur) / 4, 0.04, 0.06);
  curvePlayback.active = { rocks: !!rocks, start, dur };
  return wait((start - ac.currentTime + dur) * 1000 + 250).then(() => {
    curvePlayback.active = null;
  });
}

export const audioTime = () => (ac ? ac.currentTime : 0);
