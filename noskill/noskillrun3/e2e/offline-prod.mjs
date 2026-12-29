import { chromium } from 'playwright';
const fails = [];
const check = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`);
  if (!ok) fails.push(msg);
};
const BASE = process.env.BASE ?? 'http://localhost:8082';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(
  () => navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true),
  null,
  { timeout: 15000 },
);
await page.reload({ waitUntil: 'networkidle' }); // now controlled by SW
check(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page');
await ctx.setOffline(true);
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.getByTestId('start-empty').click();
await page.getByTestId('add-exercise').click();
await page.getByTestId('exercise-bi-squat').click();
await page.getByTestId('add-selected').click();
await page.getByRole('textbox', { name: 'Set 1 weight in kg' }).fill('100');
await page.getByRole('textbox', { name: 'Set 1 reps' }).fill('5');
await page.getByRole('checkbox', { name: 'Mark set 1 as completed' }).click();
// simulate closing the app: new page, still offline
await page.close();
const page2 = await ctx.newPage();
await page2.goto(BASE + '/workout', { waitUntil: 'load' });
await page2.waitForTimeout(1500);
check(
  (await page2.getByRole('textbox', { name: 'Set 1 weight in kg' }).inputValue()) === '100',
  'app reopens offline with the workout in progress',
);
await page2.getByTestId('finish-workout').click();
await page2.waitForTimeout(800);
await page2.getByRole('button', { name: 'Finish without them' }).click({ timeout: 5000 });
await page2.waitForTimeout(500);
check((await page2.getByText(/1 sets/).count()) > 0, 'finished offline workout saved to history');

check(errors.length === 0, 'no uncaught page errors');
await browser.close();
if (fails.length) {
  console.error(`${fails.length} check(s) failed`);
  process.exit(1);
}
