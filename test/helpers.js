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
