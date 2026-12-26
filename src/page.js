import { text } from './guide.js';

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** One HTML file with the guide and the widget inside. Images keep their own addresses. */
export function buildPage(guide, widgetSource) {
  // "<" never appears in the data, so the guide cannot close the script tag early.
  const data = JSON.stringify(guide).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const code = widgetSource.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  return `<!doctype html>
<html lang="${escapeHtml(text(guide.language) || 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(text(guide.title))}</title>
<style>body{margin:0;padding:16px;font:17px/1.5 system-ui,sans-serif;background:#eef2ee}main{max-width:640px;margin:0 auto}</style>
</head>
<body>
<main>
<script type="application/json" id="guide">${data}</script>
<script data-guide="#guide">${code}</script>
</main>
</body>
</html>
`;
}
