// P3 Kit, vanilla port. The React kit lives in tisdanidev/persona-uis (p3/src/p3kit);
// this file carries the parts Akechi needs as plain DOM helpers, with no framework:
//   motion preference, <Abyss> + fizz, ScreenTransition, the glass shatter,
//   the day HUD (moon + period), gauges, key hints and the roving light bar.
// The CSS (tokens.css, p3kit.css) is copied from the kit unchanged.

/* ================= motion preference (kit: motion.ts) ================= */

const MOTION_KEY = 'p3-motion';
let pref = 'system';
try {
  const v = localStorage.getItem(MOTION_KEY);
  if (v === 'always' || v === 'reduce') pref = v;
} catch {
  /* storage unavailable */
}
document.documentElement.dataset.p3Motion = pref;

export const getMotionPref = () => pref;

/** 'system' follows prefers-reduced-motion, 'always' animates anyway, 'reduce' forces calm. */
export function setMotionPref(next) {
  pref = next;
  document.documentElement.dataset.p3Motion = next;
  try {
    localStorage.setItem(MOTION_KEY, next);
  } catch {
    /* ignore */
  }
}

/** True when big motion (transitions, bursts, shatter) should be skipped. */
export function reduceMotion() {
  return pref === 'reduce' || (pref === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* ================= tiny helpers ================= */

function el(tag, cls, style) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (style) for (const [k, v] of Object.entries(style)) e.style.setProperty(k, v);
  return e;
}
const SVG = 'http://www.w3.org/2000/svg';

/** CSS cubic-bezier(x1, y1, x2, y2) as a function of t. */
function bezier(x1, y1, x2, y2) {
  const c = (a, b) => (t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  const bx = c(x1, x2);
  const by = c(y1, y2);
  return (x) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (bx(m) < x) lo = m;
      else hi = m;
    }
    return by((lo + hi) / 2);
  };
}

/** Animates 0→1 over `ms`, calling onUpdate(eased t). Returns stop(). */
function tween(ms, ease, onUpdate, onComplete) {
  const t0 = performance.now();
  let raf = 0;
  const frame = (now) => {
    const t = Math.min(1, (now - t0) / ms);
    onUpdate(ease(t));
    if (t < 1) raf = requestAnimationFrame(frame);
    else onComplete?.();
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

/* ================= abyss + fizz (kit: Abyss.tsx) ================= */

let abyssEl = null;
let burstEl = null;
let burstTimer = 0;

/** Fixed decorative background: light rays, water caustics and rising bubbles. */
export function abyss(bubbles = 22) {
  const root = el('div', 'p3-abyss');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `<div class="p3-abyss__caustics"><svg width="100%" height="100%">
    <filter id="p3-caustic" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves="2" seed="4"/>
      <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 0 0 0 0"/>
      <feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0 .9 0 0 0 0 .5 0 0"/></feComponentTransfer>
      <feGaussianBlur stdDeviation="1.2"/>
    </filter><rect width="100%" height="100%" filter="url(#p3-caustic)"/></svg></div>
    <div class="p3-abyss__rays"></div>`;
  let s = 7; // deterministic pseudo-random, as in the kit
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < bubbles; i++) {
    root.append(
      el('span', 'p3-bubble', {
        '--x': `${rnd() * 100}%`,
        '--size': `${4 + rnd() * 14}px`,
        '--dur': `${9 + rnd() * 12}s`,
        '--delay': `${-rnd() * 20}s`,
        '--sway': `${(rnd() - 0.5) * 50}px`,
      }),
    );
  }
  burstEl = el('div');
  root.append(burstEl);
  abyssEl = root;
  return root;
}

/** A burst of fast bubbles up through the abyss. Each burst replaces the last. */
export function fizz(amount = 36) {
  if (reduceMotion() || !abyssEl) return;
  burstEl.replaceChildren(
    ...Array.from({ length: amount }, () =>
      el('span', 'p3-bubble p3-bubble--fizz', {
        '--x': `${Math.random() * 100}%`,
        '--size': `${4 + Math.random() * 14}px`,
        '--dur': `${0.7 + Math.random() * 0.7}s`,
        '--delay': `${Math.random() * 0.18}s`,
        '--sway': `${(Math.random() - 0.5) * 40}px`,
      }),
    ),
  );
  clearTimeout(burstTimer);
  burstTimer = setTimeout(() => burstEl.replaceChildren(), 1700);
}

/* ================= screen transition (kit: ScreenTransition.tsx, after tisdanidev/sona) ================= */

const lag = (t, by = 0.18) => Math.max(0, (t - by) / (1 - by));
const easeOut = (t) => 1 - (1 - t) ** 3;
const f1 = (n) => n.toFixed(1);
const poly = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f1(x)},${f1(y)}`).join('') + 'Z';
const circle = (cx, cy, r) => (r <= 0 ? '' : `M${f1(cx - r)},${f1(cy)}a${f1(r)},${f1(r)} 0 1,0 ${f1(r * 2)},0a${f1(r)},${f1(r)} 0 1,0 ${f1(-r * 2)},0Z`);

function blot(w, h, detail) {
  const n = [40, 72, 120][detail];
  const cx = w * (0.35 + Math.random() * 0.3);
  const cy = h * (0.4 + Math.random() * 0.3);
  const R = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
  const shape = (p, reverse = false) => {
    const amp = 0.07 * R;
    const spin = p * 0.7 * Math.PI;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = ((reverse ? n - i : i) / n) * Math.PI * 2;
      const r = Math.max(0, p * (R + amp) + amp * p * Math.sin(7 * (a - spin)));
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return poly(pts);
  };
  const full = `M0,0H${w}V${h}H0Z`;
  return {
    cover: (t) => ({ lead: shape(Math.min(1, t * 1.1)), chase: shape(lag(t)) }),
    reveal: (t) => full + shape(easeOut(t), true),
  };
}

const wipe = (fromLeft) => (w, h) => {
  const s = h * 0.3;
  const X = (x) => (fromLeft ? x : w - x);
  const covered = (e) => [[X(-20), 0], [X(e + s), 0], [X(e), h], [X(-20), h]];
  const edge = (t) => -s + t * (w + s);
  return {
    cover: (t) => ({ lead: poly(covered(edge(Math.min(1, t * 1.08)))), chase: poly(covered(edge(lag(t)))) }),
    reveal: (t) => {
      const e = edge(easeOut(t));
      return poly([[X(e + s), 0], [X(w + 20), 0], [X(w + 20), h], [X(e), h]]);
    },
  };
};

function wave(w, h, detail) {
  const n = [16, 32, 48][detail];
  const A = h * 0.05;
  const k = (Math.PI * 2) / (w * (0.7 + Math.random() * 0.4));
  const surface = (y, phase) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * w;
      pts.push([x, y + A * Math.sin(k * x + phase) + A * 0.4 * Math.sin(k * 2.3 * x - phase * 1.7)]);
    }
    return pts;
  };
  const fromTop = (p) => poly([[-10, -10], ...surface(-A * 2 + p * (h + A * 4), p * 6), [w + 10, -10]]);
  return {
    cover: (t) => ({ lead: fromTop(Math.min(1, t * 1.1)), chase: fromTop(lag(t, 0.22)) }),
    reveal: (t) => poly([...surface(-A * 2 + easeOut(t) * (h + A * 4), 6 + t * 5), [w + 10, h + 10], [-10, h + 10]]),
  };
}

function bubbles(w, h) {
  const cols = Math.max(4, Math.round(w / 140));
  const cell = w / cols;
  const rows = Math.ceil(h / cell) + 1;
  const Rmax = cell * 1.2;
  const list = Array.from({ length: cols * rows + 1 }, (_, i) => ({
    x: (i % cols) * cell + cell / 2 + (Math.random() - 0.5) * cell * 0.5,
    y: Math.floor(i / cols) * cell + cell / 2 + (Math.random() - 0.5) * cell * 0.5,
    delay: (1 - Math.floor(i / cols) / rows) * 0.35 + Math.random() * 0.12,
  }));
  const grow = (t, d) => easeOut(Math.min(1, Math.max(0, (t - d) / 0.5)));
  return {
    cover: (t) => ({
      lead: list.map((b) => circle(b.x, b.y, grow(Math.min(1, t * 1.1), b.delay) * Rmax)).join(''),
      chase: list.map((b) => circle(b.x, b.y, grow(lag(t), b.delay) * Rmax)).join(''),
    }),
    reveal: (t) => list.map((b) => circle(b.x, b.y, (1 - grow(t, b.delay * 0.8)) * Rmax)).join(''),
  };
}

function slabs(w, h) {
  const n = 4;
  const bandH = h / n;
  const s = bandH * 0.6;
  const band = (i, p, leaving) => {
    const fromLeft = i % 2 === 0;
    const y0 = i * bandH - 2;
    const y1 = (i + 1) * bandH + 2;
    const span = (w + 2 * s) * p;
    let a, b;
    if (!leaving) [a, b] = fromLeft ? [-s, -s + span] : [w + s - span, w + s];
    else [a, b] = fromLeft ? [-s + span, w + s] : [-s, w + s - span];
    return poly([[a + s, y0], [b + s, y0], [b, y1], [a, y1]]);
  };
  const stagger = (t, i) => easeOut(Math.min(1, Math.max(0, (t - i * 0.08) / 0.76)));
  const all = (f) => Array.from({ length: n }, (_, i) => f(i)).join('');
  return {
    cover: (t) => ({
      lead: all((i) => band(i, stagger(Math.min(1, t * 1.1), i), false)),
      chase: all((i) => band(i, stagger(lag(t), i), false)),
    }),
    reveal: (t) => all((i) => band(i, stagger(t, i), true)),
  };
}

const EFFECTS = [blot, wipe(true), wipe(false), wave, bubbles, slabs];
let lastEffect = -1;
const coverEase = bezier(0.5, 0, 0.75, 0.3); // accelerates into the cover
const linear = (t) => t;

let tSvg = null;
let tLead = null;
let tChase = null;
let stopRun = null;

/**
 * Plays the cover/reveal screen transition. Swap the screen in `onCovered`
 * (nothing is visible then) and move focus in `onDone`. A new run interrupts
 * the one in flight. Reduced motion swaps instantly.
 */
export function screenTransition({ onCovered, onDone }) {
  stopRun?.();
  if (reduceMotion()) {
    onCovered();
    onDone?.();
    return;
  }
  if (!tSvg) {
    tSvg = document.createElementNS(SVG, 'svg');
    tSvg.setAttribute('class', 'p3-transition');
    tSvg.setAttribute('aria-hidden', 'true');
    tLead = document.createElementNS(SVG, 'path');
    tLead.setAttribute('class', 'p3-transition__lead');
    tChase = document.createElementNS(SVG, 'path');
    tChase.setAttribute('class', 'p3-transition__chase');
    tSvg.append(tLead, tChase);
    document.body.append(tSvg);
  }
  const w = innerWidth;
  const h = innerHeight;
  const detail = w * h > 1_500_000 ? 2 : 1;
  tSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  tSvg.style.display = 'block';
  let i = Math.floor(Math.random() * EFFECTS.length);
  if (i === lastEffect) i = (i + 1) % EFFECTS.length;
  lastEffect = i;
  const fx = EFFECTS[i](w, h, detail);

  const clear = () => {
    tLead.setAttribute('d', '');
    tChase.setAttribute('d', '');
    tSvg.style.display = 'none';
  };
  let stop = tween(
    340,
    coverEase,
    (t) => {
      const f = fx.cover(t);
      tLead.setAttribute('d', f.lead);
      tChase.setAttribute('d', f.chase);
    },
    () => {
      onCovered();
      fizz(42);
      tLead.setAttribute('d', '');
      tChase.setAttribute('d', `M0,0H${w}V${h}H0Z`);
      stop = tween(
        440,
        linear,
        (t) => tChase.setAttribute('d', fx.reveal(t)),
        () => {
          clear();
          stopRun = null;
          onDone?.();
        },
      );
    },
  );
  // an interrupted run never swapped or already did; the next run covers and swaps again
  stopRun = () => {
    stop();
    clear();
    stopRun = null;
  };
}

/* ================= glass shatter (kit: Overlays.tsx useShatter) ================= */

function makeShards(cx, cy) {
  const rays = 11;
  const rings = [0, 9, 24, 48, 160];
  let s = Math.floor(cx * 31 + cy * 17);
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const angles = Array.from({ length: rays }, (_, i) => (i / rays) * Math.PI * 2 + rnd() * 0.35);
  const pt = (ring, a) => {
    const rr = rings[ring] * (ring === 0 ? 0 : 0.85 + rnd() * 0.3);
    return [cx + Math.cos(a) * rr * 1.2, cy + Math.sin(a) * rr];
  };
  const grid = rings.map((_, ri) => angles.map((a) => pt(ri, a)));
  const out = [];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < rays; i++) {
      const j = (i + 1) % rays;
      const p = [grid[r][i], grid[r][j], grid[r + 1][j], grid[r + 1][i]];
      const mid = (angles[i] + angles[j] + (j === 0 ? Math.PI * 2 : 0)) / 2;
      const push = 20 + r * 18;
      out.push({
        '--poly': `polygon(${p.map(([x, y]) => `${x}% ${y}%`).join(',')})`,
        '--dx': `${Math.cos(mid) * push}vw`,
        '--dy': `${Math.sin(mid) * push}vh`,
        '--rot': `${(rnd() - 0.5) * 70}deg`,
        '--delay': `${r * 45 + rnd() * 60}ms`,
      });
    }
  }
  return out;
}

/**
 * Glass-break: call right before changing what's underneath (a theme or mode
 * change only, never navigation). `color` is the old colour that breaks away.
 */
export function shatter(color, origin = [50, 50]) {
  if (reduceMotion()) return;
  const root = el('div', 'p3-shatter');
  root.setAttribute('aria-hidden', 'true');
  for (const sh of makeShards(origin[0], origin[1])) root.append(el('span', 'p3-shatter__shard', { ...sh, '--from': color }));
  root.append(el('span', 'p3-shatter__flash'));
  document.body.append(root);
  setTimeout(() => root.remove(), 1100);
}

/* ================= day HUD (kit: lib.ts + DayHud.tsx) ================= */

const SYNODIC = 29.530588853;
const KNOWN_NEW = Date.UTC(2000, 0, 6, 18, 14);
const MOON_NAMES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
const mod = (i, n) => ((i % n) + n) % n;

export function moonPhase(d) {
  const age = mod((d.getTime() - KNOWN_NEW) / 86400000, SYNODIC);
  const angle = (2 * Math.PI * age) / SYNODIC;
  const eighth = Math.round((age / SYNODIC) * 8) % 8;
  return { age, fraction: (1 - Math.cos(angle)) / 2, eighth, name: MOON_NAMES[eighth], waxing: age < SYNODIC / 2 };
}

function moonPath(m, r = 10) {
  const k = Math.cos((2 * Math.PI * m.age) / SYNODIC);
  const rx = Math.abs(k) * r;
  const top = `${r} 0`;
  const bottom = `${r} ${2 * r}`;
  if (m.waxing) return `M${top} A${r} ${r} 0 0 1 ${bottom} A${rx} ${r} 0 0 ${k > 0 ? 0 : 1} ${top}Z`;
  return `M${top} A${r} ${r} 0 0 0 ${bottom} A${rx} ${r} 0 0 ${k > 0 ? 1 : 0} ${top}Z`;
}

export function periodOf(d) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 1) return 'Dark Hour';
  if (h < 5) return 'Late Night';
  if (h < 7.5) return 'Early Morning';
  if (h < 12) return 'Morning';
  if (h < 13) return 'Lunchtime';
  if (h < 15.5) return 'Afternoon';
  if (h < 18) return 'After School';
  return 'Evening';
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The calendar HUD: big narrow date, weekday chip, `period` line and moon phase. */
export function dayHud(d, period = periodOf(d)) {
  const moon = moonPhase(d);
  const wd = d.getDay();
  const root = el('div', 'p3-hud');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', `${d.toDateString()}, ${period}, ${moon.name}`);
  const lit = moon.fraction > 0.02 ? `<path d="${moonPath(moon)}" fill="var(--p3-ice)"/>` : '';
  root.innerHTML = `<div class="p3-hud__date" aria-hidden="true">${d.getMonth() + 1}<b>/</b>${d.getDate()}</div>
    <div class="p3-hud__side" aria-hidden="true">
      <span class="p3-hud__day"${wd === 6 ? ' data-day="sat"' : wd === 0 ? ' data-day="sun"' : ''}>${WEEKDAYS[wd]}</span>
      <span class="p3-hud__period"></span>
      <span class="p3-hud__moon"><svg viewBox="-1 -1 22 22" width="22" height="22"><circle cx="10" cy="10" r="10" fill="color-mix(in oklab, var(--p3-ink) 55%, transparent)" stroke="var(--p3-line)" stroke-width=".8"/>${lit}</svg>${moon.name}</span>
    </div>`;
  root.querySelector('.p3-hud__period').textContent = period;
  return root;
}

/* ================= gauge, keys ================= */

/** A skewed gauge. `color` is a CSS colour (use a token: var(--p3-hp)). */
export function gauge(label, value, max, { color, text, lowAt = 0 } = {}) {
  const v = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const root = el('div', 'p3-gauge', color ? { '--c': color } : null);
  root.dataset.low = String(lowAt > 0 && v <= lowAt);
  const track = el('div', 'p3-gauge__track');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', label);
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', String(max));
  track.setAttribute('aria-valuenow', String(Math.min(value, max)));
  track.append(el('div', 'p3-gauge__fill', { '--v': String(v) }));
  const lab = el('span', 'p3-gauge__label');
  lab.textContent = label;
  const val = el('span', 'p3-gauge__value');
  val.textContent = text ?? String(value);
  root.append(lab, track, val);
  return root;
}

/** Key hint strip: keys([['↑↓', 'Move'], ['Enter', 'Open']]). */
export function keys(list) {
  const root = el('div', 'p3-keys');
  root.setAttribute('aria-hidden', 'true');
  for (const [k, label] of list) {
    const span = el('span');
    const kbd = el('kbd');
    kbd.textContent = k;
    span.append(kbd, label);
    root.append(span);
  }
  return root;
}

/* ================= roving cursor + light bar (kit: useRoving.ts) ================= */

/**
 * Keyboard + pointer cursor for a vertical menu `list` (a <ul> holding a
 * .p3-lightbar and buttons). ↑/↓/Home/End move, → confirms, Esc cancels.
 * Returns { set(i), focus(), index() }.
 */
export function roving(list, buttons, { index = 0, onConfirm, onCancel } = {}) {
  let i = index;
  const bar = list.querySelector('.p3-lightbar');
  const place = () => {
    const b = buttons[i];
    if (!b || !b.offsetParent) return;
    bar.style.setProperty('--y', `${b.getBoundingClientRect().top - list.getBoundingClientRect().top}px`);
    bar.style.setProperty('--h', `${b.offsetHeight}px`);
  };
  const set = (n) => {
    i = mod(n, buttons.length);
    buttons.forEach((b, k) => {
      b.tabIndex = k === i ? 0 : -1;
      if (k === i) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    });
    place();
  };
  buttons.forEach((b, k) => {
    b.addEventListener('pointerenter', () => set(k));
    b.addEventListener('focus', () => set(k));
  });
  list.addEventListener('keydown', (e) => {
    const move = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: buttons.length - 1 }[e.key];
    if (move !== undefined) {
      e.preventDefault();
      set(move);
      buttons[i].focus();
    } else if (e.key === 'ArrowRight' && onConfirm) {
      e.preventDefault();
      onConfirm(i);
    } else if (e.key === 'Escape' && onCancel) {
      e.preventDefault();
      onCancel();
    }
  });
  new ResizeObserver(place).observe(list);
  document.fonts?.ready.then(place);
  set(i);
  return { set, focus: () => buttons[i].focus(), index: () => i, place };
}
