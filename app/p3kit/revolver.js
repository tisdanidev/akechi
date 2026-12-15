// P3 Kit revolver (kit: p3/src/p3kit/components/Revolver.tsx), vanilla port.
// Same physics as the kit, minus framer-motion (angles in degrees):
//   coast:  a free spin of speed v travels v·TAU before stopping. The landing chamber
//           is chosen at release and an exponential decay carries the wheel onto it,
//           its time constant stretched so it starts at exactly v (no lurch, no overshoot).
//   settle: no usable momentum → a critically damped spring onto the nearest chamber.
//   steps:  keys, single wheel notches and taps keep an underdamped spring "clunk".
// Styling is .p3-revolver in p3kit.css.

import { reduceMotion } from './p3.js';

const TAU = 0.75; // coast time constant (s)
const V_MIN = 25; // deg/s: slower is "no momentum", just settle
const TAU_MIN = 0.12;
const TAU_MAX = 1.6;
const MAX_V = 3600; // 10 rev/s
const SETTLE = { k: 170, c: 2 * Math.sqrt(170), restDelta: 0.05, restSpeed: 2 };
const SPRING = { k: 130, c: 2 * 0.42 * Math.sqrt(130), restDelta: 0.02, restSpeed: 1 };
const NOTCH_MIN_PX = 50; // a wheel event this big is a mouse notch; smaller is a touchpad
const BURST_MS = 200;
const BURST_COUNT = 3;
const BURST_GAIN = 0.3;
const BURST_KICK = 120;
const TRACK_PX_PER_CHAMBER = 100;
const TRACK_SETTLE_MS = 90;
const FLICK_KNEE = 600;
const FLICK_BOOST = 500;
const CORE = 0.45; // inside this fraction of the radius, motion reads as a straight swipe

const mod = (i, n) => ((i % n) + n) % n;
const clampV = (v) => Math.max(-MAX_V, Math.min(MAX_V, v));
const flickCurve = (raw) => {
  const s = Math.abs(raw);
  const out = s < FLICK_KNEE ? (s * s) / FLICK_KNEE : s * (1 + (s - FLICK_KNEE) / FLICK_BOOST);
  return clampV(Math.sign(raw) * out);
};
function el(tag, cls, style) {
  const e = document.createElement(tag);
  e.className = cls;
  if (style) for (const [k, v] of Object.entries(style)) e.style.setProperty(k, v);
  return e;
}

/**
 * revolver({ options, label, index, onIndex, onFire, size, pin, tapToFire })
 * Scroll, drag or flick to spin; ←/→ steps; Enter fires; tapping the chamber at the
 * pin fires it. `pin` is the pin angle (CSS degrees clockwise from 3 o'clock): 225
 * faces up-left, for a wheel tucked into the bottom-right corner. `tapToFire` makes
 * one tap on any chamber turn it to the pin and fire it (navigation wheels).
 * Returns { el, set(i), index(), focus() }.
 */
export function revolver({ options, label, index = 0, onIndex, onFire, size = 300, pin: pinAngle = 0, tapToFire = false }) {
  const n = options.length;
  const step = 360 / n;
  const root = el('div', 'p3-revolver', { '--size': `${size}px`, '--r': `${size * 0.39}px`, '--pin': `${pinAngle}deg` });
  root.setAttribute('role', 'radiogroup');
  root.setAttribute('aria-label', label);
  const cyl = el('div', 'p3-revolver__cyl');
  const chambers = options.map((o, i) => {
    const b = el('button', 'p3-revolver__chamber', { '--a': `${i * step}deg` });
    b.type = 'button';
    b.setAttribute('role', 'radio');
    const s = document.createElement('span');
    s.textContent = o;
    b.append(s);
    b.addEventListener('click', () => onChamberClick(i));
    return b;
  });
  cyl.append(...chambers);
  const arm = el('span', 'p3-revolver__arm');
  arm.setAttribute('aria-hidden', 'true');
  const pin = el('span', 'p3-revolver__pin');
  arm.append(pin);
  const readout = el('span', 'p3-revolver__readout');
  readout.setAttribute('aria-hidden', 'true');
  root.append(cyl, arm, readout);

  let theta = -mod(index, n) * step;
  let vel = 0; // deg/s: drives the motion blur and carries speed into springs
  let current = mod(index, n);
  let detent = Math.round(theta / step);
  let raf = 0;
  let anim = null; // { kind: 'spring' | 'coast', ... } while the wheel moves by itself
  let target = theta;
  let lastSet = { t: performance.now(), th: theta };

  const indexOf = (th) => mod(Math.round(-th / step), n);

  const mark = () => {
    chambers.forEach((b, k) => {
      b.setAttribute('aria-checked', String(k === current));
      b.tabIndex = k === current ? 0 : -1;
    });
    readout.textContent = `${current + 1}/${n}`;
  };

  /** Writes theta to the DOM, ticks the pin as chambers pass, reports the chamber at the pin. */
  const draw = () => {
    root.style.setProperty('--rot', `${theta + pinAngle}deg`);
    root.style.setProperty('--spd', String(Math.min(1, Math.abs(vel) / 1400)));
    const d = Math.round(theta / step);
    if (d !== detent) {
      detent = d;
      pin.animate?.([{ transform: 'translateX(-5px) scale(1.25)' }, { transform: 'none' }], { duration: 120, easing: 'ease-out' });
    }
    const i = indexOf(theta);
    if (i !== current) {
      const hadFocus = root.contains(document.activeElement);
      current = i;
      mark();
      // keep focus on the chamber at the pin while the wheel turns under it
      if (hadFocus) chambers[i].focus({ preventScroll: true });
      onIndex?.(i);
    }
  };

  /** Direct positioning (drag, touchpad): velocity comes from successive positions. */
  const setTheta = (th) => {
    const now = performance.now();
    const dt = (now - lastSet.t) / 1000;
    if (dt > 0) vel = vel * 0.5 + ((th - lastSet.th) / dt) * 0.5;
    lastSet = { t: now, th };
    theta = th;
    draw();
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    anim = null;
  };
  const rest = () => {
    vel = 0;
    draw();
  };

  /** Runs tick(dt, now) every frame until it returns false. */
  const run = (tick) => {
    cancelAnimationFrame(raf);
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (tick(dt, now) === false) {
        anim = null;
        return rest();
      }
      draw();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  };

  /** Spring onto a detent, carrying velocity v in (springy by default; SETTLE for no bounce). */
  const springTo = (to, v = vel, sp = SPRING) => {
    stop();
    target = to;
    if (reduceMotion()) {
      theta = to;
      return rest();
    }
    vel = v;
    anim = { kind: 'spring' };
    run((dt) => {
      // semi-implicit Euler in sub-steps: stable at these stiffnesses
      for (let s = 0; s < 4; s++) {
        const h = dt / 4;
        vel += (-sp.k * (theta - to) - sp.c * vel) * h;
        theta += vel * h;
      }
      if (Math.abs(theta - to) < sp.restDelta && Math.abs(vel) < sp.restSpeed) {
        theta = to;
        return false;
      }
    });
  };

  /** Free spin from velocity v: pick the landing chamber now, then decelerate onto it. */
  const coast = (v) => {
    stop();
    const th = theta;
    const nearest = Math.round(th / step) * step;
    if (reduceMotion()) return springTo(nearest, 0);
    const to = Math.round((th + v * TAU) / step) * step; // chamber nearest the natural stop
    const dist = to - th;
    // no momentum, or it points away from the landing chamber: ease in without a bounce
    if (Math.abs(v) < V_MIN || Math.sign(dist) !== Math.sign(v)) return springTo(nearest, v, SETTLE);
    const tau = Math.min(TAU_MAX, Math.max(TAU_MIN, dist / v));
    target = to;
    const t0 = performance.now();
    anim = { kind: 'coast', v0: dist / tau, t0, tau };
    run((_, now) => {
      const e = Math.exp(-(now - t0) / 1000 / tau);
      theta = to - dist * e;
      vel = (dist / tau) * e;
      if (Math.abs(dist * e) < 0.05) {
        theta = to;
        return false;
      }
    });
  };
  const coastVelocity = () => (anim?.kind === 'coast' ? anim.v0 * Math.exp(-(performance.now() - anim.t0) / 1000 / anim.tau) : 0);

  const stepBy = (d) => {
    // mid-spring: extend its target so quick steps queue; otherwise step from the nearest detent
    const base = anim?.kind === 'spring' ? target : Math.round(theta / step) * step;
    springTo(base - d * step);
  };

  /** Turn the short way to chamber i (the caller changed the index). */
  const set = (i) => {
    i = mod(i, n);
    if (i === indexOf(anim ? target : theta)) return;
    let delta = mod(i - indexOf(theta), n);
    if (delta > n / 2) delta -= n;
    springTo(Math.round(theta / step) * step - delta * step);
  };

  /* ---------- wheel: mouse notches step or stack into a coast; touchpads track ---------- */
  let reduceAcc = 0;
  const notches = { dir: 0, times: [] };
  const track = { timer: 0, samples: [] };
  const settleTrack = () => {
    const s = track.samples;
    track.samples = [];
    const a = s[0];
    const b = s[s.length - 1];
    const dt = a && b ? (b.t - a.t) / 1000 : 0;
    const v = dt > 0 ? Math.max(-300, Math.min(300, (b.th - a.th) / dt)) : 0;
    springTo(Math.round(theta / step) * step, v, SETTLE);
  };
  root.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const dy = Math.abs(px) >= Math.abs(e.deltaX) ? px : e.deltaX;
      if (!dy || drag.active) return;
      const notch = Math.abs(dy) >= NOTCH_MIN_PX;
      if (reduceMotion()) {
        reduceAcc += notch ? Math.sign(dy) * TRACK_PX_PER_CHAMBER : dy;
        while (Math.abs(reduceAcc) >= TRACK_PX_PER_CHAMBER) {
          stepBy(Math.sign(reduceAcc));
          reduceAcc -= Math.sign(reduceAcc) * TRACK_PX_PER_CHAMBER;
        }
        return;
      }
      if (notch) {
        clearTimeout(track.timer);
        track.samples = [];
        const dir = -Math.sign(dy); // scrolling down turns to the next chamber
        const now = performance.now();
        if (notches.dir !== dir) notches.times = [];
        notches.dir = dir;
        notches.times = [...notches.times.filter((t) => now - t < BURST_MS), now];
        const cv = coastVelocity();
        if (cv && Math.sign(cv) === dir) coast(clampV(cv + dir * BURST_KICK));
        else if (notches.times.length >= BURST_COUNT) {
          const span = (now - notches.times[0]) / 1000;
          const rate = (notches.times.length - 1) / Math.max(span, 0.03);
          coast(clampV(dir * rate * step * BURST_GAIN));
        } else stepBy(-dir);
        return;
      }
      // touchpad: follow the fingers (and the OS momentum after them)
      stop();
      setTheta(theta - (dy / TRACK_PX_PER_CHAMBER) * step);
      const now = performance.now();
      track.samples.push({ t: now, th: theta });
      while (track.samples.length > 2 && now - track.samples[0].t > 80) track.samples.shift();
      clearTimeout(track.timer);
      track.timer = setTimeout(settleTrack, TRACK_SETTLE_MS);
    },
    { passive: false },
  );

  /* ---------- drag / flick ---------- */
  let drag = { active: false };
  let suppressClick = false;
  let tapHandled = false;

  // a swipe pushes the nearer rim; inside the central column/row it pushes the pin side
  const rotationFor = (x, y, dx, dy) => {
    const b = root.getBoundingClientRect();
    const R = b.width / 2;
    const rx = x - (b.left + R);
    const ry = y - (b.top + b.height / 2);
    const sx = Math.abs(rx) < R * CORE ? 1 : Math.sign(rx);
    const sy = Math.abs(ry) < R * CORE ? -1 : Math.sign(ry);
    return ((sx * dy - sy * dx) / R) * (180 / Math.PI);
  };
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    // no compatibility mouse events after a touch: a tap that fires and closes a menu
    // wheel would otherwise land its mousedown on the closed wheel and drop focus to <body>
    e.preventDefault();
    const caught = !!anim; // pressing a moving wheel catches it; that press isn't a pick
    stop();
    vel = 0;
    lastSet = { t: performance.now(), th: theta };
    const chamber = e.target.closest('.p3-revolver__chamber');
    drag = { active: true, x: e.clientX, y: e.clientY, moved: 0, samples: [{ t: performance.now(), th: theta }], tap: chamber ? chambers.indexOf(chamber) : -1, caught };
    suppressClick = false;
    tapHandled = false;
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
  });
  root.addEventListener('pointermove', (e) => {
    if (!drag.active) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    setTheta(theta + rotationFor(drag.x, drag.y, dx, dy));
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.moved += Math.hypot(dx, dy);
    const now = performance.now();
    drag.samples.push({ t: now, th: theta });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 90) drag.samples.shift();
    if (drag.moved > 4) suppressClick = true;
  });
  const onUp = (e) => {
    const d = drag;
    if (!d.active) return;
    d.active = false;
    try {
      root.releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }
    // taps are handled here: pointer capture retargets a mouse click to the wheel itself
    if (!suppressClick && e.type === 'pointerup') {
      tapHandled = true;
      setTimeout(() => (tapHandled = false));
      const restAt = Math.round(theta / step) * step;
      if (!d.caught && d.tap !== -1 && Math.abs(theta - restAt) < 0.5) {
        theta = restAt;
        rest();
        return chamberTap(d.tap);
      }
    }
    const first = d.samples[0];
    const last = d.samples[d.samples.length - 1];
    const dt = (last.t - first.t) / 1000;
    const stale = performance.now() - last.t > 100; // released while holding still: no flick
    coast(flickCurve(!stale && dt > 0 ? (last.th - first.th) / dt : 0));
  };
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);

  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      stepBy(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      stepBy(-1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onFire?.(current);
    }
  });

  /** Tap (or keyboard/assistive click) on chamber i. */
  function chamberTap(i) {
    const atPin = i === indexOf(theta);
    if (atPin && (!anim || tapToFire)) return onFire?.(i);
    let delta = mod(i - indexOf(theta), n);
    if (delta > n / 2) delta -= n;
    springTo(Math.round(theta / step) * step - delta * step);
    if (tapToFire) onFire?.(i);
  }
  function onChamberClick(i) {
    if (tapHandled) return void (tapHandled = false);
    if (suppressClick) return void (suppressClick = false);
    chamberTap(i);
  }

  mark();
  draw();
  return { el: root, set, index: () => current, focus: () => chambers[current].focus({ preventScroll: true }) };
}
