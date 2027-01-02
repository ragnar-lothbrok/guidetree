// Walks one customer through one guide. No page or browser code in here.

import { today, toDay, toIso, formatDay } from './dates.js';
import { parseNumber, showNumber } from './numbers.js';
import { decimalsOf, domain, lastDay, rangeOf, scale } from './ranges.js';
import {
  FORMATS, choicesOf, conditionsOf, exits, getStep, idOf, isAnswered, isObject, list, maxLengthOf, minLengthOf, minPicksOf, optionsOf,
  reachable, rulesOf, stepIds, text,
} from './guide.js';

export { parseNumber };
export const SAVE_VERSION = 1;
const MAX_HISTORY = 300;

/** A short code for the words of a step, used to notice that a question was rewritten. */
function wording(step) {
  const s = JSON.stringify([step.type, text(step.title), text(step.unit),
    [...optionsOf(step), ...choicesOf(step)].map((o, i) => [idOf(o, i), text(o.label)])]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const fill = (template, values) =>
  text(template).replace(/\{(\w+)\}/g, (all, key) => (Object.hasOwn(values, key) ? values[key] : all));

/**
 * Works out what an answer leads to.
 * Returns { ok, next, value, label, ruleId, rule, reason } or { ok: false, error, limit }.
 * "saved" means the value is one this function returned before, so a number has a decimal point.
 */
export function answerStep(step, value, todayDay, language = 'en', saved = false) {
  if (isAnswered(step)) {
    const isDate = step.type === 'date';
    const decimals = decimalsOf(step);
    let at;
    let shown;
    if (isDate) {
      at = toDay(value);
      if (at === null) return { ok: false, error: 'badDate' };
      shown = formatDay(at, language);
    } else {
      const n = parseNumber(value, saved ? 'en' : language);
      if (n === null) return { ok: false, error: 'badNumber' };
      at = scale(n, decimals);
      if (!Number.isInteger(at)) {
        return { ok: false, error: decimals ? 'tooManyDecimals' : 'wholeNumber', limit: decimals };
      }
      value = String(n);
      shown = showNumber(value, language) + (text(step.unit) ? ' ' + text(step.unit) : '');
    }
    const [lo, hi] = domain(step, todayDay);
    const show = (x) => (isDate ? formatDay(x, language) : showNumber(x / 10 ** decimals, language));
    if (at < lo) return { ok: false, error: isDate ? 'dateTooEarly' : 'numberTooLow', limit: show(lo) };
    if (at > hi) {
      if (isDate && hi === todayDay) return { ok: false, error: 'dateInFuture' };
      return { ok: false, error: isDate ? 'dateTooLate' : 'numberTooHigh', limit: show(hi) };
    }
    const rules = rulesOf(step);
    for (let i = 0; i < rules.length; i++) {
      const r = rangeOf(step, rules[i], todayDay);
      if (!r || at < r[0] || at > r[1]) continue;
      const values = { value: shown };
      if (isDate) {
        values.date = shown;
        values.days = String(Math.abs(todayDay - at));
        const end = lastDay(rules[i], at);
        if (end !== null) values.lastDay = formatDay(end, language);
      }
      return {
        ok: true, next: rules[i].next, value, label: shown, ruleId: idOf(rules[i], i),
        rule: text(rules[i].rule), reason: fill(rules[i].reason, values),
      };
    }
    return { ok: false, error: 'noRule' };
  }
  if (step.type === 'text') {
    // Line breaks and control characters are dropped, so the answer stays one line in a message.
    // eslint-disable-next-line no-control-regex
    const typed = String(value ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
    const limit = maxLengthOf(step);
    if (!typed && step.optional !== true) return { ok: false, error: 'textNeeded' };
    if ([...typed].length > limit) return { ok: false, error: 'textTooLong', limit };
    if (typed && [...typed].length < minLengthOf(step)) return { ok: false, error: 'textTooShort', limit: minLengthOf(step) };
    const format = Object.hasOwn(FORMATS, text(step.format)) ? FORMATS[step.format] : null;
    if (typed && format && !format.test.test(typed)) return { ok: false, error: format.error };
    if (!text(step.next)) return { ok: false, error: 'noRule' };
    return { ok: true, next: step.next, value: typed, label: typed, typed: true, ruleId: '', rule: '', reason: '' };
  }
  if (step.type === 'multiple') {
    const choices = choicesOf(step);
    const ids = choices.map(idOf);
    const wanted = Array.isArray(value) ? value.map(text) : text(value) ? text(value).split(',') : [];
    if (wanted.some((w) => !ids.includes(w))) return { ok: false, error: 'badOption' };
    const picked = ids.filter((id) => wanted.includes(id));
    const limit = minPicksOf(step);
    if (picked.length < limit) return { ok: false, error: 'pickMore', limit };
    // The first ticked box with its own "next" decides. Otherwise everyone goes on to the same step.
    const decides = choices.find((c, i) => picked.includes(ids[i]) && text(c.next)) || {};
    const next = text(decides.next) || step.next;
    if (!text(next)) return { ok: false, error: 'noRule' };
    return {
      ok: true, next, value: picked.join(','), picked, ruleId: '', rule: text(decides.rule), reason: text(decides.reason),
      label: choices.filter((c, i) => picked.includes(ids[i])).map((c) => text(c.label)).join(', '),
    };
  }
  const options = optionsOf(step);
  if (options.length) {
    const i = options.findIndex((o, n) => idOf(o, n) === value);
    if (i < 0) return { ok: false, error: 'badOption' };
    const o = options[i];
    return {
      ok: true, next: o.next, value, label: text(o.label), ruleId: value, rule: text(o.rule), reason: text(o.reason),
    };
  }
  const only = exits(step)[0];
  return only ? { ok: true, next: only.next, value: '', label: '', ruleId: '', rule: '', reason: '' }
    : { ok: false, error: 'noRule' };
}

/**
 * Can a customer open this step from a link without answering what comes before it?
 * Not in an eligibility guide, where a skipped rule could give a wrong result, and not
 * if a later checklist depends on an answer that would be missing.
 */
export function canStartAt(guide, id) {
  const step = getStep(guide, id);
  if (!step) return false;
  if (id === guide.start) return true;
  if (guide.kind === 'eligibility' || step.type === 'support') return false;
  const ahead = reachable(guide, [id]);
  for (const other of ahead) {
    for (const item of list(getStep(guide, other).items)) {
      if (conditionsOf(item).some((c) => !ahead.has(c.step))) return false;
    }
  }
  return true;
}

export class Session {
  constructor(guide, { now, language, from, force, plain } = {}) {
    this.guide = guide;
    // The same guide before translation. Saved progress is compared with its wording,
    // so a customer who changes language keeps their place.
    this.plain = plain || guide;
    this.now = now || (() => new Date());
    this.language = language || text(guide.language) || 'en';
    this.from = from && getStep(guide, from) && (force || canStartAt(guide, from)) ? from : text(guide.start);
    this.history = [];
    this.current = this.from;
    this.ticks = {};
  }

  get step() { return getStep(this.guide, this.current); }

  wordingAt(id) {
    const step = getStep(this.plain, id) || getStep(this.guide, id);
    return step ? wording(step) : '';
  }

  get today() { return today(this.guide.timeZone, this.now()); }

  get todayIso() { return toIso(this.today); }

  /** Answers the current step and moves on. Returns the same result as answerStep. */
  answer(value, { saved = false } = {}) {
    const step = this.step;
    if (!step) return { ok: false, error: 'missingStep' };
    const result = answerStep(step, value, this.today, this.language, saved);
    if (!result.ok) return result;
    if (!getStep(this.guide, result.next)) return { ok: false, error: 'missingStep' };
    this.history.push({ step: this.current, wording: this.wordingAt(this.current), ...result });
    if (this.history.length > MAX_HISTORY) {
      this.history.shift();
      this.from = this.history[0].step;
    }
    this.current = result.next;
    return result;
  }

  /** Opens the "still stuck" step from wherever the customer is. */
  stuck() {
    const id = this.guide.stuck;
    if (!getStep(this.guide, id) || id === this.current) return false;
    this.history.push({
      step: this.current, wording: this.wordingAt(this.current), stuck: true,
      ok: true, next: id, value: '', label: '', ruleId: '', rule: '', reason: '',
    });
    this.current = id;
    return true;
  }

  back() { return this.goBackTo(this.history.length - 1); }

  goBackTo(index) {
    if (!(index >= 0 && index < this.history.length)) return false;
    const entry = this.history[index];
    this.history.length = index;
    this.current = entry.step;
    this.lastAnswer = getStep(this.guide, entry.step)?.type === 'number' ? showNumber(entry.value, this.language) : entry.value;
    return true;
  }

  restart() {
    this.history = [];
    this.ticks = {};
    this.from = text(this.guide.start);
    this.current = this.from;
  }

  /** The most recent answer given at a step on the path to here. */
  answerAt(id) {
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].step === id && !this.history[i].stuck) return this.history[i];
    }
    return null;
  }

  /**
   * Text steps before the place where a link opened the guide. The customer never saw
   * them, so the support message says that their answer is missing.
   */
  skippedText() {
    if (this.from === text(this.guide.start)) return [];
    return stepIds(this.guide).filter((id) => id !== this.from && getStep(this.guide, id)?.type === 'text'
      && !this.answerAt(id) && reachable(this.guide, [id]).has(this.from));
  }

  /** Checklist items that apply, given the answers so far. */
  items(id = this.current) {
    const step = getStep(this.guide, id);
    return list(step?.items).map((item, i) => ({ ...item, id: idOf(item, i) }))
      .filter((item) => conditionsOf(item).every((c) => {
        const given = this.answerAt(c.step);
        const wanted = (Array.isArray(c.is) ? c.is : [c.is]).map(text);
        if (!given) return false;
        // After "choose all that apply", one ticked box that is wanted is enough.
        return given.picked ? given.picked.some((p) => wanted.includes(p)) : wanted.includes(given.ruleId);
      }));
  }

  isTicked(item, id = this.current) { return this.ticks[id + '/' + item] === true; }

  tick(item, on, id = this.current) {
    if (on) this.ticks[id + '/' + item] = true;
    else delete this.ticks[id + '/' + item];
  }

  /** The rule or answer that led to the result being shown. */
  decidedBy() {
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].reason || this.history[i].rule) return this.history[i];
    }
    return null;
  }

  save() {
    return {
      v: SAVE_VERSION, id: text(this.guide.id), from: this.from, current: this.current, savedAt: this.now().getTime(),
      // What a customer typed is never written to storage, only the fact that they were asked.
      history: this.history.map((h) => ({ step: h.step, wording: h.wording, value: h.typed ? '' : h.value, next: h.next, stuck: h.stuck })),
      ticks: this.ticks,
    };
  }

  /** Is this saved progress for this guide, and recent enough to use? */
  static usable(guide, saved, { now = () => new Date(), resumeDays = 30 } = {}) {
    return isObject(saved) && saved.v === SAVE_VERSION && saved.id === text(guide.id) && Array.isArray(saved.history)
      && now().getTime() - saved.savedAt < resumeDays * 86400000;
  }

  /**
   * Rebuilds a session by answering the current guide again with the saved answers.
   * If the guide was edited, or time has moved a date past a limit, it stops at the
   * last step that still matches. Typed text is not saved, so it also stops at the
   * first text step. Returns { session, status }, where status is "none", "same",
   * "changed" or "retype".
   */
  static resume(guide, saved, options = {}) {
    const none = { session: new Session(guide, options), status: 'none' };
    if (!Session.usable(guide, saved, options)) return none;
    const s = new Session(guide, { ...options, from: text(saved.from) });
    let changed = s.from !== saved.from;
    let retype = false;
    for (const h of changed ? [] : saved.history.slice(0, MAX_HISTORY)) {
      if (!isObject(h) || h.step !== s.current || !s.step || h.wording !== s.wordingAt(s.current)) { changed = true; break; }
      if (h.stuck === true) {
        if (!s.stuck()) { changed = true; break; }
        continue;
      }
      if (s.step.type === 'text') { retype = true; break; }
      const before = s.current;
      const result = s.answer(text(h.value), { saved: true });
      if (!result.ok) { changed = true; break; }
      if (result.next !== h.next) {
        s.history.pop();
        s.current = before;
        changed = true;
        break;
      }
    }
    if (isObject(saved.ticks)) {
      for (const [k, v] of Object.entries(saved.ticks)) if (v === true) s.ticks[k] = true;
    }
    if (!s.history.length && !Object.keys(s.ticks).length) {
      // A guide that begins with a text step has nothing to replay, but the customer should still hear why.
      return changed ? { session: s, status: 'changed' } : retype ? { session: s, status: 'retype' } : none;
    }
    return { session: s, status: changed ? 'changed' : retype ? 'retype' : 'same' };
  }

  /** Moves the walk so far onto an edited guide. Used by the editor's live preview. */
  static carryOver(guide, old, options = {}) {
    const s = new Session(guide, { now: old.now, from: old.from, force: true, ...options });
    for (const h of old.history) {
      if (h.step !== s.current) break;
      if (h.stuck ? !s.stuck() : !s.answer(h.value, { saved: true }).ok) break;
    }
    if (s.current === old.current) s.lastAnswer = old.lastAnswer;
    s.ticks = { ...old.ticks };
    return s;
  }
}
