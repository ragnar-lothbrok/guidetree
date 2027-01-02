// Safe ways to read a guide. The file may be half written (in the editor) or
// come from somewhere else, so nothing here trusts its shape.

export const STEP_TYPES = ['question', 'instruction', 'multiple', 'text', 'date', 'number', 'checklist', 'support', 'end'];
export const KINDS = ['troubleshooter', 'eligibility', 'checklist'];
/** Steps where a guide is allowed to stop. */
export const FINAL = ['checklist', 'support', 'end'];

export const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
export const text = (x) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '');
export const list = (x) => (Array.isArray(x) ? x.filter(isObject) : []);

/** Looks up a step without being fooled by names like "constructor". */
export function getStep(guide, id) {
  const steps = isObject(guide) && isObject(guide.steps) ? guide.steps : {};
  return typeof id === 'string' && Object.hasOwn(steps, id) && isObject(steps[id]) ? steps[id] : null;
}

export const stepIds = (guide) => (isObject(guide?.steps) ? Object.keys(guide.steps) : []);

/** The id of an option, item or rule. Falls back to its position. */
export const idOf = (thing, index) => text(thing.id) || String(index + 1);

export const isAnswered = (step) => step.type === 'date' || step.type === 'number';

/** Choices shown as buttons. A question with "next" but no options acts like an instruction. */
export const optionsOf = (step) =>
  (step.type === 'question' || step.type === 'instruction' ? list(step.options) : []);

/** Boxes to tick in a "choose all that apply" step. A box may have its own "next" and then decides where to go. */
export const choicesOf = (step) => (step.type === 'multiple' ? list(step.options) : []);

/** Every answer a checklist condition can name at a step: [{ id, part }]. */
export const answersOf = (step) =>
  [...optionsOf(step), ...choicesOf(step), ...(isAnswered(step) ? list(step.rules) : [])].map((part, i) => ({ id: idOf(part, i), part }));

/** How many boxes must be ticked before the customer can go on. */
export const minPicksOf = (step) => {
  const n = choicesOf(step).length;
  return Number.isInteger(step.min) && step.min > 0 ? Math.min(step.min, n) : 0;
};

/** The longest text a customer may type at a text step. */
export const MAX_TEXT = 200;
export const maxLengthOf = (step) =>
  (Number.isInteger(step.maxLength) && step.maxLength > 0 ? Math.min(step.maxLength, MAX_TEXT) : 60);

/** The shortest text a customer may type. An optional answer may still be left empty. */
export const minLengthOf = (step) => (Number.isInteger(step.minLength) && step.minLength > 0 ? Math.min(step.minLength, maxLengthOf(step)) : 0);

/**
 * What a typed answer may be made of. A guide picks one by name. It cannot bring a pattern
 * of its own, because a badly written pattern can freeze the customer's page.
 */
export const FORMATS = {
  digits: { test: /^(?=.*\p{Nd})[\p{Nd} -]+$/u, error: 'textDigits' },
  'letters-digits': { test: /^(?=.*[\p{L}\p{Nd}])[\p{L}\p{M}\p{Nd} -]+$/u, error: 'textLettersDigits' },
};

/** Languages written from right to left. */
const RTL = ['ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'ks', 'ps', 'sd', 'ug', 'ur', 'yi'];
export const directionOf = (language) => (RTL.includes(text(language).toLowerCase().split('-')[0]) ? 'rtl' : 'ltr');

export const rulesOf = (step) => (isAnswered(step) ? list(step.rules) : []);

/** Every way out of a step: [{ next, label, part }]. */
export function exits(step) {
  if (FINAL.includes(step.type)) return [];
  if (isAnswered(step)) {
    return rulesOf(step).map((r, i) => ({ next: r.next, part: r, index: i, where: 'rules' }));
  }
  const options = optionsOf(step);
  if (options.length || step.type === 'question') {
    return options.map((o, i) => ({ next: o.next, part: o, index: i, where: 'options' }));
  }
  const own = choicesOf(step).map((o, i) => ({ next: o.next, part: o, index: i, where: 'options' })).filter((e) => e.next !== undefined);
  // If a box must be ticked and every box has its own way, the step's own "next" is never used.
  if (own.length && own.length === choicesOf(step).length && minPicksOf(step) > 0) return own;
  return [...own, { next: step.next, part: step, index: 0, where: 'next' }];
}

/** All steps that can be reached from a set of steps, including those steps. */
export function reachable(guide, from, exitsOf = exits) {
  const seen = new Set();
  const queue = [...from];
  while (queue.length) {
    const id = queue.pop();
    const step = getStep(guide, id);
    if (!step || seen.has(id)) continue;
    seen.add(id);
    for (const e of exitsOf(step, id)) queue.push(e.next);
  }
  return seen;
}

export const conditionsOf = (item) => (isObject(item.showIf) ? [item.showIf] : list(item.showIf));

/** Only ordinary web, mail, phone and relative addresses are allowed as links. */
export function safeLink(url) {
  const s = text(url).trim();
  // eslint-disable-next-line no-control-regex
  if (!s || /[\u0000-\u001f]/.test(s)) return '';
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  return !scheme || /^(https?|mailto|tel)$/i.test(scheme[1]) ? s : '';
}

export function safeImage(url) {
  const s = text(url).trim();
  if (/^data:/i.test(s)) return /^data:image\/(png|jpeg|gif|webp|avif|svg\+xml)[;,]/i.test(s) ? s : '';
  const link = safeLink(s);
  return /^(mailto|tel):/i.test(link) ? '' : link;
}

export const phoneDigits = (x) => {
  const digits = text(x).replace(/[\s()+-]/g, '');
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : '';
};
