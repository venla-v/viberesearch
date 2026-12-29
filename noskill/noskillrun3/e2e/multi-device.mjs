import { chromium } from 'playwright';
const fails = [];
const check = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`);
  if (!ok) fails.push(msg);
};
const BASE = process.env.BASE ?? 'http://localhost:8081';
const browser = await chromium.launch();
const email = `multi${Date.now()}@example.com`;
async function device() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(BASE + '/settings', { waitUntil: 'networkidle' });
  return page;
}
// Device A: demo data, create account
const a = await device();
await a.getByTestId('load-demo').click();
await a.getByTestId('create-account').click();
await a.getByTestId('auth-email').fill(email);
await a.getByTestId('auth-password').fill('password123');
await a.getByTestId('auth-submit').click();
await a.waitForTimeout(3000);
// Device B: sign in, sees history
const b = await device();
await b.getByTestId('sign-in').click();
await b.getByTestId('auth-email').fill(email);
await b.getByTestId('auth-password').fill('password123');
await b.getByTestId('auth-submit').click();
await b.waitForTimeout(3000);
await b.getByText('History', { exact: true }).last().click();
await b.waitForTimeout(800);
check((await b.getByText(/Full body/).count()) > 10, 'second device sees synced history (NFR-31)');
// Device B deletes account
await b.getByText('Settings', { exact: true }).last().click();
await b.getByTestId('delete-account').click();
await b.getByRole('button', { name: 'Delete account and data' }).click();
await b.waitForTimeout(1500);
check((await b.getByTestId('create-account').count()) === 1, 'signed out after account deletion');
await b.getByText('History', { exact: true }).last().click();
check((await b.getByText(/No finished workouts yet/).count()) === 1, 'local data removed after deletion');
const login = await fetch((process.env.API ?? 'http://localhost:4000') + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password: 'password123' }),
});
check(login.status === 401, 'account no longer exists on server (FR-35)');
// Device A: next sync gets 401 -> session expired message
await a.reload({ waitUntil: 'networkidle' });
await a.waitForTimeout(2500);
check((await a.getByText(/session has expired/).count()) === 1, 'other device notices revoked session');
await browser.close();
if (fails.length) {
  console.error(`${fails.length} check(s) failed`);
  process.exit(1);
}
