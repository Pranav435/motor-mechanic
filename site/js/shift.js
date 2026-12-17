// A shift is a run of contracts. Each contract draws its own controls, and
// the player gets paid (or not) when it closes.

import { $, el, button, coins, announce, focusLater, state, reducedMotion } from "./util.js";
import { sfx } from "./audio.js";
import { stopMotor, sim } from "./motor.js";
import { setScene, mood } from "./stage.js";
import { coinBurst, floatText } from "./fx.js";

export const shift = { list: [], i: 0, coins: 0, max: 0, contract: null, streak: 0 };
let onFinish = null;
let shown = 0; // the purse counts up to the real total

// ---------- form pieces contracts use ----------

let uid = 0;

export function numberField(box, label) {
  const wrap = el("div", { className: "num" });
  const id = `field-${++uid}`;
  const input = el("input", { id, type: "text", inputMode: "decimal", autocomplete: "off" });
  wrap.append(el("label", { htmlFor: id, textContent: label }), input);
  box.append(wrap);
  return () => {
    const v = parseFloat(input.value.replace(/[^0-9.\-]/g, ""));
    return Number.isNaN(v) ? null : v;
  };
}

export function choice(box, legend, options) {
  const set = el("fieldset");
  const grid = el("div", { className: "chips" });
  const name = `choice-${++uid}`;
  set.append(el("legend", { textContent: legend }));
  options.forEach((o, i) => {
    const label = el("label");
    label.append(el("input", { type: "radio", name, value: i, checked: i === 0 }), document.createTextNode(o.label));
    grid.append(label);
  });
  set.append(grid);
  box.append(set);
  return () => options[+set.querySelector("input:checked").value];
}

// Buttons that do nothing once the contract is closed or while the motor runs.
export function actions(box, list) {
  const row = el("div", { className: "btns" });
  for (const [text, fn, className] of list) {
    row.append(
      button(
        text,
        async () => {
          const c = shift.contract;
          if (state.busy || !c || c.done) return;
          state.busy = true;
          try {
            await fn();
          } finally {
            state.busy = false;
          }
        },
        className || "b",
      ),
    );
  }
  box.append(row);
}

// ---------- money ----------

function drawPurse() {
  $("#purse-of").textContent = `best possible ${shift.max}`;
  $("#shift-meter").style.width = `${Math.max(0, Math.min(1, shift.coins / shift.max)) * 100}%`;
  const from = shown;
  const to = shift.coins;
  const t0 = performance.now();
  const tick = (now) => {
    const k = reducedMotion ? 1 : Math.min(1, (now - t0) / 500);
    shown = Math.round(from + (to - from) * k);
    $("#purse").textContent = coins(shown);
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function pay(n) {
  shift.coins += n;
  if (n > 0) {
    sfx.coin();
    coinBurst($("#result"), $("#purse"), Math.min(14, 4 + Math.round(n / 4)));
    floatText(`+${n}`, $("#purse"), "gain");
    mood("happy", 2.2);
  }
  drawPurse();
}

export function spend(n) {
  shift.coins -= n;
  sfx.spend();
  floatText(`-${n}`, $("#purse"), "loss");
  drawPurse();
}

export const note = (text) => announce("#result", text);

// Close the contract and say how it went. kind is "win", "fail" or "even".
export function close(text, kind = "even") {
  shift.contract.done = true;
  if (kind === "fail") mood("sad", 2.4);
  const result = $("#result");
  result.className = `say ${kind}`;
  announce("#result", `${text} Shift total: ${coins(shift.coins)}.`);
  drawPurse();
  const last = shift.i >= shift.list.length - 1;
  $("#next-contract").textContent = last ? "Finish the shift" : "Next contract";
  $("#next-contract").hidden = false;
}

// ---------- running a shift ----------

export function startShift(job, finish) {
  onFinish = finish;
  shift.list = job.shift();
  shift.i = 0;
  shift.coins = 0;
  shift.streak = 0;
  shown = 0;
  shift.max = shift.list.reduce((sum, c) => sum + c.max, 0);
  shift.intro = job.intro;
  $("#train").hidden = true;
  $("#shift").hidden = false;
  $("#back-to-training").hidden = !job.steps.length;
  for (const id of ["#next-job", "#read-log", "#retry"]) $(id).hidden = true;
  $("#stars").textContent = "";
  renderContract();
}

function renderContract() {
  state.gen++;
  state.busy = false;
  stopMotor();
  const c = shift.list[shift.i];
  shift.contract = c;
  c.done = false;
  setScene(c.scene, c.sceneOptions || {});
  if (c.onShow) c.onShow();
  $("#contract-title").textContent = `Contract ${shift.i + 1} of ${shift.list.length}: ${c.title}`;
  $("#contract-brief").textContent = (shift.i === 0 ? `${shift.intro} ` : "") + c.brief;
  const box = $("#contract-box");
  box.innerHTML = "";
  c.render(box);
  $("#result").textContent = "";
  $("#result").className = "say";
  $("#next-contract").hidden = true;
  drawPurse();
  focusLater("#contract-title");
}

$("#next-contract").onclick = () => {
  if (shift.i >= shift.list.length - 1) {
    stopMotor();
    sim.band = sim.limit = null;
    onFinish(Math.max(0, shift.coins), shift.max);
  } else {
    shift.i++;
    renderContract();
  }
};
