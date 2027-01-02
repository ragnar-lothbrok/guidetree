// Fails when the docs pages and the code disagree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CHECKS, FIELDS, GUIDE_FIELDS, RULE_FIELDS, STEP_FIELDS, SUPPORT_FIELDS, checkGuide } from '../src/check.js';
import { DATE_KEYS, NUMBER_KEYS } from '../src/ranges.js';
import { KINDS, STEP_TYPES } from '../src/guide.js';
import { TRANSLATION_FIELDS } from '../src/translate.js';
import { fromMarkdown } from '../src/markdown.js';
import { Session } from '../src/session.js';
import { MODEL, outputs } from '../scripts/diagrams.js';
import { featureGuide } from './helpers.js';

const read = (file) => readFileSync(file, 'utf8');
const pages = readdirSync('docs').filter((f) => f.endsWith('.html'));
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
/** Everything a page shows in code style. */
const codes = (file) => new Set([...read(file).matchAll(/<code>([^<]*)<\/code>/g)].map((m) => unescape(m[1])));
const missing = (file, names) => { const have = codes(file); return [...new Set(names)].filter((n) => !have.has(n)); };
const pkg = JSON.parse(read('package.json'));

test('the guide format page lists every field the checker accepts', () => {
  const names = [...GUIDE_FIELDS, ...SUPPORT_FIELDS, ...KINDS, ...STEP_TYPES, ...Object.values(STEP_FIELDS).flat(),
    ...RULE_FIELDS, ...Object.values(FIELDS).flat(), ...DATE_KEYS, ...NUMBER_KEYS, 'src', 'alt', 'step', 'is', 'good', 'bad', 'info',
    ...Object.values(TRANSLATION_FIELDS).flat()];
  assert.deepEqual(missing('docs/guide-format.html', names), []);
});

test('the checks page lists every check with its level, and nothing else', () => {
  const html = read('docs/checks.html');
  const rows = Object.fromEntries([...html.matchAll(/<tr><td><code>([a-z-]+)<\/code><\/td><td><span class="tag[^"]*">(\w+)<\/span>/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(rows, CHECKS);
});

test('the embedding page lists every attribute, option, method and event in the code', () => {
  const widget = read('src/widget.js');
  const attributes = [...read('src/embed.js').matchAll(/\bdata\.(\w+)/g)].map((m) => `data-${m[1]}`);
  const options = [...widget.matchAll(/\boptions\.(\w+)/g)].map((m) => m[1]);
  const events = [...widget.matchAll(/emit\('(\w+)'/g)].map((m) => `guidetree:${m[1]}`);
  const returned = widget.slice(widget.lastIndexOf('  return {'));
  const methods = [...returned.matchAll(/^ {4}(?:get )?(\w+)\(/gm)].map((m) => m[1]);
  assert.equal(attributes.length >= 7 && options.length >= 9 && events.length === 4 && methods.length === 6, true, JSON.stringify({ attributes, options, events, methods }));
  assert.deepEqual(missing('docs/embedding.html', [...attributes, ...options, ...events]), []);
  const shown = [...codes('docs/embedding.html')];
  assert.deepEqual(methods.filter((m) => !shown.some((c) => c === m || c.startsWith(`${m}(`))), []);
});

test('the same holds for the README', () => {
  const have = new Set([...read('README.md').matchAll(/`([^`\n]+)`/g)].map((m) => m[1]));
  const names = [...STEP_TYPES, ...KINDS, ...DATE_KEYS, ...NUMBER_KEYS, ...GUIDE_FIELDS.filter((f) => f !== '$schema'), ...SUPPORT_FIELDS,
    ...[...read('src/embed.js').matchAll(/\bdata\.(\w+)/g)].map((m) => `data-${m[1]}`)];
  assert.deepEqual(names.filter((n) => ![...have].some((h) => h === n || h.startsWith(`${n}=`) || h.startsWith(`${n}:`))), []);
});

test('every example guide in the docs passes the checker', () => {
  let found = 0;
  for (const file of pages) {
    for (const [, block] of read(join('docs', file)).matchAll(/<pre[^>]*><code>([^<]*)<\/code><\/pre>/g)) {
      const source = unescape(block);
      if (!source.includes('"guidetree": 1')) continue;
      found++;
      assert.deepEqual(checkGuide(JSON.parse(source)), [], file);
    }
  }
  assert.ok(found >= 1);
});

test('the Markdown page shows the real sample, and every line it teaches can be read', () => {
  const html = read('docs/markdown.html');
  const blocks = [...html.matchAll(/<pre[^>]*><code>([^<]*)<\/code><\/pre>/g)].map((m) => unescape(m[1]));
  const outline = blocks.find((b) => b.startsWith('# '));
  assert.equal(outline, read('samples/printer.md').trim(), 'the example is samples/printer.md');
  const { guide, problems } = fromMarkdown(outline);
  assert.deepEqual(problems, []);
  assert.deepEqual(checkGuide(guide), []);
  // Every setting, limit and indented line that the page shows in code style must be understood.
  const shown = [...codes('docs/markdown.html')];
  const settings = shown.filter((s) => /^[a-z ]+: \S/.test(s) && !s.startsWith('only if') && !/^(id|note|rule|reason|link): /.test(s));
  const top = shown.filter((s) => /^(id|kind|language|language name|time zone|start|stuck|intro|note|whatsapp|email|phone): /.test(s));
  assert.ok(top.length >= 12 && settings.length >= 20, JSON.stringify(settings));
  const made = fromMarkdown(`# T\n${top.join('\n')}\n## a: A\n`);
  assert.deepEqual(made.problems, []);
  for (const key of ['id', 'kind', 'language', 'languageName', 'timeZone', 'start', 'stuck', 'intro', 'note']) assert.equal(typeof made.guide[key], 'string', key);
  assert.deepEqual(Object.keys(made.guide.support).sort(), ['email', 'phone', 'whatsapp']);
  const numbers = ['at least 5', 'at most 5', 'more than 5', 'less than 5', '1 to 5', 'otherwise'];
  const dates = ['within 30 days', 'older than 2 years', 'on or after 2026-01-31', 'on or before 2026-01-31', 'in the future', 'otherwise'];
  for (const limit of [...numbers, ...dates]) assert.ok(shown.includes(limit), `the page shows "${limit}"`);
  const rules = (type, limits) => fromMarkdown(`# T\n## a: A\ntype: ${type}\n${limits.map((l) => `- ${l} -> a`).join('\n')}\n`);
  assert.deepEqual(rules('number', numbers).problems, []);
  assert.deepEqual(rules('date', dates).problems, []);
  assert.equal(rules('date', numbers).problems.length, 5, 'and limits of the wrong kind are refused');
  const step = fromMarkdown('# T\n## a: A\ntype: text\nnext: b\nlabel: Model number\nmax length: 20\noptional: yes\ncomment: c\n## b: B\ntype: number\nunit: sheets\ndecimals: 2\nmin: 0\nmax: 500\n- otherwise -> c\n## c: C\ntype: date\nallow future: yes\n- otherwise -> d\n## d: D\noutcome: good\n- [ ] Item (optional)\n  only if: a is x\n  link: https://shop.example/f\n  note: n\n  id: i\n');
  assert.deepEqual(step.problems, []);
  assert.deepEqual(step.guide.steps.a, { type: 'text', title: 'A', next: 'b', label: 'Model number', maxLength: 20, optional: true, comment: 'c' });
  assert.deepEqual(step.guide.steps.b, { type: 'number', title: 'B', unit: 'sheets', decimals: 2, min: 0, max: 500, rules: [{ id: 'rule-1', otherwise: true, next: 'c' }] });
  assert.equal(step.guide.steps.c.allowFuture, true);
  assert.deepEqual(step.guide.steps.d.items, [{ id: 'i', label: 'Item', optional: true, showIf: { step: 'a', is: ['x'] }, link: 'https://shop.example/f', note: 'n' }]);
});

test('docs pages load nothing from outside, link only to files that exist, and name this version', () => {
  assert.deepEqual(pages.sort(), ['checks.html', 'embedding.html', 'guide-format.html', 'index.html', 'markdown.html']);
  for (const file of pages) {
    const html = read(join('docs', file));
    for (const [, tag, address] of html.replace(/<link rel="canonical"[^>]*>/, '').matchAll(/<(script|link|img|iframe)\b[^>]*?(?:src|href)="([^"]+)"/g)) {
      assert.ok(!/^([a-z]+:)?\/\//i.test(address), `${file}: ${tag} loads ${address}`);
    }
    assert.ok(!/<style|style="[^"]*url\(|@import|<script(?![^>]*\bsrc=)/.test(html.replace(/<pre[\s\S]*?<\/pre>|<code>[^<]*<\/code>/g, '')), `${file}: inline script or outside style`);
    for (const [, address] of html.matchAll(/(?:href|src)="([^"#]+)(?:#[^"]*)?"/g)) {
      if (/^[a-z]+:/i.test(address)) {
        assert.match(address, /^https:\/\/(github\.com\/ragnar-lothbrok|ragnar-lothbrok\.github\.io)\/guidetree(\/|$)/, `${file}: ${address}`);
        continue;
      }
      const target = join(dirname(join('docs', file)), address);
      assert.ok(existsSync(address.endsWith('/') ? join(target, 'index.html') : target), `${file}: ${address} does not exist`);
    }
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(`id="${id}"`), `${file}: #${id}`);
    assert.doesNotMatch(html, /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, `${file}: holds an email address`);
    const tags = [...html.matchAll(/guidetree#v([\d.]+\d)/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(tags)].filter((v) => v !== pkg.version), [], file);
    assert.ok(html.includes(`version ${pkg.version}.`), `${file}: footer version`);
  }
});

test('the diagrams on disk are the ones the script draws, and the README shows each of them', () => {
  const made = outputs();
  assert.deepEqual(readdirSync('docs/diagrams').sort(), Object.keys(made).sort());
  for (const [name, content] of Object.entries(made)) {
    assert.equal(read(join('docs/diagrams', name)), content, `${name}: run "npm run diagrams"`);
    assert.ok(read('README.md').includes(`docs/diagrams/${name}`), `the README shows ${name}`);
  }
  assert.equal(made['guidetree.drawio'].match(/<diagram /g).length, 4);
});

test('the data model diagram shows the fields in the code', () => {
  const shown = (name) => MODEL[name].map((l) => l.split(':')[0]).sort();
  const fields = (names) => [...new Set(names)].filter((n) => !['comment', '$schema'].includes(n)).sort();
  assert.deepEqual(shown('Guide'), fields(GUIDE_FIELDS));
  assert.deepEqual(shown('Support'), fields(SUPPORT_FIELDS));
  assert.deepEqual(shown('Translation'), fields(TRANSLATION_FIELDS.guide));
  assert.deepEqual(shown('Step'), fields(Object.values(STEP_FIELDS).flat()));
  assert.deepEqual(shown('Rule'), fields([...RULE_FIELDS, ...DATE_KEYS, ...NUMBER_KEYS]));
  for (const [name, key] of [['Option', 'options'], ['Item', 'items'], ['Link', 'links']]) assert.deepEqual(shown(name), fields(FIELDS[key]));
  const s = new Session(featureGuide());
  s.answer('me');
  const saved = s.save();
  assert.deepEqual(shown('Saved progress'), Object.keys(saved).sort());
  assert.deepEqual(shown('History entry'), Object.keys(saved.history[0]).sort());
});

test('links inside the README lead to a file or heading that exists', () => {
  const readme = read('README.md').replace(/```[\s\S]*?```/g, '');
  const ids = new Set([...readme.matchAll(/^#+ (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^\p{L}\p{N} -]/gu, '').replace(/ /g, '-')));
  for (const [, address] of readme.matchAll(/(?:\]\(|src=")([^)"\s]+)/g)) {
    if (/^https?:/.test(address)) continue;
    if (address.startsWith('#')) assert.ok(ids.has(address.slice(1)), address);
    else assert.ok(existsSync(address), address);
  }
  for (const [, tag] of readme.matchAll(/guidetree#v([\d.]+\d)/g)) assert.equal(tag, pkg.version);
});
