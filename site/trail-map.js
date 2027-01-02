// Draws a whole guide as a trail map: one column for each step away from the start.
// The way the visitor has walked is drawn solid, every other way is dotted.

const NS = 'http://www.w3.org/2000/svg';
const COLUMN = 196;
const ROW = 92;
const TOP = 46;

function svg(tag, attrs, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  el.append(...children);
  return el;
}

const list = (v) => (Array.isArray(v) ? v : []);
function ways(step) {
  const branches = step.type === 'multiple' ? [] : [...list(step.options), ...list(step.rules)];
  return [...new Set(branches.length ? branches.map((b) => b.next) : [step.next])].filter(Boolean);
}

/** Splits a title into at most three short lines. */
function lines(title) {
  const out = [''];
  for (const word of title.split(/\s+/)) {
    if (out.at(-1) && `${out.at(-1)} ${word}`.length > 22) out.push('');
    out[out.length - 1] = `${out.at(-1)} ${word}`.trim();
  }
  return out.length > 3 ? [...out.slice(0, 2), `${out[2]}…`] : out;
}

/** Steps by distance from the start. The "Still stuck?" step comes last, because any step can lead to it. */
export function layout(guide) {
  const depth = new Map([[guide.start, 0]]);
  for (const id of depth.keys()) for (const next of ways(guide.steps[id])) if (guide.steps[next] && !depth.has(next)) depth.set(next, depth.get(id) + 1);
  if (guide.stuck && !depth.has(guide.stuck)) depth.set(guide.stuck, Math.max(...depth.values()));
  const columns = [];
  for (const [id, d] of depth) (columns[d] ||= []).push(id);
  const rows = Math.max(...columns.map((c) => c.length));
  const places = new Map();
  columns.forEach((ids, x) => ids.forEach((id, i) => places.set(id, [84 + x * COLUMN, TOP + (i + (rows - ids.length) / 2) * ROW])));
  return { places, width: 168 + (columns.length - 1) * COLUMN, height: rows * ROW + 24 };
}

const curve = ([ax, ay], [bx, by]) => (bx > ax
  ? `M${ax} ${ay}C${ax + 90} ${ay} ${bx - 90} ${by} ${bx} ${by}`
  : `M${ax} ${ay}C${ax + 70} ${ay - 50} ${bx + 70} ${by + 50} ${bx} ${by}`);

export function drawMap(box, session) {
  const { guide, history, current } = session;
  const { places, width, height } = layout(guide);
  const walked = new Set(history.map((h) => `${h.step} ${h.next}`));
  const seen = new Set([...history.map((h) => h.step), current]);
  const drawing = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img' });
  const title = (id) => String(guide.steps[id].title || id);
  drawing.setAttribute('aria-label', `Map of this guide: ${places.size} steps. You are at "${title(current)}", after ${history.length} ${history.length === 1 ? 'answer' : 'answers'}.`);

  const trails = [];
  for (const id of places.keys()) for (const next of ways(guide.steps[id])) if (places.has(next)) trails.push([id, next]);
  for (const key of walked) {
    const pair = key.split(' ');
    if (places.has(pair[0]) && places.has(pair[1]) && !trails.some(([a, b]) => a === pair[0] && b === pair[1])) trails.push(pair);
  }
  const isWalked = ([a, b]) => walked.has(`${a} ${b}`);
  trails.sort((a, b) => isWalked(a) - isWalked(b));
  for (const pair of trails) drawing.append(svg('path', { class: isWalked(pair) ? 'walked' : 'way', d: curve(places.get(pair[0]), places.get(pair[1])) }));

  for (const [id, [x, y]] of places) {
    const step = guide.steps[id];
    const state = id === current ? 'here' : seen.has(id) ? 'seen' : '';
    const last = !ways(step).length;
    const mark = svg('g', { class: `stop ${state} ${last ? `end ${step.outcome || ''}` : ''}` });
    if (last) mark.append(svg('path', { d: `M${x - 6} ${y + 11}v-25l20 7-20 7` }));
    else mark.append(svg('path', { d: `M${x} ${y - 9}l9 9-9 9-9-9z` }));
    if (id === current) mark.prepend(svg('circle', { class: 'ring', cx: x, cy: y, r: 19 }));
    const label = svg('text', { x, y: y + 34, 'text-anchor': 'middle', lang: guide.language || 'en' });
    lines(title(id)).forEach((line, i) => label.append(svg('tspan', { x, dy: i ? 15 : 0 }, line)));
    mark.append(label);
    drawing.append(mark);
  }
  box.replaceChildren(drawing);
  const x = places.get(current)?.[0] ?? 0;
  box.scrollLeft = x - box.clientWidth / 2;
}
