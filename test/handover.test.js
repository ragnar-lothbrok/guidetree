// What the page hands to the widget, and what the widget hands on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { receiver, readMessage } from '../examples/support-receiver.js';
import { languageNames } from '../src/strings.js';
import { dateGuide, featureGuide, numberGuide, sample } from './helpers.js';
import { page, show, tick } from './page.js';

const now = () => new Date('2026-12-26T06:00:00Z');
const input = (p) => p.root.querySelector('form .in');
const submit = (p) => p.root.querySelector('form').dispatchEvent(new p.window.Event('submit', { bubbles: true, cancelable: true }));
const KEY = 'guidetree:feat';

test('the Hindi sample opens in the language asked for and carries its English words', async () => {
  const p = await show(sample('wifi.hi'), { language: 'hi' });
  assert.match(p.heading(), /राउटर/);
  p.press('English');
  assert.equal(p.heading(), 'What does the internet light on the router show?');
  assert.ok(!/[\u0900-\u097f]/.test(p.root.querySelector('.main .body').parentNode.querySelector('.opts').textContent), 'nothing is left in Hindi');
});

test('the draft Urdu and Arabic files are complete, marked as drafts, and turn the layout around', async () => {
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const en = read('src/lang/en.json').strings;
  const holes = (x) => (x.match(/\{\w+\}/g) || []).sort().join();
  for (const [code, built] of [['ur', false], ['ar', false]]) {
    const file = read(`languages/${code}.json`);
    assert.match(file.status, /^Draft/);
    assert.equal(languageNames().some((l) => l.language === code), built, 'not offered until someone has read it');
    assert.deepEqual(Object.keys(file.strings), Object.keys(en), code);
    for (const key in en) assert.equal(holes(file.strings[key]), holes(en[key]), `${code}: ${key}`);
    const p = page({ html: `<div data-guide="/g.json" data-words="/w.json" data-language="${code}"></div>`, files: { '/g.json': featureGuide(), '/w.json': file } });
    await tick(20);
    const box = p.document.querySelector('[data-guide]').shadowRoot.querySelector('.gt');
    assert.equal(box.dir, 'rtl');
    assert.match(box.textContent, new RegExp(file.strings.stillStuck.replace('?', '\\?')));
  }
});

test('a language picked in the widget is remembered with the progress, and forgotten with it', async () => {
  const p = await show(featureGuide());
  p.press('Testish');
  const saved = p.window.localStorage.getItem(KEY);
  assert.equal(JSON.parse(saved).language, 'eo');
  const again = (options, storage = saved) => show(featureGuide(), options, { storage: { [KEY]: storage } });
  assert.equal((await again()).heading(), 'WHO?');
  assert.equal((await again({ language: 'en' })).heading(), 'WHO?', 'the customer chose, so the page does not overrule it');
  assert.equal((await again({ resume: false })).heading(), 'Who is it for?');
  assert.equal((await again({ now: () => new Date(Date.now() + 40 * 86400000) })).heading(), 'Who is it for?', 'after 30 days');
  assert.equal((await again({}, saved.replace('"eo"', '"zz"'))).heading(), 'Who is it for?', 'a language the guide no longer has');
  const back = await again();
  back.widget.forget();
  assert.equal(back.window.localStorage.getItem(KEY), null);
});

test('answers the page already knows are shown for the customer to check, never sent on their own', async () => {
  const guide = dateGuide([{ id: 'new', withinDays: 30, next: 'b' }, { id: 'old', otherwise: true, next: 'z' }]);
  const p = await show(guide, { now, known: { a: '2026-12-20' } });
  assert.equal(p.heading(), 'When?', 'the guide still waits for the customer');
  assert.equal(input(p).value, '2026-12-20');
  const hint = p.root.querySelector(`#${input(p).getAttribute('aria-describedby').split(' ')[0]}`);
  assert.match(hint.textContent, /Please check/);
  input(p).value = '2026-12-19';
  submit(p);
  p.press('Back');
  assert.equal(input(p).value, '2026-12-19', 'what the customer entered wins over what the page knew');
  assert.ok(!p.root.textContent.includes('Filled in for you'));

  const german = numberGuide([{ id: 'x', otherwise: true, next: 'z' }], { decimals: 1 });
  assert.equal(input(await show(german, { language: 'de', known: { a: 2.5 } })).value, '2,5');
  assert.equal(input(await show(german, { known: { b: 2.5 } })).value, '');
});

const atSupport = async (send, pageOptions) => {
  const p = await show(featureGuide(), { send }, pageOptions);
  p.press('Me');
  p.press('Still stuck?');
  const button = () => [...p.root.querySelectorAll('button')].find((b) => b.textContent === 'Send to support');
  return { ...p, button, area: p.root.querySelector('textarea'), status: () => p.root.querySelector('.send [role=status]').textContent };
};

test('the send button hands over the message as the customer left it, once', async () => {
  const got = [];
  let finish;
  const p = await atSupport((m) => { got.push({ ...m }); return new Promise((done) => { finish = done; }); });
  const sent = [];
  p.host.addEventListener('guidetree:sent', (e) => sent.push(e.detail));
  assert.deepEqual(got, [], 'nothing leaves before the button is pressed');
  p.area.value = 'Only this.';
  p.button().click();
  p.button().click();
  assert.equal(p.status(), 'Sending…');
  finish();
  await tick();
  assert.match(p.status(), /^Sent/);
  p.button().click();
  assert.deepEqual(got, [{ guide: 'feat', title: 'Join', step: 'order', language: 'en', message: 'Only this.' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [{ guide: 'feat', step: 'order' }]);
  assert.deepEqual(p.errors, []);
});

test('a message that could not be sent says so and can be tried again', async () => {
  let tries = 0;
  const p = await atSupport(() => { tries += 1; if (tries === 1) throw new Error('down'); });
  p.button().click();
  await tick();
  assert.match(p.status(), /could not be sent/);
  assert.equal(p.button().hasAttribute('aria-disabled'), false);
  p.button().click();
  await tick();
  assert.match(p.status(), /^Sent/);
  const empty = await atSupport(() => assert.fail('an empty message was sent'));
  empty.area.value = '  ';
  empty.button().click();
  assert.equal(empty.status(), '');
});

test('without the option there is no send button, and only web addresses are used', async () => {
  assert.equal((await atSupport(undefined)).button(), undefined);
  const p = await atSupport('ftp://shop.example/x');
  p.button().click();
  await tick();
  assert.match(p.status(), /could not be sent/);
});

test('data attributes on the script tag set the known answers and the address', async () => {
  const p = page({
    html: '<div data-guide="/g.json" data-send="/help" data-known=\'{"order":"AB-7"}\'></div><div data-guide="/g.json" data-known="{oops"></div>',
    files: { '/g.json': featureGuide((g) => { g.start = 'order'; }) },
  });
  await tick(20);
  const [one, two] = [...p.document.querySelectorAll('[data-guide]')].map((el) => el.shadowRoot);
  assert.equal(one.querySelector('.in').value, 'AB-7');
  assert.equal(two.querySelector('.in').value, '', 'bad JSON is ignored and the guide still works');
  const calls = [];
  p.window.fetch = async (url, init) => { calls.push([String(url), init.method, JSON.parse(init.body).guide]); return { ok: true }; };
  const press = (label) => [...one.querySelectorAll('button')].find((b) => b.textContent === label).click();
  press('Still stuck?');
  press('Send to support');
  await tick();
  assert.deepEqual(calls, [['https://shop.example/help', 'POST', 'feat']]);
});

test('the example receiver takes messages from its own page only', async (t) => {
  const got = [];
  let fail = false;
  const server = receiver('https://shop.example', (m) => { if (fail) throw new Error('down'); got.push(m); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const good = { guide: 'wifi', title: 'Wi-Fi', step: 'cable', language: 'en', message: 'Help' };
  const send = async (body, { origin = 'https://shop.example', method = 'POST' } = {}) =>
    (await fetch(`http://127.0.0.1:${server.address().port}/`, { method, headers: { origin }, body: method === 'POST' ? body : undefined })).status;
  assert.equal(await send(JSON.stringify({ ...good, extra: 1 })), 204);
  assert.deepEqual(got, [good], 'fields it does not know are dropped');
  assert.equal(await send(JSON.stringify(good), { origin: 'https://other.example' }), 403);
  assert.equal(await send('', { method: 'OPTIONS' }), 204);
  assert.equal(await send('', { method: 'GET' }), 405);
  assert.equal(await send('{'), 400);
  assert.equal(await send(JSON.stringify({ ...good, message: 'x'.repeat(30000) })), 413);
  fail = true;
  assert.equal(await send(JSON.stringify(good)), 502);
  assert.equal(got.length, 1);
  assert.equal(readMessage('null'), null);
});
