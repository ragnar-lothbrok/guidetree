// What a customer may type or tick, and what the page around the widget may hand in or take out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Session, answerStep, parseNumber } from '../src/session.js';
import { checkGuide } from '../src/check.js';
import { showNumber } from '../src/numbers.js';
import { fromMarkdown } from '../src/markdown.js';
import { featureGuide, numberGuide } from './helpers.js';

const codes = (guide) => checkGuide(guide).map((p) => `${p.code}@${p.step}`);

test('numbers are read the way each language writes them', () => {
  const reads = (language, pairs) => {
    for (const [typed, want] of Object.entries(pairs)) assert.equal(parseNumber(typed, language), want, `${language}: ${typed}`);
  };
  reads('en', { '2.5': 2.5, '1,500': 1500, '1,500.5': 1500.5, '2,5': null, '1.500,5': null });
  reads('de', { '2,5': 2.5, ',5': 0.5, '2.5': 2.5, '1.500': 1500, '1.500,5': 1500.5, '1.500.000': 1500000, '1 500,5': 1500.5, '1.500 000': null, '1,500,5': null });
  reads('fr', { '1 500,5': 1500.5, '-3,25': -3.25 });
  reads('hi', { '१,५०,०००': 150000, '२.५': 2.5 });
  reads('ar', { '٢٫٥': 2.5, '١٬٥٠٠': 1500 });
  reads('xx-not a language', { '2.5': 2.5 });
  assert.equal(showNumber(2.5, 'de'), '2,5');
  assert.equal(showNumber(2.5, 'en-IN'), '2.5');
});

test('a German customer keeps 1,125 through back, a reload and a change of language', () => {
  const guide = numberGuide([{ id: 'low', max: 2, next: 'b' }, { id: 'rest', otherwise: true, next: 'z' }], { decimals: 3, unit: 'kg', max: 50 });
  const s = new Session(guide, { language: 'de' });
  const r = s.answer('1,125');
  assert.deepEqual([r.ok, r.label, r.next], [true, '1,125 kg', 'b']);
  const again = Session.resume(guide, JSON.parse(JSON.stringify(s.save())), { language: 'de' });
  assert.equal(again.status, 'same');
  assert.equal(again.session.current, 'b', 'not read back as 1125');
  assert.equal(Session.carryOver(guide, s, { language: 'en' }).history[0].label, '1.125 kg');
  s.back();
  assert.equal(s.lastAnswer, '1,125');
  assert.deepEqual(s.answer('50,5').limit, '50');
});

test('a typed answer can be held to digits, to letters and digits, and to a shortest length', () => {
  const step = (extra) => ({ type: 'text', title: 'Order?', next: 'z', ...extra });
  const error = (value, extra) => answerStep(step(extra), value, 0).error;
  assert.equal(error('12 34-56', { format: 'digits' }), undefined);
  assert.equal(error('१२३', { format: 'digits' }), undefined);
  assert.equal(error('12a', { format: 'digits' }), 'textDigits');
  assert.equal(error(' - ', { format: 'digits' }), 'textDigits');
  assert.equal(error('AB-12', { format: 'letters-digits' }), undefined);
  assert.equal(error('दिल्ली 7', { format: 'letters-digits' }), undefined);
  assert.equal(error('AB#12', { format: 'letters-digits' }), 'textLettersDigits');
  assert.equal(answerStep(step({ minLength: 4 }), 'abc', 0).limit, 4);
  assert.equal(error('', { optional: true, minLength: 4, format: 'digits' }), undefined, 'an optional answer may stay empty');
  assert.equal(error('anything!', { format: 'constructor' }), undefined, 'an unknown name is left to the checker');
  assert.deepEqual(codes(featureGuide((g) => Object.assign(g.steps.order, { format: '^a+$', minLength: 13 }))), ['bad-format@order', 'bad-format@order']);
  assert.deepEqual(codes(featureGuide((g) => Object.assign(g.steps.order, { format: 'digits', minLength: 12 }))), []);
});

const danger = (change = () => {}) => featureGuide((g) => {
  delete g.translations;
  g.steps.stop = { type: 'end', title: 'Stop' };
  Object.assign(g.steps.extras.options[1], { next: 'stop', rule: 'Safety', reason: 'A cap is not safe here.' });
  Object.assign(g.steps.extras.options[2], { next: 'help' });
  change(g);
});

test('a ticked box can lead to its own step, and the first one in the list decides', () => {
  const go = (picks) => answerStep(danger().steps.extras, picks, 0);
  assert.equal(go('bag').next, 'list');
  assert.equal(go('').next, 'list');
  assert.deepEqual([go('pen,cap,bag').next, go('pen,cap,bag').reason], ['stop', 'A cap is not safe here.']);
  assert.equal(go('pen,bag').next, 'help');
  const s = new Session(danger());
  s.answer('me'); s.answer('AB'); s.answer('cap');
  assert.equal(s.decidedBy().rule, 'Safety');
});

test('the checker follows the ways out of boxes', () => {
  assert.deepEqual(codes(danger()), []);
  assert.deepEqual(codes(danger((g) => { g.steps.extras.options[1].next = 'nowhere'; })), ['missing-step@extras', 'unreachable@stop']);
  assert.deepEqual(codes(danger((g) => { g.steps.extras.options[1].next = ''; })), ['dead-end@extras', 'unreachable@stop']);
  const every = (min) => danger((g) => { g.steps.extras.options[0].next = 'list'; delete g.steps.extras.next; if (min) g.steps.extras.min = min; });
  assert.deepEqual(codes(every(0)), ['dead-end@extras'], 'ticking nothing would lead nowhere');
  assert.deepEqual(codes(every(1)), []);
});

test('the outline reads boxes with an arrow and the limits of a typed answer', () => {
  const { guide, problems } = fromMarkdown(['# Heater', '', '## signs: What do you notice?', 'type: multiple', 'next: order',
    '- A smell of gas -> stop', '    reason: Gas can catch fire.', '- It is cold', '', '## order: Order number?', 'type: text', 'format: digits', 'min length: 6', 'next: stop', '', '## stop: Leave the room'].join('\n'));
  assert.deepEqual(problems, []);
  assert.deepEqual(guide.steps.signs.options, [{ id: 'a-smell-of-gas', label: 'A smell of gas', next: 'stop', reason: 'Gas can catch fire.' }, { id: 'it-is-cold', label: 'It is cold' }]);
  assert.deepEqual([guide.steps.order.format, guide.steps.order.minLength], ['digits', 6]);
});
