import { readFileSync } from 'node:fs';

export const sample = (name) => JSON.parse(readFileSync(new URL(`../samples/${name}.json`, import.meta.url), 'utf8'));
export const at = (iso) => () => new Date(iso);

/** A small valid guide that tests can change. */
export function small(change = () => {}) {
  const guide = {
    guidetree: 1, id: 'small', kind: 'troubleshooter', title: 'Small', start: 'a',
    steps: {
      a: { type: 'question', title: 'A?', options: [{ id: 'x', label: 'X', next: 'b' }, { id: 'y', label: 'Y', next: 'z' }] },
      b: { type: 'instruction', title: 'Do B', next: 'z' },
      z: { type: 'end', title: 'End' },
    },
  };
  change(guide);
  return guide;
}

export const dateGuide = (rules, extra = {}, top = {}) => small((g) => {
  Object.assign(g, top);
  g.steps.a = { type: 'date', title: 'When?', rules, ...extra };
  if (!rules.some((r) => r.next === 'b')) delete g.steps.b;
});
export const numberGuide = (rules, extra = {}) => small((g) => {
  g.steps.a = { type: 'number', title: 'How many?', rules, ...extra };
  if (!rules.some((r) => r.next === 'b')) delete g.steps.b;
});

/** A guide with a typed answer, a "choose all that apply" step and a second language. */
export function featureGuide(change = () => {}) {
  const guide = {
    guidetree: 1, id: 'feat', kind: 'checklist', title: 'Join', language: 'en', languageName: 'English', start: 'who', stuck: 'help',
    steps: {
      who: { type: 'question', title: 'Who is it for?', options: [{ id: 'me', label: 'Me', next: 'order' }, { id: 'gift', label: 'A gift', next: 'order' }] },
      order: { type: 'text', title: 'What is your order number?', label: 'Order number', maxLength: 12, next: 'extras' },
      extras: { type: 'multiple', title: 'What do you need?', options: [{ id: 'bag', label: 'A bag' }, { id: 'cap', label: 'A cap', note: 'One size' }, { id: 'pen', label: 'A pen' }], next: 'list' },
      list: { type: 'checklist', title: 'Bring these', items: [
        { id: 'form', label: 'Form' },
        { id: 'fee', label: 'Bag fee', showIf: { step: 'extras', is: 'bag' } },
        { id: 'chart', label: 'Size chart', showIf: { step: 'extras', is: ['bag', 'cap'] } },
      ] },
      help: { type: 'support', title: 'Contact us' },
    },
    translations: {
      eo: {
        name: 'Testish', title: 'JOIN', steps: {
          who: { title: 'WHO?', options: { me: { label: 'ME' }, gift: { label: 'GIFT' } } },
          order: { title: 'ORDER NUMBER?', label: 'NUMBER' },
          extras: { title: 'NEED?', options: { bag: { label: 'BAG' }, cap: { label: 'CAP', note: 'ONE' }, pen: { label: 'PEN' } } },
          list: { title: 'BRING', items: { form: { label: 'FORM' }, fee: { label: 'FEE' }, chart: { label: 'CHART' } } },
          help: { title: 'CONTACT' },
        },
      },
    },
  };
  change(guide);
  return guide;
}
