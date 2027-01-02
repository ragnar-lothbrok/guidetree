// Draws the diagrams in docs/diagrams: one editable draw.io file with a page for each,
// and an SVG of each page for the README. Change the drawings here, then run "npm run diagrams".

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FILL = { blue: ['#dbe9f0', '#27617d'], green: ['#dcebdc', '#1f6b42'], amber: ['#fbe6b8', '#b87508'], grey: ['#f4eedb', '#7b7a62'], violet: ['#f3ddd2', '#a5301a'] };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ROW = 18;

class Figure {
  constructor(key, name, width, height) { Object.assign(this, { key, name, width, height, nodes: [], edges: [], texts: [] }); }

  node(id, kind, x, y, w, h, title, lines = [], more = {}) {
    const n = { id, kind, x, y, w, h, title, lines, ...more };
    this.nodes.push(n);
    return n;
  }

  group(id, x, y, w, h, title) { return this.node(id, 'group', x, y, w, h, title); }

  /** A box with one line for each field. */
  entity(id, kind, x, y, w, fields) { return this.node(id, kind, x, y, w, 36 + ROW * fields.length, id, fields, { entity: true }); }

  /** from and to are [node id, x, y], with x and y as a share of the box: [id, 1, 0.5] is the middle of its right side. */
  edge(from, to, label = '', { via = [], dashed = false, both = false, plain = false, dx = 0, dy = -6, anchor = 'middle' } = {}) {
    const at = ([id, fx, fy]) => { const n = this.nodes.find((m) => m.id === id); return [n.x + n.w * fx, n.y + n.h * fy]; };
    const points = [at(from), ...via, at(to)];
    this.edges.push({ from, to, points, via, dashed, both, plain });
    if (!label) return;
    // The label sits on the longest part of the line.
    let best = 0;
    const size = (i) => Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    for (let i = 1; i < points.length - 1; i++) if (size(i) > size(best)) best = i;
    const [a, b] = [points[best], points[best + 1]];
    this.text((a[0] + b[0]) / 2 + dx, (a[1] + b[1]) / 2 + dy, label, anchor);
  }

  free(points, { dashed = false, plain = false } = {}) { this.edges.push({ points, via: points.slice(1, -1), dashed, plain }); }

  text(x, y, value, anchor = 'middle', bold = false) { this.texts.push({ x, y, value, anchor, bold }); }
}

function architecture() {
  const f = new Figure('architecture', 'Architecture', 1180, 560);
  f.group('writer', 20, 20, 380, 480, "Guide writer's computer");
  f.group('host', 480, 20, 230, 480, 'Any static web host');
  f.group('customer', 790, 20, 370, 380, "Customer's browser");
  f.node('md', 'grey', 40, 65, 160, 54, 'Markdown outline', ['.md']);
  f.node('cli', 'blue', 40, 185, 160, 54, 'Command line tool', ['check, page, convert,', 'outline, words']);
  f.node('json', 'green', 40, 305, 160, 54, 'Guide file', ['.json']);
  f.node('editor', 'blue', 40, 425, 160, 54, 'Visual editor', ['opens .json and .md']);
  f.node('draft', 'amber', 245, 425, 135, 54, 'Draft', ['localStorage']);
  f.node('script', 'blue', 505, 65, 180, 54, 'guidetree.min.js');
  f.node('page', 'green', 505, 185, 180, 54, 'Standalone page', ['one .html file']);
  f.node('hosted', 'green', 505, 305, 180, 54, 'Guide file and images');
  f.node('embed', 'blue', 810, 65, 150, 54, 'Embed script', ['src/embed.js']);
  f.node('widget', 'blue', 810, 185, 150, 174, 'Widget', ['in a shadow root', 'src/widget.js']);
  f.node('session', 'blue', 1020, 185, 120, 54, 'Session, rules', ['src/session.js']);
  f.node('saved', 'amber', 1020, 305, 120, 54, 'Saved progress', ['localStorage']);
  f.node('apps', 'violet', 790, 446, 370, 54, "Customer's own WhatsApp, mail or phone app");
  f.edge(['md', 0.5, 1], ['cli', 0.5, 0], 'convert', { dx: 8, dy: 4, anchor: 'start' });
  f.edge(['cli', 0.5, 1], ['json', 0.5, 0], 'write, check', { both: true, dx: 8, dy: 4, anchor: 'start' });
  f.edge(['editor', 0.5, 0], ['json', 0.5, 1], 'open, download', { both: true, dx: 8, dy: 4, anchor: 'start' });
  f.edge(['editor', 1, 0.5], ['draft', 0, 0.5], '', { both: true });
  f.edge(['cli', 1, 0.5], ['page', 0, 0.5], 'page');
  f.edge(['json', 1, 0.5], ['hosted', 0, 0.5], 'upload');
  f.edge(['script', 1, 0.5], ['embed', 0, 0.5], 'script tag');
  f.edge(['page', 1, 0.5], ['widget', 0, 27 / 174], 'opened');
  f.edge(['hosted', 1, 0.5], ['widget', 0, 147 / 174], 'fetched once');
  f.edge(['embed', 0.5, 1], ['widget', 0.5, 0], 'mount', { dx: 8, dy: 4, anchor: 'start' });
  f.edge(['widget', 1, 27 / 174], ['session', 0, 0.5], '', { both: true });
  f.edge(['widget', 1, 147 / 174], ['saved', 0, 0.5], '', { both: true });
  f.edge(['widget', 0.5, 1], ['apps', 95 / 370, 0], 'only when the customer presses a link', { dashed: true, dx: 8, dy: 22, anchor: 'start' });
  f.text(20, 535, 'Nothing a customer answers goes back to the web host. There is no server and no database.', 'start');
  return f;
}

function sequence(key, name, gap, people, steps) {
  const width = 150;
  const f = new Figure(key, name, 40 + (people.length - 1) * gap + width, 0);
  const middle = (i) => 20 + width / 2 + i * gap;
  people.forEach(([id, kind, title], i) => f.node(id, kind, 20 + i * gap, 20, width, 40, title));
  let y = 96;
  let n = 0;
  const frames = [];
  const lines = [];
  for (const [op, a, b, words] of steps) {
    if (op === 'call' || op === 'reply') {
      n++;
      lines.push([[[middle(a), y], [middle(b), y]], { dashed: op === 'reply' }]);
      f.text((middle(a) + middle(b)) / 2, y - 6, `${n}. ${words}`);
      y += 38;
    } else if (op === 'self') {
      n++;
      lines.push([[[middle(a), y - 8], [middle(a) + 26, y - 8], [middle(a) + 26, y + 10], [middle(a), y + 10]], {}]);
      f.text(middle(a) + 34, y + 5, `${n}. ${b}`, 'start');
      y += 44;
    } else if (op === 'open') {
      frames.push({ y: y - 20, title: a, splits: [] });
      y += 24;
    } else if (op === 'else') {
      frames.at(-1).splits.push([y - 20, a]);
      y += 24;
    } else {
      const box = frames.pop();
      f.node(`frame-${y}`, 'frame', 8, box.y, f.width - 16, y - 18 - box.y, '');
      f.text(18, box.y + 16, box.title, 'start', true);
      for (const [at, title] of box.splits) {
        f.free([[8, at], [f.width - 8, at]], { dashed: true, plain: true });
        f.text(18, at + 16, title, 'start', true);
      }
      y += 12;
    }
  }
  people.forEach((_, i) => f.free([[middle(i), 60], [middle(i), y - 10]], { dashed: true, plain: true }));
  for (const [points, style] of lines) f.free(points, style);
  f.height = y + 10;
  return f;
}

const answer = () => sequence('answer-flow', 'A customer answers a step', 245,
  [['customer', 'violet', 'Customer'], ['widget', 'blue', 'Widget'], ['session', 'blue', 'Session'], ['rules', 'blue', 'Rules and dates'], ['storage', 'amber', 'localStorage']], [
    ['call', 0, 1, 'opens the page'],
    ['self', 1, 'fetch the guide, pick the language'],
    ['call', 1, 4, 'read saved progress'],
    ['call', 1, 2, 'answer again with saved answers'],
    ['reply', 2, 1, 'none, same, changed or retype'],
    ['reply', 1, 0, 'the step on screen'],
    ['call', 0, 1, 'picks an answer or types one'],
    ['call', 1, 2, 'answer(value)'],
    ['call', 2, 3, 'date and number steps: which rule?'],
    ['reply', 3, 2, 'the first rule that matches'],
    ['open', 'If the answer is accepted'],
    ['reply', 2, 1, 'next step, rule and reason'],
    ['call', 1, 4, 'save progress, without typed text'],
    ['reply', 1, 0, 'next step, focus on its heading'],
    ['else', 'If it is refused'],
    ['reply', 2, 1, 'error code and limit'],
    ['reply', 1, 0, 'message next to the field'],
    ['close'],
  ]);

const check = () => sequence('check-flow', 'A guide writer checks a guide', 245,
  [['writer', 'violet', 'Guide writer'], ['cli', 'blue', 'Command line tool'], ['outline', 'blue', 'Markdown reader'], ['checker', 'blue', 'Checker'], ['files', 'green', 'Files on disk']], [
    ['call', 0, 1, 'guidetree check'],
    ['call', 1, 4, 'read the guide'],
    ['open', 'If the file is a Markdown outline'],
    ['call', 1, 2, 'fromMarkdown(source)'],
    ['reply', 2, 1, 'guide, and lines not understood'],
    ['close'],
    ['call', 1, 3, 'checkGuide(guide)'],
    ['self', 3, 'fields, exits, loops, steps nothing leads to'],
    ['self', 3, 'gaps in date rules, tried on several days'],
    ['reply', 3, 1, 'problems, each an error or a warning'],
    ['call', 1, 4, 'does each image exist?'],
    ['reply', 1, 0, 'problems, exit code 0, 1 or 2'],
  ]);

/** What each box of the data model shows. test/docs.test.js compares it with the checker and with saved progress. */
export const MODEL = {
  Guide: ['guidetree: always 1', 'id', 'kind', 'title', 'intro', 'note', 'language', 'languageName', 'timeZone', 'start: a step', 'stuck: a step', 'support', 'translations', 'steps'],
  Support: ['whatsapp', 'email', 'phone'],
  Translation: ['name', 'title', 'intro', 'note', 'steps: words only'],
  Step: ['type: one of nine', 'title', 'text', 'image', 'next: a step', 'options', 'rules', 'items', 'links', 'list', 'label', 'unit', 'min', 'max', 'decimals', 'allowFuture', 'minLength', 'maxLength', 'format', 'optional', 'outcome'],
  Option: ['id', 'label', 'note', 'next: a step', 'rule', 'reason'],
  Rule: ['id', 'next: a step', 'rule', 'reason', 'withinDays', 'withinMonths', 'withinYears', 'olderThanDays', 'olderThanMonths', 'olderThanYears', 'onOrAfter', 'onOrBefore', 'future', 'min', 'max', 'above', 'below', 'otherwise'],
  Item: ['id', 'label', 'note', 'optional', 'link', 'showIf'],
  Condition: ['step: a step', 'is: ids'],
  Link: ['label', 'url'],
  Image: ['src', 'alt'],
  'Saved progress': ['v: always 1', 'id: the guide', 'from: a step', 'current: a step', 'savedAt', 'history', 'ticks'],
  'History entry': ['step', 'wording', 'value: empty if typed', 'next: a step', 'stuck'],
  'Editor draft': ['guide', 'base'],
};

function dataModel() {
  const f = new Figure('data-model', 'Data model', 1230, 1010);
  const w = 210;
  const [a, b, c, d] = [20, 350, 680, 1000];
  const put = (id, kind, x, y) => f.entity(id, kind, x, y, w, MODEL[id]);
  put('Support', 'green', a, 60); put('Guide', 'green', b, 60); put('Translation', 'green', c, 60); put('Editor draft', 'amber', d, 60);
  put('Saved progress', 'amber', d, 190); put('History entry', 'amber', d, 420);
  put('Option', 'green', a, 420); put('Rule', 'green', a, 610); put('Step', 'green', b, 420);
  put('Item', 'green', c, 500); put('Condition', 'green', d, 620); put('Link', 'green', c, 690); put('Image', 'green', c, 800);
  const at = (id, y) => { const n = f.nodes.find((m) => m.id === id); return (y - n.y) / n.h; };
  const across = (from, side, to, y, label) => f.edge([from, side, at(from, y)], [to, 1 - side, at(to, y)], label, { plain: true });
  across('Guide', 0, 'Support', 105, '0 or 1');
  across('Guide', 1, 'Translation', 105, '0 or more');
  f.edge(['Editor draft', 0.5, 0], ['Guide', 0.5, 0], 'holds one guide', { plain: true, via: [[d + w / 2, 36], [b + w / 2, 36]] });
  across('Saved progress', 0, 'Guide', 290, 'belongs to one guide, by id');
  f.edge(['Saved progress', 0.5, 1], ['History entry', 0.5, 0], '0 or more', { plain: true, dx: 8, dy: 4, anchor: 'start' });
  f.edge(['Guide', 0.5, 1], ['Step', 0.5, 0], '1 or more, by name', { plain: true, dx: 8, dy: 4, anchor: 'start' });
  across('History entry', 0, 'Step', 460, 'one step');
  across('Step', 0, 'Option', 480, '0 or more');
  across('Step', 0, 'Rule', 680, '0 or more');
  across('Step', 1, 'Item', 560, '0 or more');
  across('Item', 1, 'Condition', 638, '0 or more');
  across('Step', 1, 'Link', 725, '0 or more');
  f.edge(['Step', 0.5, 1], ['Image', 0, 0.5], '0 or 1', { plain: true, via: [[b + w / 2, 836]] });
  f.text(c, 905, 'Green: in the guide file (JSON). Yellow: in localStorage.', 'start');
  f.text(c, 925, '"comment" is allowed on steps, answers, rules, items and links.', 'start');
  f.text(c, 945, 'Which fields a step uses depends on its type.', 'start');
  return f;
}

export const figures = () => [architecture(), answer(), check(), dataModel()];

const style = (o) => Object.entries(o).map(([k, v]) => `${k}=${v};`).join('');

function boxStyle(n) {
  if (n.kind === 'group') return style({ rounded: 1, arcSize: 3, html: 1, whiteSpace: 'wrap', fillColor: 'none', strokeColor: '#9ca3af', dashed: 1, verticalAlign: 'top', align: 'left', spacingLeft: 10, spacingTop: 4, fontStyle: 1, fontColor: '#4b5563', fontSize: 13 });
  if (n.kind === 'frame') return style({ html: 1, fillColor: 'none', strokeColor: '#9ca3af' });
  const [fillColor, strokeColor] = FILL[n.kind];
  return style({ rounded: 1, arcSize: n.entity ? 3 : 12, html: 1, whiteSpace: 'wrap', fontSize: 12, fontColor: '#1f2937', fillColor, strokeColor, ...(n.entity ? { align: 'left', verticalAlign: 'top', spacingLeft: 8, spacingTop: 4 } : {}) });
}

export function toDrawio(all) {
  const pages = all.map((f) => {
    const id = (x) => `${f.key}-${esc(x)}`;
    const cells = ['<mxCell id="0"/>', '<mxCell id="1" parent="0"/>'];
    const vertex = (name, value, css, x, y, w, h) => cells.push(`<mxCell id="${name}" value="${esc(value)}" style="${css}" vertex="1" parent="1"><mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/></mxCell>`);
    const html = (n) => (n.entity ? `<b>${esc(n.title)}</b><hr size="1">${n.lines.map(esc).join('<br>')}`
      : n.lines.length ? [`<b>${esc(n.title)}</b>`, ...n.lines.map(esc)].join('<br>') : n.kind === 'group' ? esc(n.title) : n.title && `<b>${esc(n.title)}</b>`);
    for (const n of f.nodes) vertex(id(n.id), html(n), boxStyle(n), n.x, n.y, n.w, n.h);
    f.edges.forEach((e, i) => {
      const css = { endArrow: e.plain ? 'none' : 'block', endFill: 1, startArrow: e.both ? 'block' : 'none', startFill: 1, html: 1, rounded: 0, strokeColor: '#374151' };
      if (e.dashed) css.dashed = 1;
      if (e.from) Object.assign(css, { exitX: e.from[1], exitY: e.from[2], exitDx: 0, exitDy: 0, entryX: e.to[1], entryY: e.to[2], entryDx: 0, entryDy: 0 });
      const point = ([x, y], as = '') => `<mxPoint x="${x}" y="${y}"${as && ` as="${as}"`}/>`;
      cells.push(`<mxCell id="${id(`line-${i + 1}`)}" style="${style(css)}" edge="1" parent="1"${e.from ? ` source="${id(e.from[0])}" target="${id(e.to[0])}"` : ''}><mxGeometry relative="1" as="geometry">`
        + point(e.points[0], 'sourcePoint') + point(e.points.at(-1), 'targetPoint') + (e.via.length ? `<Array as="points">${e.via.map((p) => point(p)).join('')}</Array>` : '') + '</mxGeometry></mxCell>');
    });
    f.texts.forEach((t, i) => {
      const w = Math.ceil(t.value.length * 7 + 12);
      const css = style({ strokeColor: 'none', fillColor: 'none', html: 1, align: t.anchor === 'start' ? 'left' : 'center', verticalAlign: 'middle', fontSize: 12, fontColor: '#1f2937', ...(t.bold ? { fontStyle: 1 } : {}) });
      vertex(id(`text-${i + 1}`), esc(t.value), css, t.anchor === 'start' ? t.x - 2 : t.x - w / 2, t.y - 14, w, 20);
    });
    return `<diagram id="${f.key}" name="${esc(f.name)}"><mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="${f.width}" pageHeight="${f.height}" math="0" shadow="0"><root>\n${cells.join('\n')}\n</root></mxGraphModel></diagram>`;
  });
  return `<mxfile host="drawio">\n${pages.join('\n')}\n</mxfile>\n`;
}

export function toSvg(f) {
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f.width} ${f.height}" width="${f.width}" height="${f.height}" font-family="Helvetica, Arial, sans-serif" font-size="13" fill="#1f2937" role="img" aria-label="${esc(f.name)}">`,
    `<defs><marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#374151"/></marker></defs>`,
    '<rect width="100%" height="100%" fill="#fff"/>'];
  const text = (x, y, value, { anchor = 'start', bold = false, color = '', halo = false } = {}) => out.push(`<text x="${x}" y="${y}" text-anchor="${anchor}"${bold ? ' font-weight="700"' : ''}${color && ` fill="${color}"`}${halo ? ' stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke"' : ''}>${esc(value)}</text>`);
  const line = (e) => out.push(`<polyline points="${e.points.map((p) => p.map((v) => Math.round(v * 10) / 10).join(',')).join(' ')}" fill="none" stroke="${e.plain && e.dashed ? '#9ca3af' : '#374151'}" stroke-width="1.4"${e.dashed ? ' stroke-dasharray="6 4"' : ''}${e.plain ? '' : ' marker-end="url(#arrow)"'}${e.both ? ' marker-start="url(#arrow)"' : ''}/>`);
  for (const n of f.nodes) {
    const [fill, stroke] = FILL[n.kind] || ['none', '#9ca3af'];
    out.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.kind === 'frame' ? 0 : 7}" fill="${fill}" stroke="${stroke}"${n.kind === 'group' ? ' stroke-dasharray="6 4"' : ''}/>`);
    if (n.kind === 'group') text(n.x + 12, n.y + 22, n.title, { bold: true, color: '#4b5563' });
    else if (n.entity) {
      text(n.x + 10, n.y + 19, n.title, { bold: true });
      out.push(`<path d="M${n.x} ${n.y + 28}h${n.w}" stroke="${stroke}"/>`);
      n.lines.forEach((l, i) => text(n.x + 10, n.y + 45 + ROW * i, l));
    } else if (n.title) {
      const top = n.y + n.h / 2 + 5 - n.lines.length * 8;
      text(n.x + n.w / 2, top, n.title, { anchor: 'middle', bold: true });
      n.lines.forEach((l, i) => text(n.x + n.w / 2, top + 16 * (i + 1), l, { anchor: 'middle', color: '#4b5563' }));
    }
  }
  f.edges.forEach(line);
  for (const t of f.texts) text(t.x, t.y, t.value, { anchor: t.anchor, bold: t.bold, halo: true });
  return `${out.join('\n')}\n</svg>\n`;
}

/** Every file this script writes, by name. */
export function outputs() {
  const all = figures();
  return { 'guidetree.drawio': toDrawio(all), ...Object.fromEntries(all.map((f) => [`${f.key}.svg`, toSvg(f)])) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = join(import.meta.dirname, '..', 'docs', 'diagrams');
  mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(outputs())) writeFileSync(join(dir, name), content);
  console.log(`Wrote ${Object.keys(outputs()).join(', ')}`);
}
