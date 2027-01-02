// Takes the pictures in docs/images from the samples, in Chrome. Run "npm run serve" first.
import { chromium } from 'playwright-core';

const site = process.env.SITE || 'http://127.0.0.1:4717';
const browser = await chromium.launch({ channel: 'chrome' });
const open = async (path, width, height) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, locale: 'en-GB' });
  await page.goto(site + path);
  return page;
};
const question = await open('/play.html?guide=samples/wifi.json', 420, 640);
await question.getByRole('heading', { level: 2 }).first().waitFor();
await question.screenshot({ path: 'docs/images/question.png' });
const editor = await open('/editor/#sample=printer', 1400, 860);
await editor.locator('#tree').getByText('What do you see?').first().click();
await editor.screenshot({ path: 'docs/images/editor.png' });
await browser.close();
