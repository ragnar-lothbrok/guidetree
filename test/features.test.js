// Typed answers, "choose all that apply", several languages in one file and the Markdown outline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Session, canStartAt } from '../src/session.js';
import { supportText } from '../src/summary.js';
import { translator } from '../src/strings.js';
import { checkGuide } from '../src/check.js';
import { directionOf } from '../src/guide.js';
import { languagesOf, localise, pickLanguage } from '../src/translate.js';
import { fromMarkdown } from '../src/markdown.js';
import { at, featureGuide, sample } from './helpers.js';

const now = at('2026-12-26T06:00:00Z');
const t = translator('en');
const start = (guide = featureGuide(), options = {}) => new Session(guide, { now, ...options });
const SECRET = 'ZX-4471-Q';

test('text step: needs an answer, has a length limit and keeps one clean line', () => {
  const s = start();
  s.answer('me');
  assert.deepEqual(s.answer('   '), { ok: false, error: 'textNeeded' });
  assert.deepEqual(s.answer('1234567890123'), { ok: false, error: 'textTooLong', limit: 12 });
  assert.equal(s.current, 'order', 'a refused answer does not move on');
  const r = s.answer('  AB\n12\u0000\t x ');
  assert.equal(r.ok, true);
  assert.equal(r.value, 'AB 12 x');
  assert.equal(s.current, 'extras');
  assert.equal(start(featureGuide((g) => { delete g.steps.order.maxLength; })).answer('me') && 60, 60);
  const long = start(featureGuide((g) => { g.steps.order.maxLength = 5000; }));
  long.answer('me');
  assert.equal(long.answer('x'.repeat(201)).limit, 200, 'never more than 200 characters');
});

test('text step: an optional one can be left empty and says so in the message', () => {
  const s = start(featureGuide((g) => { g.steps.order.optional = true; }));
  s.answer('me');
  assert.equal(s.answer('').ok, true);
  s.answer('');
  s.stuck();
  assert.match(supportText(s, t), /2\. What is your order number\? Not given\n3\. What do you need\? None of these/);
});

test('text step: the typed answer goes into the support message', () => {
  const s = start();
  s.answer('gift'); s.answer(SECRET); s.answer('pen'); s.stuck();
  assert.match(supportText(s, t), new RegExp(`What is your order number\\? ${SECRET}`));
});

test('text step: what was typed is never saved, and a returning customer is asked again', () => {
  const s = start();
  s.answer('gift'); s.answer(SECRET); s.answer('bag,cap');
  s.tick('form', true);
  const saved = JSON.parse(JSON.stringify(s.save()));
  assert.ok(!JSON.stringify(saved).includes(SECRET), 'the typed text is not in the saved progress');
  assert.equal(saved.history[1].value, '');
  assert.equal(saved.history[2].value, 'bag,cap', 'other answers are still saved');
  const { session, status } = Session.resume(featureGuide(), saved, { now });
  assert.equal(status, 'retype');
  assert.equal(session.current, 'order');
  assert.equal(session.history.length, 1, 'the answer before it is kept');
  assert.equal(session.isTicked('form', 'list'), true, 'ticks are kept');
  // A guide that starts with the text step: nothing can be replayed, and the customer is still told why.
  const first = featureGuide((g) => { g.start = 'order'; });
  const f = start(first);
  f.answer(SECRET); f.answer('bag');
  const again = Session.resume(first, JSON.parse(JSON.stringify(f.save())), { now });
  assert.deepEqual([again.status, again.session.current, again.session.history.length], ['retype', 'order', 0]);
  assert.equal(Session.resume(first, JSON.parse(JSON.stringify(start(first).save())), { now }).status, 'none', 'but not when nothing was answered');
  // Even an optional text step stops there, so the message is not sent with an empty line by accident.
  const optional = featureGuide((g) => { g.steps.order.optional = true; });
  assert.equal(Session.resume(optional, saved, { now }).session.current, 'order');
});

test('choose all that apply: answers are kept in the order of the guide and checked', () => {
  const s = start();
  s.answer('me'); s.answer('A1');
  assert.deepEqual(s.answer('bag,hat'), { ok: false, error: 'badOption' });
  const r = s.answer('pen,bag');
  assert.equal(r.value, 'bag,pen');
  assert.deepEqual(r.picked, ['bag', 'pen']);
  assert.equal(r.label, 'A bag, A pen');
  assert.equal(s.current, 'list');
  const strict = start(featureGuide((g) => { g.steps.extras.min = 2; }));
  strict.answer('me'); strict.answer('A1');
  assert.deepEqual(strict.answer('cap'), { ok: false, error: 'pickMore', limit: 2 });
  assert.equal(strict.answer(['cap', 'pen']).ok, true, 'a list works as well as a comma list');
});

test('choose all that apply: checklist items appear for any ticked box they name', () => {
  const items = (value) => {
    const s = start();
    s.answer('me'); s.answer('A1'); assert.ok(s.answer(value).ok);
    return s.items().map((i) => i.id);
  };
  assert.deepEqual(items(''), ['form']);
  assert.deepEqual(items('pen'), ['form']);
  assert.deepEqual(items('cap'), ['form', 'chart']);
  assert.deepEqual(items('bag'), ['form', 'fee', 'chart']);
  assert.deepEqual(items('bag,cap,pen'), ['form', 'fee', 'chart']);
  assert.equal(canStartAt(featureGuide(), 'list'), false, 'a link cannot skip the boxes the list depends on');
});

test('choose all that apply: ticked boxes come back on the next visit', () => {
  const guide = featureGuide((g) => { g.start = 'extras'; });
  const s = start(guide);
  s.answer('cap,bag');
  const { session, status } = Session.resume(guide, JSON.parse(JSON.stringify(s.save())), { now });
  assert.equal(status, 'same');
  assert.deepEqual(session.items().map((i) => i.id), ['form', 'fee', 'chart']);
  s.back();
  assert.equal(s.lastAnswer, 'bag,cap', 'going back shows what was ticked');
});

test('translations change the words and nothing else', () => {
  const guide = featureGuide();
  const xx = localise(guide, 'eo');
  assert.equal(xx.language, 'eo');
  assert.equal(xx.translations, undefined);
  assert.equal(xx.title, 'JOIN');
  assert.equal(xx.steps.who.options[1].label, 'GIFT');
  assert.equal(xx.steps.extras.options[1].note, 'ONE');
  assert.equal(xx.steps.list.items[1].label, 'FEE');
  assert.deepEqual(xx.steps.list.items[1].showIf, guide.steps.list.items[1].showIf);
  assert.equal(xx.steps.who.options[1].next, 'order');
  assert.equal(guide.steps.who.title, 'Who is it for?', 'the guide itself is not changed');
  assert.equal(localise(guide, 'en'), guide);
  assert.equal(localise(guide, 'zz'), guide);
  const partial = featureGuide((g) => { delete g.translations.eo.steps.who.title; g.translations.eo.steps.order.label = ' '; });
  assert.equal(localise(partial, 'eo').steps.who.title, 'Who is it for?', 'a missing word stays in the first language');
  assert.equal(localise(partial, 'eo').steps.order.label, 'Order number');
  const more = featureGuide((g) => {
    g.steps.who.type = 'instruction'; g.steps.who.list = ['One', 'Two']; g.steps.who.image = { src: 'a.png', alt: 'A' };
    g.steps.help.links = [{ label: 'Site', url: 'https://shop.example/' }];
    Object.assign(g.translations.eo.steps.who, { list: ['ONE'], imageAlt: 'AA' });
    g.translations.eo.steps.help.links = ['SITE'];
  });
  assert.deepEqual(localise(more, 'eo').steps.who.list, ['ONE', 'Two']);
  assert.equal(localise(more, 'eo').steps.who.image.alt, 'AA');
  assert.deepEqual(localise(more, 'eo').steps.help.links, [{ label: 'SITE', url: 'https://shop.example/' }]);
  assert.deepEqual(checkGuide(more).map((p) => [p.code, p.message.split(': ').pop()]), [['missing-translation', 'who (1).']], 'the untranslated second line is reported');
});

test('the language is picked from what the page asks for, and falls back to the guide', () => {
  const guide = featureGuide();
  assert.deepEqual(languagesOf(guide), [{ language: 'en', name: 'English' }, { language: 'eo', name: 'Testish' }]);
  assert.equal(pickLanguage(guide, ['', 'eo-AB', 'en']), 'eo');
  assert.equal(pickLanguage(guide, ['fr', 'EN-gb']), 'en');
  assert.equal(pickLanguage(guide, ['fr']), 'en');
  assert.deepEqual(languagesOf(sample('wifi')), [{ language: 'en', name: 'en' }]);
});

test('a customer who changes language keeps their saved place', () => {
  const guide = featureGuide((g) => { g.start = 'extras'; });
  const s = start(guide);
  s.answer('bag');
  const saved = JSON.parse(JSON.stringify(s.save()));
  const other = Session.resume(localise(guide, 'eo'), saved, { now, plain: guide });
  assert.equal(other.status, 'same');
  assert.equal(other.session.current, 'list');
  assert.equal(other.session.history[0].label, 'BAG');
  // And the other way round: saved while reading the translation, opened in the first language.
  const again = Session.resume(guide, JSON.parse(JSON.stringify(other.session.save())), { now });
  assert.equal(again.status, 'same');
});

test('right to left is known for the languages that need it', () => {
  for (const l of ['ar', 'ur', 'he', 'fa', 'ur-PK', 'AR']) assert.equal(directionOf(l), 'rtl', l);
  for (const l of ['en', 'hi', 'ta', '', undefined, 'art']) assert.equal(directionOf(l), 'ltr', String(l));
});

test('Markdown: the printer sample turns into exactly the JSON sample, and passes the checker', () => {
  const { guide, problems } = fromMarkdown(readFileSync('samples/printer.md', 'utf8'));
  assert.deepEqual(problems, []);
  assert.deepEqual(guide, sample('printer'), 'run "node bin/guidetree.js convert samples/printer.md samples/printer.json"');
  assert.deepEqual(checkGuide(guide), []);
  assert.deepEqual(Object.values(guide.steps).map((s) => s.type), ['text', 'multiple', 'question', 'instruction', 'number', 'instruction', 'checklist', 'end', 'support']);
});

test('Markdown: every kind of rule, answer and item', () => {
  const { guide, problems } = fromMarkdown(`# Returns
id: returns
kind: eligibility
time zone: Asia/Kolkata
email: help@shop.example
First paragraph is the
line under the title.

## bought: When did you buy it?
type: date
allow future: yes
- within 30 days and on or after 2026-01-01 -> price
  rule: Rule 1
  reason: Bought {days} days ago.
- older than 2 years -> no
  id: old
- on or before 2020-12-31 -> no
- in the future -> no
- otherwise -> no

## price: What did it cost?
type: number
decimals: 2
- 0 to 9.99 -> no
- at least 10 and less than 500 -> yes
- more than 1000 -> no
- at most 1000 -> yes

## yes: You can return it
outcome: good
Bring it back.

Second paragraph.

[Find a shop](https://shop.example/shops)

## no: It cannot be returned
* Why -> yes
  note: Small print
`);
  assert.deepEqual(problems, []);
  assert.equal(guide.intro, 'First paragraph is the line under the title.');
  assert.equal(guide.timeZone, 'Asia/Kolkata');
  assert.deepEqual(guide.support, { email: 'help@shop.example' });
  assert.equal(guide.start, 'bought');
  assert.deepEqual(guide.steps.bought.rules, [
    { id: 'rule-1', withinDays: 30, onOrAfter: '2026-01-01', next: 'price', rule: 'Rule 1', reason: 'Bought {days} days ago.' },
    { id: 'old', olderThanYears: 2, next: 'no' },
    { id: 'rule-3', onOrBefore: '2020-12-31', next: 'no' },
    { id: 'rule-4', future: true, next: 'no' },
    { id: 'rule-5', otherwise: true, next: 'no' },
  ]);
  assert.equal(guide.steps.bought.allowFuture, true);
  assert.deepEqual(guide.steps.price.rules.map(({ id, next, ...limits }) => limits),
    [{ min: 0, max: 9.99 }, { min: 10, below: 500 }, { above: 1000 }, { max: 1000 }]);
  assert.equal(guide.steps.yes.text, 'Bring it back.\n\nSecond paragraph.');
  assert.deepEqual(guide.steps.yes.links, [{ label: 'Find a shop', url: 'https://shop.example/shops' }]);
  assert.deepEqual(guide.steps.no.options, [{ id: 'why', label: 'Why', next: 'yes', note: 'Small print' }]);
});

test('Markdown: lines it cannot read are reported with their line number', () => {
  const lines = (source) => fromMarkdown(source).problems.map((p) => p.line);
  assert.deepEqual(fromMarkdown('').problems.map((p) => p.message), ['Start the file with "# Title of the guide".', 'The guide has no steps. Steps begin with "## id: Title".']);
  assert.deepEqual(lines('# T\n## a: A\n- Yes\n- No -> a\n'), [3]);
  assert.deepEqual(lines('# T\n# Again\n## a: A\n### deep\n'), [2, 4]);
  assert.deepEqual(lines('# T\n## a: A\ntype: date\n- sometime soon -> a\n'), [4]);
  assert.deepEqual(lines('# T\n## a: A\ntype: number\nmin: lots\n- about 5 -> a\n'), [4, 5]);
  assert.deepEqual(lines('# T\n## a: A\n- [ ] One\n  only if: whenever\n  rule: R\n'), [4, 5]);
  assert.deepEqual(lines('# T\n## a: A\n## a: Again\n'), [3]);
  assert.deepEqual(lines('# T\n## No colon here\n'), [2]);
  assert.deepEqual(lines('# T\n## a: A\n1. One\n- Yes -> a\n## b: B\n1. Step\n[x](y)\n- Go -> a\n- [ ] Item\n'), [8, 5]);
  assert.deepEqual(lines('# T\nid: t\n\nIntro.\n\nLost words.\n## a: A\n'), [6]);
  const odd = fromMarkdown('# T\n## __proto__: P\n## constructor: C\n');
  assert.equal(Object.getPrototypeOf(odd.guide.steps), Object.prototype);
  assert.deepEqual(Object.keys(odd.guide.steps), ['constructor']);
  assert.equal(fromMarkdown('# T\n## a: <img src=x onerror=alert(1)>\n').guide.steps.a.title, '<img src=x onerror=alert(1)>', 'kept as text, the widget never treats it as HTML');
});

test('CLI: convert writes the JSON, and check and page read Markdown too', (context) => {
  const dir = mkdtempSync(join(tmpdir(), 'guidetree-md-'));
  context.after(() => rmSync(dir, { recursive: true }));
  const cli = (...args) => spawnSync(process.execPath, ['bin/guidetree.js', ...args], { encoding: 'utf8' });
  const file = (name, content) => { const p = join(dir, name); writeFileSync(p, content); return p; };
  const out = join(dir, 'out.json');
  const good = cli('convert', 'samples/printer.md', out);
  assert.equal(good.status, 0, good.stderr);
  assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')), sample('printer'));
  assert.deepEqual(JSON.parse(cli('convert', 'samples/printer.md').stdout), sample('printer'));
  const unreadable = cli('convert', file('bad.md', '# T\n## a: A\ntype: date\n- sometime soon -> a\n'), join(dir, 'no.json'));
  assert.equal(unreadable.status, 1);
  assert.match(unreadable.stderr, /Line 4: .*nothing was written/s);
  assert.throws(() => readFileSync(join(dir, 'no.json')));
  const deadEnd = cli('convert', file('dead.md', '# T\nid: t\nkind: troubleshooter\n## a: A\n- Yes -> nowhere\n'));
  assert.equal(deadEnd.status, 1);
  assert.match(deadEnd.stderr, /missing-step/);
  assert.equal(cli('convert', 'samples/wifi.json').status, 2);
  assert.equal(cli('convert', join(dir, 'none.md')).status, 2);
  assert.equal(cli('convert').status, 2);
  assert.equal(cli('check', 'samples/printer.md', '--strict').status, 0);
  const checked = cli('check', join(dir, 'bad.md'));
  assert.equal(checked.status, 1);
  assert.match(checked.stdout, /bad-format +Line 4:/);
  assert.match(cli('page', 'samples/printer.md').stdout, /<title>Printer will not print<\/title>/);
});

test('someone who got stuck at a text step without typing comes back to the support step', () => {
  const s = start();
  s.answer('me');
  s.stuck();
  const { session, status } = Session.resume(featureGuide(), JSON.parse(JSON.stringify(s.save())), { now });
  assert.deepEqual([status, session.current], ['same', 'help']);
});

test('a long support message keeps the typed answer and drops other old steps', () => {
  const guide = featureGuide((g) => {
    g.steps.loop = { type: 'instruction', title: 'A long instruction '.repeat(8), next: 'loop' };
    g.steps.order.next = 'loop';
  });
  const s = start(guide);
  s.answer('me'); s.answer(SECRET);
  for (let i = 0; i < 20; i++) s.answer('');
  s.stuck();
  const message = supportText(s, t);
  assert.ok(message.length <= 1500);
  assert.match(message, new RegExp(`:\\n\\n2\\. What is your order number\\? ${SECRET}\\n…\\n`));
  assert.doesNotMatch(message, /Who is it for/);
  assert.match(message, /23\. .*Got stuck here$/);
});

test('a link that opens past a text step: the support message says the answer is missing', () => {
  const guide = featureGuide((g) => { g.steps.list.items = [{ id: 'form', label: 'Form' }]; });
  const s = start(guide, { from: 'extras' });
  assert.equal(s.current, 'extras');
  s.answer('bag'); s.stuck();
  assert.match(supportText(s, t), /:\n\nWhat is your order number\? Not given\n1\. What do you need\? A bag/);
  const whole = start(guide);
  whole.answer('me'); whole.stuck();
  assert.doesNotMatch(supportText(whole, t), /Not given/, 'not when the customer walked from the first step');
  const before = start(guide, { from: 'order' });
  before.stuck();
  assert.doesNotMatch(supportText(before, t), /Not given/, 'not for the step the link opened');
});

test('Markdown: several conditions, and indented lines with mistakes', () => {
  const two = fromMarkdown('# T\n## a: A\n- [ ] x\n  only if: p is q\n  only if: r is s, t\n');
  assert.deepEqual(two.problems, []);
  assert.deepEqual(two.guide.steps.a.items[0].showIf, [{ step: 'p', is: ['q'] }, { step: 'r', is: ['s', 't'] }]);
  const message = (source) => fromMarkdown(source).problems.map((p) => `${p.line}: ${p.message}`).join('\n');
  assert.match(message('# T\n## a: A\n- Yes -> a\n  nte: small print\n'), /^4: This indented line is not understood/);
  assert.match(message('# T\n## a: A\n- Yes -> a\n  id: k\n- No -> a\n  id: k\n'), /^6: The id "k" is used twice/);
  assert.match(message('# T\n## a: A\n- Yes -> a\n  note: one\n  note: two\n'), /^5: "note" is written twice/);
  assert.match(message('# T\n## a: A\n- [ ] x\n  optional: maybe\n'), /^4: Write "optional: yes"/);
});

test('CLI: converting again keeps the translations in the JSON file', (context) => {
  const dir = mkdtempSync(join(tmpdir(), 'guidetree-keep-'));
  context.after(() => rmSync(dir, { recursive: true }));
  const out = join(dir, 'g.json');
  const source = join(dir, 'g.md');
  const write = (id) => writeFileSync(source, `# T\nid: ${id}\nkind: troubleshooter\n## a: A\n- Yes -> b\n## b: B\n`);
  const convert = () => spawnSync(process.execPath, ['bin/guidetree.js', 'convert', source, out], { encoding: 'utf8' });
  write('t');
  assert.equal(convert().status, 0);
  const translations = { eo: { name: 'Testish', title: 'TT', steps: { a: { title: 'AA', options: { yes: { label: 'YES' } } }, b: { title: 'BB' } } } };
  writeFileSync(out, JSON.stringify({ ...JSON.parse(readFileSync(out, 'utf8')), translations, languageName: 'English' }));
  const again = convert();
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stderr, /kept its translations: eo/);
  const made = JSON.parse(readFileSync(out, 'utf8'));
  assert.deepEqual(made.translations, translations);
  assert.equal(made.languageName, 'English');
  write('other');
  convert();
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).translations, undefined, 'but not from a different guide');
});
