# guidetree

guidetree is a free, open source widget that puts a troubleshooting guide, an eligibility check or a checklist on your website. It walks a customer through a few questions, one at a time, to a fix, a decision or a list. It works like a decision tree, with no server and no dependencies.

It is for shops, service desks, clubs and small support teams that answer the same questions again and again: "my Wi-Fi is down", "is this still under warranty?", "what do I need to bring?". Whoever looks after the website adds one script tag. Whoever knows the policy writes the guide, in the editor or as JSON.

**[Try the samples](https://ragnar-lothbrok.github.io/guidetree/)** · **[Open the editor](https://ragnar-lothbrok.github.io/guidetree/editor/)** · **[Read the docs](https://ragnar-lothbrok.github.io/guidetree/docs/)**

The same engine runs three kinds of guide:

| Kind | Example | What the customer gets |
| --- | --- | --- |
| Troubleshooter | Wi-Fi not working | A fix, or a message to support that lists what they already tried |
| Eligibility check | Is my appliance under warranty? | A result, with the rule that decided it |
| Checklist | What to bring to join a club | A list they can tick, print or share on WhatsApp |

![The demo page: a customer part of the way through a guide, with the whole guide drawn as a trail map below](docs/screenshots/desktop-light.png)

On a phone:

<img src="docs/screenshots/question.png" width="300" alt="A question in the widget on a phone-sized screen">

## Contents

- [Features](#features)
- [Requirements](#requirements)
- [How to use it, start to finish](#how-to-use-it-start-to-finish)
- [Put it on your site](#put-it-on-your-site)
- [The guide file](#the-guide-file)
- [Check guides in CI](#check-guides-in-ci)
- [Languages](#languages) and [accessibility](#accessibility)
- [Limits](#limits) and [what is real and what is a stand-in](#what-is-real-and-what-is-a-stand-in)
- [Decisions for the owner to confirm](#decisions-made-for-the-owner-to-confirm)
- [Architecture and design](#architecture-and-design)
- [Work on it](#work-on-it)

## Features

For the customer:

- Go back, start again, or jump back to any earlier answer.
- Close the page and carry on later from the same step.
- Copy a link to a step.
- See which rule decided an eligibility result, in plain words.
- Tick a checklist, print it, or share it on WhatsApp.
- Press "Still stuck?" to get a short message for support that lists what they already tried, with a model or order number they typed once.
- Tick every box that applies, and get a checklist that fits.
- Read the guide in another of its languages without losing their place.
- See on a small trail map how far they have walked, where the road forks and when they have arrived.
- Use everything from the keyboard or with a screen reader.

For the person who writes the guide:

- A visual editor that shows the guide as a tree, with a live preview and undo. Translations have their own boxes, and renaming an answer updates everything that refers to it.
- Or a plain Markdown outline, turned into the guide file with one command, and back.
- A table of every text for a translator, as a spreadsheet file that goes back into the guide when it is filled in.
- One guide file can hold its words in several languages. The steps and rules stay in one place.
- A checker, in the editor and on the command line, that finds dead ends, loops, gaps in date or number rules, missing images and more.
- Date rules that count calendar days, with a set time zone, so leap days and clock changes do not move a deadline.
- Rules are plain data. Nothing in a guide is run as code, and all text is shown as text.

For the website:

- One script tag, or one HTML file with everything inside.
- 50.3 KB minified, about 18.4 KB gzipped, with no dependencies.
- Styles stay inside a shadow root, in light or dark, with your accent colour.
- English and Hindi interface text, and a simple file format for more languages. The layout turns right to left for languages that need it.
- No tracking and no network requests, apart from loading the guide and its images, and the message to your own help desk if you connect one.
- Your page can fill in what it already knows, such as a purchase date, for the customer to check.

## Requirements

- To use the widget: a place to host two static files. Any web host works.
- To check guides on the command line or in CI: Node.js 20.10 or newer.
- To work on guidetree itself: Node.js (developed and tested with version 24), npm, and Google Chrome. Firefox and WebKit are optional for the tests. See [CONTRIBUTING.md](CONTRIBUTING.md).

There is no configuration file and no environment variable. Everything is set in the guide file, or with the attributes and options below.

## How to use it, start to finish

You need no account and nothing to install. This takes one small guide from an idea to a live page.

1. **Write down the questions you ask a customer,** in the order you ask them, and what you say at the end of each path.
2. **Open the [editor](https://ragnar-lothbrok.github.io/guidetree/editor/)** and pick the sample closest to yours, or start a new guide. Click a step in the tree on the left, change its words in the form in the middle, and try it in the preview on the right.
3. **Say where each answer leads.** Every answer, rule or step has a "next step". A step with no way on must be a result, a checklist or a support step.
4. **Add your contact details and a "Still stuck?" step** in the guide settings, so that a customer who is not helped can reach you.
5. **Fix what the problems list shows.** Errors are things a customer would run into, such as a dead end. Warnings are worth reading.
6. **Add a second language if you need one.** In the guide settings, type its code under "More languages". Then open each step and fill in the words.
7. **Choose "Use this guide"** and download the JSON file, or a single HTML page with everything inside.
8. **Put it on your site** as shown in the next part, and walk through it once on your own phone.

![The editor, with the steps on the left, the form in the middle and a live preview on the right](docs/screenshots/editor.png)

The editor keeps your draft in the browser. To change a guide later, open the JSON file in the editor again.

If you prefer a text file, write a [Markdown outline](#write-the-guide-as-a-markdown-outline) instead. To check a guide without the editor, use the [command line](#check-guides-in-ci).

## Put it on your site

1. Copy [`dist/guidetree.min.js`](dist/guidetree.min.js) to your site, next to the guide.
2. Add this where the guide should appear:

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
| `data-known` | Answers your page already has, as JSON: `{"bought":"2026-11-02"}`. The box is filled in and the customer checks it |
| `data-send` | Address of your own help desk. Adds a "Send to support" button, [described in the docs](https://ragnar-lothbrok.github.io/guidetree/docs/embedding.html#send) |

### From JavaScript

The script tag adds `window.guidetree`:

```js
const widget = guidetree.mount(document.querySelector('#help'), { guide: 'wifi.json' });
```

If you use a bundler, install from GitHub (guidetree is not on npm) and import the same function:

```sh
npm install github:ragnar-lothbrok/guidetree#v0.2.0
```

```js
import { mount, addLanguage } from 'guidetree/mount';

mount(document.querySelector('#help'), { guide: '/guides/wifi.json' });
```

| Option | What it does |
| --- | --- |
| `guide` | Address of the guide, `#id` of a JSON script on the page, or the guide as an object |
| `language`, `accent`, `theme` | The same as the attributes above |
| `resume` | `false` to not remember the customer's place. The default is `true` |
| `resumeDays` | How many days saved progress is kept. The default is 30 |
| `links` | `false` to not offer or follow links to steps. The default is `true` |
| `base` | Address that relative images start from, when the guide is an object or is on the page. The default is the page address |
| `known` | The same as `data-known`, as an object |
| `send` | An address, or a function that gets `{ guide, title, step, language, message }` and throws if it was not sent |

`mount` returns an object with:

| Name | What it does |
| --- | --- |
| `update(guide)` | Swaps in an edited guide object and keeps the customer's place where it can |
| `show(stepId)` | Jumps to a step. It is meant for previews, because it can skip the rules of an eligibility check |
| `restart()` | Clears the answers and ticks and goes to the first step |
| `forget()` | Deletes the saved progress. The step on screen does not change, and the next answer is saved again |
| `destroy()` | Removes the widget from the page. Saved progress is kept |
| `session` | Where the customer is, for example `session.current` (step id) and `session.history`. It is `undefined` until the guide has loaded, so wait for `guidetree:ready` |

`addLanguage(file)` adds a language, or changes some of the words in one. Call it before `mount`. The object has the same shape as a [language file](#languages): `{ language, name, strings }`. With the script tag it is `guidetree.addLanguage`.

### Events

The element sends these events, and they bubble. You can use them for your own statistics. The widget itself sends nothing anywhere, unless you set `send` and the customer presses the button.

| Event | When | `event.detail` |
| --- | --- | --- |
| `guidetree:ready` | The guide is on screen | `guide` (guide id), `step` (step id) |
| `guidetree:step` | The customer moved to another step, including back and start again | `guide`, `step`, `type` (step type) |
| `guidetree:sent` | The message went out through `send` | `guide`, `step` |
| `guidetree:error` | The guide could not be loaded | Empty |

```js
document.addEventListener('guidetree:step', (event) => {
  console.log(event.detail.guide, event.detail.step, event.detail.type);
});
```

### One page with everything inside

```sh
npx github:ragnar-lothbrok/guidetree#v0.2.0 page wifi.json wifi.html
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
  "support": { "whatsapp": "910000000000" },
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

**Guide:** `guidetree` (the format version, always `1`), `id` (letters, numbers, `-` and `_`, used for saved progress and links), `kind` (`troubleshooter`, `eligibility` or `checklist`), `title`, `start` and `steps` are needed. Optional: `intro`, `note`, `language`, `languageName`, `translations`, `timeZone`, `support` (`whatsapp`, `email`, `phone`) and `stuck`, the step that the "Still stuck?" button opens.

**Every step:** `type` and `title`. Optional: `text` (an empty line starts a new paragraph), `image` (`{ "src": "...", "alt": "..." }`) and `comment`, which is not shown to customers. All text is shown as plain text. HTML is not supported.

| Step type | Fields |
| --- | --- |
| `question` | `options`: each has `id`, `label`, `next`, and optionally `note`, `rule`, `reason` |
| `instruction` | `list` (numbered actions), then `next`, or `options` to ask if it worked |
| `multiple` | "Choose all that apply". `options` (each has `id`, `label`, and optionally `note`, or `next`, `rule` and `reason` to send the customer somewhere else when it is ticked), one `next`, and optionally `min`, the least number of boxes to tick |
| `text` | One short typed line, such as a model or order number. `next`, and optionally `label`, `maxLength` (the default is 60, the most is 200), `minLength`, `format` (`digits` or `letters-digits`) and `optional` |
| `date` | `rules`, and optionally `label`, `min`, `max`, `allowFuture` |
| `number` | `rules`, and optionally `label`, `unit`, `min`, `max`, `decimals` |
| `checklist` | `items`: each has `id`, `label`, and optionally `note`, `link` (a plain address), `optional` (`true`), `showIf`. Also `links` |
| `support` | Shows the message to support. Also `links` |
| `end` | `outcome` (`good`, `bad` or `info`) and `links` |

**Links:** `links` is a list of buttons, each with a `label` and a `url`, for example `[{ "label": "Book a repair", "url": "https://shop.example/repair" }]`. A checklist item's `link` is just the address, for example `"link": "https://shop.example/form.pdf"`. Addresses can start with `http:`, `https:`, `mailto:` or `tel:`, or be a path on your site. The checker reports any other kind, and the widget does not show it.

**Images** can use the same web addresses and paths, or a `data:image/...` address. Relative paths start from the guide file.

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
- Dates before 1900-01-01 are refused unless the step has an earlier `min` (`"1850-01-01"`).
- Dates after today are refused unless the step has `"allowFuture": true`. The default is `false`. `max` can set a last date.
- "Today" starts at midnight in `timeZone`. Without it, the customer's own clock decides.

A `reason` can use `{date}`, `{days}` and `{lastDay}` in date steps, and `{value}` in number steps.

**Checklist items** can depend on earlier answers: `"showIf": { "step": "age", "is": ["junior"] }`. The values are the ids of options or rules. After a `multiple` step, one ticked box that is listed is enough. In a list of conditions, all must be true.

**Typed answers** from a `text` step go into the message for support and nowhere else. They cannot decide a path. They are not saved in the browser: a customer who comes back later is taken to that step and asked to type it again, and carries on from there.

### Several languages in one file

`translations` holds the words of the guide in more languages, by step and by id. It holds words only, so every language follows the same steps and rules.

```json
"language": "en",
"languageName": "English",
"translations": {
  "xx": {
    "name": "(name of the language)",
    "title": "(title in that language)",
    "steps": {
      "bought": { "title": "(the question)", "rules": { "in-time": { "reason": "(the reason, with {lastDay})" } } },
      "yes": { "title": "(the result)" }
    }
  }
}
```

You can write translations in the editor without touching the JSON. For a translator who works in a spreadsheet, write a table, have it filled in and put it back:

```sh
npx github:ragnar-lothbrok/guidetree words wifi.json hi wifi.hi.csv
npx github:ragnar-lothbrok/guidetree add-words wifi.json wifi.hi.csv
```

These commands came after version 0.2.0. The editor has the same table under "More languages".

The widget shows a button for each language, and changing language keeps the customer's place. Words with no translation show in the guide's own language, and the checker lists them. [The docs](https://ragnar-lothbrok.github.io/guidetree/docs/guide-format.html#translations) list every field.

### Write the guide as a Markdown outline

If you would rather not edit JSON, write an outline and convert it:

```md
# Printer will not print
id: printer-help
kind: troubleshooter

## power: Is the printer switched on at the wall?
- Yes -> paper
- No -> switch-on

## switch-on: Switch it on
1. Push the plug fully into the socket.
2. Press the power button for two seconds.

-> paper

## paper: Is there paper in the tray?
- Yes -> fixed
- No -> fixed

## fixed: Try to print again
```

```sh
npx github:ragnar-lothbrok/guidetree#v0.2.0 convert printer.md printer.json
```

[`samples/printer.md`](samples/printer.md) is a longer example, and [the docs](https://ragnar-lothbrok.github.io/guidetree/docs/markdown.html) describe every line the outline understands. The editor opens `.md` files too. To go the other way, use `outline wifi.json wifi.md`, which names anything the outline cannot hold. Translations cannot be written in an outline, but converting again keeps the ones already in the JSON file, as long as the guide id is the same.

### When you edit a guide that people are using

Saved progress is kept in the customer's browser for 30 days, or for `resumeDays`. When they come back, their answers are checked against the current guide and today's date. If a question was reworded, an answer was removed, or a date has passed its limit, they are taken to the last step that still matches and told why.

Links never open the middle of an eligibility check, because skipping a rule could give the wrong result. The same goes for a checklist that depends on earlier answers.

## Check guides in CI

```sh
npx github:ragnar-lothbrok/guidetree#v0.2.0 check guides/*.json
```

It finds dead ends, links to steps that do not exist, steps nothing leads to, loops with no way out, missing images and descriptions, dates or numbers that no rule covers, rules that can never apply, checklist conditions that cannot be met, two steps with the same name, unsafe links and misspelt fields. Date rules are also tested around leap days and around any fixed dates in the rules.

Images next to the guide are checked. Add `--root=public` to look up images that start with `/` in your site's folder, and `--online` to ask for images on other sites (both came after version 0.2.0).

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
      - run: npx --yes github:ragnar-lothbrok/guidetree#v0.2.0 check guides/*.json --strict
```

## Languages

The interface comes in English and Hindi. **The Hindi text has not been reviewed by a native speaker yet.** Corrections are welcome in [`src/lang/hi.json`](src/lang/hi.json).

To add a language, copy [`src/lang/en.json`](src/lang/en.json), change `language` and `name`, translate the strings and load the file with `data-words="ta.json" data-language="ta"`. Anything you leave out appears in English. The words of the guide itself are in the guide file, which can hold several languages (see above).

For a language written from right to left, such as Urdu or Arabic, the widget turns its layout around when there is a language file for it. There are drafts for Urdu and Arabic in [`languages/`](languages/). **Nobody who reads those languages has checked them yet**, so they are not built in. Have one read by someone who does before you load it with `data-words`.

## Accessibility

Everything works from the keyboard. Each new step moves focus to its heading, so a screen reader reads it out. Errors, ticks and copied text are announced. The tests run axe in Chrome, colour contrast included, on every type of step in light and dark with three accent colours, and on the demo, editor and docs pages in light and dark. It finds no problems. It has not been tested by people who use screen readers, and automated checks do not find everything.

## Limits

- A result is only as good as the guide. The customer types their own answers and nobody checks them, so confirm a warranty or return before you act on it.
- Your guide file is public to anyone who can open the page. Do not put private policy notes in it, not even in `comment`.
- Progress is saved unencrypted in the customer's browser. For sensitive questions or shared computers, use `data-resume="off"`. Typed answers are never saved, but they are in the support message the customer sends, so do not ask for passwords or card numbers.
- A typed answer is one line of at most 200 characters. It can be held to digits, or letters and digits, but not to a pattern of your own.
- The Markdown outline cannot hold translations. They stay in the JSON file, or go through the table for a translator.
- A WhatsApp button opens WhatsApp with the text filled in. The customer still has to press send.
- Very long support messages keep the typed answers and the newest steps, and drop the other old ones.
- When a link opens a guide after a typed answer, the support message says that answer was not given.
- Number boxes read `1,500` as fifteen hundred in English and as one and a half in German, by the language the customer is reading.
- The tests walk a guide in Chrome, Firefox and WebKit, the engine of Safari, on a computer. It has not been checked on a real iPhone or Android phone. Printing from inside another app's browser may not work.
- Image files on other sites, and addresses that start with `/`, are only checked by the command line tool when you add `--online` and `--root`.

## What is real and what is a stand-in

- There is no server and no account. Nothing a customer types leaves their browser unless they choose to send it.
- "Send on WhatsApp" and "Send by email" are ordinary links that open the customer's own app with the text filled in. guidetree itself is not connected to any messaging or help desk service. With `data-send` it posts the message to an address you run. That is tested with [`examples/support-receiver.js`](examples/support-receiver.js), not with a real help desk product.
- An eligibility result is worked out from what the customer typed. guidetree does not look it up in an order system. `data-known` lets your page fill in what it knows, for the customer to check.
- The sample companies, the club, the phone number and the policies are invented.
- The Hindi interface text is a first draft that still needs a native speaker's review. This includes the nine strings added in version 0.2.0.
- The Urdu and Arabic language files are drafts that no native reader has checked. They are not built in.

## Decisions made for the owner to confirm

These were chosen on the careful side when version 0.2.0 was built. Each one is easy to change.

1. **Typed answers are not saved in the browser.** Saving them would be more convenient for a returning customer, but it would put order numbers and similar text in storage, which guidetree has never done. Today a returning customer is taken back to that step and asked to type it again, and the answers they gave after it have to be given again too.
2. **A typed answer is one line, 60 characters unless the guide says otherwise, and never more than 200.** It can be held to digits, or letters and digits. A guide cannot bring its own pattern, because a badly written one can freeze the page.
3. **A typed answer cannot decide a path or a checklist item.** It only goes into the support message.
4. **"Choose all that apply" lets the customer tick nothing** unless the guide sets `min`. The step has one `next`, and a box can have its own. If several of those are ticked, the first in the list decides.
5. **The language a guide opens in comes from `data-language`, then from the page (`<html lang>`), then from the guide.** The browser's language settings are not read. A language button lets the customer change it, and that choice is saved with their progress.
6. **The readable source format is a Markdown outline, not YAML.** YAML would have needed a parser from outside, and the project has no dependencies. `convert` turns an outline into JSON and `outline` turns JSON into an outline.
7. **Right-to-left layout is built, and the Urdu and Arabic language files are drafts outside the widget,** because nobody who reads those languages has checked them.
8. **The two-language sample is the Hindi guide with its English words inside** ([`samples/wifi.hi.json`](samples/wifi.hi.json)), so that no new unchecked Hindi was needed.

## Architecture and design

guidetree has no server and no database. Everything runs in the browser, or on the guide writer's own machine. The diagrams are also in one editable file, [`docs/diagrams/guidetree.drawio`](docs/diagrams/guidetree.drawio), which opens in [draw.io](https://app.diagrams.net).

### Architecture

![Architecture: the guide writer's computer, a static web host and the customer's browser](docs/diagrams/architecture.svg)

Nothing a customer answers is sent anywhere by guidetree. The only requests the widget makes are for the guide file, its images and an optional language file. A support message leaves the browser only when the customer presses a WhatsApp, mail or phone link, and then it goes through their own app.

| Part | What it does | Code |
| --- | --- | --- |
| Embed script | Finds `data-guide` attributes, loads an optional language file and mounts the widget. Sets `window.guidetree` | `src/embed.js`, built to `dist/guidetree.min.js` |
| Widget | Draws each step inside a shadow root, handles the keyboard and focus, saves and resumes progress, builds the share and support links | `src/widget.js`, `src/style.css`, `src/dom.js` |
| Session | Walks one customer through one guide: answers, back, restart, resume, checklist ticks. No page code | `src/session.js` |
| Rules | Turn date and number rules into ranges of whole numbers, and count calendar days | `src/ranges.js`, `src/dates.js` |
| Guide reader | Safe ways to read a guide that may be half written: steps, exits, safe links and images | `src/guide.js` |
| Translations | Pick a language and swap in its words, without touching steps or rules | `src/translate.js` |
| Trail map | Draws the small map above each step from the answers so far and the ways ahead | `src/trail.js` |
| Interface text | The words on buttons and messages, in English and Hindi, and `addLanguage` | `src/strings.js`, `src/lang/` |
| Summaries | Plain text for support messages, checklists, WhatsApp and mail links | `src/summary.js` |
| Checker | The 21 checks, used by the editor and the command line tool | `src/check.js`, `src/json.js` |
| Markdown outline | Reads an outline and makes the guide object | `src/markdown.js` |
| Standalone page | Puts a guide and the widget into one HTML file | `src/page.js` |
| Command line tool | `check`, `page`, `convert`, `outline`, `words` and `add-words` | `bin/guidetree.js` |
| Visual editor | Tree, form, live preview, checks as you type, undo, download | `editor/`, built to `dist/editor.min.js` |
| Demo site and docs | The demo page, a full page player and the docs pages, served by GitHub Pages from the repository | `index.html`, `play.html`, `docs/`, `samples/` |
| Site theme | Colours, type and spacing as CSS variables, the theme switch, and the map of a whole guide | `site.css`, `site/` |
| Build | Bundles the three files in `dist/` with esbuild | `scripts/build.js` |
| Diagrams | Draws the draw.io file and the pictures in this README | `scripts/diagrams.js` |
| CI | Builds, confirms `dist/` matches the source, runs the tests on two versions of Node.js and checks the samples | `.github/workflows/test.yml` |

The session, the rules and the checker are shared. The widget and the checker read date and number rules through the same range code, so they cannot disagree about which rule applies.

### Main flows

A customer answers a step:

![Fifteen messages between customer, widget, session, rules and localStorage when a step is answered](docs/diagrams/answer-flow.svg)

A guide writer checks a guide before it goes live:

![Ten messages between guide writer, command line tool, Markdown reader, checker and files](docs/diagrams/check-flow.svg)

### Data model

There is no database. The data is one guide file, written by the guide writer, and one small record of progress in each customer's browser.

![Data model: a guide with its steps, answers, rules and items, and the saved progress in localStorage](docs/diagrams/data-model.svg)

`GUIDE` and everything under it is one JSON file. A step uses only the fields of its type: for example only a `date` or `number` step has rules, and only a `checklist` has items. [The docs](https://ragnar-lothbrok.github.io/guidetree/docs/guide-format.html) list which fields belong to which type.

Where state is kept:

| State | Where | Notes |
| --- | --- | --- |
| The guide | A JSON file on your web host, or inside a standalone page | Read once when the widget opens. Never written by the widget |
| Saved progress | The customer's `localStorage`, under `guidetree:` followed by the guide id | Answers chosen, dates and numbers entered, ticks, the language picked, and the time. Ignored after 30 days, or `resumeDays`. Not written when `resume` is off |
| Typed answers | Memory only | Gone when the page is closed |
| A link to a step | The address, as `#guidetree=` then the guide id, a slash and the step name | Holds no answers |
| Light or dark on the demo, docs and editor pages | That browser's `localStorage`, under `guidetree-theme` | Only when someone picks Light or Dark. The widget on your own site never writes it |
| The editor's draft | The guide writer's `localStorage`, under `guidetree-editor` | The guide being edited and the address its images start from |

Files read and written:

| File | Read by | Written by |
| --- | --- | --- |
| Guide, `.json` | Widget, editor, command line tool | Editor (download), `guidetree convert`, or by hand |
| Markdown outline, `.md` | Command line tool, editor | `guidetree outline`, editor, or by hand |
| Table for a translator, `.csv` | `guidetree add-words`, editor | `guidetree words`, editor; filled in by the translator |
| Language file, `.json` with `language`, `name` and `strings` | Embed script (`data-words`), `addLanguage` | By hand |
| Standalone page, `.html` | Any browser | `guidetree page`, editor |
| Images | Widget. The checker only looks whether they exist | Not written |

### Design decisions

- **No server and no database.** A guide is a static file, so it can be hosted anywhere, and no answers are collected.
- **Rules are data, never code.** A guide cannot run anything: there is no `eval`, and all text goes into the page as text nodes. A guide file from someone else is safe to open.
- **Dates are whole calendar days, not times.** "Within 30 days" then means the same thing in every time zone and across a clock change. "Today" comes from the guide's `timeZone`.
- **One range code for the widget and the checker.** Both turn a rule into a range of whole numbers, so a gap the checker cannot see cannot exist in the widget.
- **Saved progress is replayed, not trusted.** On a return visit the saved answers are answered again against the current guide and today's date. If the guide was edited or a deadline has passed, the customer stops at the last step that still holds.
- **Links cannot skip rules.** A link to a step opens the first step instead when the guide is an eligibility check, or when a later checklist depends on earlier answers.
- **Typed text is never stored.** It is kept in memory for the support message only.
- **Translations hold words only.** Steps, rules and addresses exist once, so two languages can never follow different rules.
- **The widget lives in a shadow root.** The page's styles do not leak in, the widget's styles do not leak out, and it works under a strict content security policy.
- **The built files are committed.** A site can use `dist/guidetree.min.js` without a build step, and CI fails if it does not match the source.

## Is there something similar?

[html-decision-tree](https://github.com/zorkow/html-decision-tree) is an accessible library that shows a decision tree from JSON, and its README says it was tested with the major screen readers. If you only need yes/no and multiple choice questions, look at it first. guidetree adds date and number rules, checklists, typed answers, saved progress, support messages, translations, a checker and an editor. It shares no code with it.

## Work on it

```sh
git clone https://github.com/ragnar-lothbrok/guidetree
cd guidetree
npm ci
npm run build             # writes dist/
npm test                  # every test suite; needs the build and Chrome
npm run check -- --strict # runs the checker on the samples
npm run diagrams          # draws docs/diagrams again
npm run serve             # the site, at http://127.0.0.1:4717
```

| Folder | What is in it |
| --- | --- |
| `src/` | The rules, the session and the checker (no page code), plus `widget.js`, which draws the widget |
| `src/lang/` | Interface text, one file for each language |
| `editor/` | The visual editor |
| `bin/` | The command line tool |
| `samples/` | Five invented guides, one of them also as a Markdown outline and one in two languages, and their images |
| `languages/` | Draft interface text for Urdu and Arabic, not checked and not built in |
| `examples/` | A small receiver to try the "Send to support" button with |
| `docs/` | The documentation pages |
| `test/` | Thirteen test suites, listed in [CONTRIBUTING.md](CONTRIBUTING.md) |
| `site.css`, `site/` | The trail-map theme of the demo, docs and editor: variables, theme switch, map, font |
| `dist/` | The built files. They are committed, and CI checks that they match the source |
| `index.html`, `play.html` | The demo page, and a page that shows any guide on this site full screen |

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to propose a change.

## Licence

MIT. The companies, the club and the contact details in the samples are made up.

The headings on the demo, docs and editor pages use the National Park font, which is included under the [SIL Open Font License](site/national-park-LICENSE.txt). The widget does not include it. It uses the font of your page.
