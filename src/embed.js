// The script-tag build: window.guidetree, plus automatic setup from data attributes.

import { mount } from './widget.js';
import { addLanguage } from './strings.js';

function readKnown(value) {
  if (!value) return undefined;
  try { return JSON.parse(value); } catch {
    console.error('guidetree: data-known must be JSON, for example {"bought":"2026-11-02"}.');
    return undefined;
  }
}

async function setUp(el, data) {
  if (el.dataset.guidetreeReady) return;
  el.dataset.guidetreeReady = '1';
  if (data.words) {
    try {
      addLanguage(await (await fetch(new URL(data.words, document.baseURI))).json());
    } catch (error) {
      console.error('guidetree: could not load the language file, so English is used.', error);
    }
  }
  mount(el, {
    guide: data.guide,
    language: data.language,
    accent: data.accent,
    theme: data.theme,
    resume: data.resume !== 'off',
    links: data.links !== 'off',
    known: readKnown(data.known),
    send: data.send,
  });
}

window.guidetree = { mount, addLanguage };

const script = document.currentScript;
if (script?.dataset.guide) {
  const el = document.createElement('div');
  // A script in the head has no place on the page, so wait for the body.
  const place = () => {
    if (script.closest('head')) document.body.append(el);
    else script.after(el);
    setUp(el, script.dataset);
  };
  if (document.body) place();
  else document.addEventListener('DOMContentLoaded', place);
}

const scan = () => document.querySelectorAll('[data-guide]:not(script)').forEach((el) => setUp(el, el.dataset));
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
else scan();
