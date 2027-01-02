// Light, dark or the system's choice, for the demo, the docs and the editor.
// The choice is one word kept in this browser under "guidetree-theme".
(() => {
  const KEY = 'guidetree-theme';
  const NAMES = { auto: 'System', light: 'Light', dark: 'Dark' };
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'auto';
  try { choice = localStorage.getItem(KEY); } catch { /* storage is blocked: follow the system */ }
  if (!Object.hasOwn(NAMES, choice)) choice = 'auto';

  const dark = () => choice === 'dark' || (choice === 'auto' && system.matches);
  /** Guides on these pages follow the page. On other sites the widget uses data-theme. */
  const paint = (host) => host?.shadowRoot?.querySelector('.gt')?.classList.toggle('dark', dark());
  const hosts = new Set();
  function apply() {
    if (choice === 'auto') delete root.dataset.theme;
    else root.dataset.theme = choice;
    hosts.forEach(paint);
  }
  apply();
  system.addEventListener('change', apply);
  document.addEventListener('guidetree:ready', (event) => { hosts.add(event.target); paint(event.target); });

  document.addEventListener('DOMContentLoaded', () => {
    const nav = document.querySelector('.bar nav');
    if (!nav) return;
    const label = document.createElement('label');
    label.className = 'theme';
    label.append('Theme ');
    const select = document.createElement('select');
    for (const value of Object.keys(NAMES)) select.add(new Option(NAMES[value], value, false, value === choice));
    select.addEventListener('change', () => {
      choice = select.value;
      try {
        if (choice === 'auto') localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, choice);
      } catch { /* the choice lasts until the page is closed */ }
      apply();
    });
    label.append(select);
    nav.append(label);
  });
})();
