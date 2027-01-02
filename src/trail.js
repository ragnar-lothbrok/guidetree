// The small map above each step: where the customer has walked, where they stand and how
// many ways lead on. The same facts are in the step number and the list of answers, so
// screen readers skip the picture.

import { exits, getStep, text } from './guide.js';

const SHOWN = 5; // older steps lie off the left edge of the map
const GAP = 52;

function svg(tag, attrs, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  el.append(...children.filter(Boolean));
  return el;
}

/** Height lines around one hill: closed rings, a little uneven. */
function hill(x, y, turn) {
  let d = '';
  for (let r = 12; r < 84; r += 12) {
    const at = (a) => { const k = r * (1 + 0.17 * Math.sin(2 * a + turn) + 0.08 * Math.sin(3 * a + r / 30)); return `${Math.round(x + 1.9 * k * Math.cos(a))} ${Math.round(y + k * Math.sin(a))}`; };
    for (let i = 0; i <= 24; i++) d += (i ? 'L' : 'M') + at((i * Math.PI) / 12);
  }
  return d;
}
// The hills run far to the right, so the map fills a wide widget too.
const LAND = hill(300, 34, 0.5) + hill(560, 64, 2) + hill(820, 20, 1);

const curve = ([ax, ay], [bx, by]) => `M${ax} ${ay}C${(ax + bx) / 2} ${ay} ${(ax + bx) / 2} ${by} ${bx} ${by}`;
const flag = (x, y, cls) => svg('path', { class: `flag ${cls}`, d: `M${x} ${y}v-16l13 5-13 5` });

export function drawTrail(guide, session) {
  const walked = session.history.length;
  const shown = Math.min(walked, SHOWN);
  const point = (i) => [26 + i * GAP, 50 + Math.round(13 * Math.sin((walked - shown + i) * 1.9))];
  const here = point(shown);
  const step = session.step || {};
  const ahead = [...new Set(exits(step).map((e) => text(e.next)))].filter((id) => getStep(guide, id)).slice(0, 4);
  const parts = [svg('path', { class: 'land', d: LAND })];

  ahead.forEach((id, i) => {
    const end = [here[0] + 92, 46 + (i - (ahead.length - 1) / 2) * 25];
    parts.push(svg('path', { class: 'ahead', d: curve(here, end) }));
    parts.push(exits(getStep(guide, id)).length ? svg('circle', { class: 'next', cx: end[0], cy: end[1], r: 4 }) : flag(end[0], end[1] + 6, ''));
  });
  if (walked > shown) parts.push(svg('path', { class: 'walked', d: curve([-12, 50], point(0)) }));
  for (let i = 0; i < shown; i++) parts.push(svg('path', { class: `walked${i === shown - 1 ? ' last' : ''}`, pathLength: 1, d: curve(point(i), point(i + 1)) }));
  for (let i = 0; i < shown; i++) parts.push(svg('circle', { class: 'mark', cx: point(i)[0], cy: point(i)[1], r: 4.5 }));
  parts.push(svg('circle', { class: 'here', cx: here[0], cy: here[1], r: 8 }));
  if (!exits(step).length) parts.push(flag(here[0], here[1] - 7, `at ${['good', 'bad'].includes(step.outcome) ? step.outcome : ''}`));

  return svg('svg', { class: 'map', viewBox: '0 0 392 92', preserveAspectRatio: 'xMinYMid meet', 'aria-hidden': 'true', focusable: 'false' }, ...parts);
}
