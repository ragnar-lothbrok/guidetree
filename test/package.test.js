// Installs the package the way a user would, and checks that the README tells the truth about it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkGuide } from '../src/check.js';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const readme = readFileSync('README.md', 'utf8');

test('the packed package installs, and every documented way to use it works', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'guidetree-pack-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (command, args, cwd = dir) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const [{ filename }] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', dir], process.cwd()));
  writeFileSync(join(dir, 'package.json'), '{"private":true,"type":"module"}');
  run('npm', ['install', '--offline', '--no-audit', '--no-fund', `./${filename}`]);
  writeFileSync(join(dir, 'try.js'), `
    import { mount, addLanguage } from 'guidetree/mount';
    import { checkGuide as a, Session } from 'guidetree';
    import { checkGuide as b } from 'guidetree/check';
    console.log([mount, addLanguage, a, Session, b].map((x) => typeof x).join(), import.meta.resolve('guidetree/widget').split('/').pop());
  `);
  assert.equal(run('node', ['try.js']).trim(), 'function,function,function,function,function guidetree.min.js');
  const bin = join(dir, 'node_modules/.bin/guidetree');
  assert.match(run(bin, ['check', 'node_modules/guidetree/samples/wifi.json']), /no problems found/);
  run(bin, ['page', 'node_modules/guidetree/samples/wifi.json', 'wifi.html']);
  assert.match(readFileSync(join(dir, 'wifi.html'), 'utf8'), /Wi-Fi not working/);
});

test('the guide in the README passes the checker', () => {
  const guide = JSON.parse(/```json\n([\s\S]*?)```/.exec(readme)[1]);
  assert.deepEqual(checkGuide(guide), []);
});

test('every install line in the README points at this version', () => {
  const tags = [...readme.matchAll(/ragnar-lothbrok\/guidetree#v([\d.]+\d)/g)].map((m) => m[1]);
  assert.ok(tags.length >= 4);
  assert.deepEqual([...new Set(tags)], [pkg.version]);
  assert.ok(readFileSync('dist/guidetree.min.js', 'utf8').startsWith(`/*! guidetree ${pkg.version} `));
});
