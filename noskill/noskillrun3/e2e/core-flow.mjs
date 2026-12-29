import { chromium } from 'playwright';
const fails = [];
const check = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`);
  if (!ok) fails.push(msg);
};
const BASE = process.env.BASE ?? 'http://localhost:8081';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('dialog', (d) => d.accept());
const shot = (n) => page.screenshot({ path: `screenshots/${n}.png` });
const step = (s) => console.log('STEP', s);
const tid = (id) => page.getByTestId(id);

await page.goto(BASE, { waitUntil: 'networkidle', timeout: 120000 });

step('create template');
await page
  .getByRole('tab', { name: /Templates/ })
  .click()
  .catch(async () => page.getByText('Templates', { exact: true }).last().click());
await tid('new-template').click();
await page.getByRole('textbox', { name: 'Template name' }).fill('Push day');
await page.getByRole('button', { name: 'Save' }).click();
await tid('template-add-exercise').click();
await tid('exercise-search').fill('bench');
await tid('exercise-bi-bench-press').click();
await tid('exercise-search').fill('');
await page.getByRole('button', { name: 'Shoulders' }).click();
await tid('exercise-bi-overhead-press').click();
await tid('add-selected').click();
await page.waitForTimeout(500);
await page.getByRole('textbox', { name: 'Target weight (kg)' }).first().fill('60');
await page.getByRole('textbox', { name: 'Target reps' }).first().fill('8');
await shot('01-template');

step('go offline, start workout from template');
await ctx.setOffline(true);
await page.getByRole('button', { name: 'Start', exact: true }).click();
await page.waitForTimeout(500);
await shot('02-workout');
// complete all 3 bench sets (pre-filled 60x8), change one value
const w1 = page.getByRole('textbox', { name: 'Set 1 weight in kg' }).first();
await w1.fill('62.5');
for (let i = 1; i <= 3; i++)
  await page
    .getByRole('checkbox', { name: `Mark set ${i} as completed` })
    .first()
    .click();
// overhead press: type values, complete one set
await page.getByRole('textbox', { name: 'Set 1 weight in kg' }).nth(1).fill('40');
await page.getByRole('textbox', { name: 'Set 1 reps' }).nth(1).fill('6');
await page.getByRole('checkbox', { name: 'Mark set 1 as completed' }).nth(1).click();
await shot('03-logged');

step('reload while offline-capable: persisted active workout (FR-13)');
await ctx.setOffline(false);
await page.reload({ waitUntil: 'networkidle' });
await ctx.setOffline(true);
await page.waitForTimeout(800);
const v = await page.getByRole('textbox', { name: 'Set 1 weight in kg' }).first().inputValue();
check(v === '62.5', 'active workout survives reload (FR-13)');

step('finish');
await tid('finish-workout').click();
await page.getByRole('button', { name: 'Finish without them' }).click();
await page.waitForTimeout(500);
await page.getByRole('button', { name: 'OK' }).click();
await shot('04-finished');

step('second workout: previous results shown + prefilled');
await page.waitForTimeout(800);
await shot('04b-past');
await page.goBack();
await page.waitForTimeout(800);
await page.getByText('Workout', { exact: true }).last().click();
await page.waitForTimeout(500);
await shot('05-home-offline');
await tid('start-empty').click();
await tid('add-exercise').click();
await tid('exercise-search').fill('bench press');
await tid('exercise-bi-bench-press').click();
await tid('add-selected').click();
await page.waitForTimeout(500);
const lastTime = await page
  .getByText(/Last time/)
  .first()
  .textContent();
check(/62\.5 kg/.test(lastTime ?? ''), `previous results shown (FR-18): ${lastTime}`);
const pre = await page.getByRole('textbox', { name: 'Set 1 weight in kg' }).first().inputValue();
const pre2 = await page.getByRole('textbox', { name: 'Set 2 weight in kg' }).first().inputValue();
check(pre === '62.5' && pre2 === '60', 'new sets pre-filled from last time (FR-19)');
await shot('06-prev');
await page.getByRole('checkbox', { name: 'Mark set 1 as completed' }).first().click();
await page
  .getByRole('button', { name: /Increase Weight Set 2/ })
  .first()
  .click();
await page.getByRole('checkbox', { name: 'Mark set 2 as completed' }).first().click();
await shot('07-pr');
await tid('finish-workout').click();
await page.getByRole('button', { name: 'Finish without them' }).click();
await page.getByRole('button', { name: 'OK' }).click();

step('history + stats');
await page.waitForTimeout(600);
await page.getByRole('link', { name: /back/i }).first().click();
await page.waitForTimeout(600);
await page.getByText('History', { exact: true }).last().click();
await page.waitForTimeout(500);
await shot('08-history');
await page.getByText('Statistics', { exact: true }).last().click();
await page.waitForTimeout(800);
await tid('bodyweight-input').fill('81.4');
await tid('bodyweight-save').click();
await shot('09-stats');

step('online: create account and sync');
await ctx.setOffline(false);
await page.getByText('Settings', { exact: true }).last().click();
await tid('create-account').click();
const email = `e2e${Date.now()}@example.com`;
await tid('auth-email').fill(email);
await tid('auth-password').fill('supersecret1');
await tid('auth-submit').click();
await page.waitForTimeout(3000);
await shot('10-account');
const body = await page.locator('body').innerText();
check(body.includes(`Signed in as ${email}`) && /Last synced/.test(body), 'account created and synced');

// verify on "another device" via API
const login = await (
  await fetch((process.env.API ?? 'http://localhost:4000') + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'supersecret1' }),
  })
).json();
const pull = await (
  await fetch((process.env.API ?? 'http://localhost:4000') + '/api/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
    body: JSON.stringify({ since: 0, changes: [] }),
  })
).json();
check(pull.changes.filter((c) => c.type === 'workout').length === 2, 'offline workouts reached the server after sync');

check(!errors.some((e) => e.startsWith('PAGEERROR')), 'no uncaught page errors');
await browser.close();
if (fails.length) {
  console.error(`${fails.length} check(s) failed`);
  process.exit(1);
}
