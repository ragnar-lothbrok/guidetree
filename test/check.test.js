import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHECKS, checkGuide, checkImages } from '../src/check.js';
import { parseGuide } from '../src/json.js';
import { STEP_TYPES } from '../src/guide.js';
import { dateGuide, featureGuide, numberGuide, sample, small } from './helpers.js';

const now = new Date('2026-12-26T06:00:00Z');
const run = (g, o) => checkGuide(g, { now, ...o });
const codes = (g, o) => run(g, o).map((p) => p.code);
const covered = new Set();
const expect = (g, code, step, message, o) => {
  const p = run(g, o).find((x) => x.code === code && (step === undefined || x.step === step) && (!message || message.test(x.message)));
  assert.ok(p, `expected ${code} at ${step}, got ${JSON.stringify(run(g, o))}`);
  covered.add(code);
  return p;
};
const edit = (change) => small(change);

test('good guides have no problems', () => {
  assert.deepEqual(codes(small()), []);
  for (const s of ['wifi', 'wifi.hi', 'warranty', 'club', 'printer']) assert.deepEqual(run(sample(s)), [], s);
  assert.deepEqual(run(featureGuide()), []);
});

test('bad-format', () => {
  expect([], 'bad-format', '');
  expect(null, 'bad-format', '');
  expect(edit((g) => { delete g.guidetree; }), 'bad-format', '');
  expect(edit((g) => { g.id = 'has space'; }), 'bad-format', '');
  expect(edit((g) => { g.kind = 'quiz'; }), 'bad-format', '');
  expect(edit((g) => { g.steps = {}; }), 'bad-format', '', /no steps/);
  expect(edit((g) => { g.steps.b.type = 'video'; }), 'bad-format', 'b');
  expect(edit((g) => { g.steps.b = 'x'; }), 'bad-format', 'b');
  expect(edit((g) => { g.steps.a.options = 'x'; }), 'bad-format', 'a');
  expect(edit((g) => { g.steps.b.list = [1]; }), 'bad-format', 'b');
  expect(edit((g) => { g.steps.z.outcome = 'maybe'; }), 'bad-format', 'z');
  expect(edit((g) => { g.steps.z = { type: 'checklist', title: 'L', items: [] }; }), 'bad-format', 'z', /no items/);
});

test('duplicate-name: repeated ids and repeated names in the JSON text', () => {
  expect(edit((g) => { g.steps.a.options[1].id = 'x'; }), 'duplicate-name', 'a');
  const { guide, repeated } = parseGuide('{"a":{"q\\"":1,"q\\"":2},"steps":{"s":{"title":"{,:"},"t":[{"k":1},{"k":2,"k":3}],"s":{}}}');
  assert.deepEqual(repeated, ['a.q"', 'steps.t.1.k', 'steps.s']);
  assert.ok(guide.steps);
  expect(small(), 'duplicate-name', 's', undefined, { repeated: ['steps.s'] });
});

test('missing-start and missing-step', () => {
  expect(edit((g) => { g.start = 'q'; }), 'missing-start');
  expect(edit((g) => { delete g.start; }), 'missing-start');
  expect(edit((g) => { g.start = 'constructor'; }), 'missing-start');
  expect(edit((g) => { g.steps.b.next = 'q'; }), 'missing-step', 'b');
  expect(edit((g) => { g.steps.a.options[0].next = '__proto__'; }), 'missing-step', 'a');
  expect(edit((g) => { g.stuck = 'q'; }), 'missing-step', '');
});

test('dead-end', () => {
  expect(edit((g) => { delete g.steps.b.next; }), 'dead-end', 'b');
  expect(edit((g) => { g.steps.a.options = []; }), 'dead-end', 'a');
  expect(edit((g) => { delete g.steps.a.options[1].next; }), 'dead-end', 'a', /"y"/);
  expect(numberGuide([]), 'dead-end', 'a');
});

test('loop: only when there is no way out', () => {
  expect(edit((g) => { g.steps.b.next = 'b'; }), 'loop', 'b');
  const p = expect(edit((g) => {
    g.steps.b.next = 'c';
    g.steps.c = { type: 'instruction', title: 'C', next: 'b' };
  }), 'loop');
  assert.match(p.message, /b → c → b|c → b → c/);
  assert.ok(!codes(edit((g) => { g.steps.b = { type: 'instruction', title: 'B', options: [{ label: 'again', next: 'a' }, { label: 'ok', next: 'z' }] }; })).includes('loop'));
  // The only way out is a rule that can never apply, so it is still a loop.
  expect(numberGuide([{ otherwise: true, next: 'a' }, { min: 3, next: 'z' }]), 'loop', 'a');
  // A guide-wide "still stuck" button does not hide a loop.
  expect(edit((g) => { g.stuck = 'z'; g.steps.b.next = 'b'; }), 'loop', 'b');
});

test('unreachable', () => {
  expect(edit((g) => { g.steps.lost = { type: 'end', title: 'Lost' }; }), 'unreachable', 'lost');
  assert.ok(!codes(edit((g) => { g.steps.h = { type: 'support', title: 'H' }; g.stuck = 'h'; })).includes('unreachable'));
  // Two steps that only lead to each other are not reachable either.
  const g = edit((x) => { x.steps.p = { type: 'instruction', title: 'P', next: 'q' }; x.steps.q = { type: 'instruction', title: 'Q', next: 'z' }; });
  assert.deepEqual(run(g).filter((p) => p.code === 'unreachable').map((p) => p.step), ['p', 'q']);
});

test('missing-image and missing-alt', async () => {
  expect(edit((g) => { g.steps.b.image = { src: '', alt: 'x' }; }), 'missing-image', 'b');
  expect(edit((g) => { g.steps.b.image = { src: 'javascript:alert(1)', alt: 'x' }; }), 'missing-image', 'b');
  expect(edit((g) => { g.steps.b.image = { src: 'a.svg' }; }), 'missing-alt', 'b');
  assert.deepEqual(codes(edit((g) => { g.steps.b.image = { src: 'a.svg', alt: '' }; })), []);
  const g = edit((x) => { x.steps.b.image = { src: 'gone.svg', alt: '' }; });
  assert.equal((await checkImages(g, () => false))[0].step, 'b');
  assert.deepEqual(await checkImages(g, () => true), []);
  assert.deepEqual(await checkImages(g, () => null), []);
});

test('bad-rule', () => {
  for (const r of [{}, { withinDays: '365' }, { withinDays: -1 }, { withinMonths: 1.5 }, { onOrAfter: '2026-02-30' }, { future: 'yes' }]) {
    expect(dateGuide([{ ...r, next: 'z' }]), 'bad-rule', 'a');
  }
  expect(numberGuide([{ min: 'x', next: 'z' }]), 'bad-rule', 'a');
  expect(numberGuide([{ otherwise: true, next: 'z' }], { min: 5, max: 1 }), 'bad-rule', 'a');
  expect(numberGuide([{ otherwise: true, next: 'z' }], { decimals: 9 }), 'bad-rule', 'a');
  expect(dateGuide([{ otherwise: true, next: 'z' }], { min: 'soon' }), 'bad-rule', 'a');
});

test('gap: numbers', () => {
  expect(numberGuide([{ max: 5, next: 'z' }, { min: 7, next: 'z' }]), 'gap', 'a', /covers 6\./);
  expect(numberGuide([{ min: 0, max: 5, next: 'z' }]), 'gap', 'a', /-1 or less, or 6 or more/);
  expect(numberGuide([{ below: 5, next: 'z' }, { above: 5, next: 'z' }]), 'gap', 'a', /covers 5\./);
  expect(numberGuide([{ max: 5, next: 'z' }, { min: 6, next: 'z' }], { decimals: 1 }), 'gap', 'a', /5\.1 to 5\.9/);
  assert.deepEqual(codes(numberGuide([{ max: 5, next: 'z' }, { min: 6, next: 'z' }])), []);
  assert.deepEqual(codes(numberGuide([{ min: 1, max: 5, next: 'z' }], { min: 1, max: 5 })), []);
});

test('gap: dates', () => {
  expect(dateGuide([{ withinDays: 365, next: 'z' }]), 'gap', 'a', /2025-12-25/);
  expect(dateGuide([{ withinDays: 30, next: 'z' }, { olderThanDays: 31, next: 'z' }]), 'gap', 'a');
  assert.deepEqual(codes(dateGuide([{ withinDays: 30, next: 'z' }, { olderThanDays: 30, next: 'z' }])), []);
  assert.deepEqual(codes(dateGuide([{ withinYears: 1, next: 'z' }, { olderThanYears: 1, next: 'z' }])), []);
  // 365 days and one year agree in most years. The gap only opens up around a leap day.
  const p = expect(dateGuide([{ withinDays: 365, next: 'z' }, { olderThanYears: 1, next: 'z' }]), 'gap', 'a');
  assert.match(p.message, /today were 2028-/);
  expect(dateGuide([{ withinDays: 9, next: 'z' }, { olderThanDays: 9, next: 'z' }], { allowFuture: true }), 'gap', 'a', /2026-12-27 or later/);
  expect(dateGuide([{ onOrAfter: '2026-01-01', next: 'z' }, { onOrBefore: '2025-12-30', next: 'z' }]), 'gap', 'a', /covers 2025-12-31/);
});

test('unused-rule', () => {
  expect(numberGuide([{ otherwise: true, next: 'z' }, { min: 3, next: 'z' }]), 'unused-rule', 'a');
  expect(dateGuide([{ withinDays: 60, next: 'z' }, { withinDays: 30, next: 'z' }, { otherwise: true, next: 'z' }]), 'unused-rule', 'a', /"2"/);
  expect(dateGuide([{ future: true, next: 'z' }, { otherwise: true, next: 'z' }]), 'unused-rule', 'a', /"1"/);
  // A rule for next year is not unused just because it does not apply yet.
  assert.deepEqual(codes(dateGuide([{ onOrAfter: '2027-06-01', next: 'z' }, { otherwise: true, next: 'z' }])), []);
});

test('bad-condition', () => {
  const list = (showIf) => edit((g) => { g.steps.z = { type: 'checklist', title: 'L', items: [{ id: 'i', label: 'I', showIf }] }; });
  assert.deepEqual(codes(list({ step: 'a', is: 'x' })), []);
  assert.deepEqual(codes(list([{ step: 'a', is: ['x', 'y'] }])), []);
  expect(list({ step: 'q', is: 'x' }), 'bad-condition', 'z');
  expect(list({ step: 'a', is: 'q' }), 'bad-condition', 'z');
  expect(list('a'), 'bad-condition', 'z');
  expect(edit((g) => {
    g.steps.z = { type: 'checklist', title: 'L', items: [{ label: 'I', showIf: { step: 'c', is: 'k' } }] };
    g.steps.a.options.push({ id: 'w', label: 'W', next: 'c' });
    g.steps.c = { type: 'question', title: 'C', options: [{ id: 'k', label: 'K', next: 'e' }] };
    g.steps.e = { type: 'end', title: 'E' };
  }), 'bad-condition', 'z', /never leads here/);
});

test('bad-link, bad-time-zone, bad-contact, missing-text, unknown-field', () => {
  expect(edit((g) => { g.steps.z.links = [{ label: 'x', url: 'javascript:alert(1)' }]; }), 'bad-link', 'z');
  expect(edit((g) => { g.steps.z.links = [{ label: 'x' }]; }), 'bad-link', 'z');
  expect(edit((g) => { g.timeZone = 'India'; g.timeZone = 'Asia/Nowhere'; }), 'bad-time-zone');
  expect(edit((g) => { g.support = { whatsapp: '98' }; }), 'bad-contact');
  expect(edit((g) => { g.support = { email: 'me' }; }), 'bad-contact');
  expect(edit((g) => { g.support = { phone: 'call' }; }), 'bad-contact');
  expect(edit((g) => { g.steps.b.title = ' '; }), 'missing-text', 'b');
  expect(edit((g) => { g.steps.a.options[0].label = ''; }), 'missing-text', 'a');
  expect(edit((g) => { g.steps.b.nxt = 'z'; }), 'unknown-field', 'b');
  expect(edit((g) => { g.steps.b.options = [{ label: 'k', next: 'z' }]; }), 'unknown-field', 'b', /ignored because/);
});

test('no-reason: an eligibility result needs a rule or a reason', () => {
  expect(edit((g) => { g.kind = 'eligibility'; }), 'no-reason', 'a', /"y"/);
  assert.deepEqual(codes(edit((g) => { g.kind = 'eligibility'; g.steps.a.options[1].reason = 'Because.'; })), []);
});

test('text and "choose all that apply" steps', () => {
  const feat = (change) => featureGuide(change);
  expect(feat((g) => { delete g.steps.order.next; }), 'dead-end', 'order', /does not lead anywhere/);
  expect(feat((g) => { g.steps.order.next = 'nowhere'; }), 'missing-step', 'order');
  expect(feat((g) => { g.steps.order.maxLength = 201; }), 'bad-format', 'order', /1 to 200/);
  expect(feat((g) => { g.steps.order.maxLength = 0; }), 'bad-format', 'order');
  expect(feat((g) => { g.steps.order.optional = 'yes'; }), 'bad-format', 'order', /true or false/);
  expect(feat((g) => { g.steps.order.rules = []; }), 'unknown-field', 'order');
  expect(feat((g) => { g.steps.extras.options = []; }), 'dead-end', 'extras', /no boxes/);
  expect(feat((g) => { delete g.steps.extras.next; }), 'dead-end', 'extras');
  expect(feat((g) => { g.steps.extras.options[0].id = 'a,b'; }), 'bad-format', 'extras', /comma/);
  expect(feat((g) => { g.steps.extras.min = 4; }), 'bad-format', 'extras', /0 to 3/);
  expect(feat((g) => { g.steps.extras.min = 1.5; }), 'bad-format', 'extras');
  expect(feat((g) => { g.steps.extras.options[0].next = 'list'; }), 'unknown-field', 'extras', /options\.bag\.next/);
  expect(feat((g) => { g.steps.extras.options[1].id = 'bag'; }), 'duplicate-name', 'extras');
  expect(feat((g) => { g.steps.extras.options[2].label = ''; }), 'missing-text', 'extras');
  expect(feat((g) => { g.steps.list.items[1].showIf.is = 'hat'; }), 'bad-condition', 'list', /"hat"/);
  expect(feat((g) => { g.steps.list.items[1].showIf = { step: 'order', is: 'x' }; }), 'bad-condition', 'list');
  assert.deepEqual(codes(feat((g) => { g.steps.extras.min = 3; g.steps.order.optional = true; g.steps.order.maxLength = 200; })), []);
});

test('bad-translation and missing-translation', () => {
  const feat = (change) => featureGuide(change);
  const words = (g) => g.translations.eo;
  expect(feat((g) => { g.translations = []; }), 'bad-translation', '');
  expect(feat((g) => { g.translations.en = { name: 'English' }; }), 'bad-translation', '', /own language/);
  expect(feat((g) => { g.translations['not a code'] = { name: 'X' }; }), 'bad-translation', '', /language code/);
  expect(feat((g) => { g.translations.yy = 'words'; }), 'bad-translation', '');
  expect(feat((g) => { g.languageName = ''; }), 'bad-translation', '', /languageName/);
  expect(feat((g) => { words(g).title = 5; }), 'bad-translation', '', /"title" must be text/);
  expect(feat((g) => { words(g).steps = []; }), 'bad-translation', '');
  expect(feat((g) => { words(g).steps.gone = { title: 'X' }; }), 'bad-translation', '', /"gone" does not exist/);
  expect(feat((g) => { words(g).steps.who = 'X'; }), 'bad-translation', 'who');
  expect(feat((g) => { words(g).steps.who.title = ['X']; }), 'bad-translation', 'who');
  expect(feat((g) => { words(g).steps.who.options.maybe = { label: 'X' }; }), 'bad-translation', 'who', /options\.maybe/);
  expect(feat((g) => { words(g).steps.who.options = ['ME']; }), 'bad-translation', 'who');
  expect(feat((g) => { words(g).steps.who.options.me = 'ME'; }), 'bad-translation', 'who');
  expect(feat((g) => { words(g).steps.who.options.me.label = 1; }), 'bad-translation', 'who');
  expect(feat((g) => { words(g).steps.who.list = ['One']; }), 'bad-translation', 'who', /1 lines but the step has 0/);
  expect(feat((g) => { words(g).steps.help.links = 'Site'; }), 'bad-translation', 'help');
  // A translation cannot change where an answer leads, or anything else that is not words.
  expect(feat((g) => { words(g).steps.who.options.me.next = 'list'; }), 'unknown-field', 'who', /options\.me\.next/);
  expect(feat((g) => { words(g).steps.who.type = 'end'; }), 'unknown-field', 'who');
  expect(feat((g) => { words(g).start = 'list'; }), 'unknown-field', '');
  expect(feat((g) => { delete words(g).name; }), 'missing-translation', '', /add "name"/);
  expect(feat((g) => { delete words(g).steps.extras; delete words(g).title; }), 'missing-translation', '', /the guide title, extras \(5\)/);
  expect(feat((g) => { g.translations.pt = { name: 'Other' }; }), 'missing-translation', '', /pt: .*who \(3\)/);
});

test('the checker never crashes on odd input', () => {
  const odd = [null, 1, 'x', [], {}, [null], { type: 'date' }, true];
  for (const x of odd) {
    checkGuide(x);
    checkGuide({ steps: x });
    for (const key of ['options', 'rules', 'items', 'links', 'image', 'type', 'title', 'list', 'min', 'decimals', 'next', 'maxLength', 'optional']) {
      for (const type of STEP_TYPES) {
        checkGuide(small((g) => { g.steps.a = { type, title: 'A', rules: [x], options: [x], items: [x], [key]: x }; g.support = x; }));
        checkGuide(featureGuide((g) => { g.translations.eo.steps.who = { options: x, rules: x, items: x, list: x, links: x, [key]: x }; g.translations.yy = x; }));
        checkGuide(featureGuide((g) => { g.translations.eo.steps = x; }));
        checkGuide(featureGuide((g) => { g.translations = x; }));
      }
    }
  }
});

test('every check has been triggered by a test above', () => {
  assert.deepEqual(Object.keys(CHECKS).filter((c) => !covered.has(c)), []);
});

test('CLI: exit codes, image files and output', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'guidetree-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const cli = (...args) => spawnSync(process.execPath, ['bin/guidetree.js', ...args], { encoding: 'utf8' });
  const file = (name, content) => { const p = join(dir, name); writeFileSync(p, typeof content === 'string' ? content : JSON.stringify(content)); return p; };
  assert.equal(cli('check', 'samples/wifi.json', 'samples/warranty.json').status, 0);
  const bad = cli('check', file('bad.json', edit((g) => { delete g.steps.b.next; })));
  assert.equal(bad.status, 1); assert.match(bad.stdout, /dead-end +\[b\]/);
  const warn = file('warn.json', edit((g) => { g.steps.lost = { type: 'end', title: 'L' }; }));
  assert.equal(cli('check', warn).status, 0);
  assert.equal(cli('check', warn, '--strict').status, 1);
  const image = cli('check', file('image.json', edit((g) => { g.steps.b.image = { src: 'nope.png', alt: '' }; })));
  assert.equal(image.status, 1); assert.match(image.stdout, /nope\.png/);
  writeFileSync(join(dir, 'my pic.png'), 'x');
  assert.equal(cli('check', file('ok.json', edit((g) => { g.steps.b.image = { src: 'my%20pic.png', alt: '' }; }))).status, 0);
  assert.match(cli('check', file('web.json', edit((g) => { g.steps.b.image = { src: 'https://x.example/a.png', alt: '' }; }))).stdout, /not checked/);
  assert.equal(cli('check', file('broken.json', '{"a":')).status, 2);
  assert.equal(cli('check', join(dir, 'none.json')).status, 2);
  assert.equal(cli('check').status, 2);
  assert.equal(cli('check', '--fast', warn).status, 2);
  assert.equal(cli('--help').status, 0);
  assert.equal(JSON.parse(cli('check', warn, '--json').stdout)[0].problems[0].code, 'unreachable');
});

test('CLI: a standalone page cannot be broken out of', () => {
  const html = execFileSync(process.execPath, ['bin/guidetree.js', 'page', 'samples/wifi.json'], { encoding: 'utf8' });
  assert.match(html, /<title>Wi-Fi not working<\/title>/);
  assert.equal(html.match(/<\/script>/gi).length, 2);
  assert.ok(readFileSync('dist/guidetree.min.js').length > 1000);
});
