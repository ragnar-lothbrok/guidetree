// Date and number rules are turned into ranges of whole numbers [low, high].
// The widget uses them to pick a rule; the checker uses the same ranges to
// find gaps, so the two can never disagree.

import { add, firstDayWithin, toDay } from './dates.js';

const UNITS = ['Days', 'Months', 'Years'];
export const DATE_KEYS = ['onOrAfter', 'onOrBefore', 'future',
  ...UNITS.map((u) => 'within' + u), ...UNITS.map((u) => 'olderThan' + u)];
export const NUMBER_KEYS = ['min', 'max', 'above', 'below'];

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const count = (x) => Number.isInteger(x) && x >= 0 && x <= 100000;

/** Returns [low, high], or null if the rule cannot be understood. */
export function dateRange(rule, todayDay) {
  if (rule.otherwise === true) return [-Infinity, Infinity];
  let lo = -Infinity;
  let hi = Infinity;
  let used = false;
  for (const key of DATE_KEYS) {
    const v = rule[key];
    if (v === undefined) continue;
    used = true;
    if (key === 'future') {
      if (v !== true) return null;
      lo = Math.max(lo, todayDay + 1);
    } else if (key === 'onOrAfter' || key === 'onOrBefore') {
      const day = toDay(v);
      if (day === null) return null;
      if (key === 'onOrAfter') lo = Math.max(lo, day);
      else hi = Math.min(hi, day);
    } else {
      if (!count(v)) return null;
      const within = key.startsWith('within');
      const first = firstDayWithin(todayDay, v, key.replace(/^within|^olderThan/, ''));
      if (within) {
        lo = Math.max(lo, first);
        hi = Math.min(hi, todayDay);
      } else {
        hi = Math.min(hi, first - 1);
      }
    }
  }
  return used ? [lo, hi] : null;
}

/** The last day a "within" or "older than" limit still covers, counted from the given date. */
export function lastDay(rule, day) {
  for (const word of ['within', 'olderThan']) {
    for (const u of UNITS) if (count(rule[word + u])) return add(day, rule[word + u], u);
  }
  return null;
}

export const decimalsOf = (step) =>
  (Number.isInteger(step.decimals) && step.decimals > 0 ? Math.min(step.decimals, 6) : 0);

/** Scales a number so that every value a customer can type becomes a whole number. */
export function scale(n, decimals) {
  return Math.round(n * 10 ** decimals * 1e4) / 1e4;
}

export function numberRange(rule, decimals = 0) {
  if (rule.otherwise === true) return [-Infinity, Infinity];
  let lo = -Infinity;
  let hi = Infinity;
  let used = false;
  for (const key of NUMBER_KEYS) {
    const v = rule[key];
    if (v === undefined) continue;
    if (!num(v)) return null;
    used = true;
    const s = scale(v, decimals);
    if (key === 'min') lo = Math.max(lo, Math.ceil(s));
    if (key === 'above') lo = Math.max(lo, Math.floor(s) + 1);
    if (key === 'max') hi = Math.min(hi, Math.floor(s));
    if (key === 'below') hi = Math.min(hi, Math.ceil(s) - 1);
  }
  return used ? [lo, hi] : null;
}

/** The dates or numbers a customer is allowed to enter at a step. */
export function domain(step, todayDay) {
  if (step.type === 'number') {
    const d = decimalsOf(step);
    return [num(step.min) ? Math.ceil(scale(step.min, d)) : -Infinity,
      num(step.max) ? Math.floor(scale(step.max, d)) : Infinity];
  }
  const lo = toDay(step.min) ?? toDay('1900-01-01');
  const max = toDay(step.max) ?? Infinity;
  return [lo, step.allowFuture === true ? max : Math.min(max, todayDay)];
}

export function rangeOf(step, rule, todayDay) {
  return step.type === 'number' ? numberRange(rule, decimalsOf(step)) : dateRange(rule, todayDay);
}

/** Parts of [low, high] that none of the ranges cover. */
export function gaps([low, high], ranges) {
  const out = [];
  let at = low;
  const sorted = ranges.filter((r) => r && r[0] <= r[1]).sort((a, b) => a[0] - b[0]);
  for (const [lo, hi] of sorted) {
    if (at > high) break;
    if (lo > at) out.push([at, Math.min(lo - 1, high)]);
    at = Math.max(at, hi + 1);
    if (at === Infinity) break;
  }
  if (at <= high && at !== Infinity) out.push([at, high]);
  return out.filter(([a, b]) => a <= b);
}
