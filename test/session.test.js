import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, canStartAt, parseNumber } from '../src/session.js';
import { checklistText, mailLink, supportText, whatsAppLink } from '../src/summary.js';
import { translator } from '../src/strings.js';
import { at, dateGuide, numberGuide, sample, small } from './helpers.js';

const now = at('2026-12-26T06:00:00Z');
const walk = (guide, ...answers) => {
  const s = new Session(guide, { now });
  for (const a of answers) { const r = s.answer(a); assert.ok(r.ok, `${a}: ${r.error}`); }
  return s;
};

test('troubleshooter: branches, loops back and ends', () => {
  assert.equal(walk(sample('wifi'), 'green', 'all').current, 'fixed');
  assert.equal(walk(sample('wifi'), 'off', 'on', 'red', 'same', 'damaged').current, 'new-cable');
  assert.equal(walk(sample('wifi'), 'red', 'same', 'same').current, 'help');
});

test('an answer that is not on offer does not move the guide', () => {
  const s = new Session(sample('wifi'), { now });
  assert.equal(s.answer('purple').error, 'badOption');
  assert.equal(s.answer('constructor').error, 'badOption');
  assert.equal(s.current, 'light');
});

test('eligibility: says which rule decided', () => {
  const yes = walk(sample('warranty'), 'yes', 'stopped', 'other', '2026-01-10');
  assert.equal(yes.current, 'covered');
  assert.equal(yes.decidedBy().rule, 'Rule 3: 365-day cover');
  assert.match(yes.decidedBy().reason, /350 days ago.*January.*2027/);
  const no = walk(sample('warranty'), 'yes', 'accident');
  assert.equal(no.current, 'paid-repair');
  assert.equal(no.decidedBy().rule, 'Rule 2: Accidents');
  assert.equal(walk(sample('warranty'), 'yes', 'stopped', 'motor', '2022-01-10').current, 'covered');
});

test('checklist: shows only the items that apply, and keeps ticks', () => {
  const s = walk(sample('club'), '15', 'borrow');
  assert.deepEqual(s.items().map((i) => i.id), ['form', 'photo', 'parent', 'deposit', 'id', 'water']);
  assert.deepEqual(walk(sample('club'), '40', 'own').items().map((i) => i.id), ['form', 'photo', 'water']);
  s.tick('photo', true);
  const text = checklistText(s, translator('en'));
  assert.match(text, /☑ Two passport-size photos/);
  assert.match(text, /☐ Filled-in joining form/);
  assert.match(text, /☐ Water bottle and a cap \(optional\)/);
  s.back(); s.answer('own');
  assert.ok(!s.items().some((i) => i.id === 'deposit'), 'changing an answer changes the list');
});

test('number rules: limits, decimals and typed formats', () => {
  const s = (v) => new Session(sample('club'), { now }).answer(v);
  assert.equal(s('11').ruleId, 'too-young');
  assert.equal(s('12').ruleId, 'junior');
  assert.equal(s('17').ruleId, 'junior');
  assert.equal(s('18').ruleId, 'adult');
  assert.equal(s('१८').ruleId, 'adult');
  assert.equal(s('17.5').error, 'wholeNumber');
  assert.equal(s('-1').error, 'numberTooLow');
  assert.equal(s('121').error, 'numberTooHigh');
  for (const bad of ['', ' ', 'abc', '1e3', '0x10', 'Infinity', '1,2', '12 years']) assert.equal(s(bad).error, 'badNumber', bad);
  assert.equal(parseNumber('1,50,000'), 150000);
  assert.equal(parseNumber('1,500.5'), 1500.5);
  const g = numberGuide([{ id: 'low', max: 0.3, next: 'z' }, { id: 'high', above: 0.3, next: 'z' }], { decimals: 1 });
  assert.equal(new Session(g).answer('0.3').ruleId, 'low');
  assert.equal(new Session(g).answer('0.4').ruleId, 'high');
  assert.equal(new Session(g).answer('0.35').error, 'tooManyDecimals');
});

test('a value that falls in a gap gives a message, not a crash', () => {
  const s = new Session(numberGuide([{ max: 5, next: 'z' }, { min: 7, next: 'z' }]));
  assert.equal(s.answer('6').error, 'noRule');
  assert.equal(s.current, 'a');
});

test('the first rule that matches wins', () => {
  const g = dateGuide([{ id: 'one', withinDays: 30, next: 'z' }, { id: 'two', withinDays: 60, next: 'z' }, { id: 'rest', otherwise: true, next: 'z' }]);
  const pick = (d) => new Session(g, { now }).answer(d).ruleId;
  assert.equal(pick('2026-12-20'), 'one');
  assert.equal(pick('2026-11-10'), 'two');
  assert.equal(pick('2020-01-01'), 'rest');
});

test('back, jump back and restart', () => {
  const s = walk(sample('wifi'), 'red', 'same', 'fixed');
  assert.equal(s.current, 'devices');
  s.back(); assert.equal(s.current, 'cable'); assert.equal(s.lastAnswer, 'fixed');
  s.goBackTo(0); assert.equal(s.current, 'light'); assert.equal(s.history.length, 0);
  assert.equal(s.back(), false);
  s.answer('red'); s.restart(); assert.equal(s.current, 'light');
});

test('still stuck: the message lists what was tried', () => {
  const s = walk(sample('wifi'), 'red', 'same');
  assert.ok(s.stuck());
  assert.equal(s.current, 'help');
  const text = supportText(s, translator('en'));
  assert.match(text, /1\. What does the internet light on the router show\?: Red or blinking/);
  assert.match(text, /2\. Restart the router: Still red or blinking/);
  assert.match(text, /3\. Check the internet cable: Got stuck here/);
  s.back(); assert.equal(s.current, 'cable');
});

test('a very long path still gives a message that fits in a link, keeping the newest steps', () => {
  const s = new Session(sample('wifi'), { now });
  for (let i = 0; i < 60; i++) { s.answer('off'); s.answer('on'); }
  s.answer('red');
  const text = supportText(s, translator('en'));
  assert.ok(text.length <= 1500);
  assert.match(text, /121\. .*Red or blinking$/);
});

test('share links encode everything', () => {
  assert.equal(whatsAppLink('a&b #1\nनमस्ते', '910000000000'), `https://wa.me/910000000000?text=${encodeURIComponent('a&b #1\nनमस्ते')}`);
  assert.equal(mailLink('a@b.example', 'x&bcc=y', 'one\ntwo'), 'mailto:a@b.example?subject=x%26bcc%3Dy&body=one%0D%0Atwo');
});

// Resume

const resume = (guide, saved, options = {}) => Session.resume(guide, saved, { now, ...options });

test('resume puts the customer back where they were', () => {
  const s = walk(sample('club'), '15', 'borrow');
  s.tick('photo', true);
  const { session, status } = resume(sample('club'), JSON.parse(JSON.stringify(s.save())));
  assert.equal(status, 'same');
  assert.equal(session.current, 'papers');
  assert.ok(session.isTicked('photo'));
  assert.equal(session.items().length, 6);
});

test('resume keeps a "still stuck" jump', () => {
  const s = walk(sample('wifi'), 'red');
  s.stuck();
  assert.equal(resume(sample('wifi'), s.save()).session.current, 'help');
});

test('resume after a guide change', async (t) => {
  const saved = walk(sample('wifi'), 'red', 'same', 'fixed').save();
  const changed = (edit) => { const g = sample('wifi'); edit(g); return resume(g, saved); };
  await t.test('a new step elsewhere changes nothing', () => {
    const r = changed((g) => { g.steps.extra = { type: 'end', title: 'New' }; });
    assert.equal(r.status, 'same'); assert.equal(r.session.current, 'devices');
  });
  await t.test('a removed step', () => {
    const r = changed((g) => { delete g.steps.cable; g.steps.restart.options[1].next = 'help'; });
    assert.equal(r.status, 'changed'); assert.equal(r.session.current, 'restart');
  });
  await t.test('a removed answer', () => {
    const r = changed((g) => { g.steps.restart.options.pop(); });
    assert.equal(r.status, 'changed'); assert.equal(r.session.current, 'restart');
  });
  await t.test('an answer that now leads elsewhere', () => {
    const r = changed((g) => { g.steps.cable.options[0].next = 'fixed'; });
    assert.equal(r.status, 'changed'); assert.equal(r.session.current, 'cable');
  });
  await t.test('a question that was rewritten', () => {
    const r = changed((g) => { g.steps.light.title = 'Is the light off?'; });
    assert.equal(r.status, 'changed'); assert.equal(r.session.current, 'light');
  });
  await t.test('a new first rule in an eligibility guide cannot be skipped', () => {
    const old = walk(sample('warranty'), 'yes', 'stopped').save();
    const g = sample('warranty');
    g.steps.first = { type: 'question', title: 'Bought from us?', options: [{ id: 'y', label: 'Yes', next: 'bill' }] };
    g.start = 'first';
    const r = resume(g, old);
    assert.equal(r.status, 'changed'); assert.equal(r.session.current, 'first');
  });
});

test('resume checks dates again, so an old result cannot outlive its limit', () => {
  const saved = walk(sample('warranty'), 'yes', 'stopped', 'other', '2025-12-26').save();
  assert.equal(saved.current, 'covered');
  const { session, status } = resume(sample('warranty'), saved, { now: at('2026-12-27T06:00:00Z') });
  assert.equal(status, 'changed');
  assert.equal(session.current, 'bought');
});

test('resume ignores old, foreign and damaged data', () => {
  const g = sample('wifi');
  const saved = walk(g, 'red').save();
  assert.equal(resume(g, saved, { now: at('2027-02-01T00:00:00Z') }).status, 'none');
  for (const bad of [null, 5, 'x', [], {}, { ...saved, v: 9 }, { ...saved, id: 'other' }, { ...saved, history: 'x' }, { ...saved, savedAt: 'soon' }]) {
    const r = resume(g, bad);
    assert.equal(r.status, 'none'); assert.equal(r.session.current, 'light');
  }
  assert.equal(resume(g, { ...saved, history: [null] }).session.current, 'light');
  assert.equal(resume(g, { ...saved, history: [{ step: '__proto__' }] }).session.current, 'light');
});

test('links to a step cannot skip a rule or hide a checklist item', () => {
  assert.equal(canStartAt(sample('wifi'), 'cable'), true);
  assert.equal(canStartAt(sample('wifi'), 'help'), false);
  assert.equal(canStartAt(sample('warranty'), 'covered'), false);
  assert.equal(canStartAt(sample('warranty'), 'part'), false);
  assert.equal(canStartAt(sample('club'), 'papers'), false);
  assert.equal(canStartAt(sample('club'), 'camera'), false);
  assert.equal(canStartAt(sample('club'), 'age'), true);
  assert.equal(canStartAt(sample('wifi'), 'toString'), false);
});

test('editing a guide keeps the preview in place', () => {
  const s = walk(sample('wifi'), 'red', 'same');
  const g = sample('wifi');
  g.steps.restart.title = 'New words';
  assert.equal(Session.carryOver(g, s).current, 'cable');
  delete g.steps.cable;
  assert.equal(Session.carryOver(g, s).current, 'restart');
});

test('a broken guide does not crash the session', () => {
  const s = new Session(small((g) => { g.steps.a.options[0].next = 'nowhere'; }));
  assert.equal(s.answer('x').error, 'missingStep');
  assert.equal(s.current, 'a');
  assert.equal(new Session({ start: '__proto__', steps: {} }).step, null);
});
