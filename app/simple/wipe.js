// The Simple design's page change: a screen wipe across the content area.
// A black panel with rounded ends sweeps through, an accent band leading and a
// dimmer one trailing. The page swaps while the panel covers it (`onCovered`),
// then the panel carries on out the other side (`onDone`). `dir` 1 sweeps right
// to left (going to a page further along the menu), -1 left to right.
// A new wipe finishes the one in flight. Reduced motion swaps instantly.

import { reduceMotion } from '../p3kit/p3.js';

const RADIUS = 28;
let current = null;

const div = (cls, css) => {
  const el = document.createElement('div');
  el.className = cls;
  Object.assign(el.style, css);
  return el;
};

/** `rect` is the area to wipe ({ left, top, width, height }, viewport px). */
export function wipe({ rect, dir = 1, onCovered, onDone }) {
  current?.finish();
  if (reduceMotion() || rect.width <= 0 || rect.height <= 0) {
    onCovered();
    onDone?.();
    return;
  }

  const W = Math.round(rect.width);
  const S = Math.round(Math.min(120, Math.max(28, W * 0.12))); // visible width of each band
  // the bands tuck RADIUS under the panel, so the panel's rounded ends sit on colour
  const lead = div('s-wipe__lead', { width: `${S + RADIUS}px` });
  const body = div('s-wipe__body', { width: `${W}px` });
  const trail = div('s-wipe__trail', { width: `${S + RADIUS}px` });
  const parts = dir > 0 ? [lead, body, trail] : [trail, body, lead];
  parts[0].style.marginRight = `-${RADIUS}px`;
  parts[2].style.marginLeft = `-${RADIUS}px`;
  const band = div('s-wipe__band', {});
  band.append(...parts);
  const layer = div('s-wipe', { left: `${rect.left}px`, top: `${rect.top}px`, width: `${W}px`, height: `${rect.height}px` });
  layer.setAttribute('aria-hidden', 'true');
  layer.append(band);
  document.body.append(layer);

  // band positions (its left edge): off one side → panel covering → off the other side
  const span = W + 2 * S;
  const [from, to] = dir > 0 ? [W, -span] : [-span, W];
  const mid = -S;
  const x = (px) => ({ transform: `translateX(${px}px)` });

  let covered = false;
  let done = false;
  let anim = null;
  const cover = () => {
    if (covered) return;
    covered = true;
    onCovered();
  };
  const finish = () => {
    if (done) return;
    done = true;
    anim?.cancel();
    layer.remove();
    cover();
    if (current === run) current = null;
    onDone?.();
  };
  const run = { finish };
  current = run;

  anim = band.animate([x(from), x(mid)], { duration: 230, easing: 'cubic-bezier(.62, 0, .86, .3)', fill: 'forwards' });
  anim.finished
    .then(() => {
      if (done) return;
      cover();
      anim = band.animate([x(mid), x(to)], { duration: 340, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' });
      return anim.finished;
    })
    .then(finish, () => {
      /* cancelled by a newer wipe, which already finished this one */
    });
}
