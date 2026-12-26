// Runs axe in a real Chrome, because colour contrast cannot be measured in a simulated page.
import test from 'node:test';
import assert from 'node:assert/strict';
import axe from 'axe-core';
import { chromium } from 'playwright-core';
import { STEP_TYPES } from '../src/guide.js';
import { sample } from './helpers.js';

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

  const guides = [['wifi', ['light', 'cable', 'fixed', 'help', 'new-cable']], ['warranty', ['bill', 'bought', 'paid-repair']], ['club', ['age', 'papers']]]
    .map(([name, steps]) => ({ guide: sample(name), steps }));
  const seen = new Set(guides.flatMap((g) => g.steps.map((s) => g.guide.steps[s].type)));
  assert.deepEqual(STEP_TYPES.filter((x) => !seen.has(x)), [], 'every step type is covered');

  const { problems, measured, runs } = await page.evaluate(async (all) => {
    const out = { problems: [], measured: 0, runs: 0 };
    const look = async (name) => {
      const r = await window.axe.run(document, { rules: { 'page-has-heading-one': { enabled: false } } });
      out.runs++;
      if (r.passes.some((p) => p.id === 'color-contrast')) out.measured++;
      r.violations.forEach((v) => out.problems.push(`${name}: ${v.id} ${v.nodes[0].html.slice(0, 120)}`));
    };
    for (const theme of ['light', 'dark']) {
      for (const accent of ['#0b5d3b', '#ffd400', '#c2410c']) {
        for (const { guide, steps } of all) {
          const host = document.createElement('div');
          document.querySelector('main').replaceChildren(host);
          const widget = window.guidetree.mount(host, { guide, theme, accent, resume: false });
          for (const step of steps) {
            widget.show(step);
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
  assert.equal(measured, runs, 'contrast was measured every time');
  assert.deepEqual(errors, []);
});
