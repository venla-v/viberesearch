import { chromium } from 'playwright';
// Runs the section 7 acceptance flow against the local web app (backend + Expo web must be running).
const URL = process.env.APP_URL ?? 'http://localhost:8081';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 430, height: 932 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', e => errs.push('pageerror: ' + e.message));
p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const step = async (name, fn) => { try { await fn(); console.log('✔', name); } catch (e) { console.log('✘', name, e.message.split('\n')[0]); await p.screenshot({ path: `fail-${name.replace(/\W+/g,'_')}.png` }); throw e; } };
const tab = async (name) => { for (let i = 0; i < 3 && !(await p.getByRole('tab', { name: new RegExp(name) }).or(p.getByRole('link', { name: new RegExp(name) })).first().isVisible()); i++) { await p.getByRole('button', { name: /^Back$|go back/i }).first().click(); await p.waitForTimeout(500); } const t = p.getByRole('tab', { name: new RegExp(name) }); await (await t.count() ? t : p.getByRole('link', { name: new RegExp(name) })).first().click(); };
const btn = (name) => p.getByRole('button', { name, exact: true });

await p.goto(URL, { waitUntil: 'networkidle' });
// Go offline for the workout part (acceptance criterion 2).
await ctx.setOffline(true);

await step('create template', async () => {
  await btn('New template').click();
  await p.getByLabel('Template name').fill('Push day');
  await btn('Add exercise').click();
  await p.getByPlaceholder('Search exercises').fill('bench');
  await p.getByRole('button', { name: /^Bench Press, Chest/ }).click();
  await btn('Add exercise').click();
  await p.getByPlaceholder('Search exercises').fill('overhead');
  await p.getByRole('button', { name: /^Overhead Press/ }).click();
  await p.getByText('2. Overhead Press').waitFor();
  await btn('Done').click();
  await p.getByText('Bench Press · Overhead Press').waitFor();
});

await step('start workout from template and log sets', async () => {
  await btn('Start: Push day').click();
  await p.getByText('First time doing this exercise.').first().waitFor();
  const w = p.getByLabel('Bench Press, Set 1, Weight kg');
  await w.fill('60');
  await p.getByLabel('Bench Press, Set 1, Reps').fill('8');
  await p.getByLabel('Bench Press, Set 2, Weight kg').fill('60');
  await p.getByLabel('Bench Press, Set 2, Reps').fill('8');
  const checks = p.getByRole('checkbox', { name: 'Mark set 1 as done' });
  await checks.first().click();
  await p.getByRole('checkbox', { name: 'Mark set 2 as done' }).first().click();
  await p.screenshot({ path: 'workout.png', fullPage: true });
});

await step('active workout survives reload (FR-13)', async () => {
  await p.reload({ waitUntil: 'load' }).catch(() => {});
  // offline reload is not possible with the dev server; go online briefly just for reload
});

await ctx.setOffline(false);
await p.goto(URL + '/workout', { waitUntil: 'networkidle' });
await ctx.setOffline(true);
await step('resume after reload keeps values', async () => {
  await p.getByLabel('Bench Press, Set 1, Weight kg').waitFor();
  const v = await p.getByLabel('Bench Press, Set 1, Weight kg').inputValue();
  if (v !== '60') throw new Error('weight lost: ' + v);
  const checked = await p.getByRole('checkbox', { name: 'Mark set 1 as done' }).first().getAttribute('aria-checked');
  if (checked !== 'true') throw new Error('completed flag lost');
});

await step('finish workout offline', async () => {
  await btn('Finish').last().click();
  await p.getByText(/not marked as done and will not be saved/).waitFor();
  await p.getByRole('alert').getByRole('button', { name: 'Finish' }).click();
  await p.getByText('Edit workout').or(p.getByLabel('Workout name')).first().waitFor();
});

await step('history shows the workout', async () => {
  await tab('History');
  await p.getByText('Bench Press ×2').waitFor();
});

await step('previous results shown and pre-filled when repeating (FR-18/19)', async () => {
  await tab('Workout');
  await btn('Start: Push day').click();
  await p.getByText(/Last time .*60×8, 60×8 kg/).waitFor();
  const v = await p.getByLabel('Bench Press, Set 1, Weight kg').inputValue();
  const r = await p.getByLabel('Bench Press, Set 1, Reps').inputValue();
  if (v !== '60' || r !== '8') throw new Error(`prefill ${v}/${r}`);
  await p.screenshot({ path: 'repeat.png', fullPage: true });
  await btn('Discard workout').click();
  await p.getByRole('alert').getByRole('button', { name: 'Discard workout' }).click();
});

await step('stats show the workout', async () => {
  await tab('Stats');
  await p.getByText('1 workouts in this period').waitFor();
  await p.getByText('2 sets · 16 reps').first().waitFor();
  await p.screenshot({ path: 'stats.png', fullPage: true });
});

await ctx.setOffline(false);
const email = `e2e${Date.now()}@example.com`;
await step('create account and sync', async () => {
  await p.goto(URL + '/account');
  await btn('No account? Create one').click();
  await p.getByLabel('Email', { exact: true }).fill(email);
  await p.getByLabel('Password', { exact: true }).fill('supersecret1');
  await btn('Create account').click();
  await p.getByText(`Signed in as ${email}`).waitFor();
  await p.getByText(/Last synced/).waitFor({ timeout: 15000 });
});

await step('second device signs in and sees data', async () => {
  const ctx2 = await b.newContext({ viewport: { width: 430, height: 932 } });
  const q = await ctx2.newPage();
  await q.goto(URL + '/account', { waitUntil: 'networkidle' });
  await q.getByLabel('Email', { exact: true }).fill(email);
  await q.getByLabel('Password', { exact: true }).fill('supersecret1');
  await q.getByRole('button', { name: 'Sign in', exact: true }).click();
  await q.getByText(/Signed in as/).waitFor({ timeout: 15000 });
  await q.waitForTimeout(1500);
  await q.goto(URL + '/history');
  await q.getByText('Bench Press ×2').waitFor({ timeout: 15000 });
  await q.goto(URL + '/');
  await q.getByText('Push day').first().waitFor();
  await q.goto(URL + '/stats');
  await q.getByText('1 workouts in this period').waitFor();
  await ctx2.close();
});

await step('sample data + prediction', async () => {
  await p.goto(URL + '/settings');
  await btn('Load sample data (12 weeks)').click();
  await p.goto(URL + '/stats');
  await p.getByRole('radio', { name: 'Bench Press' }).last().click();
  await p.getByText(/In 8 weeks: about/).waitFor();
  await p.screenshot({ path: 'prediction.png', fullPage: true });
});

await step('delete account', async () => {
  await p.goto(URL + '/settings');
  await btn('Delete account').click();
  await p.getByRole('alert').getByLabel('Password', { exact: true }).fill('supersecret1');
  await p.getByRole('alert').getByRole('button', { name: 'Delete account' }).click();
  await p.getByText('Not signed in.', { exact: false }).first().waitFor();
});

console.log(errs.length ? 'ERRORS:\n' + [...new Set(errs)].join('\n') : 'no page errors');
await b.close();
