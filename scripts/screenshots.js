// Takes the pictures in docs/screenshots and the preview picture for shared links, in Chrome.
// Run "npm run serve" first.
import { chromium } from 'playwright-core';

const site = process.env.SITE || 'http://127.0.0.1:4717';
const browser = await chromium.launch({ channel: 'chrome' });
async function open(path, width, height, colorScheme = 'light', deviceScaleFactor = 2) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, colorScheme, locale: 'en-GB', reducedMotion: 'reduce' });
  await page.goto(site + path);
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const walk = async (page, far) => {
  await page.getByRole('button', { name: /Red or blinking/ }).click();
  if (far) await page.getByRole('button', { name: /Still red or blinking/ }).click();
  await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
};
const shot = (page, name) => page.screenshot({ path: `docs/screenshots/${name}.png` });

for (const [name, scheme] of [['desktop-light', 'light'], ['desktop-dark', 'dark']]) {
  const page = await open('/', 1440, 1290, scheme, 1.5);
  await walk(page);
  await shot(page, name);
}
await shot(await open('/', 360, 760), 'phone');
const question = await open('/play.html?guide=samples/wifi.json', 420, 740);
await question.getByRole('button', { name: /No lights/ }).waitFor();
await shot(question, 'question');
const editor = await open('/editor/#sample=printer', 1400, 860, 'light', 1.5);
await editor.locator('#tree').getByText('What do you see?').first().click();
await shot(editor, 'editor');

// 1200 x 630: the headline beside the map of a guide that somebody is walking.
const social = await open('/', 1200, 630, 'light', 1);
await walk(social, true);
await social.addStyleTag({ content: `.bar nav,.trails,.hero .demo,.guide,footer,.map-head,.small{display:none!important}
  main{max-width:none;padding:26px 44px}.hero{display:block!important}h1{font-size:66px}.intro{display:grid;grid-template-columns:1.1fr 1fr;gap:40px;align-items:end}.lead{font-size:24px;color:var(--ink)}
  .map{margin-top:24px}.map-box{padding:0;overflow:hidden}.map-box svg{width:100%;height:330px}.logo{font-size:30px}` });
await social.screenshot({ path: 'docs/social.png' });
await browser.close();
