// Runs the built editor inside a simulated page. Run "npm run build" first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import axe from 'axe-core';
import { JSDOM, VirtualConsole } from 'jsdom';
import { featureGuide, sample } from './helpers.js';

const html = readFileSync('editor/index.html', 'utf8').replace(/<script src.*?<\/script>/g, '').replace(/<link rel="stylesheet".*?>/g, '');
const code = readFileSync('dist/editor.min.js', 'utf8');
const wait = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });

async function editor({ hash = '', draft } = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => errors.push(e));
  const { window } = new JSDOM(html, { url: `https://x.example/editor/${hash}`, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  window.structuredClone = (x) => window.JSON.parse(JSON.stringify(x));
  window.HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
  window.HTMLDialogElement.prototype.close = function close() { this.open = false; };
  window.Image = class { set src(v) { setTimeout(() => (/gone/.test(v) ? this.onerror() : this.onload())); } };
  window.fetch = async (u) => ({ ok: true, json: async () => window.JSON.parse(JSON.stringify(sample(/samples\/(.+)\.json/.exec(u)[1]))) });
  if (draft) window.localStorage.setItem('guidetree-editor', JSON.stringify(draft));
  window.eval(code);
  await wait(30);
  const { document } = window;
  const $ = (s) => document.querySelector(s);
  const byLabel = (label, n = 0) => {
    const found = [...document.querySelectorAll('#form label')].filter((l) => l.textContent === label);
    assert.ok(found[n], `no field "${label}"`);
    return document.getElementById(found[n].htmlFor) || found[n].querySelector('input');
  };
  const type = (el, value, event = 'input') => { el.value = value; el.dispatchEvent(new window.Event(event, { bubbles: true })); };
  const press = (scope, label) => {
    const b = [...$(scope).querySelectorAll('button')].find((x) => x.textContent.startsWith(label) || x.getAttribute('aria-label') === label);
    assert.ok(b, `no button "${label}"`);
    b.click();
  };
  const saved = () => JSON.parse(window.localStorage.getItem('guidetree-editor')).guide;
  return { window, document, errors, $, byLabel, type, press, saved, preview: () => $('#widget').shadowRoot };
}

test('edits show up in the tree, the preview and the saved draft, and can be undone', async () => {
  const e = await editor();
  assert.match(e.$('#problems').textContent, /No problems found/);
  e.type(e.byLabel('Question'), 'Which light');
  e.type(e.byLabel('Question'), 'Which light is on?');
  await wait(150);
  assert.match(e.$('#tree').textContent, /Which light is on\?/);
  assert.equal(e.preview().querySelector('h2').textContent, 'Which light is on?');
  assert.equal(e.saved().steps.light.title, 'Which light is on?');
  e.$('#undo').click();
  assert.equal(e.saved().steps.light.title, sample('wifi').steps.light.title, 'typing is one undo step');
  e.$('#redo').click();
  assert.equal(e.saved().steps.light.title, 'Which light is on?');
  assert.deepEqual(e.errors, []);
});

test('problems appear while editing and lead to the step', async () => {
  const e = await editor();
  e.press('#form', 'Remove answer 1');
  await wait(10);
  assert.match(e.$('#problems').textContent, /Check the power.*Nothing leads to this step/);
  assert.match(e.$('#tree').textContent, /Nothing leads here/);
  e.press('#problems', 'Look at');
  assert.equal(e.byLabel('Title').value, 'Check the power');
  e.type(e.byLabel('Address'), 'img/gone.svg');
  await wait(20);
  assert.match(e.$('#problems').textContent, /gone\.svg" was not found/);
});

test('renaming a step updates everything that leads to it', async () => {
  const e = await editor({ hash: '#sample=club' });
  const id = e.byLabel('Step ID');
  e.type(id, 'bad id!', 'change');
  assert.ok(e.saved().steps.age);
  e.type(id, 'years-old', 'change');
  const g = e.saved();
  assert.deepEqual(Object.keys(g.steps), ['years-old', 'camera', 'papers', 'too-young']);
  assert.equal(g.start, 'years-old');
  assert.equal(g.steps.papers.items[2].showIf.step, 'years-old');
  assert.match(e.$('#problems').textContent, /No problems found/);
});

test('rules, conditions and new steps can be made without touching JSON', async () => {
  const e = await editor({ hash: '#sample=warranty' });
  const pick = (el, v) => e.type(el, v, 'change');
  pick(e.byLabel('Type'), 'date');
  pick(e.byLabel('Applies when'), 'withinMonths');
  e.type(e.byLabel('Limit'), '6');
  pick(e.byLabel('Goes to'), '+');
  const step = e.saved().steps.bill;
  assert.equal(step.rules[0].withinMonths, 6);
  assert.equal(step.rules[0].withinDays, undefined);
  assert.equal(e.saved().steps[step.rules[0].next].type, 'end');
  assert.equal(step.options, undefined);

  const c = await editor({ hash: '#sample=club' });
  c.press('#tree', 'Bring these');
  c.type(c.byLabel('Show this item'), 'camera', 'change');
  c.byLabel('Yes, please lend me one').click();
  assert.deepEqual(c.saved().steps.papers.items[0].showIf, { step: 'camera', is: ['borrow'] });
  assert.match(c.$('#problems').textContent, /No problems found/);
});

test('JSON: mistakes are explained, repeated steps are reported, text is never run', async () => {
  const e = await editor();
  const apply = (s) => { e.$('#json').click(); e.type(e.$('#source'), s); e.$('#apply').click(); };
  apply('{"steps":');
  assert.match(e.$('#sourceerror').textContent, /not valid JSON/);
  apply('[]');
  assert.match(e.$('#sourceerror').textContent, /must be an object/);
  const evil = '<img src=x onerror=window.hacked=1>';
  apply(`{"guidetree":1,"id":"e","kind":"troubleshooter","title":"${evil}","start":"a","steps":{"a":{"type":"end","title":"1"},"a":{"type":"question","title":"${evil}","text":5,"options":[{"label":"${evil}","next":"${evil}"},null]},"b":null}}`);
  await wait(150);
  assert.match(e.$('#problems').textContent, /"steps\.a" appears twice/);
  assert.equal(e.document.querySelectorAll('#tree img, #form img, #problems img').length, 0);
  assert.equal(e.window.hacked, undefined);
  assert.deepEqual(e.errors, []);
});

test('deleting the first step or every step does not break the editor', async () => {
  const e = await editor();
  e.press('#form', 'Delete this step');
  assert.match(e.$('#problems').textContent, /start step "light" does not exist/);
  await wait(150);
  e.$('#undo').click();
  await wait(150);
  assert.match(e.$('#problems').textContent, /No problems found/);
  assert.equal(e.preview().querySelector('h2').textContent, sample('wifi').steps.light.title);
  for (const kind of ['new:troubleshooter', 'new:eligibility', 'new:checklist']) {
    e.type(e.$('#open'), kind, 'change');
    await wait(10);
    assert.match(e.$('#problems').textContent, /No problems found/, kind);
  }
  assert.deepEqual(e.errors, []);
});

test('comes back to the draft, and ignores a damaged one', async () => {
  const g = sample('club'); g.title = 'My draft';
  assert.match((await editor({ draft: { guide: g, base: '' } })).$('#tree').textContent, /My draft/);
  assert.match((await editor({ draft: { guide: { steps: 5 } } })).$('#tree').textContent, /Wi-Fi not working/);
});

test('axe finds no problems in the editor', async () => {
  const e = await editor({ hash: '#sample=club' });
  e.window.eval(axe.source);
  for (const step of ['Join the photo', 'How old', 'Will you', 'Bring these', 'Try our']) {
    e.press('#tree', step);
    await wait(150);
    const r = await e.window.axe.run(e.document, { rules: { 'color-contrast': { enabled: false } } });
    assert.equal(r.violations.map((v) => `${step}: ${v.id} ${v.nodes[0].html}`).join('\n'), '');
  }
});

test('typed answers and tick boxes can be made in the form', async () => {
  const e = await editor();
  const pick = (el, v) => e.type(el, v, 'change');
  pick(e.byLabel('Type'), 'text');
  let step = e.saved().steps.light;
  assert.equal(step.type, 'text');
  assert.equal(step.next, 'power', 'keeps the first way out');
  assert.equal(step.options, undefined);
  e.type(e.byLabel('Label above the box (optional)'), 'Model number');
  e.type(e.byLabel('Longest answer, in characters (optional)'), '20');
  e.byLabel('The customer may leave it empty').click();
  step = e.saved().steps.light;
  assert.deepEqual([step.label, step.maxLength, step.optional], ['Model number', 20, true]);
  assert.match(e.$('#form').textContent, /not saved in the customer’s browser/);
  await wait(150);
  assert.equal(e.preview().querySelector('label.f').textContent, 'Model number (optional)');

  pick(e.byLabel('Type'), 'multiple');
  step = e.saved().steps.light;
  assert.equal(step.type, 'multiple');
  assert.deepEqual([step.label, step.maxLength, step.optional], [undefined, undefined, undefined]);
  assert.equal(step.options.length, 2);
  assert.equal(step.options[0].next, undefined);
  e.press('#form', 'Add a box');
  e.type(e.byLabel('Box to tick', 2), 'Third thing');
  e.type(e.byLabel('Least number to tick (optional)'), '1');
  step = e.saved().steps.light;
  assert.deepEqual(step.options.map((o) => o.label), ['First thing', 'Second thing', 'Third thing']);
  assert.equal(step.min, 1);
  await wait(150);
  assert.equal(e.preview().querySelectorAll('[type=checkbox]').length, 3);
  assert.match(e.$('#tree').textContent, /Choose all that apply/);
  assert.deepEqual(e.errors, []);
});

test('checklist items can depend on tick boxes, the printer sample opens clean', async () => {
  const e = await editor({ hash: '#sample=printer' });
  assert.match(e.$('#problems').textContent, /No problems found/);
  e.press('#tree', 'Before you contact us');
  assert.equal(e.byLabel('Show this item', 2).value, 'signs');
  assert.equal(e.byLabel('The page comes out blank').checked, true);
  e.byLabel('An error code on the screen').click();
  assert.deepEqual(e.saved().steps.list.items[2].showIf, { step: 'signs', is: ['the-page-comes-out-blank', 'an-error-code-on-the-screen'] });
  assert.match(e.$('#problems').textContent, /No problems found/);
});

test('a Markdown file can be opened, and its unreadable lines are named', async () => {
  const e = await editor();
  const open = async (name, content) => {
    Object.defineProperty(e.$('#file'), 'files', { configurable: true, value: [{ name, text: async () => content }] });
    e.$('#file').dispatchEvent(new e.window.Event('change'));
    await wait(20);
  };
  await open('bad.md', '# T\n## a: A\ntype: date\n- sometime -> a\n- later -> a\n');
  assert.match(e.$('#status').textContent, /^Line 4: .*\(and 1 more\)$/);
  assert.match(e.$('#tree').textContent, /Wi-Fi not working/, 'the open guide is left alone');
  await open('printer.md', readFileSync('samples/printer.md', 'utf8'));
  assert.match(e.$('#status').textContent, /Opened printer\.md/);
  assert.deepEqual(e.saved(), sample('printer'));
  assert.match(e.$('#problems').textContent, /No problems found/);
});

test('renaming a step also renames it in the translations', async () => {
  const guide = featureGuide();
  const e = await editor({ draft: { guide, base: '' } });
  e.press('#tree', 'Join');
  assert.equal(e.byLabel('Name, as its readers write it').value, 'Testish');
  e.press('#tree', 'Who is it for?');
  e.type(e.byLabel('Step ID'), 'person', 'change');
  assert.deepEqual(Object.keys(e.saved().translations.eo.steps), ['person', 'order', 'extras', 'list', 'help']);
  assert.match(e.$('#problems').textContent, /No problems found/);
  await wait(150);
  assert.deepEqual([...e.preview().querySelectorAll('.langs button')].map((b) => b.textContent), ['English', 'Testish']);
});

test('a second language can be added and written in the form, without JSON', async () => {
  const e = await editor({ hash: '#sample=club' });
  e.press('#tree', 'Join the photo');
  e.type(e.byLabel('Language code'), 'not a code');
  e.press('#form', 'Add a language');
  assert.match(e.$('#form').textContent, /Use a language code/);
  e.type(e.byLabel('Language code'), 'EN');
  e.press('#form', 'Add a language');
  assert.match(e.$('#form').textContent, /already has that language/);
  e.type(e.byLabel('Language code'), 'eo');
  e.press('#form', 'Add a language');
  assert.match(e.$('#problems').textContent, /eo: some words have no translation/);
  e.type(e.byLabel('Name, as its readers write it'), 'Testish');
  e.type(e.byLabel('Name of the first language, on its button'), 'English');
  e.type(e.byLabel('Guide title'), 'JOIN');
  e.press('#tree', 'Will you');
  e.type(e.byLabel('Title', 0), 'CAMERA?');
  e.type(e.byLabel('Answer 1', 0), 'OWN');
  const words = e.saved().translations.eo;
  assert.equal(words.name, 'Testish');
  assert.equal(words.title, 'JOIN');
  assert.equal(words.steps.camera.title, 'CAMERA?');
  assert.deepEqual(Object.values(words.steps.camera.options), [{ label: 'OWN' }]);
  await wait(150);
  assert.deepEqual([...e.preview().querySelectorAll('.langs button')].map((b) => b.textContent), ['English', 'Testish']);
  e.press('#tree', 'Join the photo');
  e.press('#form', 'Remove language eo');
  assert.equal(e.saved().translations, undefined);
  assert.equal(e.saved().languageName, undefined);
  assert.deepEqual(e.errors, []);
});

test('translations stay with their answer when answers are moved, removed or renamed', async () => {
  const guide = featureGuide((g) => {
    delete g.steps.who.options[0].id; delete g.steps.who.options[1].id; // ids by position: the hard case
    g.translations.eo.steps.who.options = { 1: { label: 'ME' }, 2: { label: 'GIFT' } };
    g.steps.list.links = [{ label: 'One', url: 'a' }, { label: 'Two', url: 'b' }];
    g.translations.eo.steps.list.links = ['ONE', 'TWO'];
  });
  const e = await editor({ draft: { guide, base: '' } });
  const words = () => e.saved().translations.eo.steps;
  e.press('#tree', 'Who is it for?');
  e.press('#form', 'Move answer 1 down');
  assert.deepEqual(e.saved().steps.who.options.map((o) => o.label), ['A gift', 'Me']);
  assert.deepEqual(words().who.options, { 1: { label: 'GIFT' }, 2: { label: 'ME' } });
  e.press('#form', 'Remove answer 1');
  assert.deepEqual(words().who.options, { 1: { label: 'ME' } });
  e.press('#tree', 'Bring these');
  e.press('#form', 'Move link 1 down');
  assert.deepEqual(words().list.links, ['TWO', 'ONE']);

  e.press('#tree', 'What do you need?');
  e.type(e.byLabel('ID of this box', 0), 'cap', 'change');
  assert.match(e.$('#form').textContent, /already uses this ID/);
  e.type(e.byLabel('ID of this box', 0), 'a,b', 'change');
  assert.match(e.$('#form').textContent, /must not contain a comma/);
  assert.equal(e.saved().steps.extras.options[0].id, 'bag');
  e.type(e.byLabel('ID of this box', 0), 'sack', 'change');
  assert.deepEqual(words().extras.options.sack, { label: 'BAG' });
  assert.equal(e.saved().steps.list.items[1].showIf.is, 'sack', 'a condition on the answer follows the new id');
  assert.deepEqual(e.saved().steps.list.items[2].showIf.is, ['sack', 'cap']);
  assert.match(e.$('#problems').textContent, /No problems found/);

  e.press('#tree', 'What is your order');
  e.press('#form', 'Delete this step');
  assert.equal(words().order, undefined);
  assert.doesNotMatch(e.$('#problems').textContent, /eo: step "order" does not exist/);
  e.$('#undo').click();
  assert.equal(words().order.title, 'ORDER NUMBER?');
  assert.deepEqual(e.errors, []);
});

test('an item can depend on several steps, set in the form', async () => {
  const e = await editor({ draft: { guide: featureGuide(), base: '' } });
  e.press('#tree', 'Bring these');
  e.press('#form', 'Add another condition');
  const item = () => e.saved().steps.list.items[1];
  assert.deepEqual(item().showIf, [{ step: 'extras', is: 'bag' }, { step: 'who', is: [] }]);
  e.byLabel('A gift', 0).click();
  assert.deepEqual(item().showIf[1], { step: 'who', is: ['gift'] });
  assert.match(e.$('#problems').textContent, /No problems found/);
  e.type(e.byLabel('And also'), '-', 'change');
  assert.deepEqual(item().showIf, { step: 'extras', is: 'bag' }, 'one condition is stored without a list');
  e.type(e.byLabel('Show this item', 1), '-', 'change');
  assert.equal(item().showIf, undefined);
  assert.deepEqual(e.errors, []);
});

test('a step can be copied with its translation, and found by any of its words', async () => {
  const e = await editor({ draft: { guide: featureGuide(), base: '' } });
  e.press('#tree', 'What do you need?');
  e.press('#form', 'Copy this step');
  const { steps, translations } = e.saved();
  assert.deepEqual(Object.keys(steps), ['who', 'order', 'extras', 'extras-copy', 'list', 'help']);
  assert.deepEqual(steps['extras-copy'].options, steps.extras.options);
  assert.equal(steps['extras-copy'].title, 'What do you need? (copy)');
  assert.deepEqual(translations.eo.steps['extras-copy'], translations.eo.steps.extras);
  assert.equal(e.byLabel('Step ID').value, 'extras-copy');
  e.press('#form', 'Copy this step');
  assert.ok(e.saved().steps['extras-copy-copy']);

  const nodes = () => [...e.$('#tree').querySelectorAll('.node')].map((n) => n.querySelector('span').firstChild.textContent);
  const all = nodes().length;
  e.type(e.$('#find'), 'size CHART');
  assert.deepEqual(nodes(), ['Bring these']);
  assert.match(e.$('#found').textContent, /^1 of 7 steps/);
  e.type(e.$('#find'), 'zebra');
  assert.match(e.$('#found').textContent, /No step/);
  e.type(e.$('#find'), '');
  assert.equal(nodes().length, all);
  assert.deepEqual(e.errors, []);
});

test('a ticked box can be sent to its own step in the form', async () => {
  const e = await editor({ draft: { guide: featureGuide(), base: '' } });
  e.press('#tree', 'What do you need?');
  e.type(e.byLabel('If ticked, go to', 1), 'help', 'change');
  assert.equal(e.saved().steps.extras.options[1].next, 'help');
  assert.match(e.$('#problems').textContent, /No problems found/);
  assert.match(e.$('#tree').textContent, /Otherwise/);
  e.type(e.byLabel('If ticked, go to', 1), '-', 'change');
  assert.equal('next' in e.saved().steps.extras.options[1], false);
  e.press('#tree', 'What is your order number?');
  e.type(e.byLabel('What may be typed'), 'digits', 'change');
  assert.equal(e.saved().steps.order.format, 'digits');
  assert.deepEqual(e.errors, []);
});

test('a guide can be downloaded as an outline, and a translation as a table and put back', async () => {
  const e = await editor({ draft: { guide: featureGuide(), base: '' } });
  const files = [];
  e.window.Blob = class { constructor(parts) { files.push(parts.join('')); } };
  e.window.URL.createObjectURL = () => 'blob:x';
  e.window.URL.revokeObjectURL = () => {};
  e.window.HTMLAnchorElement.prototype.click = () => {};
  e.$('#publish').click();
  e.$('#outline').click();
  assert.match(files[0], /^# Join/);
  assert.match(e.$('#usewarn').textContent, /translations/);
  e.press('#tree', 'Join');
  e.press('#form', 'Table for a translator');
  const input = e.byLabel('Put a filled-in table back (.csv)');
  Object.defineProperty(input, 'files', { value: [{ name: 'g.csv', text: async () => files[1].replace(',JOIN', ',JOIN US') }] });
  input.dispatchEvent(new e.window.Event('change'));
  await wait(20);
  assert.equal(e.saved().translations.eo.title, 'JOIN US');
  assert.match(e.$('#status').textContent, /eo: \d+ text\(s\) added/);
  e.$('#undo').click();
  assert.equal(e.saved().translations.eo.title, 'JOIN');
  assert.deepEqual(e.errors, []);
});
