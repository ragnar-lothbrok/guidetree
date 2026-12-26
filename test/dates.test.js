import test from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, firstDayWithin, toDay, toIso, today } from '../src/dates.js';
import { Session } from '../src/session.js';
import { at, dateGuide } from './helpers.js';

test('only real dates are accepted', () => {
  assert.equal(toIso(toDay('2028-02-29')), '2028-02-29');
  for (const bad of ['2026-02-29', '2026-02-30', '2026-13-01', '2026-1-1', '0026-01-01', '', null, 20260101, '2026-01-01T00:00']) {
    assert.equal(toDay(bad), null, String(bad));
  }
});

test('today follows the time zone of the guide', () => {
  const now = new Date('2026-12-31T19:00:00Z');
  assert.equal(toIso(today('Asia/Kolkata', now)), '2027-01-01');
  assert.equal(toIso(today('America/New_York', now)), '2026-12-31');
  assert.equal(toIso(today('Pacific/Kiritimati', new Date('2026-12-31T10:00:00Z'))), '2027-01-01');
  assert.equal(toIso(today('Pacific/Pago_Pago', new Date('2027-01-01T10:59:00Z'))), '2026-12-31');
});

test('an unknown time zone falls back to the device clock', () => {
  const now = new Date(2026, 5, 15, 23, 59);
  assert.equal(toIso(today('Moon/Base', now)), '2026-06-15');
  assert.equal(toIso(today(undefined, now)), '2026-06-15');
});

test('adding months stops at the end of short months', () => {
  assert.equal(toIso(addMonths(toDay('2026-01-31'), 1)), '2026-02-28');
  assert.equal(toIso(addMonths(toDay('2028-01-31'), 1)), '2028-02-29');
  assert.equal(toIso(addMonths(toDay('2028-02-29'), 12)), '2029-02-28');
  assert.equal(toIso(addMonths(toDay('2028-02-29'), 48)), '2032-02-29');
  assert.equal(toIso(addMonths(toDay('2026-03-31'), -1)), '2026-02-28');
  assert.equal(toIso(addMonths(toDay('2026-01-15'), -13)), '2024-12-15');
});

test('firstDayWithin agrees with checking every day one by one', () => {
  for (const t of ['2026-12-26', '2028-02-28', '2028-02-29', '2028-03-01', '2029-02-28', '2029-03-01', '2026-03-31']) {
    const now = toDay(t);
    for (const [n, unit] of [[1, 'Months'], [6, 'Months'], [1, 'Years'], [4, 'Years'], [30, 'Days'], [0, 'Days'], [0, 'Months']]) {
      const first = firstDayWithin(now, n, unit);
      for (let d = first - 40; d <= now; d++) {
        const end = unit === 'Days' ? d + n : addMonths(d, unit === 'Years' ? n * 12 : n);
        assert.equal(end >= now, d >= first, `${t} ${n} ${unit} ${toIso(d)}`);
      }
    }
  }
});

const cover = (limit, bought, now, zone = 'Asia/Kolkata') => {
  const [key] = Object.keys(limit);
  const g = dateGuide([
    { id: 'in', ...limit, next: 'z', reason: 'until {lastDay}, {days} days' },
    { id: 'out', [key.replace('within', 'olderThan')]: limit[key], next: 'z' },
  ], {}, { timeZone: zone });
  return new Session(g, { now: at(now) }).answer(bought);
};

test('within 365 days includes day 365 and not day 366', () => {
  assert.equal(cover({ withinDays: 365 }, '2025-12-26', '2026-12-26T06:00:00Z').ruleId, 'in');
  assert.equal(cover({ withinDays: 365 }, '2025-12-25', '2026-12-26T06:00:00Z').ruleId, 'out');
  // 29 February 2028 falls inside this year, so day 365 comes one calendar day earlier.
  assert.equal(cover({ withinDays: 365 }, '2027-12-26', '2028-12-25T06:00:00Z').ruleId, 'in');
  assert.equal(cover({ withinDays: 365 }, '2027-12-26', '2028-12-26T06:00:00Z').ruleId, 'out');
});

test('within 1 year uses the calendar, also across a leap year', () => {
  assert.equal(cover({ withinYears: 1 }, '2027-12-26', '2028-12-26T06:00:00Z').ruleId, 'in');
  assert.equal(cover({ withinYears: 1 }, '2027-12-26', '2028-12-27T06:00:00Z').ruleId, 'out');
});

test('something bought on 29 February', () => {
  const last = cover({ withinYears: 1 }, '2028-02-29', '2029-02-28T06:00:00Z');
  assert.equal(last.ruleId, 'in');
  assert.match(last.reason, /28 February 2029|February 28, 2029/);
  assert.equal(cover({ withinYears: 1 }, '2028-02-29', '2029-03-01T06:00:00Z').ruleId, 'out');
  assert.equal(cover({ withinYears: 4 }, '2028-02-29', '2032-02-29T06:00:00Z').ruleId, 'in');
});

test('the same moment can be the last day in one time zone and too late in another', () => {
  const now = '2026-12-26T20:00:00Z'; // already the 27th in India
  assert.equal(cover({ withinDays: 365 }, '2025-12-26', now, 'Asia/Kolkata').ruleId, 'out');
  assert.equal(cover({ withinDays: 365 }, '2025-12-26', now, 'America/New_York').ruleId, 'in');
});

test('a clock change does not lose or add a day', () => {
  // Clocks in New York go forward on 8 March 2026 and back on 1 November 2026.
  const days = (bought, now) => +/(\d+) days/.exec(cover({ withinDays: 10 }, bought, now, 'America/New_York').reason)[1];
  assert.equal(days('2026-03-03', '2026-03-13T03:30:00Z'), 9); // 23:30 on the 12th
  assert.equal(days('2026-03-03', '2026-03-13T04:30:00Z'), 10); // 00:30 on the 13th
  assert.equal(days('2026-10-27', '2026-11-06T04:30:00Z'), 9);
  assert.equal(days('2026-10-27', '2026-11-06T05:30:00Z'), 10);
});

test('future dates are refused unless the step allows them', () => {
  const rules = [{ id: 'f', future: true, next: 'z' }, { id: 'p', otherwise: true, next: 'z' }];
  const now = at('2026-12-26T06:00:00Z');
  const top = { timeZone: 'Asia/Kolkata' };
  assert.equal(new Session(dateGuide(rules, {}, top), { now }).answer('2026-12-27').error, 'dateInFuture');
  assert.equal(new Session(dateGuide(rules, { allowFuture: true }, top), { now }).answer('2026-12-27').ruleId, 'f');
  assert.equal(new Session(dateGuide(rules, { allowFuture: true }, top), { now }).answer('2026-12-26').ruleId, 'p');
  assert.equal(new Session(dateGuide(rules, { min: '2026-01-01' }, top), { now }).answer('2025-12-31').error, 'dateTooEarly');
  assert.equal(new Session(dateGuide(rules, { max: '2026-06-30' }, top), { now }).answer('2026-07-01').error, 'dateTooLate');
});

test('dates before 1900 are refused unless min allows them', () => {
  const rules = [{ id: 'any', otherwise: true, next: 'z' }];
  const now = at('2026-12-26T06:00:00Z');
  assert.equal(new Session(dateGuide(rules), { now }).answer('1899-12-31').error, 'dateTooEarly');
  assert.ok(new Session(dateGuide(rules), { now }).answer('1900-01-01').ok);
  assert.ok(new Session(dateGuide(rules, { min: '1850-01-01' }), { now }).answer('1899-12-31').ok);
});
