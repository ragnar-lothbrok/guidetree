# guidetree

A small widget that walks a customer through a few questions to a fix, a decision or a checklist. You write the steps in one JSON file. There is no server, and it has no dependencies.

**[Try the samples](https://ragnar-lothbrok.github.io/guidetree/)** · **[Open the editor](https://ragnar-lothbrok.github.io/guidetree/editor/)**

The same engine runs three kinds of guide:

| Kind | Example | What the customer gets |
| --- | --- | --- |
| Troubleshooter | Wi-Fi not working | A fix, or a message to support that lists what they already tried |
| Eligibility check | Is my appliance under warranty? | A result, with the rule that decided it |
| Checklist | What to bring to join a club | A list they can tick, print or share on WhatsApp |

Customers can go back, start again, close the page and carry on later, and copy a link to a step.

## Quick start

1. Make a guide in the [editor](https://ragnar-lothbrok.github.io/guidetree/editor/) and choose **Use this guide** to download it. Or copy one of the [samples](samples).
2. Copy [`dist/guidetree.min.js`](dist/guidetree.min.js) to your site, next to the guide.
3. Add this where the guide should appear:

```html
<script src="guidetree.min.js" data-guide="wifi.json" defer></script>
```

The widget lives in a shadow root, so your styles and its styles do not mix. It uses the font of the page around it, and it works under a content security policy that blocks inline scripts and styles.

For several guides on one page, load the script once and add an element for each:

```html
<script src="guidetree.min.js" defer></script>
<div data-guide="wifi.json"></div>
<div data-guide="warranty.json" data-accent="#7a1fa2"></div>
```

| Attribute | What it does |
| --- | --- |
| `data-guide` | Address of the guide, or `#id` of a `<script type="application/json">` on the page |
| `data-language` | Language of the buttons and messages. The default is the language of the guide |
| `data-accent` | Main colour, as `#rrggbb` |
| `data-theme` | `light` (default), `dark` or `auto` |
| `data-resume="off"` | Do not remember the customer's place |
| `data-links="off"` | Do not offer or follow links to steps |
| `data-words` | Address of an extra language file |

From JavaScript: `guidetree.mount(element, { guide, language, accent, theme, resume, links })`, where `guide` is an address or an object. If you use a bundler, import `mount` from `dist/guidetree.mjs`.

The element sends `guidetree:ready`, `guidetree:step` and `guidetree:error` events. You can use them for your own statistics. The widget itself sends nothing anywhere.

### One page with everything inside

```sh
npx github:ragnar-lothbrok/guidetree#v0.1.0 page wifi.json wifi.html
```

This makes one HTML file that you can put on any host. Images stay separate unless they are stored inside the guide as `data:` addresses.

## The guide file

```json
{
  "guidetree": 1,
  "id": "returns",
  "kind": "eligibility",
  "title": "Can I return this?",
  "language": "en",
  "timeZone": "Asia/Kolkata",
  "start": "bought",
  "stuck": "help",
  "support": { "whatsapp": "910000000000", "email": "help@shop.example" },
  "steps": {
    "bought": {
      "type": "date",
      "title": "When did you buy it?",
      "rules": [
        { "id": "in-time", "withinDays": 30, "next": "yes",
          "rule": "Rule 1: 30 days", "reason": "You can return it until {lastDay}." },
        { "id": "late", "olderThanDays": 30, "next": "no",
          "rule": "Rule 1: 30 days", "reason": "Returns closed after {lastDay}." }
      ]
    },
    "yes": { "type": "end", "outcome": "good", "title": "You can return it" },
    "no": { "type": "end", "outcome": "bad", "title": "It can no longer be returned" },
    "help": { "type": "support", "title": "Ask us" }
  }
}
```

**Guide:** `id` (used for saved progress and links), `kind` (`troubleshooter`, `eligibility` or `checklist`), `title`, `start` and `steps` are needed. Optional: `intro`, `note`, `language`, `timeZone`, `support` (`whatsapp`, `email`, `phone`) and `stuck`, the step that the "Still stuck?" button opens.

**Every step:** `type` and `title`. Optional: `text` (an empty line starts a new paragraph), `image` (`{ "src": "...", "alt": "..." }`) and `comment`, which customers never see. All text is shown as plain text. HTML is not supported.

| Step type | Fields |
| --- | --- |
| `question` | `options`: each has `id`, `label`, `next`, and optionally `note`, `rule`, `reason` |
| `instruction` | `list` (numbered actions), then `next`, or `options` to ask if it worked |
| `date` | `rules`, and optionally `label`, `min`, `max`, `allowFuture` |
| `number` | `rules`, and optionally `label`, `unit`, `min`, `max`, `decimals` |
| `checklist` | `items`: each has `id`, `label`, and optionally `note`, `link`, `optional`, `showIf`. Also `links` |
| `support` | Shows the message to support. Also `links` |
| `end` | `outcome` (`good`, `bad` or `info`) and `links` |

**Rules** are plain data. Nothing in a guide is ever run as code. The first rule that matches is used, and a rule with two limits needs both to be true.

| Date limits | Number limits |
| --- | --- |
| `withinDays`, `withinMonths`, `withinYears` | `min`, `max` (these include the number itself) |
| `olderThanDays`, `olderThanMonths`, `olderThanYears` | `above`, `below` (these do not) |
| `onOrAfter`, `onOrBefore` (`"2026-01-31"`), `future: true` | |
| `otherwise: true` | `otherwise: true` |

How dates are counted:

- The day of purchase is day 0, so `withinDays: 365` includes day 365 and not day 366.
- 365 days and 1 year are not the same thing around a leap day. Use the one your policy says.
- Something bought on 29 February with one year of cover is covered until 28 February.
- "Today" starts at midnight in `timeZone`. Without it, the customer's own clock decides.

A `reason` can use `{date}`, `{days}` and `{lastDay}` in date steps, and `{value}` in number steps.

**Checklist items** can depend on earlier answers: `"showIf": { "step": "age", "is": ["junior"] }`. The values are the ids of options or rules. In a list of conditions, all must be true.

### When you edit a guide that people are using

Saved progress is kept for 30 days in the customer's browser. When they come back, their answers are checked against the current guide and today's date. If a question was reworded, an answer was removed, or a date has passed its limit, they are taken to the last step that still matches and told why.

Links never open the middle of an eligibility check, because skipping a rule could give the wrong result. The same goes for a checklist that depends on earlier answers.

## Check guides in CI

```sh
npx github:ragnar-lothbrok/guidetree#v0.1.0 check guides/*.json
```

It finds dead ends, links to steps that do not exist, steps nothing leads to, loops with no way out, missing images and descriptions, dates or numbers that no rule covers, rules that can never apply, checklist conditions that cannot be met, two steps with the same name, unsafe links and misspelt fields. Date rules are also tested around leap days and around any fixed dates in the rules.

Exit code 0 means no errors, 1 means errors were found and 2 means a file could not be read. Add `--strict` to fail on warnings too, or `--json` for output that other tools can read.

```yaml
# .github/workflows/guides.yml
name: guides
on: [push, pull_request]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with: { node-version: 24 }
      - run: npx --yes github:ragnar-lothbrok/guidetree#v0.1.0 check guides/*.json --strict
```

## Languages

The interface comes in English and Hindi. **The Hindi text has not been reviewed by a native speaker yet.** Corrections are welcome in [`src/lang/hi.json`](src/lang/hi.json).

To add a language, copy [`src/lang/en.json`](src/lang/en.json), change `language` and `name`, translate the strings and load the file with `data-words="ta.json" data-language="ta"`. Anything you leave out appears in English. The guide itself is written in one language, so make one file for each.

## Accessibility

Everything works from the keyboard. Each new step moves focus to its heading, so a screen reader reads it out. Errors, ticks and copied text are announced. Automated axe checks pass on every type of step, in light and dark, with three accent colours. It has not been tested by people who use screen readers, and automated checks do not find everything.

## Limits

- A result is only as good as the guide. The customer types their own answers and nobody checks them, so confirm a warranty or return before you act on it.
- Your guide file is public to anyone who can open the page. Do not put private policy notes in it, not even in `comment`.
- Progress is saved unencrypted in the customer's browser. For sensitive questions or shared computers, use `data-resume="off"`.
- A WhatsApp button opens WhatsApp with the text filled in. The customer still has to press send.
- Very long support messages keep the newest steps and drop the oldest ones.
- Number boxes read `1,500` as fifteen hundred. Decimal commas are not supported.
- Checked in Chromium only so far. It should work in recent versions of Safari and Firefox. Printing from inside another app's browser may not work.
- Image files on other sites, and addresses that start with `/`, are not checked by the command line tool.

## Is there something similar?

[html-decision-tree](https://github.com/zorkow/html-decision-tree) is an accessible library that shows a decision tree from JSON, and its README says it was tested with the major screen readers. If you only need yes/no and multiple choice questions, look at it first. guidetree adds date and number rules, checklists, saved progress, support messages, a checker and an editor. It shares no code with it.

## Work on it

```sh
npm ci
npm run build   # writes dist/
npm test        # needs the build
npm run serve   # http://127.0.0.1:4717
```

The rules, the session and the checker are in `src/` and do not touch the page. `src/widget.js` draws the widget and `editor/` holds the editor. `dist/` is committed, and CI checks that it matches the source.

guidetree.min.js is 35.3 KB, or 13.4 KB gzipped, with both languages inside.

## Licence

MIT. The companies, the club and the contact details in the samples are made up.
