// Writes a guide as a Markdown outline, the other direction of markdown.js.
// It reads its own work back and lists whatever did not survive, so nothing is lost in silence.

import { conditionsOf, getStep, idOf, isObject, list, stepIds, text } from './guide.js';
import { fromMarkdown, slug } from './markdown.js';

const LIMITS = {
  withinDays: (n) => `within ${n} days`, withinMonths: (n) => `within ${n} months`, withinYears: (n) => `within ${n} years`,
  olderThanDays: (n) => `older than ${n} days`, olderThanMonths: (n) => `older than ${n} months`, olderThanYears: (n) => `older than ${n} years`,
  onOrAfter: (d) => `on or after ${d}`, onOrBefore: (d) => `on or before ${d}`, future: () => 'in the future',
  min: (n) => `at least ${n}`, max: (n) => `at most ${n}`, above: (n) => `more than ${n}`, below: (n) => `less than ${n}`, otherwise: () => 'otherwise',
};
const oneLine = (x) => text(x).replace(/\s*\n\s*/g, ' ').trim();

/** Returns { source, lost }. "lost" names the parts of the guide the outline cannot hold. */
export function toMarkdown(guide) {
  const out = [`# ${oneLine(guide?.title)}`, ''];
  const line = (key, value, pad = '') => { if (oneLine(value)) out.push(`${pad}${key}: ${oneLine(value)}`); };
  const flag = (key, value) => { if (value === true) out.push(`${key}: yes`); };
  for (const [key, field] of [['id', 'id'], ['kind', 'kind'], ['language', 'language'], ['language name', 'languageName'], ['time zone', 'timeZone'], ['start', 'start'], ['stuck', 'stuck'], ['intro', 'intro'], ['note', 'note']]) line(key, guide[field]);
  for (const key of ['whatsapp', 'email', 'phone']) line(key, guide.support?.[key]);

  for (const id of stepIds(guide)) {
    const step = getStep(guide, id);
    if (!step) continue;
    out.push('', `## ${id}: ${oneLine(step.title)}`);
    line('type', step.type);
    for (const [key, field] of [['label', 'label'], ['unit', 'unit'], ['min', 'min'], ['max', 'max'], ['decimals', 'decimals'], ['min length', 'minLength'], ['max length', 'maxLength'], ['format', 'format'], ['outcome', 'outcome'], ['comment', 'comment']]) line(key, step[field]);
    flag('allow future', step.allowFuture);
    flag('optional', step.optional);
    for (const p of text(step.text).split(/\n\s*\n/).filter((x) => x.trim())) out.push('', oneLine(p));
    if (isObject(step.image)) out.push('', `![${oneLine(step.image.alt)}](${text(step.image.src)})`);
    const block = (lines) => { if (lines.length) out.push('', ...lines); };
    block((Array.isArray(step.list) ? step.list : []).map((l, i) => `${i + 1}. ${oneLine(l)}`));

    const seen = new Set();
    const bullet = (part, i, head, fallback, extra = []) => {
      const name = idOf(part, i);
      const own = seen.has(fallback) || name !== fallback ? [`  id: ${name}`] : [];
      seen.add(name);
      for (const key of ['note', 'link', 'rule', 'reason', 'comment']) if (oneLine(part[key])) extra.push(`  ${key}: ${oneLine(part[key])}`);
      return [head, ...own, ...extra];
    };
    block(list(step.options).flatMap((o, i) => bullet(o, i, `- ${oneLine(o.label)}${text(o.next) ? ` -> ${text(o.next)}` : ''}`, slug(oneLine(o.label)))));
    block(list(step.rules).flatMap((r, i) => bullet(r, i, `- ${Object.keys(LIMITS).filter((k) => r[k] !== undefined).map((k) => LIMITS[k](r[k])).join(' and ')} -> ${text(r.next)}`, `rule-${i + 1}`)));
    block(list(step.items).flatMap((x, i) => bullet(x, i, `- [ ] ${oneLine(x.label)}`, slug(oneLine(x.label)), [
      ...(x.optional === true ? ['  optional: yes'] : []),
      ...conditionsOf(x).map((c) => `  only if: ${text(c.step)} is ${[c.is].flat().map(text).join(', ')}`),
    ])));
    block(list(step.links).map((l) => `[${oneLine(l.label)}](${text(l.url)})`));
    if (text(step.next)) out.push('', `next: ${text(step.next)}`);
  }
  const source = `${out.join('\n')}\n`;
  return { source, lost: differences(tidy(guide), fromMarkdown(source).guide) };
}

/** The same guide with what makes no difference to a customer written one way. */
function tidy(guide) {
  const g = JSON.parse(JSON.stringify(guide));
  for (const id of stepIds(g)) {
    const s = getStep(g, id);
    for (const key of ['options', 'rules', 'items']) list(s?.[key]).forEach((part, i) => { part.id = idOf(part, i); });
    for (const item of list(s?.items)) {
      const all = conditionsOf(item).map((c) => ({ ...c, is: [c.is].flat().map(text) }));
      if (all.length) item.showIf = all.length === 1 ? all[0] : all;
    }
  }
  return g;
}

const same = (x) => (typeof x === 'string' ? oneLine(x.replace(/\n\s*\n/g, ' ¶ ')) : x);

function differences(a, b, path = '') {
  if (isObject(a) || Array.isArray(a)) {
    if (path === 'translations') return [path];
    return [...new Set([...Object.keys(a), ...Object.keys(b && typeof b === 'object' ? b : {})])]
      .flatMap((key) => differences(a[key], b?.[key], path ? `${path}.${key}` : key));
  }
  // Empty texts and "false" are what a missing line means.
  if ((a === '' || a === false || a === undefined) && (b === undefined || b === '')) return [];
  return same(a) === same(b) ? [] : [path];
}
