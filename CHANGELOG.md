# Changelog

## After version 0.2.0

These are in the files on `main` and on the website. They are not in a tagged version yet, so a command that ends in `#v0.2.0` does not have them. Leave `#v0.2.0` out to get them.

- A ticked box in a "choose all that apply" step can lead to a step of its own, with a rule and a reason.
- A typed answer can be held to digits, or to letters and digits (`format`), and to a shortest length (`minLength`).
- Numbers are read the way the customer's language writes them, decimal commas and other digits included.
- Your page can fill in answers it already knows (`data-known`). The customer checks them before going on.
- A "Send to support" button can hand the message to your own help desk (`data-send`).
- `guidetree outline`, and a button in the editor, write a guide as a Markdown outline.
- `guidetree words` and `add-words`, and the editor, make a table for a translator and put it back.
- `guidetree check` can look up images on your site's root (`--root`) and on the web (`--online`).
- The editor can copy a step and find a step by its words.
- The Hindi sample holds its English words too. Draft interface files for Urdu and Arabic are in `languages/`. Nobody has checked those yet.
- The language a customer picks is remembered with their progress.
- A trail map above each step shows the way walked so far, and the pages have a new design with light and dark themes.

## 0.2.0

- Typed answers, "choose all that apply", several languages in one guide file, right-to-left layout, and guides written as a Markdown outline.
