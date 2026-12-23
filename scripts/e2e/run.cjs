/**
 * Runs the built app (out/) from first start to a fetched balance, without
 * touching any real data: temp folders, a stand-in for Windows Credential
 * Manager, a fake ICICI page, recorded notifications (see stub.cjs).
 *
 *   npm run build
 *   node scripts/e2e/run.cjs [--shots <folder>]
 *
 * Needs an installed Chrome or Edge. Takes about a minute. Exits 1 on failure.
 * The only outside traffic is the app's own public IPO feed (Market Watch).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright');

const repo = path.resolve(__dirname, '../..');
const shotsArg = process.argv.indexOf('--shots');
const shots = shotsArg > 0 ? path.resolve(process.argv[shotsArg + 1]) : null;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ipo-e2e-'));
for (const dir of ['data', 'downloads']) fs.mkdirSync(path.join(root, dir));
if (shots) fs.mkdirSync(shots, { recursive: true });

const started = Date.now();
const ok = what => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(5)}s  ok  ${what}`);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(what, check, ms) {
  for (const end = Date.now() + ms; ;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(200);
  }
}

async function main() {
  const env = { ...process.env, IPO_E2E_ROOT: root, IPO_DATA_DIR: path.join(root, 'data') };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  const app = await _electron.launch({ args: ['-r', path.join(__dirname, 'stub.cjs'), repo], env, timeout: 60_000 });
  try {
    const win = await app.firstWindow({ timeout: 60_000 });
    win.setDefaultTimeout(15_000);
    const shot = name => (shots ? win.screenshot({ path: path.join(shots, `${name}.png`) }) : null);
    const problems = [];
    win.on('pageerror', e => problems.push(e.message));
    win.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
    assert.equal(await app.evaluate(({ app: a }) => a.getPath('userData')), path.join(root, 'userData'));

    // First start: a throwaway vault with a made-up password.
    await win.waitForSelector('.unlock-card input', { timeout: 60_000 });
    const password = `Zz9!${Math.random().toString(36).slice(2)}Qw7#`;
    for (const box of await win.$$('.unlock-card input')) await box.fill(password);
    await win.click('.unlock-card button.btn-block');
    await win.waitForSelector('aside', { timeout: 60_000 });
    ok('vault created and unlocked');

    // A synthetic family through the app's own API, then a month of history.
    const ids = await win.evaluate(async () => {
      await window.api.families.create('Probe Family', 0);
      const family = (await window.api.families.list())[0];
      await window.api.member.create({
        family_id: family.id, full_name: 'Probe Member', member_type: 'INDIVIDUAL', pan: 'ABCDE1234F', aadhaar: '', mobile: '9000000000',
        banks: [{ bank_code: 'ICICI', user_id: 'probeuser', password: 'probe-pass', customer_id: '' }],
        brokers: [{ broker_code: 'ZERODHA', user_id: 'AB1234', password: 'probe-pass', client_id: 'AB1234' }],
      });
      const member = (await window.api.families.members(family.id))[0];
      return { family: family.id, member: member.id, bank: member.banks[0].id, broker: member.brokers[0].id };
    });
    await app.evaluate((_electron, i) => {
      const { db } = globalThis.__probe;
      const at = ms => new Date(Date.now() - ms).toISOString().slice(0, 19).replace('T', ' ');
      const day = 86_400_000;
      const log = db.prepare('INSERT INTO audit_log (ts, member_id, action, target, status, details) VALUES (?,?,?,?,?,?)');
      for (let d = 29; d >= 1; d -= 1) log.run(at(d * day), i.member, 'LOGIN_BANK', 'ICICI', 'SUCCESS', `balance:₹${100_000 + (29 - d) * 100}.00`);
      db.prepare('UPDATE bank_accounts SET balance = ?, balance_fetched_at = ? WHERE id = ?').run('₹102800.00', at(day), i.bank);
      const report = db.prepare('INSERT INTO broker_portfolio_reports (broker_account_id, member_id, broker_code, report_kind, stored_file_path, downloaded_at) VALUES (?,?,?,?,?,?)');
      const readable = report.run(i.broker, i.member, 'ZERODHA', 'HOLDINGS', 'old.xlsx', at(2 * day)).lastInsertRowid;
      db.prepare('INSERT INTO broker_portfolio_report_summaries (report_id, sheet_name, asset_scope, present_value) VALUES (?,?,?,?)').run(readable, 'Equity', 'COMBINED', 500_000);
      report.run(i.broker, i.member, 'ZERODHA', 'HOLDINGS', 'locked.xlsx', at(60_000)); // newest file, no figures in it
    }, ids);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('vault:autoSynced', { snapshotTimestamp: new Date().toISOString(), sourceHost: 'E2E' }));
    await win.click('.family-summary-row');
    await win.waitForSelector('.bank-name-button');
    const broker = await win.evaluate(async id => (await window.api.families.members(id))[0].brokers[0], ids.family);
    assert.equal(broker.portfolio_value, 500_000);
    assert.ok(Date.now() - Date.parse(`${broker.portfolio_fetched_at.replace(' ', 'T')}Z`) > 86_400_000);
    ok('an unreadable newer report changes neither the figure nor its age');
    await until('the trend lines', () => win.evaluate(() => document.querySelectorAll('.fx-sparkline').length === 3), 15_000);
    await win.click('.fx-whats-new button:has-text("Got it")');
    ok('trend lines from the stored history');
    await shot('1-dashboard');

    // The real login path, against the fake bank.
    await win.click('.bank-name-button:has(.thumb-icici)');
    await win.waitForSelector('.fx-fetch-label');
    await shot('2-fetching');
    const alert = await until('the "your turn" alert', () => app.evaluate(() => globalThis.__probe.notifications[0] ?? null), 60_000);
    assert.deepEqual(alert, {
      title: 'ICICI Bank needs you',
      body: 'Type the OTP in the ICICI Bank window and submit it. The app continues automatically.',
      silent: true,
    });
    assert.deepEqual(await app.evaluate(() => globalThis.__probe.flash), [true]);
    await win.waitForSelector('.toast:has-text("ICICI Bank needs you in the browser — Enter the OTP")');
    ok('"your turn": Windows notification, taskbar flash, message in the app');

    await app.evaluate(async () => { // the "user" types the OTP
      const page = globalThis.__probe.contexts.at(-1).pages().at(-1);
      await page.fill('#otp', '123456');
      await page.click('#go');
    });
    const row = () => win.evaluate(() => [...document.querySelectorAll('tr')].find(r => r.querySelector('.thumb-icici'))?.innerText.replace(/\s+/g, ' ') ?? '');
    await until('the new balance on screen', async () => /1,23,457/.test(await row()), 30_000);
    await until('the change since yesterday', () => win.evaluate(() => /▲ ₹20,657 since yesterday/.test(document.querySelector('.fx-change-chip')?.innerText.replace(/\s+/g, ' ') ?? '')), 15_000);
    // Gone because the login ended, long before it would time out by itself.
    await until('the "needs you" message to go', async () => (await win.locator('.toast', { hasText: 'needs you' }).count()) === 0, 2_000);
    const last = await app.evaluate(() => globalThis.__probe.db.prepare('SELECT action, target, status, details FROM audit_log ORDER BY id DESC LIMIT 1').get());
    assert.deepEqual(last, { action: 'LOGIN_BANK', target: 'ICICI', status: 'SUCCESS', details: 'balance:₹1,23,456.78' });
    ok('OTP typed: balance, totals and audit log updated, alert gone');

    // Closing the bank window half-way must not read as "logged in".
    await win.click('.bank-name-button:has(.thumb-icici)');
    await until('the OTP screen again', () => app.evaluate(async () => {
      const page = globalThis.__probe.contexts.at(-1).pages().at(-1);
      return !!page && page.locator('#otp').isVisible().catch(() => false);
    }), 60_000);
    await app.evaluate(() => globalThis.__probe.contexts.at(-1).close());
    const closed = 'The ICICI Bank window was closed before the app had finished.';
    await win.waitForSelector(`.toast:has-text("ICICI: ${closed}")`);
    assert.deepEqual(
      await app.evaluate(() => globalThis.__probe.db.prepare('SELECT status, details FROM audit_log ORDER BY id DESC LIMIT 1').get()),
      { status: 'FAILED', details: closed },
    );
    assert.match(await row(), /1,23,457/);
    ok('bank window closed half-way: said so, balance kept');

    // A main-process setting, and a theme that survives a restart of the page.
    await win.evaluate(() => window.api.uiPrefs.set({ desktopAlerts: false }));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'data', 'ui-prefs.json'), 'utf8')), { desktopAlerts: false });
    await win.evaluate(() => { document.querySelector('details.sidebar-settings').open = true; });
    await win.click('aside button:has-text("Appearance")');
    await win.click('.fx-theme-card:has-text("Ledger")');
    await win.click('.modal-foot button:has-text("Done")');
    await sleep(500);
    await shot('3-ledger');
    await win.evaluate(() => window.api.vault.lock());
    await win.reload();
    await win.waitForSelector('.unlock-card input');
    assert.equal(await win.evaluate(() => document.documentElement.dataset.theme), 'ledger');
    await shot('4-locked');
    ok('settings saved; the theme is there on the lock screen');

    assert.deepEqual(problems, [], 'errors in the app window (including Content-Security-Policy blocks)');
    assert.deepEqual(await app.evaluate(() => globalThis.__probe.leaks), [], 'requests to anything but the fake bank');
    ok('no errors, nothing blocked, no request left for a real bank');
  } finally {
    await Promise.race([app.close().catch(() => {}), sleep(15_000)]);
  }
}

main().then(() => 0, e => { console.error(`FAILED  ${e.message}`); return 1; }).then(async code => {
  // The app may hold its log open for a moment after closing.
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  process.exit(code);
});
