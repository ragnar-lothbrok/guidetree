# Contributing to guidetree

Thank you for wanting to help. guidetree is open source under the [MIT licence](LICENSE), and changes from outside are welcome. By sending a change you agree that it is published under the same licence.

Good first changes: a correction to the Hindi text, a new language file, a clearer checker message, or a bug report with a small guide that shows the problem.

## What you need

- Node.js 20.10 or newer. The project is developed with version 24, and CI runs the tests on 20 and 24.
- npm, which comes with Node.js.
- Google Chrome, for the browser tests. To run them in Firefox and WebKit too, use `npx playwright-core install firefox webkit`. A browser that is missing is skipped on your machine, and CI still runs it.

No account, key or service is needed.

## Set up

```sh
git clone https://github.com/ragnar-lothbrok/guidetree
cd guidetree
npm ci
npm run build
npm run serve
```

`npm run serve` shows the demo page at http://127.0.0.1:4717, the editor at `/editor/` and the docs at `/docs/`. Set `PORT` to use another port. After a change in `src/` or `editor/`, run `npm run build` again and reload.

## Tests

```sh
npm run build
npm test
npm run check -- --strict
```

`npm test` runs every suite. The widget, editor and package suites test the built files, so build first. To run one suite: `node --test test/dates.test.js`.

| Suite | What it covers |
| --- | --- |
| `test/dates.test.js` | Calendar days, time zones, clock changes and leap days |
| `test/session.test.js` | Branching, number rules, back and restart, resume after a guide has changed, links to steps, support messages |
| `test/check.test.js` | Every checker rule, and the command line tool |
| `test/features.test.js` | Typed answers, "choose all that apply", translations, text direction and the Markdown outline |
| `test/answers.test.js` | What may be typed or ticked: numbers by language, digits only, boxes that lead to their own step |
| `test/handover.test.js` | Answers the page already knows, the send button, the example receiver and the remembered language |
| `test/author.test.js` | The outline in both directions, tables for translators, and image checks on a site root and on the web |
| `test/widget.test.js` | The built widget in a simulated page: focus, saved progress, script injection, languages, events |
| `test/editor.test.js` | The built editor in a simulated page |
| `test/package.test.js` | Packs and installs the package, then tries every documented import and command; also checks the README example |
| `test/site.test.js` | Titles, descriptions and link previews of every public page, the sitemap, the theme switch and the trail maps |
| `test/docs.test.js` | Fails when the docs pages, the README or the diagrams disagree with the code |
| `test/browsers.test.js` | A customer's walk through a guide in Chrome, Firefox and WebKit, then accessibility checks with colour contrast and the right-to-left layout in Chrome, and the public pages in light and dark at three widths |

`npm run check -- --strict` runs the checker on the sample guides.

There is no separate lint or type check step. CI runs the build, confirms that `dist/` matches the source, then runs the tests and the sample check.

## Check by hand

No test here can hold a phone or listen to a screen reader. If you have one of these, a report is very welcome. Use the [demo page](https://ragnar-lothbrok.github.io/guidetree/) and say which device and version you used.

| On | Do this | It should |
| --- | --- | --- |
| iPhone (Safari) and Android (Chrome) | Walk through "Type and tick" to the end | Show a keyboard that fits the box, never zoom in when you tap it, and never scroll sideways |
| The same | Close the page halfway and open it again | Be on the same step, and say so |
| The same | Open "Get a checklist" and press Print, then Share on WhatsApp | Print only the list, and open WhatsApp with the list filled in |
| VoiceOver, TalkBack or NVDA | Walk through "Fix a problem" | Read the heading of each new step once, name each button, and read errors aloud |
| Any, with text at 200% | Walk through any guide | Cut nothing off |
| Hindi, Urdu or Arabic reader | Read [`src/lang/hi.json`](src/lang/hi.json), [`languages/ur.json`](languages/ur.json) or [`languages/ar.json`](languages/ar.json) | Sound like a person wrote it. Send corrections as a pull request or an issue |

## Where things are

- `src/dates.js`, `src/ranges.js`, `src/session.js`, `src/check.js`: the rules, the session and the checker. They never touch the page, so they can be tested without a browser.
- `src/translate.js`: several languages in one guide. `src/markdown.js` and `src/outline.js`: the Markdown outline, in and out. `src/sheet.js`: tables for translators. `src/numbers.js`: numbers in different languages.
- `src/widget.js` and `src/style.css`: the widget. `src/embed.js` is the script tag build.
- `src/lang/`: interface text. `languages/`: drafts that nobody has checked yet. `editor/`: the editor. `bin/guidetree.js`: the command line tool.
- `samples/`: invented guides. `docs/`: documentation pages. `dist/`: built files, committed.

## Conventions

- Plain JavaScript modules, two spaces, single quotes, semicolons. No runtime dependencies.
- Guide content is data. Never use `eval`, `new Function` or `innerHTML`, and never run anything that comes from a guide file. Text goes into the page as text.
- Look up steps with `getStep`, so that a step named `constructor` or `__proto__` cannot cause trouble.
- Dates are whole calendar days. Do not do date arithmetic in milliseconds.
- Every piece of interface text goes in `src/lang/en.json`, `src/lang/hi.json` and the drafts in `languages/`, with the same placeholders. A test checks this.
- A new checker rule needs an entry in `CHECKS`, a test that triggers it, and a row in `docs/checks.html`. Tests fail if either is missing.
- A new guide field, option or event needs a line in the docs. `test/docs.test.js` fails otherwise.
- The theme lives in variables at the top of `site.css`, and for the widget at the top of `src/style.css`. Use them instead of writing a colour in a rule.
- Use logical CSS properties (`margin-inline-start`, not `margin-left`), so that the layout turns around for right-to-left languages. A test checks this.
- What a customer types at a `text` step must never be written to storage, an address or an event. A test checks the storage.
- `samples/printer.json` is made from `samples/printer.md`. Change the outline and run `node bin/guidetree.js convert samples/printer.md samples/printer.json`.
- The diagrams in `docs/diagrams/` are drawn by `scripts/diagrams.js`. Change them there and run `npm run diagrams`. An edit saved in draw.io is overwritten the next time the script runs. A test checks that the files and the data model match the code.
- The pictures in `docs/screenshots/` and `docs/social.png` come from `node scripts/screenshots.js`, with `npm run serve` running.
- Write messages and docs in short, plain sentences. Say what to do, not only what is wrong.
- Commit messages: one short line that says what changed, starting with a verb, for example "Add a checker rule for empty checklists". Commit the rebuilt `dist/` in the same commit as the source change.

## Propose a change

1. For anything larger than a small fix, open an issue first and describe the problem, so nobody builds something that will not be merged.
2. Fork the repository and make a branch from `main`.
3. Make the change, add or update tests, and update the README and `docs/` if behaviour changes.
4. Run `npm run build`, `npm test` and `npm run check -- --strict`.
5. Open a pull request that says what changed, why, and how you tested it.

A reviewer looks for:

- tests that fail without the change and pass with it
- no new dependency, and no meaningful growth of `guidetree.min.js` without a reason
- keyboard and screen reader use still working, at phone width as well as on a desktop
- saved progress from before the change still resuming sensibly, or being reset with a clear message
- docs and both language files updated

## Sample data

Use invented data only: made-up companies, people, policies and contact details. Phone numbers should be obviously fake, such as `910000000000`. Never add real personal data, real customer messages, secrets, keys or `.env` files, in code, tests, samples, screenshots or issues.

Do not add sample guides for real legal, tax, visa, medical or loan processes. Real rules change, and people could rely on an old copy.

## Security problems

If you find a way for a guide file to run code or to leak what a customer typed, please do not post the details in a public issue. Open an issue that only says you have a security report, and the maintainer will arrange a private way to receive it.
