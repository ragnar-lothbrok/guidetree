// Runs axe in a real Chrome, because colour contrast cannot be measured in a simulated page.
import test from 'node:test';
import assert from 'node:assert/strict';
import axe from 'axe-core';
import { chromium } from 'playwright-core';
import { STEP_TYPES } from '../src/guide.js';
import { featureGuide, sample } from './helpers.js';

test('axe, with colour contrast, on every type of step in light and dark with three accents', async (t) => {
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome' });
  } catch (error) {
    if (process.env.CI) throw error;
    t.skip('Chrome is not installed');
    return;
  }
  t.after(() => browser.close());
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
          const widget = window.guidetree.mount(host, { guide, theme, accent, resume: false });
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
