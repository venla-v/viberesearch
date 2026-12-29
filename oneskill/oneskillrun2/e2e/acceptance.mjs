/**
 * Browser walkthrough of the acceptance criteria (section 7) against the local web app.
 * Prerequisites: server running with its output written to ../server/server.log
 * (npm start > server.log 2>&1) and the web app on http://localhost:8081.
 * Run: cd e2e && npm install && npx playwright install chromium && npm test
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
mkdirSync('screenshots', { recursive: true });
const URL = process.env.APP_URL ?? 'http://localhost:8081';
const API = process.env.API_URL ?? 'http://localhost:4000';
const b = await chromium.launch({ args: ['--no-sandbox'] });
const errs = [];
async function newPage() {
  const ctx = await b.newContext({ viewport: { width: 420, height: 900 } });
  const p = await ctx.newPage();
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  p.on('dialog', (d) => { console.log('  dialog:', d.message().split('\n')[0]); d.accept(); });
  return { ctx, p };
}
const step = (m) => console.log('STEP', m);
const tab = (p, name) => p.getByRole('tab', { name }).or(p.getByRole('link', { name })).first().click();
const email = `e2e${Date.now()}@example.com`;

const { ctx, p } = await newPage();
await p.goto(URL);
await p.getByText('Start empty workout').waitFor({ timeout: 60000 });
step('go offline'); await ctx.setOffline(true);

step('create template');
await p.getByRole('button', { name: 'New template' }).click();
await p.getByLabel('Template name').fill('Push day');
await p.getByRole('button', { name: 'Add exercise' }).click();
await p.getByLabel('Search').fill('bench');
await p.getByRole('button', { name: 'Bench Press, Chest' }).click();
await p.getByRole('heading', { name: 'Bench Press' }).first().waitFor();
await p.screenshot({ path: 'screenshots/01-template.png' });

step('start workout offline');
await p.getByRole('button', { name: 'Start workout' }).click();
await p.getByText('Elapsed').last().waitFor();
for (const n of [1, 2]) {
  await p.getByLabel(`Set ${n} weight in kg`, { exact: true }).fill('60');
  await p.getByLabel(`Set ${n} reps`, { exact: true }).fill('8');
  await p.getByRole('checkbox', { name: `Mark set ${n} done` }).click();
}
await p.getByRole('button', { name: 'Delete set 3' }).click();
await p.screenshot({ path: 'screenshots/02-workout.png', fullPage: true });
await p.getByRole('button', { name: 'Finish' }).last().click();
await p.getByText(/Duration/).last().waitFor();
await p.screenshot({ path: 'screenshots/03-finished.png' });

step('history');
await p.goBack().catch(() => {});
await tab(p, 'History');
await p.getByText(/Push day ·/).first().waitFor();
await p.screenshot({ path: 'screenshots/04-history.png' });

step('repeat: previous results');
await tab(p, 'Workout');
await p.getByRole('button', { name: 'Start Push day' }).click();
await p.getByText(/Last time/).waitFor();
const v = await p.getByLabel('Set 1 weight in kg', { exact: true }).inputValue();
const r = await p.getByLabel('Set 1 reps', { exact: true }).inputValue();
console.log('  prefilled set1:', v, r, '| last-time text:', await p.getByText(/Last time/).innerText());
await p.screenshot({ path: 'screenshots/05-repeat.png', fullPage: true });
await p.getByRole('button', { name: 'Discard workout' }).click();
await p.getByRole('button', { name: 'Start empty workout' }).waitFor();

step('stats');
await tab(p, 'Statistics');
await p.getByText(/workouts? in this period/).waitFor();
console.log('  ', await p.getByText(/workouts? in this period/).innerText(), '|', await p.getByText(/sets · \d+ reps/).innerText());
await p.screenshot({ path: 'screenshots/06-stats.png', fullPage: true });

step('online + sign up');
await ctx.setOffline(false);
await tab(p, 'Settings');
await p.getByRole('button', { name: 'Create account' }).first().click();
await p.getByLabel('Email').fill(email);
await p.getByLabel(/^Password/).fill('password123');
await p.getByRole('button', { name: 'Create account' }).last().click();
await p.getByText(/Signed in as/).waitFor({ timeout: 20000 });
await p.getByText(/Synced/).waitFor({ timeout: 20000 });
await p.screenshot({ path: 'screenshots/07-signed-in.png', fullPage: true });

step('second device signs in and sees the workout');
const d2 = await newPage();
await d2.p.goto(URL);
await d2.p.getByText('Start empty workout').waitFor({ timeout: 60000 });
await tab(d2.p, 'Settings');
await d2.p.getByRole('button', { name: 'Sign in' }).first().click();
await d2.p.getByLabel('Email', { exact: true }).fill(email);
await d2.p.getByLabel('Password', { exact: true }).fill('password123');
await d2.p.getByRole('button', { name: 'Sign in' }).last().click();
await d2.p.getByText(/Signed in as/).waitFor({ timeout: 20000 });
await tab(d2.p, 'History');
await d2.p.getByText(/Push day ·/).first().waitFor({ timeout: 20000 });
await tab(d2.p, 'Workout');
await d2.p.getByText('Push day').first().waitFor();
await d2.p.screenshot({ path: 'screenshots/08-device2.png' });

step('forgot password via emailed code (console mailer)');
const d3 = await newPage();
await d3.p.goto(URL);
await d3.p.getByRole('button', { name: 'Start empty workout' }).waitFor({ timeout: 60000 });
await tab(d3.p, 'Settings');
await d3.p.getByRole('button', { name: 'Sign in' }).first().click();
await d3.p.getByRole('button', { name: 'Forgot password?' }).click();
await d3.p.getByRole('button', { name: 'Send reset code' }).waitFor(); await d3.p.waitForTimeout(500);
await d3.p.getByLabel('Email', { exact: true }).filter({ visible: true }).fill(email);
await d3.p.getByRole('button', { name: 'Send reset code' }).click();
await d3.p.getByLabel('Reset code').waitFor();
const fs = await import('node:fs');
await new Promise((r) => setTimeout(r, 500));
const log = fs.readFileSync(process.env.SERVER_LOG ?? '../server/server.log', 'utf8');
const code = [...log.matchAll(/code is: (\w+)/g)].at(-1)[1];
await d3.p.getByLabel('Reset code').fill(code);
await d3.p.getByLabel(/New password/).fill('newpassword456');
await d3.p.getByRole('button', { name: 'Set new password' }).click();
await d3.p.getByText(/Signed in as/).waitFor({ timeout: 20000 });
console.log('  password reset OK with code', code);

step('device 2 was signed out by the password change (NFR-22)');
await tab(d2.p, 'Settings');
await d2.p.getByRole('button', { name: 'Sync now' }).click();
await d2.p.getByRole('button', { name: 'Create account' }).first().waitFor({ timeout: 20000 });
console.log('  device 2 now shows guest view');

step('export + delete account');
const dl = d3.p.waitForEvent('download');
await d3.p.getByRole('button', { name: 'Export workouts (CSV)' }).click();
const file = await dl;
const csvPath = 'test-results-export.csv';
await file.saveAs(csvPath);
console.log('  CSV:', fs.readFileSync(csvPath, 'utf8').split('\r\n').slice(0, 2).join(' || '));
await d3.p.getByRole('button', { name: 'Delete account' }).click();
await d3.p.getByLabel('Enter your password to confirm').fill('newpassword456');
await d3.p.getByRole('button', { name: 'Delete account' }).last().click();
await d3.p.getByRole('button', { name: 'Create account' }).first().waitFor({ timeout: 20000 });
const res = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'newpassword456' }) });
console.log('  login after deletion ->', res.status);
console.log('E2E OK');
console.log('ERRORS', errs);
await b.close();
