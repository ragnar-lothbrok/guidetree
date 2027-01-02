// The built script inside a simulated page. Run "npm run build" first.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

export const script = readFileSync('dist/guidetree.min.js', 'utf8');
export const tick = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });

export function page({ html = '<main></main>', url = 'https://shop.example/help', storage = {}, files = {}, lang = 'en' } = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => errors.push(e));
  virtualConsole.on('error', (e) => errors.push(e));
  const dom = new JSDOM(`<!doctype html><html lang="${lang}"><title>Shop</title><body>${html}</body></html>`, { url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  const { window } = dom;
  for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  window.fetch = async (u) => {
    const path = new URL(u).pathname;
    return path in files ? { ok: true, status: 200, url: String(u), json: async () => files[path] } : { ok: false, status: 404 };
  };
  window.eval(script);
  return { window, document: window.document, errors };
}

export async function show(guide, options = {}, pageOptions = {}) {
  const p = page(pageOptions);
  const host = p.document.querySelector('main');
  const widget = p.window.guidetree.mount(host, { guide, ...options });
  await tick();
  const root = host.shadowRoot;
  const buttons = () => [...root.querySelectorAll('button,a')];
  const press = (label) => {
    const b = buttons().find((x) => x.textContent.trim().startsWith(label));
    assert.ok(b, `no button "${label}" in ${buttons().map((x) => x.textContent)}`);
    b.click();
  };
  return { ...p, host, widget, root, press, heading: () => root.querySelector('h2').textContent };
}
