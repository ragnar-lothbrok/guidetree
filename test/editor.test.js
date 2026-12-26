// Runs the built editor inside a simulated page. Run "npm run build" first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import axe from 'axe-core';
import { JSDOM, VirtualConsole } from 'jsdom';
import { sample } from './helpers.js';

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
