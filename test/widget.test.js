// Runs the built script inside a simulated page. Run "npm run build" first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import axe from 'axe-core';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildPage } from '../src/page.js';
import { sample, small } from './helpers.js';

const script = readFileSync('dist/guidetree.min.js', 'utf8');
const tick = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });

function page({ html = '<main></main>', url = 'https://shop.example/help', storage = {}, files = {} } = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => errors.push(e));
  virtualConsole.on('error', (e) => errors.push(e));
  const dom = new JSDOM(`<!doctype html><html lang="en"><title>Shop</title><body>${html}</body></html>`, { url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  const { window } = dom;
  for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  window.fetch = async (u) => {
    const path = new URL(u).pathname;
    return path in files ? { ok: true, status: 200, url: String(u), json: async () => files[path] } : { ok: false, status: 404 };
  };
  window.eval(script);
  return { window, document: window.document, errors };
}

async function show(guide, options = {}, pageOptions = {}) {
  const p = page(pageOptions);
  const host = p.document.querySelector('main');
  const widget = p.window.guidetree.mount(host, { guide, ...options });
  await tick();
  const root = host.shadowRoot;
  const buttons = () => [...root.querySelectorAll('button,a')];
  const press = (label) => {
    const b = buttons().find((x) => x.textContent.trim().startsWith(label));
    assert.ok(b, `no button "${label}" in ${buttons().map((x) => x.textContent)}`);
    b.click();
  };
  return { ...p, host, widget, root, press, heading: () => root.querySelector('h2').textContent };
}

const fixedNow = () => new Date('2026-12-26T06:00:00Z');

test('walks through a guide, moves focus to each new heading and saves progress', async () => {
  const p = await show(sample('wifi'));
  assert.equal(p.root.activeElement, null, 'does not take focus when the page opens');
  p.press('Red or blinking');
  assert.equal(p.heading(), 'Restart the router');
  assert.equal(p.root.activeElement, p.root.querySelector('h2'));
  assert.equal(p.root.querySelectorAll('.do li').length, 3);
  assert.ok(p.window.localStorage.getItem('guidetree:wifi'));
  p.press('Back');
  assert.equal(p.heading(), 'What does the internet light on the router show?');
  assert.match(p.root.querySelector('.was').textContent, /Red or blinking.*your last answer/);
  assert.deepEqual(p.errors, []);
});

test('comes back to the same place on the next visit', async () => {
  const first = await show(sample('wifi'));
  first.press('Red or blinking');
  const storage = { 'guidetree:wifi': first.window.localStorage.getItem('guidetree:wifi') };
  const second = await show(sample('wifi'), {}, { storage });
  assert.equal(second.heading(), 'Restart the router');
  assert.match(second.root.querySelector('.notice').textContent, /Welcome back/);
  const off = await show(sample('wifi'), { resume: false }, { storage });
  assert.equal(off.heading(), 'What does the internet light on the router show?');
  const damaged = await show(sample('wifi'), {}, { storage: { 'guidetree:wifi': '{oops' } });
  assert.equal(damaged.heading(), 'What does the internet light on the router show?');
});

test('links open a step, but not past the rules of an eligibility check', async () => {
  const open = (name, step) => show(sample(name), { now: fixedNow }, { url: `https://shop.example/#guidetree=${name}/${step}` });
  assert.equal((await open('wifi', 'cable')).heading(), 'Check the internet cable');
  const w = await open('warranty', 'covered');
  assert.equal(w.heading(), 'Do you have the bill or the order number?');
  assert.match(w.root.querySelector('.notice').textContent, /start here/);
  assert.match((await open('wifi', 'gone')).root.querySelector('.notice').textContent, /no longer/);
  assert.equal((await open('wifi', '%E0%A4%A')).heading(), 'What does the internet light on the router show?');
});

test('date step: errors are announced and tied to the field, then the rule is shown', async () => {
  const p = await show(sample('warranty'), { now: fixedNow });
  p.press('Yes'); p.press('It stopped'); p.press('Something else');
  const input = () => p.root.querySelector('input');
  const submit = () => p.root.querySelector('form').dispatchEvent(new p.window.Event('submit', { cancelable: true }));
  submit();
  const error = p.root.querySelector('[role=alert]');
  assert.equal(error.textContent, 'Enter a full date.');
  assert.equal(input().getAttribute('aria-describedby'), error.id);
  assert.equal(input().getAttribute('aria-invalid'), 'true');
  assert.equal(p.root.activeElement, input());
  assert.equal(input().max, '2026-12-26');
  input().value = '2026-12-01';
  submit();
  assert.equal(p.heading(), 'Your repair should be free');
  assert.match(p.root.querySelector('.why').textContent, /Rule 3.*25 days ago/);
});

test('checklist: ticks, progress and the WhatsApp text', async () => {
  const p = await show(sample('club'));
  p.root.querySelector('input').value = '30';
  p.root.querySelector('form').dispatchEvent(new p.window.Event('submit', { cancelable: true }));
  p.press('No, I will bring');
  const boxes = [...p.root.querySelectorAll('[type=checkbox]')];
  assert.equal(boxes.length, 3);
  assert.equal(p.root.querySelector('.prog').textContent, '0 of 2 ready');
  boxes[0].click(); boxes[1].click();
  assert.equal(p.root.querySelector('.prog').textContent, 'Everything you need is ready.');
  const link = [...p.root.querySelectorAll('a')].find((a) => a.textContent.startsWith('Share'));
  link.addEventListener('click', (e) => e.preventDefault());
  link.click();
  assert.match(link.href, /^https:\/\/wa\.me\/\?text=/);
  assert.match(decodeURIComponent(link.href), /☑ Filled-in joining form/);
});

test('still stuck: message can be edited and the links follow', async () => {
  const p = await show(sample('wifi'));
  p.press('Red or blinking'); p.press('Still stuck?');
  const area = p.root.querySelector('textarea');
  assert.match(area.value, /Restart the router: Got stuck here/);
  area.value = 'Only this & that';
  area.dispatchEvent(new p.window.Event('input'));
  const links = [...p.root.querySelectorAll('.acts a')].map((a) => a.href);
  assert.equal(links[0], 'https://wa.me/910000000000?text=Only%20this%20%26%20that');
  assert.match(links[1], /^mailto:help@lanternlane\.example\?subject=.*body=Only%20this%20%26%20that$/);
});

test('nothing in a guide can run as code', async () => {
  const evil = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>';
  const g = {
    guidetree: 1, id: 'evil', kind: 'eligibility', title: evil, intro: evil, note: evil, start: 'a', stuck: 's',
    support: { whatsapp: '91000"onclick=', email: 'a@b.example?bcc=x@y.example', phone: 'javascript:window.hacked=1' },
    steps: {
      a: { type: 'question', title: evil, text: evil, image: { src: 'javascript:window.hacked=1', alt: evil }, options: [{ id: evil, label: evil, note: evil, reason: evil, rule: evil, next: 'c' }] },
      c: { type: 'instruction', title: evil, list: [evil], image: { src: 'data:text/html,<script>1</script>', alt: '' }, next: 'n' },
      n: { type: 'number', title: evil, unit: evil, label: evil, rules: [{ otherwise: true, reason: `{value} {constructor} ${evil}`, next: 'l' }] },
      l: { type: 'end', title: evil, text: evil, links: [{ label: 'bad', url: 'javascript:window.hacked=1' }, { label: 'bad2', url: ' java\nscript:window.hacked=1' }, { label: 'bad3', url: 'data:text/html,x' }, { label: 'ok', url: 'https://ok.example' }] },
      s: { type: 'support', title: evil },
      k: { type: 'checklist', title: evil, items: [{ label: evil, note: evil, link: 'javascript:window.hacked=1' }] },
    },
  };
  const p = await show(g);
  const clean = () => {
    assert.equal(p.root.querySelectorAll('script').length, 0);
    for (const el of p.root.querySelectorAll('*')) {
      for (const a of el.attributes) {
        assert.ok(!/^on/i.test(a.name), a.name);
        if (['href', 'src'].includes(a.name)) assert.match(a.value, /^(https:|mailto:|tel:)/);
      }
    }
    assert.equal(p.window.hacked, undefined);
  };
  clean();
  p.press('<img'); clean();
  p.press('Continue'); clean();
  p.root.querySelector('input').value = '5';
  p.root.querySelector('form').dispatchEvent(new p.window.Event('submit', { cancelable: true }));
  clean();
  assert.match(p.root.querySelector('.why').textContent, /^Why this result5/);
  p.press('Still stuck?'); clean();
  p.widget.show('k'); clean();
  await tick(20);
  clean();
});

test('a standalone page runs the guide, and the guide text cannot close the script tag', async () => {
  const g = small((x) => { x.title = '</script><script>window.hacked=1</script><!--'; x.steps.a.title = '</SCRIPT>\u2028ok'; });
  const dom = new JSDOM(buildPage(g, script), { url: 'https://shop.example/', runScripts: 'dangerously' });
  await tick(50);
  assert.equal(dom.window.hacked, undefined);
  assert.equal(dom.window.document.title, g.title);
  const host = [...dom.window.document.querySelectorAll('div')].find((d) => d.shadowRoot);
  assert.match(host.shadowRoot.querySelector('h2').textContent, /<\/SCRIPT>/);
});

test('data attributes, languages and a guide that cannot be loaded', async () => {
  const words = { language: 'ta', strings: { back: 'பின்' } };
  const p = page({
    html: '<div id="a" data-guide="g.json" data-language="hi"></div><div id="b" data-guide="none.json"></div><div id="c" data-guide="g.json" data-language="ta" data-words="ta.json"></div>',
    files: { '/g.json': sample('wifi'), '/ta.json': words },
  });
  await tick(30);
  const root = (id) => p.document.getElementById(id).shadowRoot;
  const press = (id, n) => root(id).querySelectorAll('.opt')[n].click();
  press('a', 1); press('c', 1);
  assert.match(root('a').querySelector('.foot').textContent, /पीछे/);
  assert.equal(root('a').querySelector('section').lang, 'hi');
  assert.equal(root('a').querySelector('h2').lang, 'en');
  assert.match(root('b').textContent, /could not be loaded/);
  assert.match(root('c').querySelector('.foot').textContent, /பின்.*Still stuck/);
});

test('images are found relative to the guide file', async () => {
  const p = page({ html: '<div data-guide="guides/g.json"></div>', files: { '/guides/g.json': sample('wifi') } });
  await tick(20);
  assert.equal(p.document.querySelector('div').shadowRoot.querySelector('img').src, 'https://shop.example/guides/img/router-lights.svg');
});

test('works when storage is blocked', async () => {
  const p = page();
  Object.defineProperty(p.window, 'localStorage', { get() { throw new Error('blocked'); } });
  const host = p.document.querySelector('main');
  p.window.guidetree.mount(host, { guide: small() });
  await tick();
  host.shadowRoot.querySelector('.opt').click();
  assert.equal(host.shadowRoot.querySelector('h2').textContent, 'Do B');
});

test('every interface string exists in both languages with the same placeholders', () => {
  const [en, hi] = ['en', 'hi'].map((l) => JSON.parse(readFileSync(`src/lang/${l}.json`, 'utf8')).strings);
  const marks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  assert.deepEqual(Object.keys(hi), Object.keys(en));
  for (const k of Object.keys(en)) assert.equal(marks(hi[k]), marks(en[k]), k);
});

test('axe finds no accessibility problems on any kind of step', async () => {
  for (const [name, steps] of [['wifi', ['light', 'cable', 'fixed', 'help']], ['warranty', ['bought', 'paid-repair']], ['club', ['age', 'papers']]]) {
    const p = await show(sample(name), { now: fixedNow });
    p.window.eval(axe.source);
    for (const id of steps) {
      p.widget.show(id);
      const r = await p.window.axe.run(p.document, { rules: { 'color-contrast': { enabled: false }, 'page-has-heading-one': { enabled: false } } });
      assert.equal(r.violations.map((v) => `${id}: ${v.id} ${v.nodes.map((n) => n.html).join(' ')}`).join('\n'), '');
    }
  }
});

test('the documented JavaScript methods, options and events', async () => {
  const p = page({ files: { '/wifi.json': sample('wifi') } });
  const host = p.document.querySelector('main');
  const seen = [];
  for (const name of ['ready', 'step', 'error']) {
    p.document.addEventListener(`guidetree:${name}`, (e) => seen.push([name, JSON.parse(JSON.stringify(e.detail))]));
  }
  p.window.guidetree.addLanguage({ language: 'xx', name: 'Test', strings: { back: 'BACK!' } });
  const widget = p.window.guidetree.mount(host, { guide: 'wifi.json', language: 'xx' });
  assert.equal(widget.session, undefined);
  await tick(20);
  const saved = () => p.window.localStorage.getItem('guidetree:wifi');
  const heading = () => host.shadowRoot.querySelector('h2').textContent;
  const opt = (n) => host.shadowRoot.querySelectorAll('.opt')[n].click();
  opt(1);
  assert.equal(widget.session.current, 'restart');
  assert.equal(widget.session.history.length, 1);
  assert.match(host.shadowRoot.querySelector('.foot').textContent, /BACK!/);
  const edited = sample('wifi');
  edited.steps.restart.title = 'Edited';
  widget.update(edited);
  assert.equal(heading(), 'Edited');
  widget.forget();
  assert.equal(saved(), null);
  assert.equal(heading(), 'Edited');
  opt(1);
  assert.ok(saved());
  widget.show('fixed');
  assert.equal(widget.session.current, 'fixed');
  widget.restart();
  assert.equal(widget.session.current, 'light');
  widget.destroy();
  assert.equal(host.shadowRoot.childElementCount, 0);
  assert.ok(saved(), 'destroy keeps saved progress');
  p.window.guidetree.mount(p.document.body.appendChild(p.document.createElement('div')), { guide: 'none.json' });
  await tick(20);
  assert.deepEqual(seen, [
    ['ready', { guide: 'wifi', step: 'light' }],
    ['step', { guide: 'wifi', step: 'restart', type: 'instruction' }],
    ['step', { guide: 'wifi', step: 'cable', type: 'instruction' }],
    ['step', { guide: 'wifi', step: 'light', type: 'question' }],
    ['error', {}],
  ]);
});

test('resumeDays decides how long progress is kept', async () => {
  const first = await show(sample('wifi'), { now: fixedNow });
  first.press('Red or blinking');
  const storage = { 'guidetree:wifi': first.window.localStorage.getItem('guidetree:wifi') };
  const later = (days, options) => show(sample('wifi'), { now: () => new Date(fixedNow().getTime() + days * 86400000), ...options }, { storage });
  assert.equal((await later(29)).heading(), 'Restart the router');
  assert.notEqual((await later(31)).heading(), 'Restart the router');
  assert.equal((await later(31, { resumeDays: 60 })).heading(), 'Restart the router');
});
