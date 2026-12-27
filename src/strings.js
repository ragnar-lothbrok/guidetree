import en from './lang/en.json' with { type: 'json' };
import hi from './lang/hi.json' with { type: 'json' };

const languages = { en, hi };

/** Adds a language, or changes some of the words in one. See docs in the README. */
export function addLanguage(file) {
  if (!file || typeof file.language !== 'string' || typeof file.strings !== 'object') {
    throw new Error('A language file needs "language" and "strings".');
  }
  const old = Object.hasOwn(languages, file.language) ? languages[file.language].strings : {};
  languages[file.language] = { ...file, strings: { ...old, ...file.strings } };
}

/** Is there interface text for this language (or for "hi" when asked for "hi-IN")? */
export const hasLanguage = (language) =>
  [String(language || ''), String(language || '').split('-')[0]].some((l) => Object.hasOwn(languages, l));

export const languageNames = () => Object.values(languages).map((l) => ({ language: l.language, name: l.name || l.language }));

export const fillIn = (template, values = {}) =>
  template.replace(/\{(\w+)\}/g, (all, key) => (Object.hasOwn(values, key) ? String(values[key]) : all));

/** Returns a function that looks up interface text: hi-IN, then hi, then English. */
export function translator(language) {
  const tries = [language, String(language || '').split('-')[0], 'en'];
  return (key, values) => {
    for (const l of tries) {
      const s = Object.hasOwn(languages, l) ? languages[l].strings[key] : null;
      if (typeof s === 'string') return fillIn(s, values);
    }
    return key;
  };
}
