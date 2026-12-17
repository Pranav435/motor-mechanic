// Small helpers shared by every module.

export const $ = (sel) => document.querySelector(sel);
export const $$ = (sel) => [...document.querySelectorAll(sel)];

export const RPM = 60 / (2 * Math.PI); // multiply rad/s by this to get rpm
export const TAU = 2 * Math.PI;

export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Numbers the way a person reads them aloud: "4,500", "1.5", "0.06".
export const nf = (x, digits = 2) =>
  Number(Number(x).toFixed(digits)).toLocaleString("en-GB", { maximumFractionDigits: digits });
export const whole = (x) => Math.round(x).toLocaleString("en-GB");
export const rpm10 = (w) => Math.round((w * RPM) / 10) * 10;
export const coins = (n) => `${n} ${Math.abs(n) === 1 ? "coin" : "coins"}`;
export const newtonMetres = (x) => `${nf(x)} newton-metre${Math.abs(x - 1) < 1e-9 ? "" : "s"}`;

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export const el = (tag, props) => Object.assign(document.createElement(tag), props || {});
export const button = (text, onClick, className = "b") =>
  el("button", { type: "button", className, textContent: text, onclick: onClick });

// State several modules read and write.
// gen goes up whenever the player leaves a screen, so late results from an
// abandoned run can tell they're stale and stay quiet.
export const state = { busy: false, gen: 0, screen: "title", throttle: null };

// Write to a live region. Clearing it first makes screen readers announce
// the new text even when it matches the old.
export function announce(sel, text) {
  const region = $(sel);
  region.textContent = "";
  setTimeout(() => {
    region.textContent = text;
  }, 60);
}

export const focusLater = (sel) =>
  requestAnimationFrame(() => {
    const target = $(sel);
    if (target) target.focus();
  });
