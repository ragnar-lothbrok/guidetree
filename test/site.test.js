// The public pages: what search engines and link previews read, the theme switch and the trail maps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { featureGuide, sample } from './helpers.js';

const SITE = 'https://ragnar-lothbrok.github.io/guidetree/';
const pages = ['index.html', 'editor/index.html', ...readdirSync('docs').filter((f) => f.endsWith('.html')).map((f) => `docs/${f}`)];
const read = (f) => readFileSync(f, 'utf8');
const dom = (f) => new JSDOM(read(f)).window.document;
const address = (f) => SITE + f.replace(/index\.html$/, '');

test('every public page has its own title, description, address and link preview', () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const file of pages) {
    const d = dom(file);
    const meta = (name) => d.querySelector(`meta[name="${name}"],meta[property="${name}"]`)?.content;
    assert.ok(d.title.length >= 20 && d.title.length <= 60, `${file}: title is ${d.title.length} characters`);
    const words = meta('description');
    assert.ok(words.length >= 120 && words.length <= 155, `${file}: description is ${words.length} characters`);
    titles.add(d.title);
    descriptions.add(words);
    assert.equal(d.querySelector('link[rel=canonical]').getAttribute('href'), address(file));
    assert.equal(meta('og:url'), address(file));
    for (const kind of ['og', 'twitter']) {
      assert.equal(meta(`${kind}:title`), d.title, file);
      assert.equal(meta(`${kind}:description`), words, file);
      assert.ok(existsSync(meta(`${kind}:image`).replace(SITE, '')), file);
    }
    assert.equal(d.documentElement.lang, 'en');
    assert.equal(d.querySelectorAll('h1').length, 1, `${file}: one h1`);
    let level = 1;
    for (const h of d.querySelectorAll('h1,h2,h3,h4')) {
      if (h.closest('dialog')) continue;
      const now = Number(h.tagName[1]);
      assert.ok(now <= level + 1, `${file}: "${h.textContent}" skips a heading level`);
      level = now;
    }
    for (const img of d.querySelectorAll('img')) assert.ok(img.alt, `${file}: image without words`);
  }
  assert.equal(titles.size, pages.length);
  assert.equal(descriptions.size, pages.length);
  const png = readFileSync('docs/social.png');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});

test('the sitemap lists every public page, and the player page stays out of search', () => {
  const listed = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(listed.sort(), pages.map(address).sort());
  assert.match(read('robots.txt'), new RegExp(`Sitemap: ${SITE}sitemap.xml`));
  assert.match(read('play.html'), /name="robots" content="noindex"/);
});

test('the structured data is valid and claims nothing it should not', () => {
  const data = JSON.parse(dom('index.html').querySelector('script[type="application/ld+json"]').textContent);
  assert.equal(data['@type'], 'SoftwareApplication');
  assert.equal(data.url, SITE);
  assert.equal(data.offers.price, '0');
  for (const key of ['aggregateRating', 'review', 'interactionStatistic']) assert.equal(data[key], undefined);
});

test('no page loads anything from another server, and the font stays small', () => {
  for (const file of [...pages, 'play.html', 'site.css', 'docs/docs.css', 'editor/editor.css', ...readdirSync('site').filter((f) => /\.(css|js)$/.test(f)).map((f) => `site/${f}`)]) {
    const source = read(file).replace(/<link rel="canonical"[^>]*>/, '');
    assert.doesNotMatch(source, /(?:\bsrc=|url\(|<link[^>]*href=|from |import\()["']?(?:https?:)?\/\//, file);
  }
  assert.ok(statSync('site/national-park.woff2').size < 100_000);
  assert.match(read('site/national-park-LICENSE.txt'), /SIL Open Font License/i);
});

function themed(stored, systemDark = false) {
  const w = new JSDOM('<header class="bar"><nav></nav></header>', { url: 'https://shop.example/', runScripts: 'outside-only' }).window;
  if (stored) w.localStorage.setItem('guidetree-theme', stored);
  const system = new w.EventTarget();
  system.matches = systemDark;
  w.matchMedia = () => system;
  w.eval(read('site/theme.js'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const select = w.document.querySelector('.theme select');
  const guide = () => {
    const host = w.document.body.appendChild(w.document.createElement('div'));
    host.attachShadow({ mode: 'open' }).innerHTML = '<section class="gt"></section>';
    host.dispatchEvent(new w.CustomEvent('guidetree:ready', { bubbles: true }));
    return () => host.shadowRoot.firstChild.classList.contains('dark');
  };
  const pick = (value) => { select.value = value; select.dispatchEvent(new w.Event('change')); };
  return { w, system, select, guide, pick, root: w.document.documentElement };
}

test('the theme switch follows the system until someone chooses, and keeps the choice', () => {
  const p = themed();
  const dark = p.guide();
  assert.equal(p.select.value, 'auto');
  assert.equal(p.root.dataset.theme, undefined);
  assert.equal(p.w.localStorage.length, 0, 'nothing is stored before a choice');
  p.system.matches = true;
  p.system.dispatchEvent(new p.w.Event('change'));
  assert.equal(dark(), true, 'the guide follows the system');
  p.pick('light');
  assert.deepEqual([p.root.dataset.theme, dark(), p.w.localStorage.getItem('guidetree-theme')], ['light', false, 'light']);
  p.pick('auto');
  assert.deepEqual([p.root.dataset.theme, dark(), p.w.localStorage.length], [undefined, true, 0]);
  const again = themed('dark');
  assert.deepEqual([again.root.dataset.theme, again.select.value, again.guide()()], ['dark', 'dark', true]);
  assert.equal(themed('nonsense').select.value, 'auto');
});

test('the small map shows the steps walked, the ways ahead and the end', async () => {
  const w = new JSDOM('<main></main>', { url: 'https://shop.example/', runScripts: 'outside-only', pretendToBeVisual: true }).window;
  w.eval(read('dist/guidetree.min.js'));
  const host = w.document.querySelector('main');
  w.guidetree.mount(host, { guide: sample('wifi') });
  const count = (sel) => host.shadowRoot.querySelectorAll(`.map ${sel}`).length;
  const state = () => ({ walked: count('.mark'), ahead: count('.ahead'), end: count('.flag.at.good') });
  assert.equal(host.shadowRoot.querySelector('.map').getAttribute('aria-hidden'), 'true');
  assert.deepEqual(state(), { walked: 0, ahead: 3, end: 0 }, 'three answers, three ways on');
  const press = (words) => [...host.shadowRoot.querySelectorAll('button')].find((b) => words.test(b.textContent)).click();
  press(/Red or blinking/);
  assert.deepEqual(state(), { walked: 1, ahead: 2, end: 0 });
  press(/green now/);
  press(/Yes, everywhere/);
  assert.deepEqual(state(), { walked: 3, ahead: 0, end: 1 }, 'a flag at a good result');
  press(/^Back$/);
  assert.deepEqual(state(), { walked: 2, ahead: 3, end: 0 });
});

test('the map of a whole guide shows every step once and marks the way walked', async () => {
  const w = new JSDOM('<div></div>').window;
  globalThis.document = w.document;
  const { drawMap, layout } = await import('../site/trail-map.js');
  const { Session } = await import('../src/session.js');
  for (const guide of [sample('wifi'), sample('warranty'), sample('club'), sample('printer'), featureGuide()]) {
    const { places } = layout(guide);
    assert.deepEqual([...places.keys()].sort(), Object.keys(guide.steps).sort(), guide.id);
    assert.equal(new Set([...places.values()].map(String)).size, places.size, 'no two steps share a place');
  }
  const box = w.document.querySelector('div');
  const s = new Session(featureGuide());
  s.answer('me');
  s.stuck();
  drawMap(box, s);
  assert.equal(box.querySelectorAll('.walked').length, 2, 'the way to the support step is drawn too');
  assert.equal(box.querySelectorAll('.stop').length, Object.keys(featureGuide().steps).length);
  assert.equal(box.querySelectorAll('.stop.here').length, 1);
  assert.match(box.querySelector('svg').getAttribute('aria-label'), /You are at ".+", after 2 answers/);
  delete globalThis.document;
});
