// Tools for guide writers: the outline both ways, tables for translators, and image checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkGuide } from '../src/check.js';
import { fromMarkdown } from '../src/markdown.js';
import { toMarkdown } from '../src/outline.js';
import { fromSheet, readCsv, toSheet, wordsOf } from '../src/sheet.js';
import { localise } from '../src/translate.js';
import { dateGuide, featureGuide, numberGuide, sample, small } from './helpers.js';

const cli = (...args) => new Promise((done) => {
  execFile(process.execPath, ['bin/guidetree.js', ...args], { encoding: 'utf8' }, (error, out, err) => done({ code: error ? error.code : 0, out, err }));
});
const folder = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'guidetree-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('every sample goes to an outline and back without losing anything', () => {
  for (const name of ['wifi', 'wifi.hi', 'warranty', 'club', 'printer']) {
    const guide = sample(name);
    delete guide.translations;
    const { source, lost } = toMarkdown(guide);
    assert.deepEqual(lost, [], name);
    const back = fromMarkdown(source);
    assert.deepEqual(back.problems, [], name);
    // One condition answer may be written as text or as a list of one. Both mean the same.
    const plain = (steps) => JSON.parse(JSON.stringify(steps).replace(/"is":("[^"]*")/g, '"is":[$1]'));
    assert.deepEqual(back.guide.steps, plain(guide.steps), name);
  }
});

test('every kind of limit and setting survives the outline', () => {
  const keep = (guide) => assert.deepEqual(toMarkdown(guide).lost, [], JSON.stringify(guide.steps.a));
  keep(dateGuide([{ id: 'x', withinMonths: 3, onOrAfter: '2026-01-01', next: 'b', reason: 'Until {lastDay}' }, { id: 'f', future: true, next: 'z' }, { id: 'o', otherwise: true, next: 'z' }], { allowFuture: true, min: '2020-01-01' }));
  keep(numberGuide([{ min: 1.5, max: 5, next: 'b' }, { above: 5, below: 9, next: 'z' }, { otherwise: true, next: 'z' }], { unit: 'kg', decimals: 1, min: 0, max: 50 }));
  keep(small((g) => { g.steps.a = { type: 'multiple', title: 'Any?', min: 1, options: [{ label: 'Smoke', next: 'z', reason: 'Not safe' }, { label: 'Smoke', id: 'smoke-b' }], next: 'b' }; }));
  keep(small((g) => { g.steps.a = { type: 'text', title: 'Order?', format: 'digits', minLength: 3, maxLength: 9, optional: true, next: 'b' }; }));
});

test('what an outline cannot hold is named, not dropped in silence', () => {
  assert.deepEqual(toMarkdown(featureGuide()).lost, ['translations']);
  const lost = (change) => toMarkdown(small(change)).lost;
  assert.deepEqual(lost((g) => { g.steps.b.text = 'next: week we open.'; }), ['steps.b.text']);
  assert.deepEqual(lost((g) => { g.steps.b.extra = 'mine'; }), ['steps.b.extra']);
  assert.ok(lost((g) => { g.steps.a.options[0].label = 'Left -> right -> centre'; }).length === 0);
});

test('a table for a translator holds every text, and comes back as the same translation', () => {
  const guide = featureGuide((g) => {
    g.steps.list.links = [{ label: 'Shop, "main"', url: '/shop' }];
    g.steps.list.text = 'First.\n\nSecond.';
    g.intro = '=1+1';
  });
  assert.ok(toSheet(guide, 'eo').startsWith('\uFEFFwhere,original,eo\r\n'));
  const rows = readCsv(toSheet(guide, 'eo'));
  assert.equal(rows.length, wordsOf(guide).length + 2);
  assert.deepEqual(rows.find((r) => r[0] === 'steps / who / options / me / label'), ['steps / who / options / me / label', 'Me', 'ME']);
  assert.deepEqual(rows.find((r) => r[0] === 'intro')[1], "'=1+1", 'a spreadsheet must not run guide text as a formula');
  const kept = fromSheet(guide, toSheet(guide, 'eo'));
  assert.deepEqual(kept.guide, guide, 'an unchanged table changes nothing');
  assert.deepEqual(kept.notes, []);

  const filled = rows.map((r, i) => (i ? [r[0], r[1], r[2] || `T:${r[1].replace(/^'/, '')}`] : r));
  const csv = (between) => filled.map((r) => r.map((x) => `"${x.replace(/"/g, '""')}"`).join(between)).join('\n');
  for (const between of [',', ';', '\t']) {
    const { guide: done, empty, added } = fromSheet(guide, csv(between));
    assert.deepEqual([empty, added], [0, wordsOf(guide).length]);
    assert.deepEqual(checkGuide(done), []);
    const eo = localise(done, 'eo');
    assert.deepEqual([eo.intro, eo.steps.list.links[0].label, eo.steps.list.text], ['T:=1+1', 'T:Shop, "main"', 'T:First.\n\nSecond.']);
  }
  assert.equal(guide.translations.eo.steps.list.text, undefined, 'the guide that was given is not touched');
});

test('a table that no longer fits the guide says which rows to look at', () => {
  const guide = featureGuide();
  const sheet = toSheet(guide, 'eo');
  guide.steps.who.title = 'Who will use it?';
  delete guide.steps.help;
  guide.stuck = undefined;
  guide.steps.list.text = 'New text';
  const { notes } = fromSheet(guide, sheet);
  assert.equal(notes.length, 3, notes.join());
  assert.match(notes.join(), /"steps \/ who \/ title" was reworded.*"steps \/ help \/ title" is not in the guide.*1 text\(s\)/);
  assert.match(fromSheet(guide, 'a,b,c').error, /first row/);
  assert.match(fromSheet(guide, 'where,original,en').error, /own language/);
  const safe = fromSheet(guide, 'where,original,eo\n__proto__ / x,a,b');
  assert.equal({}.x, undefined);
  assert.match(safe.notes[0], /__proto__/);
});

test('the command line writes outlines and tables, and puts a table back', async (t) => {
  const dir = folder(t);
  const [guide, md, csv] = ['g.json', 'g.md', 'g.csv'].map((f) => join(dir, f));
  writeFileSync(guide, JSON.stringify(featureGuide()));
  const made = await cli('outline', guide, md);
  assert.equal(made.code, 0);
  assert.match(made.err, /Keep the JSON file too: translations/);
  assert.match(readFileSync(md, 'utf8'), /^# Join\n/);
  assert.equal((await cli('words', guide, 'eo', csv)).code, 0);
  writeFileSync(csv, readFileSync(csv, 'utf8').replace(',WHO?', ',WHO IS IT?'));
  const added = await cli('add-words', guide, csv);
  assert.equal(added.code, 0);
  assert.match(added.err, /eo: \d+ text\(s\) added, \d+ still empty/);
  assert.equal(JSON.parse(readFileSync(guide, 'utf8')).translations.eo.steps.who.title, 'WHO IS IT?');
  for (const args of [['words', guide, 'not a code'], ['words', join(dir, 'none.json'), 'hi'], ['add-words', guide, join(dir, 'none.csv')], ['add-words', md, csv], ['outline', csv]]) {
    assert.equal((await cli(...args)).code, 2, args.join(' '));
  }
});

test('images on the site root and on the web are checked when asked', async (t) => {
  const dir = folder(t);
  mkdirSync(join(dir, 'site/img'), { recursive: true });
  writeFileSync(join(dir, 'site/img/here.png'), 'x');
  const server = createServer((request, response) => {
    if (request.url === '/refuses-head.png' && request.method === 'HEAD') response.writeHead(405);
    else if (request.url === '/gone.png') response.writeHead(404);
    else if (request.url === '/busy.png') response.writeHead(503);
    else response.writeHead(200, { 'content-type': request.url === '/page.png' ? 'text/html' : 'image/png' });
    response.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const web = `http://127.0.0.1:${server.address().port}`;
  const check = async (src, ...flags) => {
    const file = join(dir, `${Math.random()}.json`);
    writeFileSync(file, JSON.stringify(small((g) => { g.steps.b.image = { src, alt: 'A' }; })));
    const { out } = await cli('check', file, '--json', ...flags);
    const [{ problems, notChecked }] = JSON.parse(out);
    return problems.length ? problems[0].code : notChecked.length ? 'not checked' : 'found';
  };
  const root = `--root=${join(dir, 'site')}`;
  const wanted = {
    '/img/here.png': ['not checked', 'found'], '/img/none.png': ['not checked', 'missing-image'],
    [`${web}/a.png`]: ['not checked', 'found'], [`${web}/refuses-head.png`]: ['not checked', 'found'],
    [`${web}/gone.png`]: ['not checked', 'missing-image'], [`${web}/page.png`]: ['not checked', 'missing-image'],
    [`${web}/busy.png`]: ['not checked', 'not checked'], 'http://127.0.0.1:9/x.png': ['not checked', 'not checked'],
  };
  await Promise.all(Object.entries(wanted).map(async ([src, both]) => {
    assert.deepEqual(await Promise.all([check(src), check(src, root, '--online')]), both, src);
  }));
  assert.equal(existsSync(join(dir, 'site/img/here.png')), true);
});
