// Particles on a canvas laid over the whole page: coins, confetti, sparks
// and smoke. All of it is decoration. The canvas is hidden from screen
// readers, and none of it runs when the player prefers reduced motion.

import { reducedMotion, el } from "./util.js";

const canvas = document.getElementById("fx");
const g = canvas.getContext("2d");
let parts = [];
let running = false;
let dpr = 1;

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
}
addEventListener("resize", resize);
resize();

const center = (elem) => {
  const r = elem.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

function loop(last) {
  running = true;
  requestAnimationFrame((now) => {
    const dt = Math.min(0.05, (now - last) / 1000) || 0.016;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter((p) => (p.life -= dt) > 0);
    for (const p of parts) p.draw(p, dt);
    if (parts.length) loop(now);
    else {
      running = false;
      g.clearRect(0, 0, innerWidth, innerHeight);
    }
  });
}
function add(p) {
  if (reducedMotion) return;
  parts.push(p);
  if (!running) loop(performance.now());
}

// Coins fly in an arc from one element to another.
export function coinBurst(fromElem, toElem, count = 8) {
  if (!fromElem || !toElem) return;
  const a = center(fromElem);
  const b = center(toElem);
  for (let i = 0; i < count; i++) {
    const delay = i * 0.05;
    const lift = 80 + Math.random() * 80;
    const sx = a.x + (Math.random() - 0.5) * 60;
    add({
      life: 0.9 + delay,
      total: 0.9 + delay,
      draw(p) {
        const k = Math.min(1, Math.max(0, (p.total - p.life - delay) / 0.9));
        if (k <= 0) return;
        const e = k * k * (3 - 2 * k);
        const x = sx + (b.x - sx) * e;
        const y = a.y + (b.y - a.y) * e - Math.sin(Math.PI * e) * lift;
        const squash = Math.abs(Math.cos(k * 14));
        g.fillStyle = "#e0a100";
        g.beginPath();
        g.ellipse(x, y, 8 * (0.35 + 0.65 * squash), 8, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#ffe48a";
        g.beginPath();
        g.ellipse(x - 2, y - 2, 3 * (0.35 + 0.65 * squash), 3, 0, 0, Math.PI * 2);
        g.fill();
      },
    });
  }
}

const CONFETTI = ["#f6c445", "#ff8a5c", "#2f5d8a", "#c8372d", "#7ef9ff", "#ffffff"];
export function confetti(count = 120) {
  for (let i = 0; i < count; i++) {
    const p = {
      x: Math.random() * innerWidth,
      y: -20 - Math.random() * innerHeight * 0.4,
      vx: (Math.random() - 0.5) * 80,
      vy: 120 + Math.random() * 160,
      spin: Math.random() * 10,
      a: Math.random() * 6,
      color: CONFETTI[i % CONFETTI.length],
      life: 3.2,
      draw(p, dt) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.a += p.spin * dt;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.a);
        g.globalAlpha = Math.min(1, p.life);
        g.fillStyle = p.color;
        g.fillRect(-5, -3, 10, 6 * Math.abs(Math.cos(p.a * 2)) + 1);
        g.restore();
      },
    };
    add(p);
  }
}

export function sparks(x, y, count = 40) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 150 + Math.random() * 380;
    add({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 120,
      life: 0.5 + Math.random() * 0.5,
      draw(p, dt) {
        p.vy += 700 * dt;
        const x2 = p.x + p.vx * 0.025;
        const y2 = p.y + p.vy * 0.025;
        g.strokeStyle = p.life > 0.4 ? "#fff3b0" : "#ff8a3c";
        g.globalAlpha = Math.min(1, p.life * 2);
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(x2, y2);
        g.stroke();
        g.globalAlpha = 1;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      },
    });
  }
}

export function smoke(x, y, dark = false) {
  add({
    x: x + (Math.random() - 0.5) * 30,
    y,
    r: 6 + Math.random() * 6,
    life: 1.8,
    draw(p, dt) {
      p.y -= 40 * dt;
      p.x += Math.sin(p.life * 4) * 12 * dt;
      p.r += 14 * dt;
      g.globalAlpha = Math.max(0, p.life / 1.8) * 0.45;
      g.fillStyle = dark ? "#3a3a3a" : "#9aa3a8";
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    },
  });
}

// "+25" rising from an element and fading out.
export function floatText(text, nearElem, kind = "gain") {
  if (reducedMotion || !nearElem) return;
  const c = center(nearElem);
  const tag = el("span", { className: `float ${kind}`, textContent: text });
  tag.setAttribute("aria-hidden", "true");
  tag.style.left = `${c.x}px`;
  tag.style.top = `${c.y}px`;
  document.body.append(tag);
  setTimeout(() => tag.remove(), 1200);
}
