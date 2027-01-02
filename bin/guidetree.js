#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseGuide } from '../src/json.js';
import { checkGuide, checkImages } from '../src/check.js';
import { buildPage } from '../src/page.js';
import { fromMarkdown } from '../src/markdown.js';

const HELP = `guidetree: check guides and make standalone pages

  guidetree check <guide.json...> [--strict] [--json]
      Finds dead ends, steps nothing leads to, loops, missing images and
      gaps in date or number rules. --strict also fails on warnings.
      Exit code: 0 no problems, 1 problems found, 2 a file could not be read.

  guidetree page <guide.json> [output.html]
      Makes one HTML file with the guide and the widget inside.

  guidetree convert <guide.md> [output.json]
      Turns a guide written as a Markdown outline into the JSON file,
      then checks it. Translations already in the JSON file are kept.
      "check" and "page" also read .md files directly.
      Exit code: 0 written, 1 the outline or the guide has errors, 2 not read.
`;

const [command, ...rest] = process.argv.slice(2);
const flags = rest.filter((a) => a.startsWith('--'));
const files = rest.filter((a) => !a.startsWith('--'));
const badFlag = flags.find((f) => !['--strict', '--json'].includes(f));

if (command === 'check' && files.length && !badFlag) await check();
else if (command === 'page' && (files.length === 1 || files.length === 2) && !flags.length) page();
else if (command === 'convert' && (files.length === 1 || files.length === 2) && !flags.length) convert();
else {
  const asked = ['help', '--help', '-h'].includes(command);
  (asked ? process.stdout : process.stderr).write(HELP);
  process.exitCode = asked ? 0 : 2;
}

function read(file) {
  try {
    const source = readFileSync(file, 'utf8');
    if (!/\.(md|markdown)$/i.test(file)) return parseGuide(source);
    const { guide, problems } = fromMarkdown(source);
    return { guide, repeated: [], outline: problems.map((p) => ({ code: 'bad-format', level: 'error', step: '', field: '', message: `Line ${p.line}: ${p.message}` })) };
  } catch (error) {
    return { error: error.code === 'ENOENT' ? 'File not found.' : `Could not read this file: ${error.message}` };
  }
}

async function check() {
  const results = [];
  for (const file of files) {
    const { guide, repeated, error, outline = [] } = read(file);
    if (error) { results.push({ file, error, problems: [] }); continue; }
    const problems = [...outline, ...checkGuide(guide, { repeated })];
    const remote = [];
    problems.push(...await checkImages(guide, (src) => {
      if (/^([a-z][a-z0-9+.-]*:)?\/\//i.test(src) || src.startsWith('/')) { remote.push(src); return null; }
      let path = src.split(/[?#]/)[0];
      try { path = decodeURIComponent(path); } catch { /* keep it as written */ }
      return existsSync(resolve(dirname(file), path));
    }));
    results.push({ file, problems, notChecked: remote });
  }
  if (flags.includes('--json')) console.log(JSON.stringify(results, null, 2));
  else {
    for (const r of results) {
      const errors = r.problems.filter((p) => p.level === 'error').length;
      const warnings = r.problems.length - errors;
      console.log(`${r.file}: ${r.error || (r.problems.length ? `${errors} error(s), ${warnings} warning(s)` : 'no problems found')}`);
      for (const p of r.problems) console.log(`  ${p.level.padEnd(7)} ${p.code.padEnd(14)} ${p.step ? `[${p.step}] ` : ''}${p.message}`);
      if (r.notChecked?.length) console.log(`  note    ${r.notChecked.length} image(s) on the web or a site root were not checked: ${r.notChecked.join(', ')}`);
    }
  }
  const strict = flags.includes('--strict');
  if (results.some((r) => r.error)) process.exitCode = 2;
  else if (results.some((r) => r.problems.some((p) => strict || p.level === 'error'))) process.exitCode = 1;
}

function page() {
  const { guide, error, outline = [] } = read(files[0]);
  if (error) { console.error(`${files[0]}: ${error}`); process.exitCode = 2; return; }
  const errors = [...outline, ...checkGuide(guide)].filter((p) => p.level === 'error');
  if (errors.length) {
    console.error(`${files[0]} has ${errors.length} error(s). Run "guidetree check" and fix them first.`);
    process.exitCode = 1;
    return;
  }
  const widget = readFileSync(fileURLToPath(new URL('../dist/guidetree.min.js', import.meta.url)), 'utf8');
  const html = buildPage(guide, widget);
  if (files[1]) { writeFileSync(files[1], html); console.log(`Wrote ${files[1]}`); } else process.stdout.write(html);
}

/** An outline has no translations. If the JSON file already has some, converting again must not lose them. */
function keepTranslations(guide, file) {
  if (!file || !existsSync(file)) return [];
  let old;
  try { old = parseGuide(readFileSync(file, 'utf8')).guide; } catch { return []; }
  if (old?.id !== guide.id || typeof old.translations !== 'object' || !old.translations) return [];
  guide.translations = old.translations;
  if (guide.languageName === undefined && old.languageName !== undefined) guide.languageName = old.languageName;
  return Object.keys(old.translations);
}

function convert() {
  if (!/\.(md|markdown)$/i.test(files[0])) { console.error(`${files[0]}: convert reads a .md file.`); process.exitCode = 2; return; }
  const { guide, error, outline = [] } = read(files[0]);
  if (error) { console.error(`${files[0]}: ${error}`); process.exitCode = 2; return; }
  const kept = outline.length ? [] : keepTranslations(guide, files[1]);
  const problems = [...outline, ...checkGuide(guide)];
  for (const p of problems) console.error(`  ${p.level.padEnd(7)} ${p.code.padEnd(14)} ${p.step ? `[${p.step}] ` : ''}${p.message}`);
  if (outline.length) {
    console.error(`${files[0]}: ${outline.length} line(s) could not be read, so nothing was written.`);
    process.exitCode = 1;
    return;
  }
  const json = `${JSON.stringify(guide, null, 2)}\n`;
  if (files[1]) { writeFileSync(files[1], json); console.error(`Wrote ${files[1]}${kept.length ? `, and kept its translations: ${kept.join(', ')}` : ''}`); } else process.stdout.write(json);
  if (problems.some((p) => p.level === 'error')) process.exitCode = 1;
}
