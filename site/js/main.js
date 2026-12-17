// Screens, training, progress and the job board.

import { $, $$, el, button, coins, nf, announce, focusLater, state } from "./util.js";
import { audio, sfx } from "./audio.js";
import { stopMotor, sim } from "./motor.js";
import { startStage, setScene, mood } from "./stage.js";
import { confetti } from "./fx.js";
import { startShift } from "./shift.js";
import { JOBS } from "./jobs.js";

// ---------- progress, kept in this browser only ----------

const KEY = "motor-mechanic-v3";
let progress = { stars: {}, best: {} };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || "null");
  if (saved && saved.stars) progress = saved;
} catch {
  // Private browsing or storage turned off: play without saving.
}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // ignore
  }
};

const MAX_STARS = JOBS.length * 3;
const starCount = () => Object.values(progress.stars).reduce((a, b) => a + b, 0);
const banked = () => Object.values(progress.best).reduce((a, b) => a + b, 0);
const RANKS = [
  [0, "Apprentice"],
  [5, "Bench tech"],
  [11, "Workshop lead"],
  [18, "Motor whisperer"],
];
const rank = (n) => RANKS.filter((r) => n >= r[0]).pop()[1];
const unlocked = (i) => i === 0 || progress.stars[JOBS[i - 1].id] > 0;

function drawHud() {
  $("#hud-coins").textContent = coins(banked());
  $("#hud-stars").textContent = `${starCount()} of ${MAX_STARS} stars`;
  $("#hud-rank").textContent = rank(starCount());
  $("#hud-spoken").textContent =
    `${coins(banked())} banked. ${starCount()} of ${MAX_STARS} stars. Rank: ${rank(starCount())}.`;
}

// ---------- screens ----------

let current = 0;

function show(id, { focus = true } = {}) {
  for (const panel of $$(".screen")) panel.hidden = panel.id !== `screen-${id}`;
  state.screen = id;
  document.body.dataset.screen = id;
  if (id !== "job") {
    state.gen++;
    stopMotor();
    sim.band = sim.limit = null;
    setScene("belt");
  }
  if (focus) focusLater(`#screen-${id} h1, #screen-${id} h2`);
}

function title(focus = true) {
  $("#play").textContent = starCount() ? "Continue" : "Start";
  show("title", { focus });
}

function board() {
  const list = $("#jobs");
  list.innerHTML = "";
  JOBS.forEach((job, i) => {
    const s = progress.stars[job.id] || 0;
    const b = el("button", { type: "button", className: "b ghost job", disabled: !unlocked(i) });
    const name = el("span", { textContent: `Job ${i + 1}: ${job.name}` });
    const shown = el("span", { className: "star-row", textContent: "★".repeat(s) + "☆".repeat(3 - s) });
    shown.setAttribute("aria-hidden", "true");
    const spoken = el("span", {
      className: "sr",
      textContent: !unlocked(i)
        ? ", locked"
        : s
          ? `, ${s} ${s === 1 ? "star" : "stars"}, best ${coins(progress.best[job.id] || 0)}`
          : "",
    });
    b.append(name, shown, spoken);
    b.onclick = () => startJob(i);
    const li = el("li");
    li.append(b);
    list.append(li);
  });
  const done = JOBS.filter((j) => progress.stars[j.id]).length;
  $("#board-summary").textContent =
    `${done} of ${JOBS.length} jobs done. ${coins(banked())} banked, ${starCount()} of ${MAX_STARS} stars. Rank: ${rank(starCount())}.`;
  show("board");
}

function logbook() {
  const list = $("#log");
  list.innerHTML = "";
  JOBS.forEach((job, i) => {
    const li = el("li");
    if (progress.stars[job.id]) {
      li.textContent = `${job.name}. ${job.lesson}${job.pages === "all" ? "" : ` PDF pages ${job.pages}.`}`;
    } else {
      li.className = "locked";
      li.textContent = `Finish job ${i + 1} to open this page.`;
    }
    list.append(li);
  });
  show("log");
}

// ---------- a job: training, then the shift ----------

let step = 0;

function startJob(i) {
  current = i;
  state.gen++;
  state.busy = false;
  stopMotor();
  const job = JOBS[i];
  setScene(job.scene, job.sceneOptions || {});
  $("#job-kicker").textContent = `Job ${i + 1} of ${JOBS.length}`;
  $("#job-title").textContent = job.name;
  show("job", { focus: false });
  if (job.steps.length) {
    step = 0;
    $("#train").hidden = false;
    $("#shift").hidden = true;
    drawStep();
  } else {
    beginShift();
  }
  focusLater("#job-title");
}

function drawStep() {
  const job = JOBS[current];
  const s = job.steps[step];
  $("#train-title").textContent = `Training, ${step + 1} of ${job.steps.length}`;
  $("#train-text").textContent = s.text;
  $("#train-dots").innerHTML = job.steps
    .map((_, i) => `<i class="${i < step ? "done" : i === step ? "now" : ""}"></i>`)
    .join("");
  const tools = $("#train-tools");
  tools.innerHTML = "";
  state.throttle = null;
  if (s.throttle) {
    const wrap = el("div", { className: "slider" });
    const top = el("div");
    const label = el("label", { htmlFor: "throttle", textContent: "Throttle" });
    const readout = el("span");
    readout.setAttribute("aria-hidden", "true");
    const range = el("input", { type: "range", id: "throttle", min: 0, max: 12, step: 0.5, value: 6 });
    const update = () => {
      readout.textContent = `${nf(+range.value, 1)} V`;
      range.setAttribute("aria-valuetext", `${nf(+range.value, 1)} volts`);
    };
    range.addEventListener("input", update);
    update();
    top.append(label, readout);
    wrap.append(top, range);
    tools.append(wrap);
    state.throttle = range;
  }
  for (const [label, fn] of s.demos || []) {
    tools.append(
      button(
        label,
        async () => {
          if (state.busy) return;
          state.busy = true;
          const gen = state.gen;
          announce("#train-result", "");
          try {
            const said = await fn();
            if (gen === state.gen && said) announce("#train-result", said);
          } finally {
            state.busy = false;
          }
        },
        "b ghost",
      ),
    );
  }
  $("#train-result").textContent = "";
  const last = step === job.steps.length - 1;
  $("#train-next").textContent = last ? "Start the shift" : "Next";
  $("#train-back").hidden = step === 0;
  $("#train-skip").hidden = !progress.stars[job.id] || last;
}

function moveStep(by) {
  state.gen++;
  state.busy = false;
  stopMotor();
  sim.band = sim.limit = null;
  step += by;
  if (step >= JOBS[current].steps.length) {
    beginShift();
    return;
  }
  step = Math.max(0, step);
  drawStep();
  focusLater("#train-title");
}

function beginShift() {
  startShift(JOBS[current], endShift);
}

function endShift(earned, max) {
  const job = JOBS[current];
  const ratio = earned / max;
  const s = ratio >= 0.85 ? 3 : ratio >= 0.6 ? 2 : ratio >= 0.4 ? 1 : 0;
  const previous = progress.best[job.id] || 0;
  const firstPass = s > 0 && !progress.stars[job.id];
  if (s > (progress.stars[job.id] || 0)) progress.stars[job.id] = s;
  if (earned > previous) progress.best[job.id] = earned;
  save();
  drawHud();
  $("#contract-box").innerHTML = "";
  $("#contract-brief").textContent = "";
  $("#next-contract").hidden = true;
  $("#contract-title").textContent = "Shift over";
  $("#retry").hidden = false;
  const result = $("#result");
  if (s) {
    setTimeout(() => sfx.fanfare(), 200);
    mood("happy", 4);
    if (s === 3) confetti(140);
    $("#stars").innerHTML = "<span>★</span>".repeat(s) + "☆".repeat(3 - s);
    result.className = "say win";
    const everything = firstPass && JOBS.every((j) => progress.stars[j.id]);
    announce(
      "#result",
      `Shift over: you made ${coins(earned)} out of a possible ${max}. ${s} ${s === 1 ? "star" : "stars"}.${previous && earned > previous ? " New best!" : ""}${firstPass ? " New logbook page." : ""}${everything ? " That was the last job. You've run the whole workshop." : ""}`,
    );
    $("#next-job").hidden = current >= JOBS.length - 1;
    $("#read-log").hidden = false;
  } else {
    sfx.fail();
    mood("sad", 3);
    result.className = "say fail";
    announce(
      "#result",
      `Shift over: ${coins(earned)} out of a possible ${max}. You need ${Math.ceil(max * 0.4)} to pass. Work it again: the contracts change every time.`,
    );
  }
  focusLater("#contract-title");
}

// ---------- wiring ----------

$("#home").onclick = () => title();
$("#play").onclick = () => {
  audio();
  sfx.click();
  const i = JOBS.findIndex((job, j) => unlocked(j) && !progress.stars[job.id]);
  if (i < 0) board();
  else startJob(i);
};
for (const id of ["#to-board", "#log-board", "#job-board"]) $(id).onclick = board;
for (const id of ["#to-log", "#board-log", "#read-log"]) $(id).onclick = logbook;
$("#train-next").onclick = () => moveStep(1);
$("#train-back").onclick = () => moveStep(-1);
$("#train-skip").onclick = beginShift;
$("#back-to-training").onclick = () => {
  state.gen++;
  state.busy = false;
  stopMotor();
  step = 0;
  $("#train").hidden = false;
  $("#shift").hidden = true;
  setScene(JOBS[current].scene, JOBS[current].sceneOptions || {});
  drawStep();
  focusLater("#train-title");
};
$("#retry").onclick = beginShift;
$("#next-job").onclick = () => startJob(current + 1);

drawHud();
startStage();
title(false);
