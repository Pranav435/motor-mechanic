// A brushed DC motor, simulated in real time.
//
// The model is the one in the PDF, with the winding inductance left out
// because current settles in about a millisecond here:
//
//   volts:  V = I * R + K * w          (K * w is the back EMF)
//   torque: J * dw/dt = K * I - load - CV * w
//
// K is both the torque constant and the speed constant, since they are the
// same number in SI units. w is in rad/s.

import { RPM } from "./util.js";
import { humStart } from "./audio.js";

const CV = 4e-7; // viscous friction, N·m per rad/s. Small enough to ignore in the maths.

export const kFromRpmPerVolt = (rpmPerVolt) => RPM / rpmPerVolt;
export const K_STANDARD = kFromRpmPerVolt(500); // the game's usual motor: 500 rpm per volt

export const newMotor = () => ({
  K: K_STANDARD,
  R: 2, // winding resistance, ohms
  J: 5e-5, // rotor inertia, kg·m²
  w: 0,
  I: 0,
  V: 0,
  load: 0, // load torque, N·m. It always opposes motion, like friction.
  locked: false, // held still: a stall
  target: 3000 / RPM, // speed loop target
  integral: 0,
  vmax: 12, // battery voltage, the most a controller can apply
  ilim: 3, // current loop limit, amps
  vfixed: 6.07, // what the fixed-voltage brain applies
});

// Everything the stage needs to draw the motor and its scene.
export const sim = {
  m: newMotor(),
  mode: null, // null, "open", "speed" or "cascade"
  running: false,
  t: 0,
  step: null,
  stop: false,
  band: null, // [low, high] rpm, drawn on the tachometer
  limit: null, // amps, drawn on the amp meter
};

export function physics(m, dt) {
  m.I = (m.V - m.K * m.w) / m.R;
  if (m.locked) {
    m.w = 0;
    return;
  }
  const torque = m.K * m.I - CV * m.w;
  // Static friction: a load the motor can't beat keeps it still.
  if (m.w === 0 && Math.abs(torque) <= m.load) return;
  const dir = m.w !== 0 ? Math.sign(m.w) : Math.sign(torque);
  const next = m.w + ((torque - m.load * dir) / m.J) * dt;
  if (m.w !== 0 && Math.sign(next) !== Math.sign(m.w) && Math.abs(torque) <= m.load) m.w = 0;
  else m.w = next;
}

// The three brains from the PDF's control ladder.
//   open:    a fixed voltage, nothing measured
//   speed:   a PI speed loop that sets the voltage
//   cascade: a PI speed loop that asks for a current, and an ideal inner
//            current loop that delivers it, capped at ilim
// Both loops stop integrating while saturated, so they don't wind up.
export function control(m, mode, dt) {
  const error = m.target - m.w;
  if (mode === "open") {
    m.V = m.vfixed;
    return;
  }
  if (mode === "speed") {
    let v = 0.0625 * error + 0.25 * (m.integral + error * dt);
    if (Math.abs(v) > m.vmax) v = Math.sign(v) * m.vmax;
    else m.integral += error * dt;
    m.V = v;
    return;
  }
  let amps = 0.075 * error + 0.56 * (m.integral + error * dt);
  if (Math.abs(amps) > m.ilim) amps = Math.sign(amps) * m.ilim;
  else m.integral += error * dt;
  m.V = Math.max(-m.vmax, Math.min(m.vmax, amps * m.R + m.K * m.w));
}

// Advance the simulation by one animation frame, in 0.5 ms steps.
export function advance(dt) {
  if (!sim.running) return;
  const n = Math.max(1, Math.ceil(dt / 5e-4));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    if (sim.mode) control(sim.m, sim.mode, h);
    physics(sim.m, h);
  }
  sim.t += dt;
  if (sim.step) sim.step(sim.t, dt);
}

export function stopMotor() {
  sim.stop = true;
  sim.running = false;
  sim.step = null;
  sim.m = newMotor();
  sim.mode = null;
}

function run(duration, step) {
  return new Promise((resolve) => {
    sim.t = 0;
    sim.stop = false;
    sim.running = true;
    humStart();
    sim.step = (t, dt) => {
      if (step) step(t, dt);
      if (t >= duration || sim.stop) {
        sim.running = false;
        sim.step = null;
        resolve();
      }
    };
  });
}

// Run a motor for a while and resolve with its final state.
// Options: V, K, R, J, vmax, ilim, vfixed, mode, locked, startRpm, duration,
// loadAmps (the current the load needs on this motor), loadTorque, band,
// limit, and step(t, dt) for scripted events.
export async function spin(o) {
  stopMotor();
  const m = sim.m;
  for (const key of ["K", "R", "J", "vmax", "ilim", "vfixed"]) if (o[key] != null) m[key] = o[key];
  m.V = o.V || 0;
  m.load = o.loadTorque != null ? o.loadTorque : (o.loadAmps || 0) * m.K;
  m.locked = !!o.locked;
  sim.mode = o.mode || null;
  if (o.startRpm) m.w = o.startRpm / RPM;
  if (o.mode === "speed") m.integral = 6.07 / 0.25; // start out holding 3,000 rpm on flat ground
  if (o.mode === "cascade") m.integral = 0.03 / 0.56;
  sim.band = o.band || null;
  sim.limit = o.limit || null;
  await run(o.duration || 2.5, o.step);
  return m;
}

export const heatWatts = (m) => m.I * m.I * m.R;
