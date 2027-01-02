// Draws a session on the page. All text goes in as text nodes, never as HTML.

import { Session, canStartAt } from './session.js';
import {
  choicesOf, directionOf, getStep, idOf, isAnswered, isObject, list, optionsOf, phoneDigits, safeImage, safeLink, text,
} from './guide.js';
import { languagesOf, localise, pickLanguage } from './translate.js';
import { decimalsOf, domain } from './ranges.js';
import { showNumber } from './numbers.js';
import { toIso } from './dates.js';
import { hasLanguage, translator } from './strings.js';
import { answerLabel, checklistText, mailLink, pathLines, supportText, whatsAppLink } from './summary.js';
import { drawTrail } from './trail.js';
import { h } from './dom.js';
import css from './style.css';

let count = 0;

const paragraphs = (value) => text(value).split(/\n\s*\n/).filter((p) => p.trim()).map((p) => h('p', {}, p.trim()));

/** Black or white, whichever is easier to read on the accent colour. */
function readableOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.05 ? '#fff' : '#000';
}

function icon(outcome) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('aria-hidden', 'true');
  const [fill, d] = {
    good: ['#1f6b42', 'M11 21l6 6 12-14'],
    bad: ['#a8321a', 'M13 13l14 14M27 13 13 27'],
  }[outcome] || ['#27617d', 'M20 18v11M20 11.500v.1'];
  for (const [tag, attrs] of [['circle', { cx: 20, cy: 20, r: 20, fill }],
    ['path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }]]) {
    const el = document.createElementNS(ns, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    svg.append(el);
  }
  return svg;
}

function store(action, key, value) {
  try {
    if (action === 'get') return JSON.parse(localStorage.getItem(key));
    if (action === 'set') localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch { /* storage can be full, blocked or damaged: the guide still works */ }
  return null;
}

function readLink(guideId) {
  const m = /^#guidetree=([^/]+)\/(.+)$/.exec(location.hash);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]) === guideId ? decodeURIComponent(m[2]) : null;
  } catch { return null; }
}

/**
 * Shows a guide inside an element.
 * Options: guide (object or address), language, accent (#rrggbb), theme (light, dark, auto),
 * resume (true), resumeDays (30), links (true), now (for tests),
 * known ({ step: value }, answers your page already has, shown for the customer to check),
 * send (a function or an address that takes the support message when the customer presses the button).
 */
export function mount(host, options = {}) {
  const uid = `gt${++count}`;
  const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
  root.replaceChildren();
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
  } catch {
    root.append(h('style', {}, css));
  }

  const accent = /^#[0-9a-f]{6}$/i.test(options.accent || '') ? options.accent : '#1f4d36';
  const box = h('section', { class: `gt ${['dark', 'auto'].includes(options.theme) ? options.theme : ''}` });
  box.style.setProperty('--accent', accent);
  box.style.setProperty('--on', readableOn(accent));
  const live = h('div', { class: 'vh', role: 'status' });
  const view = h('div', {});
  box.append(view, live);
  root.append(box);

  let raw; // the guide as it was given, with every language in it
  let guide; // the same guide in the language being shown
  let chosen = ''; // a language picked in the widget; saved with the progress
  let session;
  let t = translator(options.language);
  let base = options.base || document.baseURI;
  let notice = '';
  let trailOpen = false;
  let gone = false;

  const key = () => `guidetree:${text(guide.id)}`;
  const saving = () => options.resume !== false && !!text(guide.id);
  const save = () => { if (saving()) store('set', key(), { ...session.save(), language: chosen || undefined }); };
  /** Set on the guide's own words when the interface around them is in another language. */
  const contentLang = () => {
    const l = text(guide.language) || 'en';
    const same = l === (chosen || options.language || l);
    return same && directionOf(l) === box.dir ? undefined : l;
  };

  function say(message) {
    live.textContent = '';
    setTimeout(() => { live.textContent = message; }, 60);
  }

  function emit(name, detail) {
    host.dispatchEvent(new CustomEvent(`guidetree:${name}`, { bubbles: true, detail }));
  }

  /** Picks the words of the guide, then the words of the buttons around them. */
  function setLanguage() {
    if (raw) guide = localise(raw, pickLanguage(raw, [chosen, options.language, document.documentElement.lang]));
    const language = chosen || options.language || text(guide?.language) || document.documentElement.lang || 'en';
    t = translator(language);
    box.lang = language;
    // Without interface text in that language the buttons are in English, so they stay left to right.
    box.dir = hasLanguage(language) ? directionOf(language) : 'ltr';
    return language;
  }

  const sessionOptions = () => ({ now: options.now, language: setLanguage(), resumeDays: options.resumeDays, plain: raw });

  function begin(given, address) {
    if (gone) return;
    if (!isObject(given) || !getStep(given, given.start)) { fail(); return; }
    raw = given;
    if (address) base = address;
    guide = given;
    const saved = saving() ? store('get', key()) : null;
    if (Session.usable(given, saved, options) && languagesOf(given).some((l) => l.language === saved.language)) chosen = saved.language;
    const opts = sessionOptions();
    box.setAttribute('aria-label', text(guide.title));
    const { session: resumed, status } = Session.resume(guide, saved, opts);
    session = resumed;
    notice = status === 'same' ? t('resumed') : status === 'changed' ? t('changed') : status === 'retype' ? t('retype') : '';
    const linked = options.links !== false && readLink(text(guide.id));
    if (linked) openLink(linked);
    draw(false);
    emit('ready', { guide: text(guide.id), step: session.current });
  }

  /** Opens a step from a link, unless skipping the earlier questions could mislead. */
  function openLink(id) {
    notice = '';
    if (session.current === id) return;
    const at = session.history.findIndex((x) => x.step === id);
    if (at >= 0) { session.goBackTo(at); return; }
    if (canStartAt(guide, id)) {
      session = new Session(guide, { ...sessionOptions(), from: id });
    } else {
      session = new Session(guide, sessionOptions());
      notice = t(getStep(guide, id) ? 'startFirst' : 'stepGone');
    }
  }

  function onHash() {
    const id = session && readLink(text(guide.id));
    if (id) { openLink(id); draw(true); }
  }

  function fail() {
    const again = typeof options.guide === 'string' && h('button', { class: 'act', type: 'button', onclick: load }, t('tryAgain'));
    view.replaceChildren(h('div', { class: 'wait' }, h('p', { role: 'alert' }, t('loadFailed')), again && h('div', { class: 'acts' }, again)));
    emit('error', {});
  }

  async function load() {
    setLanguage();
    if (typeof options.guide !== 'string') { begin(options.guide); return; }
    view.replaceChildren(h('p', { class: 'wait' }, t('loading')));
    try {
      if (options.guide.startsWith('#')) {
        begin(JSON.parse(document.querySelector(options.guide).textContent));
        return;
      }
      const url = new URL(options.guide, document.baseURI);
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      begin(await response.json(), response.url || url.href);
    } catch (error) {
      if (!gone) fail();
      console.error('guidetree: could not load the guide.', error);
    }
  }

  function moved() {
    notice = '';
    save();
    draw(true);
    emit('step', { guide: text(guide.id), step: session.current, type: text(session.step?.type) });
  }

  function choose(value, onError) {
    const result = session.answer(value);
    if (result.ok) { session.lastAnswer = undefined; moved(); } else onError(t(result.error, { limit: result.limit }));
  }

  function draw(moveFocus) {
    const step = session.step || {};
    const lang = contentLang();
    const heading = h('h2', { tabindex: '-1', id: `${uid}h`, lang }, text(step.title) || session.current);
    const n = session.history.length;
    const image = isObject(step.image) && safeImage(step.image.src);
    const error = h('p', { class: 'err', role: 'alert', id: `${uid}e` });
    const isEnd = step.type === 'end';
    const head = [h('p', { class: 'count' }, t('step', { n: n + 1 })), heading];
    const showStuck = getStep(guide, guide.stuck) && session.current !== guide.stuck && step.type !== 'support'
      && !(isEnd && step.outcome === 'good');

    const main = h('div', { class: 'main' },
      drawLanguages(),
      notice && h('p', { class: 'notice' }, notice),
      isEnd ? h('div', { class: 'res' }, icon(step.outcome), h('div', {}, head)) : head,
      h('div', { class: 'body', lang }, paragraphs(step.text)),
      image && h('img', { src: resolveImage(image), alt: text(step.image.alt), lang, onerror: (e) => { if (!text(step.image.alt)) e.target.remove(); } }),
      drawBody(step, error, lang));

    const trail = n > 0 && h('details', { class: 'trail', open: trailOpen, ontoggle: (e) => { trailOpen = e.target.open; } },
      h('summary', {}, t('soFar', { n })),
      h('ol', {}, session.history.map((x, i) => {
        const title = text(getStep(guide, x.step)?.title) || x.step;
        return h('li', {},
          h('button', { type: 'button', lang, 'aria-label': t('goBackTo', { title }), onclick: () => { session.goBackTo(i); moved(); } }, title),
          h('b', { lang: x.stuck || x.typed || !x.label ? undefined : lang, dir: x.typed ? 'auto' : undefined }, answerLabel(x, t)));
      })));

    view.replaceChildren(
      h('div', { class: 'top' },
        h('div', { lang }, h('p', { class: 'name' }, text(guide.title)), text(guide.intro) && h('p', { class: 'intro' }, text(guide.intro))),
        (n > 0 || session.current !== guide.start) && h('button', { type: 'button', onclick: () => { session.restart(); session.lastAnswer = undefined; moved(); } }, t('restart'))),
      h('div', { class: 'strip' }, drawTrail(guide, session)),
      main,
      h('div', { class: 'foot' },
        n > 0 && h('button', { type: 'button', onclick: () => { session.back(); moved(); } }, t('back')),
        showStuck && h('button', { type: 'button', onclick: () => { session.stuck(); moved(); } }, t('stillStuck')),
        options.links !== false && canStartAt(guide, session.current) && h('button', { type: 'button', onclick: copyStepLink }, t('copyLink'))),
      ...(trail ? [trail] : []),
      ...(text(guide.note) ? [h('p', { class: 'note', lang }, text(guide.note))] : []));

    for (const el of view.querySelectorAll('[lang]')) {
      if (directionOf(el.lang) !== box.dir) el.dir = directionOf(el.lang);
    }
    view.className = moveFocus ? 'move' : '';
    if (moveFocus) {
      heading.focus();
      const top = box.getBoundingClientRect().top;
      if (top < 0) box.scrollIntoView?.({ block: 'start' });
    }
  }

  /** What is typed or ticked on the screen but not sent yet, so that redrawing does not lose it. */
  function unsent() {
    const form = view.querySelector('form');
    if (!form) return undefined;
    const input = form.querySelector('.in');
    return input ? input.value : [...form.querySelectorAll('input:checked')].map((x) => x.value).join(',');
  }

  /** Buttons to read the guide in another of its languages. The walk so far is kept. */
  function drawLanguages() {
    const all = languagesOf(raw);
    if (all.length < 2) return false;
    const now = text(guide.language) || 'en';
    return h('div', { class: 'langs', role: 'group', 'aria-label': t('language') }, all.map(({ language, name }) =>
      h('button', {
        type: 'button', lang: language, 'aria-pressed': String(language === now),
        onclick: () => {
          if (language === now) return;
          chosen = language;
          const old = session;
          old.lastAnswer = unsent() ?? old.lastAnswer;
          const opts = sessionOptions();
          session = Session.carryOver(guide, old, opts);
          box.setAttribute('aria-label', text(guide.title));
          notice = '';
          save();
          draw(false);
          view.querySelector('.langs [aria-pressed=true]')?.focus();
        },
      }, name)));
  }

  function resolveImage(src) {
    try { return /^data:/i.test(src) ? src : new URL(src, base).href; } catch { return src; }
  }

  function drawBody(step, error, lang) {
    if (step.type === 'checklist') return drawChecklist(step, lang);
    if (step.type === 'support') return drawSupport(step, lang);
    if (step.type === 'end') return drawEnd(step, lang);
    if (isAnswered(step) || step.type === 'text') return drawInput(step, error, lang);
    if (step.type === 'multiple') return drawMultiple(step, error, lang);
    const lines = Array.isArray(step.list) ? step.list.map(text).filter(Boolean) : [];
    const showError = (message) => { error.textContent = message; };
    const options_ = optionsOf(step);
    return [
      lines.length > 0 && h('ol', { class: 'do', lang, role: 'list' }, lines.map((l) => h('li', {}, l))),
      options_.length > 0 && h('ul', { class: 'opts', role: 'list', 'aria-labelledby': `${uid}h` }, options_.map((o, i) => {
        const id = idOf(o, i);
        const was = session.lastAnswer === id;
        return h('li', {}, h('button', { type: 'button', class: `opt${was ? ' was' : ''}`, onclick: () => choose(id, showError) },
          h('span', {}, h('span', { lang }, text(o.label)), text(o.note) && h('small', { lang }, text(o.note)),
            was && h('small', {}, t('yourLast')))));
      })),
      !options_.length && step.type === 'instruction' && h('div', { class: 'acts' },
        h('button', { type: 'button', class: 'go', onclick: () => choose('', showError) }, t('continue'))),
      error,
    ];
  }

  function drawInput(step, error, lang) {
    const isDate = step.type === 'date';
    const isText = step.type === 'text';
    const [lo, hi] = isText ? [0, 0] : domain(step, session.today);
    const input = h('input', {
      class: `in${isText ? ' wide' : ''}`, id: `${uid}i`, autocomplete: 'off', 'aria-describedby': `${uid}e`,
      type: isDate ? 'date' : 'text',
      dir: isText ? 'auto' : undefined, spellcheck: isText ? 'false' : undefined, autocapitalize: isText ? 'off' : undefined,
      inputmode: isDate || isText ? undefined : lo < 0 ? undefined : decimalsOf(step) ? 'decimal' : 'numeric',
      min: isDate ? toIso(lo) : undefined,
      max: isDate && Number.isFinite(hi) ? toIso(hi) : undefined,
    });
    const known = isObject(options.known) && Object.hasOwn(options.known, session.current) ? options.known[session.current] : undefined;
    const filled = session.lastAnswer === undefined && known !== undefined
      ? (typeof known === 'number' ? showNumber(known, session.language) : text(known)) : '';
    input.value = filled || session.lastAnswer || '';
    if (filled) input.setAttribute('aria-describedby', `${uid}k ${uid}e`);
    const submit = (event) => {
      event.preventDefault();
      error.textContent = '';
      choose(input.value, (message) => {
        input.setAttribute('aria-invalid', 'true');
        error.textContent = message;
        input.focus();
      });
    };
    return h('form', { novalidate: true, onsubmit: submit },
      h('label', { class: 'f', for: `${uid}i`, lang: text(step.label) ? lang : undefined },
        text(step.label) || (isText ? t('textLabel') : isDate ? t('dateLabel') : text(step.unit) || t('numberLabel')),
        isText && step.optional === true && ` (${t('optional')})`),
      h('div', { class: 'row' }, input, h('button', { class: 'go', type: 'submit' }, t('continue'))),
      filled && h('p', { class: 'hint', id: `${uid}k` }, t('prefilled')),
      error);
  }

  /** "Choose all that apply": boxes to tick and one button to go on. */
  function drawMultiple(step, error, lang) {
    const before = new Set(session.lastAnswer ? session.lastAnswer.split(',') : []);
    const boxes = choicesOf(step).map((o, i) => {
      const tick = h('input', { type: 'checkbox', value: idOf(o, i) });
      tick.checked = before.has(tick.value);
      return [tick, o];
    });
    const submit = (event) => {
      event.preventDefault();
      error.textContent = '';
      choose(boxes.filter(([tick]) => tick.checked).map(([tick]) => tick.value).join(','), (message) => {
        error.textContent = message;
        boxes[0]?.[0].focus();
      });
    };
    return h('form', { novalidate: true, onsubmit: submit },
      h('p', { class: 'hint', id: `${uid}p` }, t('pickHint')),
      h('div', { role: 'group', 'aria-labelledby': `${uid}h`, 'aria-describedby': `${uid}p ${uid}e` },
        h('ul', { class: 'items', role: 'list' }, boxes.map(([tick, o]) =>
          h('li', { class: 'item' }, h('label', {}, tick,
            h('span', {}, h('span', { lang }, text(o.label)), text(o.note) && h('small', { lang }, text(o.note)))))))),
      h('div', { class: 'acts' }, h('button', { class: 'go', type: 'submit' }, t('continue'))),
      error);
  }

  function drawChecklist(step, lang) {
    const items = session.items();
    const progress = h('p', { class: 'prog', role: 'status' });
    const refresh = () => {
      const needed = items.filter((i) => i.optional !== true);
      const done = needed.filter((i) => session.isTicked(i.id)).length;
      progress.textContent = done === needed.length ? t('allReady') : t('progress', { done, total: needed.length });
    };
    refresh();
    const share = h('a', { class: 'act go', target: '_blank', rel: 'noopener noreferrer', href: whatsAppLink('') }, t('shareWhatsApp'), h('span', { class: 'vh' }, ` (${t('opensNewTab')})`));
    share.addEventListener('click', () => { share.href = whatsAppLink(checklistText(session, t)); });
    return [
      h('ul', { class: 'items', role: 'list' }, items.map((item) => {
        const tick = h('input', { type: 'checkbox', onchange: () => { session.tick(item.id, tick.checked); save(); refresh(); } });
        tick.checked = session.isTicked(item.id);
        const link = safeLink(item.link);
        return h('li', { class: 'item' },
          h('label', {}, tick, h('span', {}, h('span', { lang }, text(item.label)),
            item.optional === true && ` (${t('optional')})`, text(item.note) && h('small', { lang }, text(item.note)))),
          link && webLink(link, link.replace(/^(https?:\/\/|mailto:|tel:)/i, '')));
      })),
      progress,
      h('div', { class: 'acts' }, share,
        h('button', { type: 'button', class: 'act', onclick: () => print(checklistText(session, t)) }, t('print')),
        h('button', { type: 'button', class: 'act', onclick: () => copy(checklistText(session, t), 'copied') }, t('copy'))),
      drawLinks(step, lang),
    ];
  }

  function drawSupport(step, lang) {
    const contact = isObject(guide.support) ? guide.support : {};
    const area = h('textarea', { id: `${uid}m`, 'aria-describedby': `${uid}t` });
    area.value = supportText(session, t);
    const digits = phoneDigits(contact.whatsapp);
    const email = text(contact.email);
    const phone = safeLink(`tel:${text(contact.phone).replace(/[^\d+]/g, '')}`);
    const links = [];
    const sender = options.send && drawSender(area);
    const add = (label, make, newTab) => {
      const a = h('a', { class: `act${links.length || sender ? '' : ' go'}`, ...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {}) },
        label, newTab && h('span', { class: 'vh' }, ` (${t('opensNewTab')})`));
      const update = () => { a.href = make(area.value); };
      update();
      area.addEventListener('input', update);
      links.push(a);
    };
    if (digits) add(t('sendWhatsApp'), (m) => whatsAppLink(m, digits), true);
    if (/^[^\s@]+@[^\s@]+$/.test(email)) add(t('sendEmail'), (m) => mailLink(email, text(guide.title), m));
    if (text(contact.phone)) add(text(contact.phone), () => phone);
    return [
      h('label', { class: 'f', for: `${uid}m` }, t('message')), area,
      h('p', { class: 'hint', id: `${uid}t` }, t('messageHint')),
      sender,
      h('div', { class: 'acts' }, links,
        h('button', { type: 'button', class: `act${links.length || sender ? '' : ' go'}`, onclick: () => copy(area.value, 'copied') }, t('copy'))),
      drawLinks(step, lang),
    ];
  }

  /**
   * The button that hands the message to your own help desk. Only the text in the box is sent,
   * because that is all the customer has seen and agreed to.
   */
  function drawSender(area) {
    const status = h('p', { class: 'hint', role: 'status' });
    const button = h('button', { type: 'button', class: 'act go' }, t('sendNow'));
    const from = session.history.at(-1)?.step || session.current;
    let busy = false;
    button.addEventListener('click', async () => {
      if (busy || !area.value.trim()) return;
      busy = true;
      button.setAttribute('aria-disabled', 'true');
      status.className = 'hint';
      status.textContent = t('sending');
      const message = { guide: text(guide.id), title: text(guide.title), step: from, language: session.language, message: area.value };
      try {
        if (typeof options.send === 'function') await options.send(message);
        else await post(options.send, message);
        status.textContent = t('sent');
        area.readOnly = true;
        emit('sent', { guide: message.guide, step: from });
      } catch (error) {
        console.error('guidetree: the message was not sent.', error);
        status.className = 'err';
        status.textContent = t('sendFailed');
        button.removeAttribute('aria-disabled');
        busy = false;
      }
    });
    return h('div', { class: 'send' }, button, status);
  }

  async function post(address, message) {
    const url = new URL(address, document.baseURI);
    if (!/^https?:$/.test(url.protocol)) throw new Error('The address must start with http or https.');
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 20000);
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message), signal: stop.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } finally { clearTimeout(timer); }
  }

  function drawEnd(step, lang) {
    const decided = session.decidedBy();
    const full = () => [text(guide.title), text(step.title), text(step.text),
      decided && [t('why') + ':', decided.rule, decided.reason].filter(Boolean).join('\n'),
      pathLines(session, t).join('\n')].filter(Boolean).join('\n\n');
    return [
      decided && h('div', { class: 'why' }, h('p', { class: 'count' }, t('why')),
        decided.rule && h('b', { lang }, decided.rule), decided.reason && h('span', { lang }, decided.reason)),
      drawLinks(step, lang),
      guide.kind === 'eligibility' && h('div', { class: 'acts' },
        h('button', { type: 'button', class: 'act', onclick: () => print(full()) }, t('print')),
        h('button', { type: 'button', class: 'act', onclick: () => copy(full(), 'copied') }, t('copy'))),
    ];
  }

  const webLink = (url, label, cls, lang) => (/^https?:/i.test(url)
    ? h('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer', lang }, label, h('span', { class: 'vh' }, ` (${t('opensNewTab')})`))
    : h('a', { class: cls, href: url, lang }, label));

  function drawLinks(step, lang) {
    const links = list(step.links).map((l) => [safeLink(l.url), text(l.label)]).filter(([url, label]) => url && label);
    return links.length > 0 && h('div', { class: 'acts' }, links.map(([url, label]) => webLink(url, label, 'act', lang)));
  }

  function copyStepLink() {
    const url = `${location.href.split('#')[0]}#guidetree=${encodeURIComponent(text(guide.id))}/${encodeURIComponent(session.current)}`;
    copy(url, 'linkCopied');
  }

  async function copy(value, message) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      // Older browsers and plain http pages have no clipboard access.
      const back = root.activeElement;
      const area = h('textarea', { class: 'vh', 'aria-hidden': 'true' });
      area.value = value;
      box.append(area);
      area.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      area.remove();
      back?.focus();
    }
    const button = root.activeElement;
    say(t(ok ? message : 'copyFailed'));
    // Show it as well, for people who can see the button they pressed.
    if (button?.tagName === 'BUTTON') {
      const old = button.dataset.label || button.textContent;
      button.dataset.label = old;
      button.textContent = t(ok ? message : 'copyFailed');
      setTimeout(() => { button.textContent = old; }, 2500);
    }
  }

  /** Prints only the list or result, not the page around the widget. */
  function print(value) {
    const frame = h('iframe', { 'aria-hidden': 'true', tabindex: '-1', title: t('print') });
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;inset:auto 0 0 auto';
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.documentElement.lang = box.lang;
    doc.documentElement.dir = box.dir;
    doc.title = text(guide.title);
    const pre = doc.createElement('div');
    pre.style.cssText = 'font:16px/1.7 system-ui,sans-serif;white-space:pre-wrap;color:#000';
    pre.textContent = value;
    doc.body.append(pre);
    const win = frame.contentWindow;
    win.addEventListener('afterprint', () => setTimeout(() => frame.remove(), 100));
    win.focus();
    win.print();
  }

  window.addEventListener('hashchange', onHash);
  load();

  return {
    get session() { return session; },
    /** Swaps in an edited guide and keeps the customer's place where possible. */
    update(next) {
      if (!session || !getStep(next, next?.start)) { options.guide = next; begin(next); return; }
      const old = session;
      raw = next;
      const opts = sessionOptions();
      box.setAttribute('aria-label', text(guide.title));
      session = Session.carryOver(guide, old, opts);
      draw(false);
    },
    /** Shows one step directly. Meant for previews: it skips the safety check that links go through. */
    show(id) {
      if (!guide || !getStep(guide, id)) return;
      session = new Session(guide, { ...sessionOptions(), from: id, force: true });
      notice = '';
      draw(false);
    },
    restart() { session.restart(); moved(); },
    forget() { store('remove', key()); },
    destroy() {
      gone = true;
      window.removeEventListener('hashchange', onHash);
      root.replaceChildren();
    },
  };
}
