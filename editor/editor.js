import { mount } from '../src/widget.js';
import { checkGuide, checkImages, imagesOf } from '../src/check.js';
import { parseGuide } from '../src/json.js';
import { fromMarkdown } from '../src/markdown.js';
import { toMarkdown } from '../src/outline.js';
import { fromSheet, toSheet } from '../src/sheet.js';
import { TRANSLATION_FIELDS, languagesOf } from '../src/translate.js';
import { buildPage } from '../src/page.js';
import { h } from '../src/dom.js';
import { languageNames } from '../src/strings.js';
import {
  FINAL, answersOf, conditionsOf, exits, getStep, idOf, isAnswered, isObject, list, optionsOf, reachable, stepIds, text,
} from '../src/guide.js';

const $ = (id) => document.getElementById(id);
const STORE = 'guidetree-editor';
const SAMPLES = ['wifi', 'warranty', 'club', 'printer', 'wifi.hi'];
const TYPES = {
  question: 'Question', instruction: 'Instruction', multiple: 'Choose all that apply', text: 'Typed answer',
  date: 'Date check', number: 'Number check',
  checklist: 'Checklist', support: 'Message to support', end: 'Result',
};
const LIMITS = {
  date: {
    withinDays: 'Within (days)', withinMonths: 'Within (months)', withinYears: 'Within (years)',
    olderThanDays: 'Older than (days)', olderThanMonths: 'Older than (months)', olderThanYears: 'Older than (years)',
    onOrAfter: 'On or after', onOrBefore: 'On or before', future: 'In the future', otherwise: 'Anything else',
  },
  number: { min: 'At least', max: 'At most', above: 'More than', below: 'Less than', otherwise: 'Anything else' },
};

let guide;
let base = new URL('../samples/', location.href).href;
let selected = '';
let here = '';
let problems = [];
let repeated = [];
let undo = [];
let redo = [];
let editing = null;
let checkRun = 0;
let timer;
let widget;

// Changing the guide

const snapshot = () => JSON.stringify({ guide, base });

/** Runs an edit. Typing in one field counts as one undo step. */
function change(edit, { field = null, redraw = !field } = {}) {
  if (!field || editing !== field) {
    undo.push(snapshot());
    if (undo.length > 100) undo.shift();
    redo = [];
  }
  editing = field;
  edit();
  repeated = [];
  refresh(redraw);
}

function refresh(redraw) {
  try { localStorage.setItem(STORE, snapshot()); } catch { say('Not saved: this browser has no room left. Download the guide to keep it.'); }
  $('undo').disabled = !undo.length;
  $('redo').disabled = !redo.length;
  if (selected && !getStep(guide, selected)) { selected = ''; redraw = true; }
  check();
  if (redraw) drawForm();
  clearTimeout(timer);
  timer = setTimeout(() => widget.update(structuredClone(guide)), 120);
}

function open(next, nextBase, repeats = []) {
  if (guide) { undo.push(snapshot()); redo = []; }
  editing = null;
  guide = next;
  base = nextBase;
  selected = getStep(guide, guide.start) ? guide.start : '';
  refresh(true);
  repeated = repeats;
  check();
  preview();
}

function step(from, to) {
  if (!from.length) return;
  to.push(snapshot());
  const old = JSON.parse(from.pop());
  const moved = old.base !== base;
  ({ guide, base } = old);
  editing = null;
  refresh(true);
  if (moved) preview();
}

function preview() {
  widget?.destroy();
  widget = mount($('widget'), { guide: structuredClone(guide), base, resume: false, links: false, get language() { return text(guide.language) || undefined; } });
  here = text(guide.start);
}

let statusTimer;
function say(message) {
  $('status').textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { $('status').textContent = ''; }, 5000);
}

function show(view) {
  document.body.dataset.view = view;
  document.querySelectorAll('.views button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.to === view)));
}

function select(id, focus = true) {
  selected = id;
  editing = null;
  drawForm();
  drawTree();
  show('edit');
  if (focus) $('he').focus();
}

// Tree

function drawTree() {
  const wanted = $('find').value.trim().toLowerCase();
  const shown = new Set();
  const count = (id) => problems.filter((p) => p.step === id && p.level === 'error').length;

  function node(id) {
    const s = getStep(guide, id);
    const errors = count(id);
    return h('button', {
      type: 'button', class: `node${id === here ? ' here' : ''}`, 'aria-current': id === selected && 'true', onclick: () => select(id),
    },
    h('i', { class: ['question', 'multiple', 'text'].includes(s.type) || isAnswered(s) ? 'q' : FINAL.includes(s.type) ? 'f' : '', 'aria-hidden': 'true' }),
    h('span', {}, text(s.title) || id, h('small', {}, TYPES[s.type] || text(s.type))),
    errors > 0 && h('em', {}, `${errors} to fix`));
  }

  /** A run of steps that follow each other stays in one column. Only branches move in. */
  function branch(id) {
    const items = [];
    let at = id;
    while (getStep(guide, at) && !shown.has(at)) {
      shown.add(at);
      const ways = exits(getStep(guide, at));
      const single = ways.length === 1 && ways[0].where === 'next';
      items.push(h('li', {}, node(at), !single && ways.length > 0 && h('ul', {}, ways.map((w) =>
        h('li', {}, h('span', { class: 'via' }, wayName(w, getStep(guide, at))), branch(w.next))))));
      if (!single) return h('ul', { class: 'tree' }, items);
      at = ways[0].next;
    }
    if (getStep(guide, at)) items.push(h('li', {}, h('button', { type: 'button', class: 'again', onclick: () => select(at) }, `Goes to: ${text(getStep(guide, at).title) || at}`)));
    else items.push(h('li', { class: 'err' }, text(at) ? `Missing step: ${text(at)}` : 'Leads nowhere yet'));
    return h('ul', { class: 'tree' }, items);
  }

  if (wanted) {
    // Looks in everything the customer can read at a step, and in its id.
    const found = stepIds(guide).filter((id) => getStep(guide, id) && `${id}\n${stepText(getStep(guide, id))}`.toLowerCase().includes(wanted));
    $('found').textContent = found.length ? `${found.length} of ${stepIds(guide).length} steps` : 'No step has these words.';
    $('tree').replaceChildren(h('ul', { class: 'tree' }, found.map((id) => h('li', {}, node(id)))));
    return;
  }
  $('found').textContent = '';

  const parts = [
    h('button', { type: 'button', class: 'node', 'aria-current': selected === '' && 'true', onclick: () => select('') },
      h('span', {}, text(guide.title) || 'Untitled guide', h('small', {}, 'Guide settings'))),
    branch(guide.start),
  ];
  if (getStep(guide, guide.stuck) && !shown.has(guide.stuck)) parts.push(h('h3', {}, 'From the “Still stuck?” button'), branch(guide.stuck));
  const lost = [];
  for (const id of stepIds(guide)) if (getStep(guide, id) && !shown.has(id)) lost.push(branch(id));
  if (lost.length) parts.push(h('div', { class: 'lost' }, h('h3', {}, 'Nothing leads here'), lost));
  parts.push(h('button', { type: 'button', class: 'add', onclick: () => { let id; change(() => { id = addStep(); }); select(id); } }, 'Add a step'));
  $('tree').replaceChildren(...parts);
}

const stepText = (s) => [s.title, s.text, s.label, ...(Array.isArray(s.list) ? s.list : []),
  ...[...list(s.options), ...list(s.rules), ...list(s.items), ...list(s.links)].flatMap((p) => [p.label, p.note, p.rule, p.reason])].map(text).join('\n');

function wayName(way, s) {
  if (way.where === 'next') return 'Otherwise';
  if (way.where === 'options') return text(way.part.label) || 'Untitled answer';
  const names = LIMITS[s.type];
  return Object.keys(names).filter((k) => way.part[k] !== undefined)
    .map((k) => (way.part[k] === true ? names[k] : names[k].replace(/^(.*?)(?: \((.*)\))?$/, (_, a, unit) => `${a} ${way.part[k]}${unit ? ` ${unit}` : ''}`)))
    .join(', ') || 'No limit set';
}

// Checks

async function check() {
  const run = ++checkRun;
  problems = checkGuide(guide, { repeated });
  drawProblems();
  drawTree();
  const relative = base ? 0 : imagesOf(guide).filter((x) => !/^(data:|https?:)/i.test(x.src)).length;
  const missing = await checkImages(guide, (src) => (!base && !/^https?:/i.test(src) ? null : imageLoads(new URL(src, base || undefined).href)));
  if (run !== checkRun) return;
  if (missing.length || relative) {
    problems.push(...missing);
    drawProblems(relative);
    drawTree();
  }
}

const images = new Map();
function imageLoads(url) {
  if (!images.has(url)) {
    images.set(url, new Promise((done) => {
      const img = new Image();
      img.onload = () => done(true);
      img.onerror = () => done(false);
      img.src = url;
    }));
  }
  return images.get(url);
}

function drawProblems(unchecked = 0) {
  $('count').textContent = problems.length ? `(${problems.length})` : '';
  const sorted = [...problems].sort((a, b) => (a.level === 'error' ? 0 : 1) - (b.level === 'error' ? 0 : 1));
  $('problems').replaceChildren(...[
    problems.length
      ? h('ul', {}, sorted.map((p) => h('li', {}, h('button', { type: 'button', class: `problem ${p.level}`, onclick: () => select(getStep(guide, p.step) ? p.step : '') },
        h('b', {}, `${p.level === 'error' ? 'Fix' : 'Look at'}: ${p.step ? text(getStep(guide, p.step)?.title) || p.step : 'Guide settings'}`), p.message))))
      : h('p', { class: 'ok' }, 'No problems found. Every path leads to a result.'),
    unchecked > 0 && h('p', { class: 'hint' }, `${unchecked} image(s) with a relative address cannot be checked here. The command line tool can check them next to your file.`),
  ].filter(Boolean));
}

// Form

let fieldCount = 0;
function wrap(label, control, hint) {
  const id = `f${++fieldCount}`;
  control.id = id;
  if (hint) control.setAttribute('aria-describedby', `${id}h`);
  return h('div', { class: 'field' }, h('label', { for: id }, label), control, hint && h('p', { class: 'hint', id: `${id}h` }, hint));
}

function set(object, key, value) {
  if (value === undefined) delete object[key];
  else object[key] = value;
}

function textField(object, key, label, { hint, long, type = 'text', keepEmpty, read, write, after, placeholder } = {}) {
  const control = h(long ? 'textarea' : 'input', { type: long ? null : type, placeholder, step: type === 'number' ? 'any' : null });
  control.value = read ? read(object[key]) : text(object[key]);
  control.addEventListener('input', () => {
    let v = control.value;
    if (write) v = write(v);
    else if (type === 'number') v = v === '' ? undefined : Number(v);
    else if (v === '' && !keepEmpty) v = undefined;
    change(() => { set(object, key, v); after?.(v); }, { field: control });
  });
  return wrap(label, control, hint);
}

function selectField(value, label, options, pick, hint) {
  const control = h('select', { onchange: () => pick(control.value) }, options.map(([v, name]) => h('option', { value: v }, name)));
  if (!options.some(([v]) => v === value)) control.prepend(h('option', { value }, value ? `${value} (missing)` : 'Choose…'));
  control.value = value;
  return wrap(label, control, hint);
}

function tickField(object, key, label, onValue = true) {
  const box = h('input', { type: 'checkbox', onchange: () => change(() => set(object, key, box.checked ? onValue : undefined), { redraw: true }) });
  box.checked = object[key] === onValue;
  return h('label', { class: 'tickbox' }, box, label);
}

const stepOptions = () => stepIds(guide).map((id) => [id, text(getStep(guide, id)?.title) || id]);

function nextField(object, label = 'Goes to', key = 'next') {
  return selectField(text(object[key]), label, [...stepOptions(), ['+', '+ New step']], (v) => change(() => {
    object[key] = v === '+' ? addStep() : v;
  }));
}

function freeName(prefix, taken) {
  let n = 1;
  while (taken.includes(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

function addStep() {
  const id = freeName('step', stepIds(guide));
  guide.steps[id] = { type: 'end', title: 'New step' };
  return id;
}

/** A copy goes in right after the step. Nothing leads to it yet, which the check points out. */
function copyStep(from) {
  let id = `${from}-copy`;
  for (let n = 2; stepIds(guide).includes(id); n++) id = `${from}-copy-${n}`;
  const twin = structuredClone(guide.steps[from]);
  twin.title = `${text(twin.title)} (copy)`;
  guide.steps = Object.fromEntries(Object.entries(guide.steps).flatMap(([k, v]) => (k === from ? [[k, v], [id, twin]] : [[k, v]])));
  for (const [, t] of translated()) if (wordsOf(t, from)) t.steps[id] = structuredClone(t.steps[from]);
  return id;
}

function renameStep(from, to) {
  guide.steps = Object.fromEntries(Object.entries(guide.steps).map(([k, v]) => [k === from ? to : k, v]));
  for (const key of ['start', 'stuck']) if (guide[key] === from) guide[key] = to;
  for (const id of stepIds(guide)) {
    const s = getStep(guide, id);
    if (!s) continue;
    if (s.next === from) s.next = to;
    for (const part of [...list(s.options), ...list(s.rules)]) if (part.next === from) part.next = to;
    for (const item of list(s.items)) for (const c of conditionsOf(item)) if (c.step === from) c.step = to;
  }
  for (const words of Object.values(isObject(guide.translations) ? guide.translations : {})) {
    if (isObject(words?.steps) && Object.hasOwn(words.steps, from)) {
      words.steps = Object.fromEntries(Object.entries(words.steps).map(([k, v]) => [k === from ? to : k, v]));
    }
  }
  selected = to;
  if (here === from) here = to;
}

// Words in other languages. They hang off ids and positions, so they have to follow every edit.

const translated = () => Object.entries(isObject(guide.translations) ? guide.translations : {}).filter(([, t]) => isObject(t));
const wordsOf = (t, id) => (isObject(t.steps) && Object.hasOwn(t.steps, id) && isObject(t.steps[id]) ? t.steps[id] : null);

/** Runs an edit on a list of parts, then puts each translation back next to the part it belongs to. */
function keepWords(s, key, edit) {
  const id = stepIds(guide).find((x) => getStep(guide, x) === s);
  const before = translated().map(([, t]) => {
    const words = wordsOf(t, id)?.[key];
    return new Map(list(s[key]).map((part, i) => [part, key === 'links' ? words?.[i] : isObject(words) ? words[idOf(part, i)] : undefined]));
  });
  edit();
  translated().forEach(([, t], n) => {
    const w = wordsOf(t, id);
    if (!w || w[key] === undefined) return;
    const now = list(s[key]).map((part, i) => [idOf(part, i), before[n].get(part)]);
    if (key === 'links') w.links = now.map(([, label]) => text(label));
    else w[key] = Object.fromEntries(now.filter(([, words]) => words !== undefined));
  });
}

/** One box for each text that can be translated. The original is shown under the box. */
function wordFields(language, t, where, pairs) {
  const put = (path, value) => {
    let at = t;
    for (const k of path.slice(0, -1)) { if (!isObject(at[k]) && !Array.isArray(at[k])) at[k] = {}; at = at[k]; }
    set(at, path.at(-1), value);
  };
  const read = (path) => path.reduce((at, k) => (at === undefined || at === null ? undefined : at[k]), t);
  return pairs.filter(([, original]) => text(original).trim()).map(([path, original, label, long]) => {
    const control = h(long ? 'textarea' : 'input', { lang: language });
    control.value = text(read(path));
    control.addEventListener('input', () => change(() => put(path, control.value || undefined), { field: control }));
    return wrap(label, control, `${where}: ${text(original)}`);
  });
}

const original = () => languagesOf(guide)[0].name;

function stepWords(s, id) {
  return translated().map(([language, t]) => {
    const at = ['steps', id];
    const pairs = [[[...at, 'title'], s.title, 'Title'], [[...at, 'text'], s.text, 'Text', true],
      [[...at, 'label'], s.label, 'Label'], [[...at, 'unit'], s.unit, 'Unit']];
    if (isObject(s.image)) pairs.push([[...at, 'imageAlt'], s.image.alt, 'Image description']);
    const names = { options: 'Answer', rules: 'Rule', items: 'Item' };
    const fields = { label: '', note: ', small print', rule: ', rule name', reason: ', reason' };
    for (const key of ['options', 'rules', 'items']) {
      list(s[key]).forEach((part, i) => TRANSLATION_FIELDS[key].forEach((f) => pairs.push([[...at, key, idOf(part, i), f], part[f], `${names[key]} ${i + 1}${fields[f]}`, f === 'reason'])));
    }
    const lines = (key, have, label) => have.some((x) => text(x).trim()) && (() => {
      const control = h('textarea', { lang: language });
      control.value = (Array.isArray(wordsOf(t, id)?.[key]) ? wordsOf(t, id)[key] : []).map(text).join('\n');
      control.addEventListener('input', () => change(() => {
        if (!isObject(t.steps)) t.steps = {};
        if (!isObject(t.steps[id])) t.steps[id] = {};
        set(t.steps[id], key, control.value.trim() ? control.value.split('\n') : undefined);
      }, { field: control }));
      return wrap(label, control, `One line for each. ${original()}: ${have.map(text).join(' / ')}`);
    })();
    return h('details', {}, h('summary', {}, `Words in ${text(t.name) || language}`), wordFields(language, t, original(), pairs),
      lines('list', Array.isArray(s.list) ? s.list : [], 'Numbered list'), lines('links', list(s.links).map((l) => l.label), 'Link labels'));
  });
}

function languageForm() {
  const code = h('input', { placeholder: 'hi', autocapitalize: 'off', spellcheck: 'false' });
  const error = h('p', { class: 'err', role: 'alert' });
  const add = () => {
    const language = code.value.trim();
    if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(language)) { error.textContent = 'Use a language code such as hi, ur or pt-BR.'; return; }
    if (languagesOf(guide).some((l) => l.language.toLowerCase() === language.toLowerCase())) { error.textContent = 'This guide already has that language.'; return; }
    change(() => { guide.translations = { ...(isObject(guide.translations) ? guide.translations : {}), [language]: { name: '', steps: {} } }; });
  };
  return [
    h('h3', {}, 'More languages'),
    h('p', { class: 'hint field' }, 'The customer gets a button for each language. Every language follows the same steps and rules. Open a step to translate its words.'),
    translated().length > 0 && textField(guide, 'languageName', 'Name of the first language, on its button', { placeholder: 'English' }),
    translated().map(([language, t]) => h('fieldset', {}, h('legend', {}, `Language: ${language}`),
      textField(t, 'name', 'Name, as its readers write it'),
      wordFields(language, t, original(), [[['title'], guide.title, 'Guide title'], [['intro'], guide.intro, 'Line under the title'], [['note'], guide.note, 'Note at the bottom', true]]),
      h('div', { class: 'row' }, h('button', {
        type: 'button', class: 'small', 'aria-label': `Download a table for a translator: ${language}`,
        onclick: () => download(`${fileName()}.${language}.csv`, 'text/csv', toSheet(guide, language)),
      }, 'Table for a translator'), h('button', { type: 'button', class: 'small danger', 'aria-label': `Remove language ${language}`, onclick: () => change(() => {
        delete guide.translations[language];
        if (!Object.keys(guide.translations).length) { delete guide.translations; delete guide.languageName; }
      }) }, 'Remove')))),
    wrap('Language code', code), error,
    h('div', { class: 'field' }, h('button', { type: 'button', onclick: add }, 'Add a language')),
    wrap('Put a filled-in table back (.csv)', sheetInput(), 'Download a table, have it filled in, then choose the file here. Empty cells change nothing.'),
  ];
}

function sheetInput() {
  const file = h('input', { type: 'file', accept: '.csv,text/csv', onchange: async () => {
    const f = file.files[0];
    if (!f) return;
    const result = fromSheet(guide, await f.text());
    if (result.error) { say(result.error); return; }
    change(() => { guide = result.guide; });
    say(`${result.language}: ${result.added} text(s) added, ${result.empty} still empty.${result.notes.length ? ` ${result.notes[0]}${result.notes.length > 1 ? ` (and ${result.notes.length - 1} more)` : ''}` : ''}`);
  } });
  return file;
}

/** A list of boxes that can be added, removed and moved. */
function parts(object, key, name, fields, fresh) {
  const items = Array.isArray(object[key]) ? object[key] : [];
  const move = (i, by) => change(() => keepWords(object, key, () => { items.splice(i + by, 0, items.splice(i, 1)[0]); }));
  return h('div', {},
    items.map((part, i) => (isObject(part) ? h('fieldset', {}, h('legend', {}, `${name} ${i + 1}`), fields(part, i),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'small', disabled: i === 0, 'aria-label': `Move ${name.toLowerCase()} ${i + 1} up`, onclick: () => move(i, -1) }, 'Up'),
        h('button', { type: 'button', class: 'small', disabled: i === items.length - 1, 'aria-label': `Move ${name.toLowerCase()} ${i + 1} down`, onclick: () => move(i, 1) }, 'Down'),
        h('button', { type: 'button', class: 'small danger', 'aria-label': `Remove ${name.toLowerCase()} ${i + 1}`, onclick: () => change(() => keepWords(object, key, () => items.splice(i, 1))) }, 'Remove'))) : null)),
    h('div', { class: 'field' }, h('button', {
      type: 'button',
      onclick: () => change(() => {
        if (!Array.isArray(object[key])) object[key] = [];
        object[key].push(fresh(object[key]));
      }),
    }, `Add ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name.toLowerCase()}`)));
}

const newId = (prefix) => (all) => freeName(prefix, list(all).map(idOf));

const why = (part) => {
  const inner = [textField(part, 'rule', 'Rule name', { placeholder: 'Rule 3: 365-day cover' }),
    textField(part, 'reason', 'Reason shown to the customer', { long: true, hint: 'In date steps you can use {date}, {days} and {lastDay}. In number steps, {value}.' })];
  return guide.kind === 'eligibility' ? inner : h('details', { open: !!(part.rule || part.reason) }, h('summary', {}, 'Rule and reason'), inner);
};

/** Changing an id also changes it in checklist conditions and translations. */
function idField(part, what) {
  const control = h('input', { spellcheck: 'false' });
  control.value = text(part.id);
  const error = h('p', { class: 'err', role: 'alert' });
  control.addEventListener('change', () => {
    const s = getStep(guide, selected);
    const key = ['options', 'rules', 'items'].find((k) => list(s[k]).includes(part));
    const to = control.value.trim();
    const from = idOf(part, list(s[key]).indexOf(part));
    const others = list(s[key]).map((p, i) => [p, idOf(p, i)]).filter(([p]) => p !== part).map(([, x]) => x);
    if (others.includes(to)) { error.textContent = `Another ${what} in this step already uses this ID.`; return; }
    if (s.type === 'multiple' && to.includes(',')) { error.textContent = 'The ID of a box must not contain a comma.'; return; }
    change(() => {
      keepWords(s, key, () => set(part, 'id', to || undefined));
      const now = idOf(part, list(s[key]).indexOf(part));
      if (key === 'items') return;
      for (const id of stepIds(guide)) {
        for (const c of list(getStep(guide, id)?.items).flatMap(conditionsOf)) {
          if (c.step === selected) c.is = Array.isArray(c.is) ? c.is.map((x) => (text(x) === from ? now : x)) : text(c.is) === from ? now : c.is;
        }
      }
    });
  });
  return h('details', {}, h('summary', {}, 'ID'),
    wrap(`ID of this ${what}`, control, 'Saved progress uses it. Changing it later sends returning customers back to this step. Checklist conditions and translations that name it are updated.'), error);
}

const choiceFields = (part) => [textField(part, 'label', 'Box to tick'), textField(part, 'note', 'Small print (optional)'),
  selectField(part.next === undefined ? '-' : text(part.next), 'If ticked, go to', [['-', 'The same step as the others'], ...stepOptions(), ['+', '+ New step']], (v) => change(() => {
    if (v === '-') { delete part.next; delete part.rule; delete part.reason; } else part.next = v === '+' ? addStep() : v;
  })),
  part.next !== undefined && why(part), idField(part, 'box')];

function optionFields(part) {
  return [textField(part, 'label', 'Answer'), nextField(part), textField(part, 'note', 'Small print (optional)'), why(part), idField(part, 'answer')];
}

function ruleFields(type) {
  const names = LIMITS[type];
  const all = Object.keys(names);
  const value = (key) => (key === 'otherwise' || key === 'future' ? true : /^onOr/.test(key) ? new Date().toISOString().slice(0, 10) : 1);
  return (rule) => {
    const used = all.filter((k) => rule[k] !== undefined);
    return [
      used.map((key) => h('div', { class: 'row' },
        selectField(key, 'Applies when', all.filter((k) => k === key || !used.includes(k)).map((k) => [k, names[k]]), (k) => change(() => {
          const old = rule[key];
          delete rule[key];
          const plain = (x) => /^(within|olderThan|min|max|above|below)/.test(x);
          rule[k] = plain(k) && plain(key) ? old : value(k);
        })),
        rule[key] !== true && textField(rule, key, /^onOr/.test(key) ? 'Date' : 'Limit', { type: /^onOr/.test(key) ? 'date' : 'number' }),
        used.length > 1 && h('button', { type: 'button', class: 'small', 'aria-label': `Remove limit: ${names[key]}`, onclick: () => change(() => { delete rule[key]; }) }, 'Remove'))),
      rule.otherwise !== true && used.length < 2 && h('div', { class: 'field' }, h('button', {
        type: 'button', class: 'small', onclick: () => change(() => { const k = all.find((x) => !used.includes(x) && x !== 'otherwise'); rule[k] = value(k); }),
      }, used.length ? 'Add a second limit' : 'Add a limit')),
      nextField(rule), why(rule), idField(rule, 'rule'),
    ];
  };
}

function itemFields(id) {
  return (item) => {
    const before = stepIds(guide).filter((x) => x !== id && answersOf(getStep(guide, x) || {}).length && reachable(guide, [x]).has(id));
    const conditions = conditionsOf(item);
    const save = (all) => change(() => set(item, 'showIf', all.length > 1 ? all : all[0]));
    const condition = (c, n) => {
      const from = c && getStep(guide, c.step);
      const wanted = c ? (Array.isArray(c.is) ? c.is : [c.is]).map(text) : [];
      const answers = from ? answersOf(from).map(({ id: aid, part }) => [aid, text(part.label) || wayName({ where: 'rules', part }, from)]) : [];
      const replace = (next) => save(c ? conditions.map((x, i) => (i === n ? next : x)).filter(Boolean) : [next]);
      return [
        selectField(c ? text(c.step) : '-', n ? 'And also' : 'Show this item', [['-', n ? 'Remove this condition' : 'Always'], ...before.map((x) => [x, `Depending on: ${text(getStep(guide, x).title) || x}`])], (v) => replace(v === '-' ? undefined : { step: v, is: [] })),
        answers.length > 0 && h('div', { class: 'field', role: 'group', 'aria-label': 'Show it for these answers' }, h('span', { class: 'lab' }, 'Show it for these answers'), answers.map(([aid, label]) => {
          const box = h('input', { type: 'checkbox', onchange: () => replace({ ...c, is: box.checked ? [...wanted, aid] : wanted.filter((w) => w !== aid) }) });
          box.checked = wanted.includes(aid);
          return h('label', { class: 'tickbox' }, box, label);
        })),
      ];
    };
    return [
      textField(item, 'label', 'Item'), textField(item, 'note', 'Small print (optional)'),
      textField(item, 'link', 'Link (optional)', { type: 'url' }), tickField(item, 'optional', 'Optional item'),
      (conditions.length ? conditions : [undefined]).map(condition),
      conditions.length > 0 && before.length > conditions.length && h('div', { class: 'field' }, h('button', { type: 'button', class: 'small', onclick: () => {
        const free = before.find((x) => !conditions.some((c) => c.step === x)) || before[0];
        save([...conditions, { step: free, is: [] }]);
      } }, 'Add another condition')),
      idField(item, 'item'),
    ];
  };
}

function imageFields(s) {
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml', onchange: () => {
    const f = file.files[0];
    if (!f) return;
    if (f.size > 200000) { say('That image is over 200 KB. Put it on your site and type its address instead.'); return; }
    const reader = new FileReader();
    reader.onload = () => change(() => { s.image = { ...s.image, src: reader.result }; });
    reader.readAsDataURL(f);
  } });
  const image = isObject(s.image) ? s.image : null;
  return h('details', { open: !!image }, h('summary', {}, 'Image'),
    image ? [
      image.src?.startsWith?.('data:') ? h('p', { class: 'field' }, 'The image is stored inside the guide.') : textField(image, 'src', 'Address', { keepEmpty: true, hint: 'Relative to the guide file, for example img/router.svg' }),
      textField(image, 'alt', 'Description', { keepEmpty: true, hint: 'For people who cannot see the image. Leave it empty only if the image is decoration.' }),
      h('div', { class: 'field' }, h('button', { type: 'button', class: 'small danger', onclick: () => change(() => { delete s.image; for (const [, t] of translated()) delete wordsOf(t, selected)?.imageAlt; }) }, 'Remove image')),
    ] : h('div', { class: 'field' }, h('button', { type: 'button', class: 'small', onclick: () => change(() => { s.image = { src: '', alt: '' }; }) }, 'Use an address')),
    wrap('Or put a small image inside the guide', file));
}

const linkParts = (s) => [h('h3', {}, 'Links'), parts(s, 'links', 'Link', (l) => [textField(l, 'label', 'Label'), textField(l, 'url', 'Address', { hint: 'https, mailto, tel or a path on your site' })], () => ({ label: '', url: '' }))];

function drawForm() {
  // Keep the keyboard where it was when the form is drawn again.
  const active = document.activeElement;
  const index = $('form').contains(active) ? [...$('form').querySelectorAll('input,select,textarea,button,summary')].indexOf(active) : -1;
  const openParts = [...$('form').querySelectorAll('details')].map((d) => d.open);
  const same = $('form').dataset.step === selected;
  $('form').dataset.step = selected;
  const s = selected && getStep(guide, selected);
  $('he').textContent = s ? 'Edit step' : 'Guide settings';
  $('form').replaceChildren(...(s ? stepForm(s) : guideForm()).flat(3).filter(Boolean));
  if (same) [...$('form').querySelectorAll('details')].forEach((d, i) => { if (openParts[i]) d.open = true; });
  if (index >= 0) {
    const all = [...$('form').querySelectorAll('input,select,textarea,button,summary')];
    const target = all[Math.min(index, all.length - 1)];
    (target?.disabled ? $('he') : target)?.focus();
  }
}

function guideForm() {
  if (guide.support !== undefined && !isObject(guide.support)) guide.support = {};
  const support = guide.support || {};
  const contact = (key, label, hint) => {
    const field = textField(support, key, label, { hint });
    field.querySelector('input').addEventListener('input', () => {
      if (Object.keys(support).length) guide.support = support; else delete guide.support;
      refresh(false);
    });
    return field;
  };
  return [
    textField(guide, 'title', 'Title'),
    textField(guide, 'intro', 'Line under the title (optional)'),
    selectField(text(guide.kind), 'Kind of guide', [['troubleshooter', 'Troubleshooter'], ['eligibility', 'Eligibility check'], ['checklist', 'Checklist']], (v) => change(() => { guide.kind = v; }), 'In an eligibility check, links always open the first step, so nobody can skip a rule.'),
    nextField(guide, 'First step', 'start'),
    selectField(guide.stuck === undefined ? '-' : text(guide.stuck), '“Still stuck?” button opens', [['-', 'No button'], ...stepOptions()], (v) => change(() => set(guide, 'stuck', v === '-' ? undefined : v))),
    selectField(text(guide.language) || 'en', 'Language', languageNames().map((l) => [l.language, l.name]), (v) => change(() => { guide.language = v; })),
    textField(guide, 'timeZone', 'Time zone for date rules (optional)', { placeholder: 'Asia/Kolkata', hint: 'Decides when “today” begins. If empty, the customer’s own clock is used.' }),
    textField(guide, 'note', 'Note at the bottom (optional)', { long: true }),
    h('h3', {}, 'Contact details for support messages'),
    contact('whatsapp', 'WhatsApp number', 'With the country code, for example 910000000000'), contact('email', 'Email'), contact('phone', 'Phone'),
    textField(guide, 'id', 'Guide ID', { hint: 'Letters, numbers, - and _. Changing it forgets the saved progress of your customers.' }),
    ...languageForm(),
  ];
}

function stepForm(s) {
  const id = selected;
  const setType = (type) => change(() => {
    const ways = exits(s).map((e) => e.next).filter(Boolean);
    s.type = type;
    for (const key of ['options', 'rules', 'items', 'next', 'outcome', 'unit', 'label', 'list', 'min', 'max', 'decimals', 'allowFuture', 'optional', 'minLength', 'maxLength', 'format', ...(FINAL.includes(type) ? [] : ['links'])]) {
      delete s[key];
      for (const [, t] of translated()) delete wordsOf(t, id)?.[key];
    }
    if (type === 'question') s.options = (ways.length ? ways : ['', '']).map((next, i) => ({ id: `answer-${i + 1}`, label: `Answer ${i + 1}`, next }));
    if (type === 'instruction' || type === 'text') s.next = ways[0] || '';
    if (type === 'multiple') { s.options = [{ id: 'box-1', label: 'First thing' }, { id: 'box-2', label: 'Second thing' }]; s.next = ways[0] || ''; }
    if (type === 'date') s.rules = [{ id: 'rule-1', withinDays: 365, next: ways[0] || '' }, { id: 'rule-2', otherwise: true, next: ways[1] || ways[0] || '' }];
    if (type === 'number') s.rules = [{ id: 'rule-1', max: 10, next: ways[0] || '' }, { id: 'rule-2', otherwise: true, next: ways[1] || ways[0] || '' }];
    if (type === 'checklist') s.items = [{ id: 'item-1', label: 'First item' }];
    if (type === 'end') s.outcome = 'info';
  });
  const form = [
    selectField(text(s.type), 'Type', Object.entries(TYPES), setType, 'Changing the type clears the answers and rules of this step. Undo brings them back.'),
    textField(s, 'title', ['question', 'multiple', 'text'].includes(s.type) ? 'Question' : 'Title'),
    textField(s, 'text', 'Text (optional)', { long: true, hint: 'Leave an empty line between paragraphs.' }),
  ];
  if (s.type === 'instruction') {
    form.push(textField(s, 'list', 'Numbered list (optional)', {
      long: true, hint: 'One action on each line.', read: (v) => (Array.isArray(v) ? v.map(text).join('\n') : ''),
      write: (v) => (v.trim() ? v.split('\n').filter((l) => l.trim()) : undefined),
      after: (v) => { for (const [, t] of translated()) { const w = wordsOf(t, id); if (Array.isArray(w?.list)) w.list = w.list.slice(0, (v || []).length); } },
    }));
  }
  form.push(imageFields(s));
  if (s.type === 'question' || (s.type === 'instruction' && optionsOf(s).length)) form.push(h('h3', {}, 'Answers'), parts(s, 'options', 'Answer', optionFields, (all) => ({ id: newId('answer')(all), label: '', next: '' })));
  else if (s.type === 'instruction') {
    form.push(nextField(s, 'Continue goes to'), h('div', { class: 'field' }, h('button', {
      type: 'button', onclick: () => change(() => { s.options = [{ id: 'fixed', label: 'That worked', next: '' }, { id: 'same', label: 'No change', next: text(s.next) }]; delete s.next; }),
    }, 'Ask if it worked instead')));
  }
  if (s.type === 'multiple') {
    form.push(h('h3', {}, 'Boxes to tick'), h('p', { class: 'hint field' }, 'The customer can tick any number of these. Checklist items can depend on them. If a box leads to a step of its own, the first ticked box that does decides.'),
      parts(s, 'options', 'Box', choiceFields, (all) => ({ id: newId('box')(all), label: '' })),
      textField(s, 'min', 'Least number to tick (optional)', { type: 'number', hint: 'Leave empty to let the customer go on with none ticked.' }),
      nextField(s, 'Continue goes to'));
  }
  if (s.type === 'text') {
    form.push(textField(s, 'label', 'Label above the box (optional)', { placeholder: 'Model number' }),
      textField(s, 'maxLength', 'Longest answer, in characters (optional)', { type: 'number', hint: 'From 1 to 200. If empty, 60.' }),
      textField(s, 'minLength', 'Shortest answer, in characters (optional)', { type: 'number' }),
      selectField(text(s.format) || '-', 'What may be typed', [['-', 'Anything'], ['digits', 'Digits only'], ['letters-digits', 'Letters and digits only']], (v) => change(() => set(s, 'format', v === '-' ? undefined : v)), 'Spaces and hyphens are always fine.'),
      tickField(s, 'optional', 'The customer may leave it empty'),
      h('p', { class: 'hint field' }, 'The typed answer goes into the message for support. It is not saved in the customer’s browser, so do not ask for anything you would not want in a message, such as a password.'),
      nextField(s, 'Continue goes to'));
  }
  if (isAnswered(s)) {
    form.push(textField(s, 'label', 'Label next to the box (optional)'));
    if (s.type === 'date') form.push(tickField(s, 'allowFuture', 'Allow dates in the future'));
    else {
      form.push(textField(s, 'unit', 'Unit (optional)', { placeholder: 'years' }), h('div', { class: 'row' },
        textField(s, 'min', 'Lowest allowed', { type: 'number' }), textField(s, 'max', 'Highest allowed', { type: 'number' }), textField(s, 'decimals', 'Decimals', { type: 'number' })));
    }
    form.push(h('h3', {}, 'Rules'), h('p', { class: 'hint field' }, 'The first rule that matches is used.'),
      parts(s, 'rules', 'Rule', ruleFields(s.type), (all) => ({ id: newId('rule')(all), otherwise: true, next: '' })));
  }
  if (s.type === 'checklist') form.push(h('h3', {}, 'Items'), parts(s, 'items', 'Item', itemFields(id), (all) => ({ id: newId('item')(all), label: '' })));
  if (s.type === 'end') form.push(selectField(text(s.outcome) || 'info', 'Icon', [['good', 'Tick'], ['bad', 'Cross'], ['info', 'Information']], (v) => change(() => { s.outcome = v; })));
  if (FINAL.includes(s.type)) form.push(linkParts(s));

  form.push(...stepWords(s, id));
  const rename = h('input', { value: id });
  const error = h('p', { class: 'err', role: 'alert' });
  rename.addEventListener('change', () => {
    const to = rename.value.trim();
    if (to === id) return;
    if (!/^[A-Za-z0-9_-]+$/.test(to)) { error.textContent = 'Use letters, numbers, - and _ only.'; return; }
    if (stepIds(guide).includes(to) || to === '__proto__') { error.textContent = 'Another step already uses this ID.'; return; }
    change(() => renameStep(id, to));
  });
  form.push(h('h3', {}, 'This step'), wrap('Step ID', rename, 'Links and saved progress use it. Everything that leads here is updated when you change it.'), error,
    h('div', { class: 'field' }, h('button', { type: 'button', onclick: () => { let twin; change(() => { twin = copyStep(id); }); select(twin); say('Copied. Now choose which answer leads here.'); } }, 'Copy this step')),
    h('button', { type: 'button', class: 'danger', onclick: () => { change(() => { delete guide.steps[id]; for (const [, t] of translated()) if (wordsOf(t, id)) delete t.steps[id]; }); show('steps'); $('steps').focus(); say('Step deleted. Undo brings it back.'); } }, 'Delete this step'));
  return form;
}

// Opening and saving

const NEW = {
  troubleshooter: { title: 'New troubleshooter', stuck: 'help', start: 'first', steps: {
    first: { type: 'question', title: 'What is happening?', options: [{ id: 'answer-1', label: 'It does not turn on', next: 'try' }, { id: 'answer-2', label: 'Something else', next: 'help' }] },
    try: { type: 'instruction', title: 'Try this', list: ['Turn it off.', 'Turn it on again.'], options: [{ id: 'fixed', label: 'That worked', next: 'fixed' }, { id: 'same', label: 'No change', next: 'help' }] },
    fixed: { type: 'end', outcome: 'good', title: 'Good, it is fixed' },
    help: { type: 'support', title: 'Contact us', text: 'Send us this message.' },
  } },
  eligibility: { title: 'New eligibility check', start: 'bought', steps: {
    bought: { type: 'date', title: 'When did you buy it?', rules: [
      { id: 'in-time', withinDays: 30, next: 'yes', rule: 'Rule 1: 30 days', reason: 'You bought it {days} days ago. Returns are open until {lastDay}.' },
      { id: 'too-late', olderThanDays: 30, next: 'no', rule: 'Rule 1: 30 days', reason: 'You bought it {days} days ago. Returns closed after {lastDay}.' }] },
    yes: { type: 'end', outcome: 'good', title: 'You can return it' },
    no: { type: 'end', outcome: 'bad', title: 'It can no longer be returned' },
  } },
  checklist: { title: 'New checklist', start: 'who', steps: {
    who: { type: 'question', title: 'Who is applying?', options: [{ id: 'me', label: 'I am', next: 'papers' }, { id: 'other', label: 'Someone else', next: 'papers' }] },
    papers: { type: 'checklist', title: 'What to bring', items: [{ id: 'form', label: 'Filled-in form' }, { id: 'letter', label: 'Signed letter from that person', showIf: { step: 'who', is: ['other'] } }] },
  } },
};

async function openSample(name) {
  const url = new URL(`../samples/${name}.json`, location.href);
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(response.status);
    open(await response.json(), url.href);
    return true;
  } catch { say('The sample could not be loaded.'); return false; }
}

function openText(source, nextBase, name = '') {
  let parsed;
  if (/\.(md|markdown)$/i.test(name)) {
    const { guide: made, problems: lines } = fromMarkdown(source);
    if (lines.length) return `Line ${lines[0].line}: ${lines[0].message}${lines.length > 1 ? ` (and ${lines.length - 1} more)` : ''}`;
    parsed = { guide: made, repeated: [] };
  } else {
    try { parsed = parseGuide(source); } catch (error) { return `This is not valid JSON: ${error.message}`; }
  }
  if (!isObject(parsed.guide) || !isObject(parsed.guide.steps)) return 'A guide must be an object with "steps".';
  open(parsed.guide, nextBase, parsed.repeated);
  return '';
}

const fileName = () => text(guide.id).replace(/[^\w-]/g, '') || 'guide';

function download(name, type, content) {
  const a = h('a', { href: URL.createObjectURL(new Blob([content], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  say(`Downloaded ${name}`);
}

$('open').addEventListener('change', async () => {
  const v = $('open').value;
  $('open').value = '';
  if (v === 'file') { $('file').click(); return; }
  if (v.startsWith('new:')) {
    const kind = v.slice(4);
    open({ guidetree: 1, id: `my-${kind}`, kind, language: 'en', ...structuredClone(NEW[kind]) }, '');
  } else if (!v || !(await openSample(v))) return;
  show('steps');
  say('Opened. Undo brings back the guide you had before.');
});
$('file').addEventListener('change', async () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (!f) return;
  const error = openText(await f.text(), '', f.name);
  say(error || `Opened ${f.name}. Undo brings back the guide you had before.`);
});
$('find').addEventListener('input', drawTree);
$('undo').addEventListener('click', () => step(undo, redo));
$('redo').addEventListener('click', () => step(redo, undo));
$('json').addEventListener('click', () => {
  $('source').value = JSON.stringify(guide, null, 2);
  $('sourceerror').textContent = '';
  $('jsonbox').showModal();
});
$('apply').addEventListener('click', () => {
  const error = openText($('source').value, base);
  $('sourceerror').textContent = error;
  if (!error) { $('jsonbox').close(); say('Applied.'); }
});
$('publish').addEventListener('click', () => {
  const errors = problems.filter((p) => p.level === 'error').length;
  $('usewarn').textContent = errors ? `The check found ${errors} problem(s) to fix first. You can still download the guide.` : '';
  $('usewarn').className = errors ? 'err' : '';
  $('page').disabled = errors > 0;
  $('snippet').textContent = `<script src="guidetree.min.js"\n        data-guide="${fileName()}.json" defer></script>`;
  $('usebox').showModal();
});
$('download').addEventListener('click', () => download(`${fileName()}.json`, 'application/json', `${JSON.stringify(guide, null, 2)}\n`));
$('outline').addEventListener('click', () => {
  const { source, lost } = toMarkdown(guide);
  download(`${fileName()}.md`, 'text/markdown', source);
  if (lost.length) $('usewarn').textContent = `The outline does not hold these parts as they are, so download the guide too: ${lost.slice(0, 4).join(', ')}${lost.length > 4 ? `, and ${lost.length - 4} more` : ''}.`;
});
$('page').addEventListener('click', async () => {
  try {
    const response = await fetch('../dist/guidetree.min.js');
    if (!response.ok) throw new Error(response.status);
    download(`${fileName()}.html`, 'text/html', buildPage(guide, await response.text()));
  } catch { say('The widget file could not be loaded, so the page was not made.'); }
});
$('jump').addEventListener('click', () => {
  if (selected) { clearTimeout(timer); widget.update(structuredClone(guide)); widget.show(selected); here = selected; drawTree(); }
});
$('widget').addEventListener('guidetree:step', (e) => { here = e.detail.step; drawTree(); });
document.querySelectorAll('.views button').forEach((b) => b.addEventListener('click', () => show(b.dataset.to)));

const linkedSample = () => /^#sample=(.+)$/.exec(location.hash)?.[1];

async function openLinked(name) {
  const had = !!guide;
  // Drop the address part, so that a reload keeps the edits.
  history.replaceState(null, '', location.pathname);
  if (await openSample(name) && had) say('Sample opened. Undo brings back the guide you had before.');
}
window.addEventListener('hashchange', () => { if (SAMPLES.includes(linkedSample())) openLinked(linkedSample()); });

function start() {
  show('steps');
  const wanted = linkedSample();
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(STORE)); } catch { /* start fresh */ }
  if (isObject(draft?.guide) && isObject(draft.guide.steps)) {
    ({ guide, base } = draft);
    selected = getStep(guide, guide.start) ? guide.start : '';
    preview();
    refresh(true);
  }
  if (SAMPLES.includes(wanted)) {
    openLinked(wanted);
  } else if (!guide) openSample('wifi');
}
start();
