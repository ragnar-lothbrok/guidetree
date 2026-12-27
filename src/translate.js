// One guide file can carry its words in more than one language.
// "translations" holds only words. Steps, answers and rules stay as they are,
// so every language follows exactly the same path.

import { getStep, idOf, isObject, list, stepIds, text } from './guide.js';

/** Words that can be translated, by where they sit. */
export const TRANSLATION_FIELDS = {
  guide: ['name', 'title', 'intro', 'note', 'steps'],
  step: ['title', 'text', 'label', 'unit', 'list', 'imageAlt', 'options', 'rules', 'items', 'links'],
  options: ['label', 'note', 'rule', 'reason'],
  rules: ['rule', 'reason'],
  items: ['label', 'note'],
};

const mainLanguage = (guide) => text(guide.language) || 'en';
const translationsOf = (guide) => (isObject(guide?.translations) ? guide.translations : {});

/** Languages a guide is written in, its own first: [{ language, name }]. */
export function languagesOf(guide) {
  const main = mainLanguage(guide);
  const out = [{ language: main, name: text(guide?.languageName) || main }];
  for (const [language, words] of Object.entries(translationsOf(guide))) {
    if (language !== main && isObject(words)) out.push({ language, name: text(words.name) || language });
  }
  return out;
}

/** The first wanted language the guide has: "hi-IN" also finds "hi". Falls back to the guide's own. */
export function pickLanguage(guide, wanted = []) {
  const have = languagesOf(guide).map((l) => l.language);
  for (const want of wanted.map(text).filter(Boolean)) {
    const exact = have.find((l) => l.toLowerCase() === want.toLowerCase());
    if (exact) return exact;
    const close = have.find((l) => l.toLowerCase().split('-')[0] === want.toLowerCase().split('-')[0]);
    if (close) return close;
  }
  return have[0];
}

const put = (target, key, value) => { if (typeof value === 'string' && value.trim()) target[key] = value; };

/** Returns the guide in one of its languages. Words with no translation stay as they were. */
export function localise(guide, language) {
  const words = translationsOf(guide)[language];
  if (!isObject(words) || language === mainLanguage(guide)) return guide;
  const out = JSON.parse(JSON.stringify(guide)); // a guide is plain JSON, and this also works in older browsers
  delete out.translations;
  out.language = language;
  for (const key of ['title', 'intro', 'note']) put(out, key, words[key]);
  const steps = isObject(words.steps) ? words.steps : {};
  for (const id of stepIds(out)) {
    const step = getStep(out, id);
    const w = Object.hasOwn(steps, id) && isObject(steps[id]) ? steps[id] : null;
    if (!step || !w) continue;
    for (const key of ['title', 'text', 'label', 'unit']) put(step, key, w[key]);
    if (isObject(step.image)) put(step.image, 'alt', w.imageAlt);
    if (Array.isArray(step.list) && Array.isArray(w.list)) {
      step.list = step.list.map((line, i) => (typeof w.list[i] === 'string' && w.list[i].trim() ? w.list[i] : line));
    }
    if (Array.isArray(w.links)) list(step.links).forEach((link, i) => put(link, 'label', w.links[i]));
    for (const group of ['options', 'rules', 'items']) {
      const named = isObject(w[group]) ? w[group] : {};
      list(step[group]).forEach((part, i) => {
        const name = idOf(part, i);
        if (!Object.hasOwn(named, name) || !isObject(named[name])) return;
        for (const key of TRANSLATION_FIELDS[group]) put(part, key, named[name][key]);
      });
    }
  }
  return out;
}
