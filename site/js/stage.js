// The game cabinet's screen: the motor cross-section, the gauges, the scene
// for the current job and Sprocket, the workshop robot. Everything here is
// drawn for sighted players. The same information always reaches the page
// as text or sound too, so the whole stage is hidden from screen readers.

import { RPM, TAU, clamp, reducedMotion, state } from "./util.js";
import { sim, advance, heatWatts } from "./motor.js";
import { humSet, curvePlayback, audioTime } from "./audio.js";
import { smoke, sparks } from "./fx.js";

const byId = (id) => document.getElementById(id);
const svg = byId("stage-svg");
const setAttr = (node, name, value) => node.setAttribute(name, value);
const show = (node, on) => (node.style.display = on ? "" : "none");

const parts = {};
for (const id of [
  "rot",
  "glow1",
  "glow2",
  "coil1",
  "coil2",
  "brush-sparks",
  "needle",
  "band",
  "rpm-text",
  "amp-fill",
  "amp-limit",
  "amp-text",
  "heat-fill",
  "heat-text",
  "ground",
  "sand",
  "rock",
  "belt-dash",
  "roller-a",
  "roller-b",
  "rover",
  "wheel-a",
  "wheel-b",
  "cargo",
  "dog",
  "dog-body",
  "push-bot",
  "crate",
  "arm-link",
  "slots",
  "mascot",
  "eye-l",
  "eye-r",
  "mouth",
  "bulb",
  "wave-arm",
])
  parts[id] = byId(id);
const boxes = [0, 1, 2].map((i) => byId(`box-${i}`));
const legs = [0, 1, 2, 3].map((i) => byId(`leg-${i}`));
const sparkLines = [...parts["brush-sparks"].children];

// Tick marks around the tachometer, every 500 rpm.
const TACH = { x: 420, y: 165, r: 105 };
const tachPoint = (rpm, r = TACH.r) => {
  const a = (Math.PI * clamp(rpm, 0, 6000)) / 6000;
  return [TACH.x - r * Math.cos(a), TACH.y - r * Math.sin(a)];
};
{
  const ticks = byId("ticks");
  for (let r = 0; r <= 6000; r += 500) {
    const [x1, y1] = tachPoint(r, TACH.r - 14);
    const [x2, y2] = tachPoint(r, TACH.r - (r % 1000 ? 22 : 28));
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    for (const [k, v] of Object.entries({ x1, y1, x2, y2 })) setAttr(line, k, v.toFixed(1));
    ticks.append(line);
  }
}

export function svgToScreen(x, y) {
  const pt = svg.createSVGPoint();
  pt.x = x;
  pt.y = y;
  const p = pt.matrixTransform(svg.getScreenCTM());
  return { x: p.x, y: p.y };
}

// ---------- scenes ----------

const SCENES = ["bench", "belt", "rover", "dog", "push", "arm"];
let scene = "belt";
let terrain = false;
let groundX = 0;
let beltX = 0;
let crateX = 0;
let armAngle = 0;
let legPhase = 0;

export function setScene(name, { cargo = false, withTerrain = false } = {}) {
  scene = name;
  terrain = withTerrain;
  for (const s of SCENES) show(byId(`sc-${s}`), s === name);
  show(parts.cargo, cargo);
  crateX = 0;
  armAngle = 0;
}

// Five motors on the repair bench: "todo", "now", "ok" or "bad".
export function setBench(states) {
  [...parts.slots.children].forEach((slot, i) => {
    slot.setAttribute("class", `slot ${states[i] || "todo"}`);
    show(slot, i < states.length);
  });
}

// ---------- Sprocket ----------

const FACE = {
  idle: { l: "M39 324h8v11h-8z", r: "M61 324h8v11h-8z", m: "M46 340 Q54 343 62 340", fill: true },
  blink: { l: "M39 330h8v2h-8z", r: "M61 330h8v2h-8z", m: "M46 340 Q54 343 62 340", fill: true },
  run: { l: "M41 324h8v11h-8z", r: "M63 324h8v11h-8z", m: "M47 341 H61", fill: true },
  think: { l: "M40 321h8v9h-8z", r: "M62 321h8v9h-8z", m: "M48 341 H60", fill: true },
  happy: { l: "M38 331 Q43 322 48 331", r: "M60 331 Q65 322 70 331", m: "M44 337 Q54 347 64 337", fill: false },
  sad: { l: "M38 326 L48 330", r: "M60 330 L70 326", m: "M46 344 Q54 337 62 344", fill: false },
  shock: { l: "M43 323a5 6 0 1 0 .1 0z", r: "M65 323a5 6 0 1 0 .1 0z", m: "M54 337a3 4 0 1 0 .1 0z", fill: false },
};
let moodName = "idle";
let moodUntil = 0;
let clock = 0;
let nextBlink = 3;

export function mood(name, seconds = 1.8) {
  moodName = name;
  moodUntil = clock + seconds;
}

function drawMascot(dt) {
  let m = moodName;
  if (clock > moodUntil) m = sim.running ? "run" : state.screen === "title" ? "wave" : "idle";
  let face = FACE[m] || FACE.idle;
  if ((m === "idle" || m === "wave") && clock > nextBlink) {
    face = FACE.blink;
    if (clock > nextBlink + 0.12) nextBlink = clock + 2.5 + Math.random() * 3;
  }
  setAttr(parts["eye-l"], "d", face.l);
  setAttr(parts["eye-r"], "d", face.r);
  setAttr(parts.mouth, "d", face.m);
  for (const eye of [parts["eye-l"], parts["eye-r"]]) {
    setAttr(eye, "fill", face.fill ? "#7ef9ff" : "none");
    setAttr(eye, "stroke", face.fill ? "none" : "#7ef9ff");
  }
  setAttr(parts.bulb, "fill", m === "run" && Math.floor(clock * 6) % 2 ? "#fff3b0" : "#ff8a5c");
  if (reducedMotion) return;
  let x = 0;
  let y = 0;
  if (m === "happy") y = -Math.abs(Math.sin(clock * 11)) * 9;
  if (m === "shock") x = (Math.random() - 0.5) * 5;
  if (m === "sad") y = 3;
  setAttr(parts.mascot, "transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  const wave = m === "wave" || m === "happy" ? -40 + Math.sin(clock * 7) * 30 : 0;
  setAttr(parts["wave-arm"], "transform", `rotate(${wave.toFixed(1)} 76 366)`);
}

// ---------- effects ----------

export function burnFx() {
  mood("shock", 2.2);
  if (reducedMotion) return;
  const cab = byId("stage");
  cab.classList.remove("burn");
  void cab.offsetWidth;
  cab.classList.add("burn");
  const c = svgToScreen(150, 160);
  sparks(c.x, c.y, 70);
  for (let i = 0; i < 8; i++) setTimeout(() => smoke(c.x, c.y - 20, true), i * 70);
}

// ---------- the frame loop ----------

const lerpColor = (a, b, k) => {
  const pa = a.match(/\w\w/g).map((h) => parseInt(h, 16));
  const pb = b.match(/\w\w/g).map((h) => parseInt(h, 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * k)).join(",")})`;
};

let last = performance.now();
let rotor = 0;
let needleDeg = 0;
let smokeTimer = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;
  advance(dt);

  const m = sim.m;
  const rpm = Math.max(0, m.w * RPM);
  const amps = Math.abs(m.I);
  const watts = heatWatts(m);
  humSet(rpm, amps, sim.running);

  // Rotor: follows the torque sounds while they play, otherwise the motor.
  const playing = curvePlayback.active;
  if (playing) {
    const p = clamp((audioTime() - playing.start) / playing.dur, 0, 1);
    rotor = playing.rocks ? 0.6 * Math.sin(p * 2 * TAU) : p * 2 * TAU;
  } else {
    const idle = state.screen === "title" ? 0.7 : 0;
    rotor += (sim.running ? m.w * 0.02 : idle) * dt;
  }
  if (!reducedMotion) setAttr(parts.rot, "transform", `rotate(${((rotor * 180) / Math.PI) % 360} 150 160)`);

  // Coils glow with current.
  const hot = clamp(amps / 6, 0, 1);
  for (const glow of [parts.glow1, parts.glow2]) setAttr(glow, "opacity", (hot * 0.9).toFixed(2));
  for (const coil of [parts.coil1, parts.coil2]) setAttr(coil, "fill", lerpColor("#c86a2c", "#ffe08a", hot));

  // Sparks at the brushes, more of them the faster it spins.
  const v = clamp(rpm / 6000, 0, 1.5);
  sparkLines.forEach((line) => {
    const on = !reducedMotion && sim.running && rpm > 300 && Math.random() < 0.15 + v * 0.5;
    setAttr(line, "opacity", on ? 1 : 0);
    if (on) setAttr(line, "transform", `rotate(${Math.random() * 360} 150 160)`);
  });

  // Smoke when the winding runs hot.
  smokeTimer -= dt;
  if (sim.running && watts > 25 && smokeTimer <= 0 && !reducedMotion) {
    const c = svgToScreen(150, 120);
    smoke(c.x, c.y, watts > 50);
    smokeTimer = watts > 50 ? 0.08 : 0.18;
  }

  // Gauges. The needle springs toward its target.
  const target = (clamp(rpm, 0, 6000) / 6000) * 180;
  needleDeg += (target - needleDeg) * Math.min(1, dt * 12);
  setAttr(parts.needle, "transform", `rotate(${needleDeg.toFixed(2)} ${TACH.x} ${TACH.y})`);
  parts["rpm-text"].textContent = (Math.round(rpm / 10) * 10).toLocaleString("en-GB");
  if (sim.band) {
    const [a, b] = [tachPoint(sim.band[0]), tachPoint(sim.band[1])];
    setAttr(
      parts.band,
      "d",
      `M${a[0].toFixed(1)} ${a[1].toFixed(1)}A${TACH.r} ${TACH.r} 0 0 1 ${b[0].toFixed(1)} ${b[1].toFixed(1)}`,
    );
  } else setAttr(parts.band, "d", "");
  const over = sim.limit && amps > sim.limit;
  setAttr(parts["amp-fill"], "width", ((Math.min(amps, 7) / 7) * 240).toFixed(1));
  setAttr(parts["amp-fill"], "fill", over ? "#ff4d4d" : "#ff8a5c");
  parts["amp-text"].textContent = `${amps.toFixed(1)} A`;
  if (sim.limit) {
    const x = 300 + (Math.min(sim.limit, 7) / 7) * 240;
    setAttr(parts["amp-limit"], "x1", x);
    setAttr(parts["amp-limit"], "x2", x);
    setAttr(parts["amp-limit"], "opacity", 1);
  } else setAttr(parts["amp-limit"], "opacity", 0);
  setAttr(parts["heat-fill"], "width", ((Math.min(watts, 80) / 80) * 240).toFixed(1));
  setAttr(parts["heat-fill"], "fill", lerpColor("#f6c445", "#ff3b1f", clamp(watts / 40, 0, 1)));
  parts["heat-text"].textContent = `${Math.round(watts)} W`;

  drawScene(dt, v, m);
  drawMascot(dt);
  requestAnimationFrame(frame);
}

function drawScene(dt, v, m) {
  if (reducedMotion) {
    // No continuous motion: show each state as a still picture instead.
    show(parts.sand, terrain && !m.locked && m.load > 0.3 * m.K);
    show(parts.rock, terrain && m.locked);
    boxes.forEach((box, i) => setAttr(box, "transform", `translate(${40 + i * 120} 0)`));
    if (sim.running) {
      armAngle = m.w > 0 ? 40 : -6;
      crateX = m.locked ? 0 : 120;
    }
    setAttr(parts["arm-link"], "transform", `rotate(${-armAngle} 250 392)`);
    setAttr(parts.crate, "transform", `translate(${crateX} 0)`);
    return;
  }
  const idle = state.screen === "title" ? 0.25 : 0;
  const moving = sim.running ? v : idle;
  const jitter = (k) => (Math.random() - 0.5) * k;

  if (scene === "belt") {
    beltX += moving * 240 * dt;
    setAttr(parts["belt-dash"], "stroke-dashoffset", (-beltX).toFixed(1));
    boxes.forEach((box, i) => setAttr(box, "transform", `translate(${(((beltX + i * 120) % 360) - 18).toFixed(1)} 0)`));
    for (const roller of [parts["roller-a"], parts["roller-b"]]) {
      const [cx] = roller === parts["roller-a"] ? [150] : [510];
      setAttr(roller, "transform", `rotate(${((beltX / 16) * 180) / Math.PI} ${cx} 384)`);
    }
  }

  const scrolls = scene === "rover" || scene === "dog" || (scene === "push" && sim.running && !m.locked);
  if (scrolls) groundX += moving * 260 * dt;
  setAttr(parts.ground, "stroke-dashoffset", groundX.toFixed(1));
  const sandy = terrain && !m.locked && m.load > 0.3 * m.K;
  show(parts.sand, sandy);
  if (sandy) setAttr(parts.sand, "transform", `translate(${(-(groundX % 12)).toFixed(1)} 0)`);
  show(parts.rock, terrain && m.locked);

  if (scene === "rover") {
    const spinDeg = ((groundX / 14) * 180) / Math.PI;
    setAttr(parts["wheel-a"], "transform", `rotate(${spinDeg.toFixed(1)} 264 390)`);
    setAttr(parts["wheel-b"], "transform", `rotate(${spinDeg.toFixed(1)} 326 390)`);
    const shake = m.locked && sim.running ? jitter(3 * Math.min(1, Math.abs(m.I) / 4)) : 0;
    setAttr(
      parts.rover,
      "transform",
      `translate(${shake.toFixed(1)} ${(Math.sin(clock * 22) * moving * 1.5).toFixed(1)})`,
    );
  }

  if (scene === "dog") {
    if (!m.locked) legPhase += moving * 16 * dt;
    const swing = m.locked && sim.running ? 0 : 28 * Math.min(1, moving * 2);
    const hips = [234, 254, 288, 308];
    legs.forEach((leg, i) => {
      const a =
        m.locked && sim.running ? 25 : Math.sin(legPhase + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * swing;
      setAttr(leg, "transform", `rotate(${a.toFixed(1)} ${hips[i]} 368)`);
    });
    const shake = m.locked && sim.running ? jitter(3 * Math.min(1, Math.abs(m.I) / 4)) : 0;
    setAttr(
      parts["dog-body"],
      "transform",
      `translate(${shake.toFixed(1)} ${(Math.abs(Math.sin(legPhase)) * -2).toFixed(1)})`,
    );
  }

  if (scene === "push") {
    if (m.locked) crateX = 0;
    else if (sim.running) crateX += moving * 200 * dt;
    const effort = m.locked && sim.running ? jitter(3 * Math.min(1, Math.abs(m.I) / 4)) : 0;
    setAttr(parts["push-bot"], "transform", `translate(${effort.toFixed(1)} 0)`);
    setAttr(parts.crate, "transform", `translate(${crateX.toFixed(1)} ${effort ? jitter(1).toFixed(1) : 0})`);
    setAttr(parts.crate, "opacity", clamp(1 - (crateX - 160) / 80, 0, 1).toFixed(2));
  }

  if (scene === "arm") {
    let goal = armAngle;
    if (sim.running) goal = m.w > 0 ? 40 : -6;
    armAngle += (goal - armAngle) * Math.min(1, dt * (m.w > 0 ? 1.6 : 4));
    const strain = sim.running && m.w === 0 ? jitter(2.5) : 0;
    setAttr(parts["arm-link"], "transform", `rotate(${(-armAngle + strain).toFixed(1)} 250 392)`);
  }
}

export function startStage() {
  setScene("belt");
  requestAnimationFrame(frame);
}
