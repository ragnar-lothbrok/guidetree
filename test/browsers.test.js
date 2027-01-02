// Runs in real browsers: colour contrast, layout, storage and page loads cannot be checked in a simulated page.
// Chrome is the installed one. Firefox and WebKit (the engine of Safari) come from "npx playwright-core install firefox webkit".
import test from 'node:test';
import assert from 'node:assert/strict';
import axe from 'axe-core';
import { readFileSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright-core';
import { STEP_TYPES } from '../src/guide.js';
import { featureGuide, sample } from './helpers.js';

const launch = { Chrome: () => chromium.launch({ channel: 'chrome', timeout: 120_000 }), Firefox: () => firefox.launch({ timeout: 120_000 }), WebKit: () => webkit.launch({ timeout: 120_000 }) };

// A browser can hang on a busy computer. Then the test must fail, not wait for ever.
const LIMIT = { timeout: 420_000 };

async function open(name, t) {
  try {
    const browser = await launch[name]();
    t.after(() => browser.close());
    return browser;
  } catch (error) {
    // Only a missing browser is skipped. One that is installed but does not start is a failure.
    if (process.env.CI || !/is not found|doesn't exist/i.test(error.message)) throw error;
    t.skip(`${name} is not installed`);
    return null;
  }
}

for (const name of Object.keys(launch)) {
  test(`${name}: a customer types, ticks, leaves, comes back and asks for help`, LIMIT, async (t) => {
    const browser = await open(name, t);
    if (!browser) return;
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'en-GB' });
    context.setDefaultTimeout(90_000); // a busy computer is slow, not wrong
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const files = {
      '/': ['text/html', '<!doctype html><html lang="en"><title>Shop</title><h1>Help</h1><script src="/guidetree.min.js" data-guide="/printer.json"></script></html>'],
      '/guidetree.min.js': ['text/javascript', readFileSync('dist/guidetree.min.js', 'utf8')],
      '/printer.json': ['application/json', readFileSync('samples/printer.json', 'utf8')],
    };
    const asked = [];
    // The same strict policy that a careful site would use: no inline styles or scripts.
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      asked.push(url.href);
      const file = url.host === 'shop.example' && files[url.pathname];
      return file ? route.fulfill({ contentType: file[0], body: file[1], headers: { 'content-security-policy': "default-src 'self'" } }) : route.fulfill({ status: 404, body: '' });
    });
    await page.goto('https://shop.example/');
    await page.getByLabel('Model number').fill('LP-2200');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'What do you see?' }).waitFor();
    assert.equal(await page.evaluate(() => document.querySelector('div').shadowRoot.activeElement?.tagName), 'H2', 'focus moves to the new heading');
    await page.getByLabel('The page comes out blank').check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Yes' }).click();
    await page.getByLabel('sheets').fill('100');
    await page.getByRole('button', { name: 'Continue' }).click();
    assert.equal(await page.getByRole('checkbox').count(), 4);
    assert.ok(await page.getByLabel('A photo of the blank page').isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByRole('button', { name: 'Still stuck?' }).click();
    assert.match(await page.getByLabel('Message for support').inputValue(), /LP-2200\n2\. What do you see\? The page comes out blank/);
    assert.match(await page.getByRole('link', { name: /WhatsApp/ }).getAttribute('href'), /^https:\/\/wa\.me\/910000000000\?text=.*LP-2200/);
    assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('LP-2200'), 'typed text is not stored');
    await page.reload();
    await page.getByText('What you typed here was not saved').waitFor();
    assert.equal(await page.getByLabel('Model number').inputValue(), '');
    assert.deepEqual(errors, []);
    const allowed = ['/', '/guidetree.min.js', '/printer.json', '/favicon.ico'].map((p) => `https://shop.example${p}`);
    assert.deepEqual(asked.filter((u) => !allowed.includes(u)), [], 'nothing else is requested');
  });
}

test('axe, with colour contrast, on every type of step in light and dark with three accents', LIMIT, async (t) => {
  const browser = await open('Chrome', t);
  if (!browser) return;
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setContent('<!doctype html><html lang="en"><title>Test</title><main></main></html>');
  await page.addScriptTag({ path: 'dist/guidetree.min.js' });
  await page.addScriptTag({ content: axe.source });

  const guides = [['wifi', ['light', 'cable', 'fixed', 'help', 'new-cable']], ['warranty', ['bill', 'bought', 'paid-repair']], ['club', ['age', 'papers']], ['printer', ['model', 'signs', 'list']]]
    .map(([name, steps]) => ({ guide: sample(name), steps }));
  // The language buttons, and the same steps laid out from right to left.
  guides.push({ guide: featureGuide(), steps: ['who', 'order', 'extras'] });
  guides.push({ guide: featureGuide((g) => { g.id = 'rtl'; g.language = 'ar'; }), steps: ['who', 'order', 'extras', 'list', 'help'], rtl: true });
  const seen = new Set(guides.flatMap((g) => g.steps.map((s) => g.guide.steps[s].type)));
  assert.deepEqual(STEP_TYPES.filter((x) => !seen.has(x)), [], 'every step type is covered');

  const { problems, measured, runs, mirrored } = await page.evaluate(async (all) => {
    const out = { problems: [], measured: 0, runs: 0, mirrored: [] };
    window.guidetree.addLanguage({ language: 'ar', name: 'Test', strings: { back: 'BACK' } });
    const look = async (name) => {
      const r = await window.axe.run(document, { rules: { 'page-has-heading-one': { enabled: false } } });
      out.runs++;
      if (r.passes.some((p) => p.id === 'color-contrast')) out.measured++;
      r.violations.forEach((v) => out.problems.push(`${name}: ${v.id} ${v.nodes[0].html.slice(0, 120)}`));
    };
    for (const theme of ['light', 'dark']) {
      for (const accent of ['#0b5d3b', '#ffd400', '#c2410c']) {
        for (const { guide, steps, rtl } of all) {
          const host = document.createElement('div');
          document.querySelector('main').replaceChildren(host);
          const widget = window.guidetree.mount(host, {
            guide, theme, accent, resume: false, known: { model: 'PX-200', order: 'AB-7' }, send: async () => { throw new Error('test'); },
          });
          for (const step of steps) {
            widget.show(step);
            if (rtl && theme === 'light' && accent === '#0b5d3b') {
              const root = host.shadowRoot;
              const box = root.querySelector('section').getBoundingClientRect();
              const side = (sel) => { const el = root.querySelector(sel); return el ? Math.round(box.right - el.getBoundingClientRect().right) : null; };
              out.mirrored.push({ step, dir: getComputedStyle(root.querySelector('section')).direction, wide: document.documentElement.scrollWidth > innerWidth,
                heading: side('h2'), tick: side('.item input'), restartLeft: (() => { const b = root.querySelector('.top button'); return b ? Math.round(b.getBoundingClientRect().left - box.left) : null; })() });
            }
            await look(`${theme} ${accent} ${step}`);
            const send = host.shadowRoot.querySelector('.send button');
            if (send) { send.click(); await new Promise((done) => { setTimeout(done); }); await look(`${theme} ${accent} ${step} not sent`); }
            const form = host.shadowRoot.querySelector('form');
            if (form) { form.requestSubmit(); await look(`${theme} ${accent} ${step} with an error`); }
          }
          widget.destroy();
        }
      }
    }
    return out;
  }, guides);
  assert.equal(problems.join('\n'), '');
  assert.equal(mirrored.length, 5);
  for (const m of mirrored) {
    assert.equal(m.dir, 'rtl', m.step);
    assert.equal(m.wide, false, `${m.step} does not scroll sideways`);
    assert.ok(m.heading < 30, `${m.step}: the heading starts at the right edge (${m.heading}px away)`);
    if (m.tick !== null) assert.ok(m.tick < 40, `${m.step}: tick boxes sit on the right (${m.tick}px away)`);
  }
  assert.equal(measured, runs, 'contrast was measured every time');
  assert.deepEqual(errors, []);
});

test('axe finds no problems on the public pages in light and dark, and none scrolls sideways', LIMIT, async (t) => {
  const browser = await open('Chrome', t);
  if (!browser) return;
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', woff2: 'font/woff2', png: 'image/png' };
  const pages = ['index.html', 'editor/index.html', 'docs/index.html', 'docs/guide-format.html', 'docs/embedding.html', 'docs/markdown.html', 'docs/checks.html'];
  await Promise.all(['light', 'dark'].map(async (colorScheme) => {
    const context = await browser.newContext({ colorScheme, reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await context.route('**/*', (route) => {
      const { host, pathname } = new URL(route.request().url());
      const file = `.${pathname.endsWith('/') ? `${pathname}index.html` : pathname}`;
      try {
        assert.equal(host, 'shop.example');
        return route.fulfill({ contentType: types[file.split('.').pop()], body: readFileSync(file) });
      } catch { return route.fulfill({ status: 404, body: '' }); }
    });
    for (const path of pages) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`https://shop.example/${path}`);
      await page.locator('.theme select').waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(axe.source);
      const found = await page.evaluate(async () => (await window.axe.run(document)).violations.map((v) => `${v.id} ${v.nodes[0].html.slice(0, 140)}`));
      assert.deepEqual(found, [], `${path} in ${colorScheme}`);
      for (const width of [360, 768, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} at ${width}px`);
      }
    }
  }));
});
