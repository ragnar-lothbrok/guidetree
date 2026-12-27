// Fails when the docs pages and the code disagree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CHECKS, FIELDS, GUIDE_FIELDS, RULE_FIELDS, STEP_FIELDS, SUPPORT_FIELDS, checkGuide } from '../src/check.js';
import { DATE_KEYS, NUMBER_KEYS } from '../src/ranges.js';
import { KINDS, STEP_TYPES } from '../src/guide.js';

const read = (file) => readFileSync(file, 'utf8');
const pages = readdirSync('docs').filter((f) => f.endsWith('.html'));
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
/** Everything a page shows in code style. */
const codes = (file) => new Set([...read(file).matchAll(/<code>([^<]*)<\/code>/g)].map((m) => unescape(m[1])));
const missing = (file, names) => { const have = codes(file); return [...new Set(names)].filter((n) => !have.has(n)); };
const pkg = JSON.parse(read('package.json'));

test('the guide format page lists every field the checker accepts', () => {
  const names = [...GUIDE_FIELDS, ...SUPPORT_FIELDS, ...KINDS, ...STEP_TYPES, ...Object.values(STEP_FIELDS).flat(),
    ...RULE_FIELDS, ...Object.values(FIELDS).flat(), ...DATE_KEYS, ...NUMBER_KEYS, 'src', 'alt', 'step', 'is', 'good', 'bad', 'info'];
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
  assert.equal(attributes.length >= 7 && options.length >= 9 && events.length === 3 && methods.length === 6, true, JSON.stringify({ attributes, options, events, methods }));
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

test('docs pages load nothing from outside, link only to files that exist, and name this version', () => {
  assert.deepEqual(pages.sort(), ['checks.html', 'embedding.html', 'guide-format.html', 'index.html']);
  for (const file of pages) {
    const html = read(join('docs', file));
    for (const [, tag, address] of html.matchAll(/<(script|link|img|iframe)\b[^>]*?(?:src|href)="([^"]+)"/g)) {
      assert.ok(!/^([a-z]+:)?\/\//i.test(address), `${file}: ${tag} loads ${address}`);
    }
    assert.ok(!/<style|style="[^"]*url\(|@import|<script(?![^>]*\bsrc=)/.test(html.replace(/<pre[\s\S]*?<\/pre>|<code>[^<]*<\/code>/g, '')), `${file}: inline script or outside style`);
    for (const [, address] of html.matchAll(/(?:href|src)="([^"#]+)(?:#[^"]*)?"/g)) {
      if (/^[a-z]+:/i.test(address)) {
        assert.match(address, /^https:\/\/github\.com\/ragnar-lothbrok\/guidetree(\/|$)/, `${file}: ${address}`);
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
