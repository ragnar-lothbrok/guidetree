// Finds mistakes in a guide before customers do.

import { today as todayDay, toDay, toIso, isTimeZone } from './dates.js';
import { DATE_KEYS, NUMBER_KEYS, decimalsOf, domain, gaps, rangeOf } from './ranges.js';
import {
  FINAL, KINDS, STEP_TYPES, conditionsOf, exits, getStep, idOf, isAnswered, isObject, list,
  optionsOf, phoneDigits, reachable, rulesOf, safeImage, safeLink, stepIds, text,
} from './guide.js';

/** Every check, with its level. "error" fails the CLI; "warning" fails it only with --strict. */
export const CHECKS = {
  'bad-format': 'error',
  'duplicate-name': 'error',
  'missing-start': 'error',
  'missing-step': 'error',
  'dead-end': 'error',
  loop: 'error',
  unreachable: 'warning',
  'missing-image': 'error',
  'missing-alt': 'warning',
  'bad-rule': 'error',
  gap: 'error',
  'unused-rule': 'warning',
  'bad-condition': 'error',
  'bad-link': 'error',
  'bad-time-zone': 'error',
  'bad-contact': 'error',
  'no-reason': 'warning',
  'missing-text': 'warning',
  'unknown-field': 'warning',
};

export const GUIDE_FIELDS = ['guidetree', '$schema', 'id', 'title', 'intro', 'kind', 'language', 'timeZone', 'start', 'stuck', 'note', 'support', 'steps'];
const COMMON = ['type', 'title', 'text', 'image', 'comment'];
export const STEP_FIELDS = {
  question: [...COMMON, 'options'],
  instruction: [...COMMON, 'list', 'options', 'next'],
  date: [...COMMON, 'label', 'min', 'max', 'allowFuture', 'rules'],
  number: [...COMMON, 'label', 'unit', 'min', 'max', 'decimals', 'rules'],
  checklist: [...COMMON, 'items', 'links'],
  support: [...COMMON, 'links'],
  end: [...COMMON, 'outcome', 'links'],
};
export const SUPPORT_FIELDS = ['whatsapp', 'email', 'phone'];
export const RULE_FIELDS = ['id', 'next', 'rule', 'reason', 'otherwise', 'comment'];
export const FIELDS = {
  options: ['id', 'label', 'note', 'next', 'rule', 'reason', 'comment'],
  items: ['id', 'label', 'note', 'optional', 'link', 'showIf', 'comment'],
  links: ['label', 'url', 'comment'],
};

/** Groups of steps that lead back to each other (Tarjan's algorithm, without recursion). */
function cycles(ids, nextOf) {
  const index = new Map();
  const low = new Map();
  const onStack = new Set();
  const stack = [];
  const groups = [];
  let n = 0;
  for (const root of ids) {
    if (index.has(root)) continue;
    const work = [[root, 0]];
    while (work.length) {
      const frame = work[work.length - 1];
      const [id, i] = frame;
      if (i === 0) {
        index.set(id, n); low.set(id, n); n++;
        stack.push(id); onStack.add(id);
      }
      const next = nextOf(id);
      if (i < next.length) {
        frame[1]++;
        const to = next[i];
        if (!index.has(to)) work.push([to, 0]);
        else if (onStack.has(to)) low.set(id, Math.min(low.get(id), index.get(to)));
        continue;
      }
      if (low.get(id) === index.get(id)) {
        const group = [];
        let x;
        do { x = stack.pop(); onStack.delete(x); group.push(x); } while (x !== id);
        if (group.length > 1 || next.includes(id)) groups.push(group.reverse());
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent) low.set(parent[0], Math.min(low.get(parent[0]), low.get(id)));
    }
  }
  return groups;
}

/** Days to test date rules on: the real today, awkward days, and days around fixed dates in the rules. */
function testDays(step, now) {
  const days = [now, toDay('2028-02-28'), toDay('2028-02-29'), toDay('2028-03-01'), toDay('2027-03-01'), toDay('2026-12-31')];
  for (const r of rulesOf(step)) {
    for (const key of ['onOrAfter', 'onOrBefore']) {
      const d = toDay(r[key]);
      if (d !== null) days.push(d - 1, d, d + 1, d + 366);
    }
  }
  return [...new Set(days)].filter((d) => d >= now || d === now).sort((a, b) => a - b);
}

export function checkGuide(guide, { repeated = [], now = new Date() } = {}) {
  const problems = [];
  const report = (code, step, message, field = '') =>
    problems.push({ code, level: CHECKS[code], step, field, message });

  for (const name of repeated) {
    report('duplicate-name', name.startsWith('steps.') ? name.split('.')[1] : '', `"${name}" appears twice. Only the last one is used.`);
  }
  if (!isObject(guide)) {
    report('bad-format', '', 'The guide must be a JSON object.');
    return problems;
  }
  if (guide.guidetree !== 1) report('bad-format', '', 'Add "guidetree": 1 so that the format version is clear.', 'guidetree');
  if (!/^[A-Za-z0-9_-]+$/.test(text(guide.id))) {
    report('bad-format', '', 'The guide needs an "id" made of letters, numbers, - or _. Saved progress and step links use it.', 'id');
  }
  if (!text(guide.title).trim()) report('missing-text', '', 'The guide has no title.', 'title');
  if (!KINDS.includes(guide.kind)) report('bad-format', '', `"kind" must be one of: ${KINDS.join(', ')}.`, 'kind');
  if (guide.timeZone !== undefined && !isTimeZone(guide.timeZone)) {
    report('bad-time-zone', '', `"${text(guide.timeZone)}" is not a known time zone. Use a name like Asia/Kolkata.`, 'timeZone');
  }
  unknown(guide, GUIDE_FIELDS, '', '');

  const support = isObject(guide.support) ? guide.support : {};
  unknown(support, SUPPORT_FIELDS, '', 'support.');
  if (support.whatsapp !== undefined && !phoneDigits(support.whatsapp)) {
    report('bad-contact', '', 'The WhatsApp number must include the country code, for example 910000000000.', 'support.whatsapp');
  }
  if (support.phone !== undefined && !/^[+\d][\d\s()-]{2,20}$/.test(text(support.phone))) {
    report('bad-contact', '', 'The support phone number does not look right.', 'support.phone');
  }
  if (support.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(support.email))) {
    report('bad-contact', '', 'The support email address does not look right.', 'support.email');
  }

  const ids = stepIds(guide);
  if (!ids.length) {
    report('bad-format', '', 'The guide has no steps.', 'steps');
    return problems;
  }
  if (!getStep(guide, guide.start)) {
    report('missing-start', '', text(guide.start) ? `The start step "${text(guide.start)}" does not exist.` : 'Set "start" to the first step.', 'start');
  }
  if (guide.stuck !== undefined && !getStep(guide, guide.stuck)) {
    report('missing-step', '', `"stuck" points to "${text(guide.stuck)}", which does not exist.`, 'stuck');
  }

  const today = todayDay(guide.timeZone, now);
  const unused = new Set(); // rules that can never apply are not real ways out

  for (const id of ids) {
    const step = getStep(guide, id);
    if (!step) { report('bad-format', id, 'This step must be an object.'); continue; }
    if (!STEP_TYPES.includes(step.type)) {
      report('bad-format', id, `Unknown step type "${text(step.type)}". Use one of: ${STEP_TYPES.join(', ')}.`, 'type');
      continue;
    }
    if (!text(step.title).trim()) report('missing-text', id, 'This step has no title.', 'title');
    unknown(step, STEP_FIELDS[step.type], id, '');
    for (const key of ['options', 'rules', 'items', 'links']) {
      if (step[key] !== undefined && (!Array.isArray(step[key]) || step[key].some((x) => !isObject(x)))) {
        report('bad-format', id, `"${key}" must be a list of objects.`, key);
      }
    }
    if (step.type === 'instruction' && step.list !== undefined
      && (!Array.isArray(step.list) || step.list.some((x) => typeof x !== 'string'))) {
      report('bad-format', id, '"list" must be a list of plain text lines.', 'list');
    }
    if (step.type === 'end' && step.outcome !== undefined && !['good', 'bad', 'info'].includes(step.outcome)) {
      report('bad-format', id, '"outcome" must be good, bad or info.', 'outcome');
    }

    if (step.type === 'instruction' && list(step.options).length && step.next !== undefined) {
      report('unknown-field', id, '"next" is ignored because this step has options.', 'next');
    }
    checkParts(id, step);
    checkImage(id, step);
    if (isAnswered(step)) checkRules(id, step);
    checkExits(id, step);
  }

  checkPaths();
  return problems;

  function unknown(thing, allowed, step, prefix) {
    for (const key of Object.keys(thing)) {
      if (!allowed.includes(key)) report('unknown-field', step, `"${prefix}${key}" is not a field guidetree knows, so it is ignored.`, prefix + key);
    }
  }

  function checkParts(id, step) {
    for (const key of ['options', 'items', 'rules']) {
      const seen = new Set();
      list(step[key]).forEach((part, i) => {
        const name = idOf(part, i);
        if (seen.has(name)) report('duplicate-name', id, `Two ${key} use the id "${name}".`, key);
        seen.add(name);
        const allowed = key === 'rules' ? [...RULE_FIELDS, ...(step.type === 'number' ? NUMBER_KEYS : DATE_KEYS)] : FIELDS[key];
        unknown(part, allowed, id, `${key}.${name}.`);
        if (key !== 'rules' && !text(part.label).trim()) report('missing-text', id, `${key === 'items' ? 'Item' : 'Option'} "${name}" has no label.`, key);
        if (key === 'items') checkItem(id, part, name);
      });
    }
    if (step.type === 'checklist' && !list(step.items).length) report('bad-format', id, 'This checklist has no items.', 'items');
    for (const link of list(step.links)) {
      unknown(link, FIELDS.links, id, 'links.');
      if (!safeLink(link.url)) report('bad-link', id, `The link "${text(link.label) || text(link.url)}" has no address, or one that is not allowed. Use http, https, mailto, tel or a relative path.`, 'links');
      if (!text(link.label).trim()) report('missing-text', id, 'A link has no label.', 'links');
    }
  }

  function checkItem(id, item, name) {
    if (item.link !== undefined && !safeLink(item.link)) report('bad-link', id, `Item "${name}" has a link that is not allowed.`, 'items');
    if (item.showIf !== undefined && !conditionsOf(item).length) report('bad-condition', id, `Item "${name}": "showIf" must look like { "step": "...", "is": "..." }.`, 'items');
    for (const c of conditionsOf(item)) {
      const from = getStep(guide, c.step);
      if (!from) { report('bad-condition', id, `Item "${name}" depends on step "${text(c.step)}", which does not exist.`, 'items'); continue; }
      const known = [...optionsOf(from), ...rulesOf(from)].map(idOf);
      for (const want of Array.isArray(c.is) ? c.is : [c.is]) {
        if (!known.includes(text(want))) report('bad-condition', id, `Item "${name}" depends on the answer "${text(want)}" at "${c.step}", which does not exist.`, 'items');
      }
      if (!reachable(guide, [c.step]).has(id)) report('bad-condition', id, `Item "${name}" depends on step "${c.step}", but that step never leads here.`, 'items');
    }
  }

  function checkImage(id, step) {
    if (step.image === undefined) return;
    if (!isObject(step.image)) { report('bad-format', id, '"image" must look like { "src": "...", "alt": "..." }.', 'image'); return; }
    unknown(step.image, ['src', 'alt'], id, 'image.');
    if (!safeImage(step.image.src)) report('missing-image', id, 'The image has no address, or one that is not allowed.', 'image');
    if (typeof step.image.alt !== 'string') report('missing-alt', id, 'Describe the image in "alt". Use "" if it is only decoration.', 'image');
  }

  function checkRules(id, step) {
    const isDate = step.type === 'date';
    const rules = rulesOf(step);
    let broken = false;
    if (isDate) {
      for (const key of ['min', 'max']) {
        if (step[key] !== undefined && toDay(step[key]) === null) { report('bad-rule', id, `"${key}" must be a real date like 2026-01-31.`, key); broken = true; }
      }
    } else {
      for (const key of ['min', 'max']) {
        if (step[key] !== undefined && !Number.isFinite(step[key])) { report('bad-rule', id, `"${key}" must be a number.`, key); broken = true; }
      }
      if (step.decimals !== undefined && !(Number.isInteger(step.decimals) && step.decimals >= 0 && step.decimals <= 6)) {
        report('bad-rule', id, '"decimals" must be a whole number from 0 to 6.', 'decimals');
        broken = true;
      }
    }
    if (!isDate && step.min > step.max) { report('bad-rule', id, '"min" is larger than "max", so no number can be entered.', 'min'); broken = true; }
    const days = isDate ? testDays(step, today) : [today];
    rules.forEach((r, i) => {
      if (!rangeOf(step, r, today)) {
        report('bad-rule', id, `Rule "${idOf(r, i)}" cannot be understood. Give it a limit such as ${isDate ? '"withinDays": 365' : '"min": 1, "max": 5'}, or "otherwise": true.`, 'rules');
        broken = true;
      }
    });
    if (broken || !rules.length) return;

    const never = new Set(rules.map((_, i) => i));
    let gapDone = false;
    for (const day of days) {
      const allowed = domain(step, day);
      const ranges = rules.map((r) => rangeOf(step, r, day));
      ranges.forEach((r, i) => {
        const own = [Math.max(r[0], allowed[0]), Math.min(r[1], allowed[1])];
        if (own[0] <= own[1] && gaps(own, ranges.slice(0, i)).length) never.delete(i);
      });
      const missing = gapDone ? [] : gaps(allowed, ranges);
      if (missing.length) {
        gapDone = true;
        const parts = missing.map((g) => describe(g, step, isDate));
        const when = isDate ? ` (checked as if today were ${toIso(day)})` : '';
        report('gap', id, `No rule covers ${parts.join(', or ')}${when}. Add a rule, or a last rule with "otherwise": true.`, 'rules');
      }
    }
    for (const i of never) {
      unused.add(rules[i]);
      report('unused-rule', id, `Rule "${idOf(rules[i], i)}" can never apply. Rules above it, or the limits of this step, already cover it.`, 'rules');
    }
  }

  function describe([lo, hi], step, isDate) {
    const show = (x) => (isDate ? toIso(x) : String(x / 10 ** decimalsOf(step)));
    if (lo === hi) return show(lo);
    if (lo === -Infinity && hi === Infinity) return 'any number';
    if (lo === -Infinity) return `${show(hi)} or ${isDate ? 'earlier' : 'less'}`;
    if (hi === Infinity) return `${show(lo)} or ${isDate ? 'later' : 'more'}`;
    return `${show(lo)} to ${show(hi)}`;
  }

  function checkExits(id, step) {
    if (FINAL.includes(step.type)) return;
    const out = exits(step);
    if (!out.length) {
      report('dead-end', id, isAnswered(step) ? 'This step has no rules, so the customer cannot go on.' : 'This question has no answers to choose from.', isAnswered(step) ? 'rules' : 'options');
    }
    for (const e of out) {
      const name = e.where === 'next' ? '' : `${e.where === 'rules' ? 'Rule' : 'Option'} "${idOf(e.part, e.index)}"`;
      if (!text(e.next)) report('dead-end', id, name ? `${name} does not lead anywhere.` : 'This step does not lead anywhere. Add "next", or make it an end step.', e.where);
      else if (!getStep(guide, e.next)) report('missing-step', id, `${name || 'This step'} leads to "${text(e.next)}", which does not exist.`, e.where);
      else if (guide.kind === 'eligibility' && getStep(guide, e.next).type === 'end' && e.where !== 'next'
        && !text(e.part.reason).trim() && !text(e.part.rule).trim()) {
        report('no-reason', id, `${name} decides the result but gives no "rule" or "reason" to show the customer.`, e.where);
      }
    }
  }

  function checkPaths() {
    const realExits = (step) => exits(step).filter((e) => !unused.has(e.part));
    const from = [guide.start, guide.stuck].filter((id) => getStep(guide, id));
    if (getStep(guide, guide.start)) {
      const seen = reachable(guide, from, realExits);
      for (const id of ids) if (getStep(guide, id) && !seen.has(id)) report('unreachable', id, 'Nothing leads to this step.');
    }
    const nextOf = (id) => realExits(getStep(guide, id)).map((e) => e.next).filter((n) => getStep(guide, n));
    for (const group of cycles(ids.filter((id) => getStep(guide, id)), nextOf)) {
      const inside = new Set(group);
      const wayOut = group.some((id) => nextOf(id).some((n) => !inside.has(n)));
      if (!wayOut) report('loop', group[0], `The customer goes round in circles with no way out: ${[...group, group[0]].join(' → ')}.`);
    }
  }
}

/** Every image used by a guide: [{ step, src }]. */
export const imagesOf = (guide) => stepIds(guide)
  .map((id) => ({ step: id, src: safeImage(getStep(guide, id)?.image?.src) })).filter((x) => x.src);

/** Checks that image files exist. "exists" gets the address and returns true, false, or null if it cannot tell. */
export async function checkImages(guide, exists) {
  const problems = [];
  for (const { step, src } of imagesOf(guide)) {
    if (!/^data:/i.test(src) && (await exists(src)) === false) {
      problems.push({ code: 'missing-image', level: 'error', step, field: 'image', message: `The image "${src}" was not found.` });
    }
  }
  return problems;
}
