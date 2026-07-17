#!/usr/bin/env node
// E2E smoke test: serves the production build on :3111 and drives it with the
// system Chrome (playwright-core, no bundled browser download). The browser
// context is fresh, so it never touches real data in your own profile.
//
//   npm run e2e              # next build, then test
//   npm run e2e -- --skip-build   # reuse the existing .next build
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const PORT = 3111;
const BASE = 'http://localhost:' + PORT;
const PASSCODE = 'e2e-pass-1234';

const envLocal = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : '';
const password = /^SITE_PASSWORD=(.*)$/m.exec(envLocal)?.[1]?.trim() || 'dev';

if (!process.argv.includes('--skip-build')) {
  const b = spawnSync('npx', ['next', 'build'], { stdio: 'inherit' });
  if (b.status) process.exit(b.status);
}

const server = spawn('npx', ['next', 'start', '-p', String(PORT)], {
  stdio: 'ignore',
  env: { ...process.env, SITE_PASSWORD: password },
});

const waitForServer = async () => {
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(BASE); // any response (401 included) means it is up
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error('server did not come up on :' + PORT);
};

let browser;
let failures = 0;
const step = async (name, fn) => {
  try {
    await fn();
    console.log('  ✓ ' + name);
  } catch (e) {
    failures++;
    console.error('  ✗ ' + name + ' — ' + e.message.split('\n').slice(0, 3).join(' | '));
  }
};

try {
  await waitForServer();

  // Unauthenticated requests must be rejected before anything else.
  const unauth = await fetch(BASE);
  if (unauth.status !== 401) throw new Error('expected 401 without Basic Auth, got ' + unauth.status);
  console.log('  ✓ unauthenticated request gets 401');
  const manifest = await fetch(BASE + '/manifest.webmanifest');
  if (!manifest.ok) throw new Error('manifest should be served without auth, got ' + manifest.status);
  console.log('  ✓ manifest.webmanifest is reachable without auth (PWA install)');

  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ httpCredentials: { username: 'e2e', password } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);

  await step('first run shows passcode setup', async () => {
    await page.goto(BASE);
    await page.getByText('Set a passcode').waitFor();
  });

  await step('set passcode and unlock', async () => {
    await page.getByPlaceholder('Passcode').fill(PASSCODE);
    await page.getByText('SET & UNLOCK').click();
    await page.getByText('NET WORTH').first().waitFor();
  });

  const rows = '15.06.2026  REMA 1000 MOA  -432,50\n16.06.2026  LØNN ARBEIDSGIVER AS  42500,00';

  await step('paste, parse and import transactions', async () => {
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await page.locator('textarea').fill(rows);
    await page.getByText('PARSE', { exact: true }).click();
    await page.getByText('2 NEW').waitFor();
    await page.getByText('IMPORT 2 TRANSACTIONS').click();
    await page.getByText('Imported 2 transactions ✓').waitFor();
  });

  await step('re-pasting the same rows is flagged as duplicates', async () => {
    await page.locator('textarea').fill(rows);
    await page.getByText('PARSE', { exact: true }).click();
    await page.getByText('0 NEW').waitFor();
    await page.getByText('DUPE').first().waitFor();
  });

  await step('expenses tab has cash flow and category budgets', async () => {
    await page.getByRole('button', { name: 'Expenses', exact: true }).click();
    await page.getByText('CASH FLOW · LAST 12 MONTHS').waitFor();
    await page.getByText('Groceries').waitFor();
    await page.locator('input[placeholder="—"]').first().fill('300');
    await page.getByText('of 300 kr budgeted').waitFor();
  });

  await step('overview warns when no backup exists', async () => {
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    await page.getByText('No encrypted backup yet').waitFor();
  });

  await step('data survives reload and unlock', async () => {
    await page.reload();
    await page.getByPlaceholder('Passcode').waitFor();
    await page.getByPlaceholder('Passcode').fill(PASSCODE);
    await page.getByRole('button', { name: 'UNLOCK', exact: true }).click();
    await page.getByText('REMA 1000 MOA').waitFor();
  });

  const PASSCODE2 = 'e2e-pass-5678';

  await step('change passcode re-encrypts and unlocks with the new one', async () => {
    await page.getByRole('button', { name: 'Assets', exact: true }).click();
    await page.getByPlaceholder('Current passcode').fill(PASSCODE);
    await page.getByPlaceholder('New passcode', { exact: true }).fill(PASSCODE2);
    await page.getByPlaceholder('Repeat new passcode').fill(PASSCODE2);
    await page.getByText('CHANGE PASSCODE', { exact: true }).click();
    await page.getByText('Passcode changed ✓', { exact: false }).waitFor();
    await page.getByText('LOCK', { exact: true }).click();
    await page.getByPlaceholder('Passcode').fill(PASSCODE2);
    await page.getByRole('button', { name: 'UNLOCK', exact: true }).click();
    await page.getByText('NET WORTH').first().waitFor();
    // data decrypted intact under the new key (recent list on Overview)
    await page.getByText('REMA 1000 MOA').waitFor();
  });

  await step('debt payment yields a payoff estimate', async () => {
    await page.getByRole('button', { name: 'Assets', exact: true }).click();
    await page.getByText('+ Add liability').click();
    // first row after the debts column header (name, rate, balance, payment)
    const debtRow = page.locator('div:has(> span:has-text("PAYMENT/MO")) + div');
    await debtRow.locator('input').nth(1).fill('12'); // rate %
    await debtRow.locator('input').nth(2).fill('100 000'); // balance
    await debtRow.locator('input').nth(3).fill('8 885'); // payment/mo
    await page.getByText('paid off in', { exact: false }).waitFor();
    await page.getByText('1 yr', { exact: false }).waitFor();
  });

  await step('add a transaction manually', async () => {
    await page.getByRole('button', { name: 'Transactions', exact: true }).click();
    await page.getByText('+ Add manually').click();
    await page.getByPlaceholder('KONTANT KIOSK').fill('KONTANT PØLSEBOD');
    await page.getByPlaceholder('149,50').fill('89');
    await page.getByText('ADD', { exact: true }).click();
    await page.getByText('KONTANT PØLSEBOD').waitFor(); // month jumps to the entry
    await page.getByText('−89,00').waitFor();
  });

  await step('edit a transaction inline', async () => {
    await page.getByText('KONTANT PØLSEBOD').click();
    await page.getByLabel('Edit description').fill('KONTANT KIOSK');
    await page.getByLabel('Edit amount').fill('-120,50');
    await page.getByLabel('Save changes').click();
    await page.getByText('KONTANT KIOSK').waitFor();
    await page.getByText('−120,50').waitFor();
  });

  await step('app shell loads offline via the service worker', async () => {
    await page.waitForFunction(async () => {
      const reg = await navigator.serviceWorker?.getRegistration();
      return !!reg?.active;
    });
    await page.reload(); // now controlled by the SW, which caches '/'
    await page.getByPlaceholder('Passcode').waitFor();
    await context.setOffline(true);
    await page.reload();
    await page.getByPlaceholder('Passcode').waitFor();
    await context.setOffline(false);
  });
} catch (e) {
  failures++;
  console.error('  ✗ ' + e.message.split('\n')[0]);
} finally {
  await browser?.close();
  server.kill();
}

console.log(failures ? 'E2E FAILED (' + failures + ')' : 'E2E OK');
process.exit(failures ? 1 : 0);
