/**
 * SBI Internet Banking login adapter.
 *
 * LOGIN URL  : https://retail.sbi.bank.in/retail/login.htm
 *
 * Since 2026 that address redirects to the YONO SBI web login
 * (yonoretail.sbi.bank.in, Angular Material — verified live 2026-09-26):
 *   Username   : mat-form-field labelled "Username"      (input, maxlength 20)
 *   Password   : input[type="password"]                   (maxlength 20)
 *   CAPTCHA    : mat-form-field labelled "Enter Captcha"  (maxlength 5) — user fills
 *   Submit     : "Login" button — user clicks after typing the CAPTCHA
 * The mat-input-N ids are generated per load, so fields are found by label.
 *
 * The classic OnlineSBI page (a.login_button → input#username / input#label2 /
 * input#loginCaptchaValue) is still handled in case SBI serves it again.
 *
 * After login SBI asks for a mobile OTP. The page is classified every second
 * (waitForSbiNextStep): an OTP-labelled box, a 6/8-digit box or single-digit
 * boxes = OTP step; the YONO home / account words = dashboard. The user types
 * the OTP in the browser. Anything unrecognised is logged as one masked line
 * ([SBI][after-login-unrecognised]) so a changed screen shows up in the log.
 *
 * otpMode = 'manual' — no Gmail polling; the user types the OTP in the browser.
 */

import { Locator, Page } from 'playwright';
import { notifyUserTurn, otpOrManual } from './manualStep';
import { LoginAdapter, LoginCredentials } from './browser';

const LOGIN_URL = 'https://retail.sbi.bank.in/retail/login.htm';

async function firstVisible(page: Page, selectors: string[], timeoutMs: number): Promise<Locator | null> {
  const deadline = Date.now() + timeoutMs;
  do {
    for (const selector of selectors) {
      const loc = page.locator(selector).first();
      if (await loc.isVisible().catch(() => false)) return loc;
    }
    await page.waitForTimeout(300);
  } while (Date.now() < deadline);
  return null;
}

const YONO_USERNAME = [
  'mat-form-field:has(mat-label:has-text("Username")) input',
  'input[formcontrolname*="user" i]',
  'input[type="text"][maxlength="20"]',
];
const YONO_CAPTCHA = [
  'mat-form-field:has(mat-label:has-text("Captcha")) input',
  'input[formcontrolname*="captcha" i]',
  'input[type="text"][maxlength="5"]',
];

async function clickFirstVisible(page: Page, selectors: string[]): Promise<boolean> {
  for (const sel of selectors) {
    const loc = page.locator(sel).filter({ visible: true }).first();
    if (await loc.count().catch(() => 0)) {
      await loc.click({ timeout: 3_000 }).catch(() => {});
      return true;
    }
  }
  return false;
}

/** One log line describing the page (labels, buttons, short text; digits masked). */
async function logSbiPage(page: Page, label: string): Promise<void> {
  const info = await page.evaluate(() => {
    const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const mask = (t: string) => t.replace(/\d/g, '#').replace(/\s+/g, ' ').trim();
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input')).filter(vis).slice(0, 15).map(i => {
      const lab = (i.closest('mat-form-field')?.querySelector('mat-label, label') as HTMLElement | null)?.innerText || i.getAttribute('aria-label') || i.placeholder || '';
      return `${i.type}/ml${i.maxLength}/${mask(lab).slice(0, 30)}`;
    });
    const buttons = Array.from(document.querySelectorAll<HTMLElement>('button, [role="button"], a.btn')).filter(vis)
      .map(b => mask(b.innerText || '').slice(0, 30)).filter(Boolean).slice(0, 20);
    return { url: location.href.replace(/[?#].*$/, ''), inputs, buttons, text: mask(document.body?.innerText || '').slice(0, 300) };
  }).catch(() => null);
  if (info) console.log(`[SBI][${label}] url=${info.url} | inputs=${JSON.stringify(info.inputs)} | buttons=${JSON.stringify(info.buttons)} | text="${info.text}"`);
}

type SbiStep =
  | { kind: 'otp'; field: Locator; how: string }
  | { kind: 'dashboard' }
  | { kind: 'unknown' };

/**
 * Classify the page every second until it is an OTP step or the dashboard.
 * OTP: a box labelled OTP, a 6/8-digit box, or ≥4 single-digit boxes.
 * Dashboard: YONO home URL or account words with no login/OTP boxes left.
 */
async function waitForSbiNextStep(page: Page, timeoutMs: number, opts: { afterOtp?: boolean } = {}): Promise<SbiStep> {
  const deadline = Date.now() + timeoutMs;
  let logged = false;
  const started = Date.now();
  while (Date.now() < deadline) {
    if (page.isClosed()) return { kind: 'unknown' };
    const probe = await page.evaluate(() => {
      const vis = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input')).filter(i => vis(i) && i.type !== 'hidden');
      const labelOf = (i: HTMLInputElement) => `${(i.closest('mat-form-field')?.querySelector('mat-label, label') as HTMLElement | null)?.innerText || ''} ${i.getAttribute('aria-label') || ''} ${i.placeholder} ${i.name} ${i.id} ${i.getAttribute('formcontrolname') || ''}`;
      const labelled = inputs.findIndex(i => /\botp\b|one\s*time|verification\s*code/i.test(labelOf(i)));
      const sized = inputs.findIndex(i => [6, 8].includes(i.maxLength) && ['text', 'tel', 'number', 'password'].includes(i.type));
      const digits = inputs.filter(i => i.maxLength === 1).length;
      const text = document.body?.innerText || '';
      const loginCard = inputs.some(i => i.type === 'password' && i.maxLength === 20);
      const dash = /\/home\//i.test(location.pathname)
        || (/account\s+summary|available\s+balance|my\s+accounts|logout|log\s*out/i.test(text) && !loginCard);
      return { labelled, sized, digits, dash, loginCard, otpWords: /\botp\b|one\s*time\s*password/i.test(text) };
    }).catch(() => null);
    if (probe) {
      if (probe.dash && (opts.afterOtp || probe.labelled < 0)) return { kind: 'dashboard' };
      if (!opts.afterOtp) {
        const inputs = page.locator('input:visible');
        if (probe.labelled >= 0) return { kind: 'otp', field: inputs.nth(probe.labelled), how: 'labelled box' };
        if (probe.digits >= 4 && probe.otpWords) return { kind: 'otp', field: page.locator('input[maxlength="1"]:visible').first(), how: 'digit boxes' };
        if (probe.sized >= 0 && probe.otpWords && !probe.loginCard) return { kind: 'otp', field: inputs.nth(probe.sized), how: '6/8-digit box' };
      }
    }
    if (!logged && Date.now() - started > 20_000) {
      logged = true;
      await logSbiPage(page, opts.afterOtp ? 'after-otp-unrecognised' : 'after-login-unrecognised');
    }
    await page.waitForTimeout(1_000);
  }
  await logSbiPage(page, 'step-timeout');
  return { kind: 'unknown' };
}

export const sbiBankAdapter: LoginAdapter = {
  code: 'SBI',
  displayName: 'State Bank of India',
  otpMode: 'manual',

  async login(page: Page, creds: LoginCredentials, fetchOtp: () => Promise<string>): Promise<void> {
    // ── Navigate ──────────────────────────────────────────────────────────────
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(2500);

    const classic = await page.locator('a.login_button').first().isVisible().catch(() => false);
    let passwordField: Locator | null = null;

    if (classic) {
      // ── Classic OnlineSBI page ─────────────────────────────────────────────
      await page.locator('a.login_button').first().click().catch(() => {});
      console.log('[SBI] ✓ Clicked "CONTINUE TO LOGIN" (classic page)');
      const usernameField = await firstVisible(page, ['input#username'], 15_000);
      if (usernameField) {
        await usernameField.fill(creds.username);
        console.log('[SBI] ✓ Username filled');
      } else {
        console.warn('[SBI] Could not find username field (input#username).');
      }
      passwordField = await firstVisible(page, ['input#label2', 'input[type="password"]'], 10_000);
    } else {
      // ── YONO SBI web login ─────────────────────────────────────────────────
      let usernameField = await firstVisible(page, YONO_USERNAME, 8_000);
      if (!usernameField) {
        // Another login method may be pre-selected — switch to Username/Password.
        await page.locator('button:has-text("Username / Password"), button:has-text("Username/Password")')
          .first().click({ timeout: 3_000 }).catch(() => {});
        usernameField = await firstVisible(page, YONO_USERNAME, 12_000);
      }
      if (usernameField) {
        await usernameField.click().catch(() => {});
        await usernameField.fill(creds.username);
        console.log('[SBI] ✓ Username filled (YONO)');
      } else {
        console.warn('[SBI] Could not find the YONO username field — the page may have changed.');
      }
      passwordField = await firstVisible(page, ['input[type="password"]'], 10_000);
    }

    if (passwordField) {
      await passwordField.fill(creds.password);
      console.log('[SBI] ✓ Password filled');
    } else {
      console.warn('[SBI] Could not find the password field.');
    }

    // ── CAPTCHA — user must fill manually ────────────────────────────────────
    // Put the cursor in the CAPTCHA box so the user can just type and press Login.
    const captchaField = await firstVisible(page, classic ? ['input#loginCaptchaValue'] : YONO_CAPTCHA, 5_000);
    await captchaField?.focus().catch(() => {});
    console.log('[SBI] ⏳ Enter the CAPTCHA in the browser and click LOGIN…');
    // No login form at all (a remembered session went straight in) → nothing to type.
    if (captchaField || passwordField) {
      notifyUserTurn({
        label: 'SBI',
        title: 'Type the CAPTCHA',
        message: 'Type the CAPTCHA in the SBI window and click LOGIN. The app continues automatically.',
        page,
      });
    }

    // ── Wait until the user has submitted the login form ─────────────────────
    // Classic page: the URL leaves login.htm. YONO: the password field goes away
    // (OTP / dashboard replaces the login card). Up to 3 min for the CAPTCHA.
    try {
      if (classic) {
        await page.waitForFunction(() => !window.location.href.includes('login.htm'), { timeout: 180_000 });
      } else {
        await page.waitForFunction(() => {
          const pw = document.querySelector<HTMLInputElement>('input[type="password"]');
          const rect = pw?.getBoundingClientRect();
          return !pw || !rect || rect.width === 0 || rect.height === 0;
        }, { timeout: 180_000 });
      }
      console.log('[SBI] ✓ Login form submitted, URL:', page.url());
    } catch {
      console.warn('[SBI] Still on the login page after 3 min — login may have failed.');
      return;
    }

    // ── After the login form: OTP step or dashboard (up to 5 min) ─────────────
    // 2026-12-14: the password card went away but none of the old OTP
    // selectors matched within 30 s, so login gave up and the balance was read
    // on the wrong page. Now classify the page every second instead.
    const state = await waitForSbiNextStep(page, 300_000);
    if (state.kind === 'otp') {
      console.log(`[SBI] ✓ OTP step detected (${state.how}).`);
      const otpField = state.field;
      try {
        const otp = await otpOrManual(page, fetchOtp, 'SBI', otpField);
        if (!otp) {
          console.log('[SBI] OTP step finished in the browser (or timed out) — continuing.');
        } else {
          console.log('[SBI] ✓ OTP received');
          if (state.how === 'digit boxes') {
            await otpField.click().catch(() => {});
            await page.keyboard.type(otp, { delay: 60 });
          } else {
            await otpField.fill('');
            await otpField.fill(otp);
          }
          const submitted = await clickFirstVisible(page, [
            'button:has-text("Submit")', 'button:has-text("SUBMIT")', 'button:has-text("Verify")',
            'button:has-text("Confirm")', 'button:has-text("Proceed")', 'button:has-text("Login")',
            'button[type="submit"]', 'input[type="submit"]',
          ]);
          if (!submitted) await otpField.press('Enter').catch(() => {});
          console.log('[SBI] ✓ OTP submitted.');
        }
      } catch (e: any) {
        console.warn('[SBI] OTP step failed:', e?.message ?? e);
      }
      const after = await waitForSbiNextStep(page, 120_000, { afterOtp: true });
      if (after.kind === 'dashboard') console.log('[SBI] ✓ Dashboard reached:', page.url());
      else console.warn('[SBI] Dashboard not detected after the OTP step.');
    } else if (state.kind === 'dashboard') {
      console.log('[SBI] ✓ Dashboard reached (no OTP asked):', page.url());
    } else {
      console.warn('[SBI] Neither an OTP step nor the dashboard was recognised within 5 min.');
    }

    console.log('[SBI] Browser remains open for IPO application.');
  },

  async fetchBalance(page: Page): Promise<string | null> {
    try {
      // Poll up to 20 s on the landing page; if no balance shows, open the
      // accounts section and poll again (YONO lands on a home page whose
      // balance may sit behind an Accounts tab).
      const readBalance = () => page.evaluate((): string | null => {
        const text = (document.body as HTMLElement).innerText || '';

        // SBI account summary page shows "Available Balance" per account.
        // We pick the first (typically savings account) available balance.
        // Paise optional, but then Indian comma grouping is required, so a
        // whole-rupee balance ("₹2,00,000") is read while dates/account numbers aren't.
        const AMT = '(\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d{1,2})?|\\d+\\.\\d{1,2})';
        const patterns: RegExp[] = [
          new RegExp(`Available\\s+Balance[\\s\\S]{0,40}?₹?\\s*${AMT}`, 'i'),
          new RegExp(`Avail(?:able)?\\.?\\s*Bal(?:ance)?\\.?[\\s\\S]{0,40}?₹?\\s*${AMT}`, 'i'),
          new RegExp(`Clear\\s+Balance[\\s\\S]{0,40}?₹?\\s*${AMT}`, 'i'),
          new RegExp(`₹\\s*${AMT}`),          // first ₹ amount
          new RegExp(`Rs\\.?\\s*${AMT}`, 'i'), // "Rs." prefix variant
        ];

        for (const re of patterns) {
          const m = text.match(re);
          if (m?.[1]) return '₹' + m[1];
        }
        return null;
      }).catch(() => null);

      const poll = async (ms: number) => {
        const until = Date.now() + ms;
        while (Date.now() < until) {
          const b = await readBalance();
          if (b) return b;
          await page.waitForTimeout(1_000);
        }
        return null;
      };

      let balance = await poll(20_000);
      if (!balance) {
        const opened = await clickFirstVisible(page, [
          'a:has-text("Account Summary")', 'button:has-text("Account Summary")',
          'a:has-text("My Accounts")', 'button:has-text("My Accounts")',
          'a:has-text("Accounts")', 'button:has-text("Accounts")', '[role="tab"]:has-text("Accounts")',
        ]);
        if (opened) balance = await poll(15_000);
      }
      if (!balance) await logSbiPage(page, 'balance-not-found');

      if (balance) {
        console.log('[SBI] ✓ Balance fetched:', balance);
      } else {
        console.log('[SBI] Balance not found on current page — may need more time to load.');
      }
      return balance;
    } catch (e: any) {
      console.warn('[SBI] Balance fetch error:', e?.message ?? e);
      return null;
    }
  }
};
