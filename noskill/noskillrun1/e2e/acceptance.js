// End-to-end check of acceptance criteria 2, 3 and 6 in the local web version.
// Prerequisites: backend on :4000 and the web app on :8081 (see README), then
//   cd e2e && npm install && npm run setup && npm test
const { chromium } = require('playwright');
const APP = process.env.APP_URL ?? 'http://localhost:8081';
const API = process.env.API_URL ?? 'http://localhost:4000';
const email = `e2e-${Date.now()}@example.com`;
const log = (...a) => console.log('•', ...a);

async function expectText(p, text, timeout = 8000) {
  await p.getByText(text, { exact: false }).first().waitFor({ timeout });
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 430, height: 932 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  p.on('dialog', (d) => d.accept());
  const tid = (id) => p.getByTestId(id);

  await p.goto(APP, { waitUntil: 'networkidle' });

  // --- sign up (online) ---
  await p.goto(APP + '/settings');
  await tid('go-sign-in').click();
  await tid('switch-signup').click();
  await tid('auth-email').fill(email);
  await tid('auth-password').fill('correct-horse-1');
  await tid('auth-submit').click();
  await expectText(p, `Signed in as ${email}`);
  log('signed up', email);

  // --- create template (FR-3/4) ---
  await p.getByRole('tab', { name: 'Templates' }).or(p.getByText('Templates').last()).first().click();
  await tid('new-template-name').fill('Push day');
  await tid('create-template').click();
  await tid('template-add-exercise').click();
  await tid('exercise-search').fill('bench');
  await tid('pick-Bench Press').click();
  await tid('template-add-exercise').click();
  await tid('exercise-search').fill('overhead');
  await tid('pick-Overhead Press').click();
  await expectText(p, '2. Overhead Press');
  log('template created with 2 exercises');
  
  // --- go offline and do the workout (criterion 2) ---
  await ctx.setOffline(true);
  await p.getByText('Start workout').last().click();
  await p.waitForURL('**/workout');
  await expectText(p, 'First time doing this exercise');
  // bench: set 1 = 60 x 8, add set (copies), complete both
  const first = p.locator('[data-testid="weight-1"]').first();
  await first.fill('60');
  await p.locator('[data-testid="reps-1"]').first().fill('8');
  await p.getByText('Add set').first().click();
  await p.locator('[data-testid="complete-1"]').first().click();
  await p.locator('[data-testid="complete-2"]').first().click();
  // overhead press: 40 x 5
  await p.locator('[data-testid="weight-1"]').nth(1).fill('40');
  await p.locator('[data-testid="reps-1"]').nth(1).fill('5');
  await p.locator('[data-testid="complete-1"]').nth(1).click();

  // crash-safety (FR-13): the unfinished workout is already written to device storage
  const stored = await p.evaluate(() => localStorage.getItem('liftlog:v1:active'));
  if (!stored || !stored.includes('"weight":60')) throw new Error('active workout not persisted');
  log('active workout persisted to local storage while offline');

  await tid('finish-workout-bottom').click();
  await p.waitForURL('**/history/**');
  await expectText(p, 'Set 1: 60 kg × 8 ✓');
  log('workout finished offline and shown in history');

  // back online (the dev server cannot serve page loads while offline)
  await ctx.setOffline(false);
  await p.goto(APP + '/stats', { waitUntil: 'networkidle' });
  await expectText(p, 'Avg. duration');
  log('statistics visible');

  // --- sync after back online ---
  await p.goto(APP + '/settings', { waitUntil: 'networkidle' });
  await tid('sync-now').click();
  await expectText(p, 'Last synced');
  log('synced');

  // --- second device: sign in, data appears (NFR-31) ---
  const ctx2 = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p2 = await ctx2.newPage();
  p2.on('dialog', (d) => d.accept());
  await p2.goto(APP + '/account', { waitUntil: 'networkidle' });
  await p2.getByTestId('auth-email').fill(email);
  await p2.getByTestId('auth-password').fill('correct-horse-1');
  await p2.getByTestId('auth-submit').click();
  await p2.waitForTimeout(1500);
  await p2.goto(APP + '/history', { waitUntil: 'networkidle' });
  await expectText(p2, 'Push day');
  log('second device sees the workout after sign-in');
  await p2.goto(APP + '/templates', { waitUntil: 'networkidle' });
  await expectText(p2, 'Bench Press, Overhead Press');
  log('second device sees the template');

  // --- repeat exercise: previous results shown & prefilled (criterion 3) ---
  await p.goto(APP + '/', { waitUntil: 'networkidle' });
  await tid('start-template-Push day').click();
  await p.waitForURL('**/workout');
  await expectText(p, 'Last time');
  const w1 = await p.locator('[data-testid="weight-1"]').first().inputValue();
  const r1 = await p.locator('[data-testid="reps-1"]').first().inputValue();
  const setsCount = await p.locator('[data-testid="weight-2"]').count();
  if (w1 !== '60' || r1 !== '8' || setsCount < 1) throw new Error(`prefill wrong: ${w1} ${r1} ${setsCount}`);
  log('previous results shown and pre-filled (60 x 8, 2 sets)');
  // beat the record -> PR badge (FR-20)
  await p.locator('[data-testid="weight-1"]').first().fill('62.5');
  await p.locator('[data-testid="complete-1"]').first().click();
  await p.getByText('PR', { exact: true }).first().waitFor({ timeout: 8000 });
  log('PR badge shown');
  await tid('discard-workout').click();
  await p.waitForURL(APP + '/');
  await expectText(p, 'Workout discarded');
  log('discard with undo toast');

  // --- kg/lb (FR-33) ---
  await p.goto(APP + '/settings', { waitUntil: 'networkidle' });
  await p.getByRole('radio', { name: 'lb' }).click();
  await p.goto(APP + '/history', { waitUntil: 'networkidle' });
  await p.getByText('Push day').first().click();
  await expectText(p, '132.3 lb × 8');
  log('unit switch to lb works');

  // --- exercise progress page ---
  await p.getByRole('link', { name: 'Bench Press' }).last().click();
  await expectText(p, 'A prediction appears once you have at least 4 sessions');
  log('prediction hidden with too little data (FR-29)');

  // --- delete account (FR-35) ---
  await p.goto(APP + '/settings', { waitUntil: 'networkidle' });
  await tid('delete-account').click();
  await expectText(p, 'You are using LiftLog without an account');
  const login = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'correct-horse-1' }) });
  if (login.status !== 401) throw new Error('account still exists');
  log('account deleted end to end');

  const unexpected = errs.filter((e) => !e.includes('ERR_INTERNET_DISCONNECTED'));
  console.log(unexpected.length ? 'CONSOLE ERRORS:\n' + unexpected.join('\n') : 'ALL ACCEPTANCE CHECKS PASSED');
  await b.close();
})().catch((e) => {
  console.error('E2E FAILED:', e.message);
  process.exit(1);
});
