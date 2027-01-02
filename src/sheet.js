// A guide's words as a table, for a translator who works in a spreadsheet.
// One row for each text: where it is, the original, and the translation.

import { TRANSLATION_FIELDS } from './translate.js';
import { getStep, idOf, isObject, list, stepIds, text } from './guide.js';

const LANGUAGE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
export const isLanguageCode = (x) => LANGUAGE.test(text(x));

/** Every text a customer can read: [{ path, original }]. The path is also where it sits in a translation. */
export function wordsOf(guide) {
  const out = [];
  const add = (path, original) => { if (text(original).trim()) out.push({ path, original: text(original) }); };
  for (const key of ['title', 'intro', 'note']) add([key], guide[key]);
  for (const id of stepIds(guide)) {
    const step = getStep(guide, id);
    if (!step) continue;
    const at = ['steps', id];
    for (const key of ['title', 'text', 'label', 'unit']) add([...at, key], step[key]);
    add([...at, 'imageAlt'], step.image?.alt);
    (Array.isArray(step.list) ? step.list : []).forEach((line, i) => add([...at, 'list', i], line));
    for (const group of ['options', 'rules', 'items']) {
      list(step[group]).forEach((part, i) => TRANSLATION_FIELDS[group].forEach((key) => add([...at, group, idOf(part, i), key], part[key])));
    }
    list(step.links).forEach((link, i) => add([...at, 'links', i], link.label));
  }
  return out;
}

const nameOf = (path) => path.map((p) => (typeof p === 'number' ? p + 1 : p)).join(' / ');
// A cell that begins like this would be run as a formula by a spreadsheet, so it gets a quote in front.
const guard = (x) => (/^['=+\-@\t]/.test(x) ? `'${x}` : x);
const unguard = (x) => (/^'['=+\-@\t]/.test(x) ? x.slice(1) : x);
const cell = (x) => (/[",;\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);

/** The table as CSV, with the words that are already translated filled in. */
export function toSheet(guide, language) {
  const words = isObject(guide.translations) ? guide.translations[language] : null;
  const read = (path) => path.reduce((at, k) => (at && typeof at === 'object' && Object.hasOwn(at, k) ? at[k] : undefined), words);
  const rows = [['where', 'original', language], ['name', 'The name of this language, as its readers write it', text(words?.name)],
    ...wordsOf(guide).map(({ path, original }) => [nameOf(path), original, text(read(path))])];
  // The mark at the start tells spreadsheets that the file is UTF-8.
  return `\uFEFF${rows.map((r) => r.map((x) => cell(guard(x))).join(',')).join('\r\n')}\r\n`;
}

/** Reads CSV with commas, semicolons or tabs between the cells. Returns rows of text. */
export function readCsv(source) {
  const s = source.replace(/^\uFEFF/, '');
  const first = s.slice(0, s.search(/[\r\n]|$/));
  const between = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [[]];
  let at = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') at += c;
      else if (s[i + 1] === '"') { at += '"'; i++; } else quoted = false;
    } else if (c === '"' && at === '') quoted = true;
    else if (c === between) { rows.at(-1).push(at); at = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      rows.at(-1).push(at);
      at = '';
      rows.push([]);
    } else at += c;
  }
  rows.at(-1).push(at);
  return rows.filter((r) => r.some((x) => x.trim()));
}

/**
 * Puts a filled-in table into a copy of the guide.
 * Returns { guide, language, added, empty, notes } or { error }. Notes name rows to look at again.
 * An empty cell leaves the translation that is already there alone.
 */
export function fromSheet(guide, source) {
  const [head = [], ...rows] = readCsv(source);
  const language = text(head[2]).trim();
  if (text(head[0]).trim().toLowerCase() !== 'where' || !isLanguageCode(language)) {
    return { error: 'The first row must be: where, original, and the language code, for example "hi".' };
  }
  if (language === (text(guide.language) || 'en')) return { error: `"${language}" is the guide's own language.` };
  const out = JSON.parse(JSON.stringify(guide));
  if (!isObject(out.translations)) out.translations = {};
  if (!isObject(out.translations[language])) out.translations[language] = { name: '', steps: {} };
  const words = out.translations[language];
  const places = new Map(wordsOf(guide).map((w) => [nameOf(w.path), w]));
  const notes = [];
  let added = 0;
  let empty = 0;
  const seen = new Set();
  for (const row of rows) {
    const where = text(row[0]).trim();
    const value = unguard(text(row[2])).replace(/\r\n?/g, '\n').trim();
    if (where === 'name') { if (value) words.name = value; continue; }
    const place = places.get(where);
    if (!place) { notes.push(`"${where}" is not in the guide any more, so its row was left out.`); continue; }
    seen.add(where);
    if (!value) { empty++; continue; }
    if (unguard(text(row[1])).replace(/\r\n?/g, '\n').trim() !== place.original.trim()) notes.push(`"${where}" was reworded after the table was made. Check its translation.`);
    put(words, place.path, value);
    added++;
  }
  const absent = [...places.keys()].filter((k) => !seen.has(k)).length;
  if (absent) notes.push(`${absent} text(s) of the guide are not in the table.`);
  return { guide: out, language, added, empty, notes };
}

function put(words, path, value) {
  let at = words;
  path.slice(0, -1).forEach((key, i) => {
    const wantsList = typeof path[i + 1] === 'number';
    if (!Object.hasOwn(at, key) || (wantsList ? !Array.isArray(at[key]) : !isObject(at[key]))) {
      Object.defineProperty(at, key, { value: wantsList ? [] : {}, writable: true, enumerable: true, configurable: true });
    }
    at = at[key];
  });
  const last = path.at(-1);
  if (typeof last === 'number') while (at.length < last) at.push('');
  at[last] = value;
}
