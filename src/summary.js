// Plain text for support messages, sharing and printing.

import { getStep, text } from './guide.js';
import { fillIn } from './strings.js';

const MAX = 1500; // keeps WhatsApp and mail links to a length that apps accept

/** What the customer did, one numbered line per step. */
/** The words shown for one answer in the list of answers so far. */
export function answerLabel(entry, t) {
  if (entry.stuck) return t('stuckHere');
  if (entry.label) return entry.label;
  return t(entry.typed ? 'notGiven' : entry.picked ? 'noneOfThese' : 'done');
}

export function pathLines(session, t) {
  return session.history.map((h) => {
    const step = getStep(session.guide, h.step);
    const title = text(step?.title) || h.step;
    // "What colour is it? Red", but "Restart the router: Done".
    return `${title}${/[?？؟!।.]$/.test(title) ? '' : ':'} ${answerLabel(h, t)}`;
  });
}

export function supportText(session, t, { title } = {}) {
  const head = fillIn(t('summaryHead'), { title: title || text(session.guide.title) });
  const lines = pathLines(session, t).map((line, i) => `${i + 1}. ${line}`);
  const build = (skip) => [head, '', ...(skip ? ['…'] : []), ...lines.slice(skip)].join('\n');
  // Keep the newest steps if the message grows too long.
  let skip = 0;
  while (build(skip).length > MAX && skip < lines.length - 1) skip++;
  return build(skip).slice(0, MAX);
}

export function checklistText(session, t, id = session.current) {
  const step = getStep(session.guide, id);
  const lines = session.items(id).map((item) =>
    `${session.isTicked(item.id, id) ? '☑' : '☐'} ${text(item.label)}${item.optional === true ? ` (${t('optional')})` : ''}`);
  return [text(step?.title) || text(session.guide.title), '', ...lines].join('\n');
}

export function whatsAppLink(message, digits = '') {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function mailLink(address, subject, message) {
  return `mailto:${encodeURIComponent(address).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message.replace(/\n/g, '\r\n'))}`;
}
