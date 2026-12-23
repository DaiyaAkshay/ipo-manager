import type { Page } from 'playwright';

/**
 * Helpers for the steps the user does by hand in the bank's Chrome window:
 * typing the CAPTCHA, and typing the OTP when it can't be read from Gmail.
 *
 * The app never solves CAPTCHAs and never shows its own OTP popup. Adapters
 * fill what they can, show a small banner in the bank page, and poll the page
 * until the user has finished the step, then carry on with their post-login
 * work (balance fetch etc.).
 *
 * Whenever the user has to act, the main process is told through
 * notifyUserTurn ("your turn" alert: sound, Windows notification, taskbar
 * flash — see userTurnAlerts.ts). showPageHint does this for every new
 * banner; adapters that wait without a banner call notifyUserTurn directly.
 *
 * Keep this module free of Electron imports so it stays unit-testable.
 */

/**
 * Error message prefix thrown by the `fetchOtp` callback when there is no
 * automatic OTP source (mobile-OTP banks, Gmail not connected / signed out).
 * Adapters treat it as "the user will type the OTP in the browser".
 */
export const MANUAL_OTP_ERROR = 'OTP_MANUAL';

export function isManualOtpError(error: unknown): boolean {
  const message = (error as any)?.message ?? String(error ?? '');
  return typeof message === 'string' && message.startsWith(MANUAL_OTP_ERROR);
}

// ── "Your turn" alerts ──────────────────────────────────────────────────────

export interface UserTurnEvent {
  /** Bank / broker name; the Windows notification reads "<label> needs you". */
  label: string;
  /** Short name of the step, e.g. "Type the CAPTCHA". */
  title: string;
  /** What to do — the notification's body. */
  message: string;
  /** The bank page waiting for the user; clicking the notification brings it to the front. */
  page?: Page;
}

export type UserTurnListener = (e: UserTurnEvent) => void;

let userTurnListener: UserTurnListener | null = null;

/** Register the one "your turn" listener (main process); null removes it. */
export function setUserTurnListener(fn: UserTurnListener | null): void {
  userTurnListener = fn;
}

/**
 * Tell the user the bank window needs them: an OTP or CAPTCHA to type, a
 * security step, a click the app could not make. Only for steps the user does
 * — never for ones the app completes itself (Gmail / TOTP codes, its own
 * clicks). Never throws: an alert must not break a login.
 */
export function notifyUserTurn(e: UserTurnEvent): void {
  const listener = userTurnListener;
  if (!listener) return;
  try {
    const result: unknown = listener(e);
    // An async listener's rejection must not become an unhandled rejection.
    if (result && typeof (result as Promise<unknown>).catch === 'function') {
      (result as Promise<unknown>).catch(() => {});
    }
  } catch (err) {
    try { console.warn('[UserTurn] Alert listener failed:', (err as Error)?.message ?? err); } catch { /* */ }
  }
}

/**
 * Throttle for the alert listener: returns false when the same label + title
 * already got through within `windowMs` (20 s by default), true otherwise.
 */
export function createUserTurnThrottle(
  windowMs = 20_000,
  now: () => number = Date.now,
): (e: Pick<UserTurnEvent, 'label' | 'title'>) => boolean {
  const lastAt = new Map<string, number>();
  return (e) => {
    const t = now();
    // abs(): a clock set back must not mute alerts until it catches up.
    for (const [key, at] of lastAt) {
      if (Math.abs(t - at) >= windowMs) lastAt.delete(key);
    }
    const key = `${e.label}\u0000${e.title}`;
    if (lastAt.has(key)) return false;
    lastAt.set(key, t);
    return true;
  };
}

/** Hostname labels of the adapters' login sites → the name used in alerts. */
const SITE_NAMES: Record<string, string> = {
  au: 'AU Bank', aubank: 'AU Bank',
  sbi: 'SBI', onlinesbi: 'SBI',
  kotak: 'Kotak',
  yes: 'YES Bank', yesbank: 'YES Bank',
  icici: 'ICICI Bank', icicibank: 'ICICI Bank',
  hdfc: 'HDFC Bank', hdfcbank: 'HDFC Bank',
  axis: 'Axis Bank', axisbank: 'Axis Bank',
  bankofbaroda: 'Bank of Baroda', bobibanking: 'Bank of Baroda',
  pnb: 'Punjab National Bank',
  zerodha: 'Zerodha',
  dhan: 'Dhan',
  angelone: 'Angel One',
  mstock: 'mStock',
  shoonya: 'Shoonya',
  fyers: 'Fyers',
  groww: 'Groww',
  upstox: 'Upstox',
};
const GENERIC_HOST_LABELS = new Set([
  'www', 'com', 'in', 'co', 'net', 'org', 'bank', 'online', 'netbanking', 'retail', 'login', 'web', 'app', 'trade', 'm',
]);
const UNKNOWN_SITE_NAME = 'Bank window';

/**
 * Friendly name for an alert when the caller gave no label: a known bank /
 * broker from the URL's hostname, else its main hostname label capitalised
 * ("login.example.co.in" → "Example"), else "Bank window".
 */
export function friendlySiteName(url: string): string {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch { return UNKNOWN_SITE_NAME; }
  // Without the last label: that's the TLD (".au" is Australia, not AU Bank).
  const labels = host.split('.').filter(Boolean).slice(0, -1);
  for (const label of labels) {
    if (Object.prototype.hasOwnProperty.call(SITE_NAMES, label)) return SITE_NAMES[label];
  }
  const core = labels.filter(label => !GENERIC_HOST_LABELS.has(label)).pop();
  return core ? core.charAt(0).toUpperCase() + core.slice(1) : UNKNOWN_SITE_NAME;
}

function siteNameForPage(page: Page): string {
  try { return friendlySiteName(page.url()); } catch { return UNKNOWN_SITE_NAME; }
}

// ── In-page banner ──────────────────────────────────────────────────────────

const HINT_ID = '__ipo_manager_manual_hint__';

/**
 * Last banner text ("title|message") shown on each page. The banner is put
 * back on every poll and after navigations; only new text alerts the user.
 */
const shownHints = new WeakMap<Page, string>();

/**
 * Show (or replace) a non-blocking banner at the top of the bank page.
 * It ignores pointer events so it never blocks the page underneath.
 * Best-effort: a navigation or CSP error is swallowed.
 *
 * New text for this page also raises a "your turn" alert (notifyUserTurn);
 * `label` names the bank in it — from the page's hostname when omitted. The
 * alert is read away from the page, in a Windows notification or in the app:
 * give it its own `alert` text when the banner says "here" or "this window".
 */
export async function showPageHint(
  page: Page,
  title: string,
  message: string,
  label?: string,
  alert: { title: string; message: string } = { title, message },
): Promise<void> {
  if (page.isClosed()) return;
  const text = `${title}|${message}`;
  if (shownHints.get(page) !== text) {
    shownHints.set(page, text);
    notifyUserTurn({ label: label || siteNameForPage(page), title: alert.title, message: alert.message, page });
  }
  await page.evaluate(({ id, title, message }) => {
    const existing = document.getElementById(id);
    if (existing && existing.getAttribute('data-msg') === `${title}|${message}`) return;
    existing?.remove();
    if (!document.body) return;
    const div = document.createElement('div');
    div.id = id;
    div.setAttribute('data-msg', `${title}|${message}`);
    div.style.cssText = [
      'position:fixed', 'top:10px', 'left:50%', 'transform:translateX(-50%)',
      'max-width:min(640px,92vw)', 'background:#1d4ed8', 'color:#fff',
      'padding:10px 18px', 'border-radius:10px', 'z-index:2147483647',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
      'font-size:13px', 'line-height:1.4', 'box-shadow:0 6px 20px rgba(0,0,0,0.35)',
      'pointer-events:none',
    ].join(';');
    const strong = document.createElement('div');
    strong.style.cssText = 'font-weight:700;font-size:14px';
    strong.textContent = title;
    const body = document.createElement('div');
    body.style.cssText = 'opacity:0.95;margin-top:2px';
    body.textContent = message;
    div.appendChild(strong);
    div.appendChild(body);
    document.body.appendChild(div);
  }, { id: HINT_ID, title, message }).catch(() => {});
}

export async function clearPageHint(page: Page): Promise<void> {
  // The step is over: the same banner shown again later is a new step.
  shownHints.delete(page);
  if (page.isClosed()) return;
  await page.evaluate((id) => { document.getElementById(id)?.remove(); }, HINT_ID).catch(() => {});
}

export interface OtpOrManualOptions {
  /** Log prefix, e.g. "AU Bank". */
  label: string;
  /**
   * True once the page has moved past the OTP step (OTP field gone, or the
   * logged-in dashboard is showing). Must not throw.
   */
  isOtpStepDone: () => Promise<boolean>;
  /** Overall wait for the user to type the OTP in the browser. Default 5 min. */
  timeoutMs?: number;
  /** Poll interval. Default 1 s. */
  pollMs?: number;
  /** Banner text shown while waiting for the user. */
  hintMessage?: string;
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Get the OTP automatically (Gmail / TOTP via `fetchOtp`) while watching the
 * page in case the user types it in the browser themselves.
 *
 * Returns the OTP when `fetchOtp` produced one before the page moved on — the
 * caller fills it. Returns null when the user completed the OTP step in the
 * browser, or when the wait timed out; either way the caller should continue
 * with its post-login steps (they have their own waits).
 *
 * `isOtpStepDone` must report true on two consecutive polls, so a field that
 * blinks out during a re-render isn't mistaken for a submitted OTP.
 */
export async function getOtpOrWaitForManualEntry(
  page: Page,
  fetchOtp: () => Promise<string>,
  opts: OtpOrManualOptions,
): Promise<string | null> {
  const timeoutMs = opts.timeoutMs ?? 300_000;
  const pollMs = opts.pollMs ?? 1_000;
  const hintMessage = opts.hintMessage
    ?? 'Type the OTP in this window and submit it. The app continues automatically.';
  const alert = {
    title: 'Enter the OTP',
    message: `Type the OTP in the ${opts.label} window and submit it. The app continues automatically.`,
  };

  type AutoResult = { otp: string } | { error: unknown };
  let auto: AutoResult | null = null;
  fetchOtp().then(
    (otp) => { auto = { otp }; },
    (error) => { auto = { error }; },
  );

  const deadline = Date.now() + timeoutMs;
  let doneStreak = 0;
  let reportedFailure = false;

  try {
    while (Date.now() < deadline) {
      if (page.isClosed()) return null;

      const settled = auto as AutoResult | null;
      if (settled && 'otp' in settled && settled.otp) return settled.otp;
      if (settled && !reportedFailure) {
        reportedFailure = true;
        const err = 'error' in settled ? settled.error : null;
        if (isManualOtpError(err)) {
          console.log(`[${opts.label}] No automatic OTP source — waiting for the OTP to be typed in the browser.`);
        } else {
          console.warn(`[${opts.label}] Automatic OTP fetch failed (${(err as any)?.message ?? err}) — waiting for the OTP to be typed in the browser.`);
        }
        await showPageHint(page, 'Enter the OTP here', hintMessage, opts.label, alert);
      } else if (reportedFailure) {
        // A navigation drops the banner; put it back (no-op if still there).
        await showPageHint(page, 'Enter the OTP here', hintMessage, opts.label, alert);
      }

      if (await opts.isOtpStepDone().catch(() => false)) {
        doneStreak += 1;
        if (doneStreak >= 2) {
          console.log(`[${opts.label}] OTP step completed in the browser.`);
          return null;
        }
      } else {
        doneStreak = 0;
      }

      await sleep(pollMs);
    }
    console.warn(`[${opts.label}] OTP step not completed within ${Math.round(timeoutMs / 1000)}s.`);
    return null;
  } finally {
    await clearPageHint(page);
  }
}

/**
 * Poll until `isDone` reports true (e.g. the CAPTCHA/login form has been
 * submitted by the user). Returns false on timeout or a closed page.
 */
export async function waitForManualStep(
  page: Page,
  isDone: () => Promise<boolean>,
  timeoutMs: number,
  pollMs = 800,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (page.isClosed()) return false;
    if (await isDone().catch(() => false)) return true;
    await sleep(pollMs);
  }
  return false;
}

/**
 * fetchOtp for adapters that have an OTP input on screen: returns the code
 * from Gmail / TOTP, or — when there is no automatic source — waits (banner
 * shown) until the user has typed and submitted the OTP in the browser, i.e.
 * the OTP input has gone, and returns null. Callers fill the code only when
 * one is returned, then carry on with post-login steps either way.
 */
export async function otpOrManual(
  page: Page,
  fetchOtp: () => Promise<string>,
  label: string,
  otpField: { isVisible: () => Promise<boolean> },
  timeoutMs = 300_000,
): Promise<string | null> {
  return getOtpOrWaitForManualEntry(page, fetchOtp, {
    label,
    timeoutMs,
    isOtpStepDone: async () => !(await otpField.isVisible().catch(() => false)),
  });
}

/**
 * "OTP step still showing" check for brokers whose OTP and PIN screens use the
 * same digit boxes: true while the page text still asks for an OTP.
 */
export function otpPromptOnPage(page: Page): { isVisible: () => Promise<boolean> } {
  return {
    isVisible: async () => {
      // Text alone is not enough: dashboards can mention "OTP" too (Angel,
      // 2026-12-17 — the login then waited the full 5 minutes). Require an
      // OTP-style input on screen, and treat a PIN screen as "OTP done".
      return page.evaluate(() => {
        const text = (document.body as HTMLElement | null)?.innerText || '';
        if (!/\bOTP\b|one[\s-]*time\s+pass/i.test(text)) return false;
        if (/\b(?:enter|your|login)\s+(?:m?pin)\b|\bM-?PIN\b/i.test(text) && !/\benter\s+(?:the\s+)?otp\b/i.test(text)) return false;
        const visible = (el: Element) => {
          const r = (el as HTMLElement).getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        };
        return Array.from(document.querySelectorAll<HTMLInputElement>('input'))
          .some(i => visible(i) && i.type !== 'hidden' && i.type !== 'search'
            && (i.maxLength === 1 || (i.maxLength >= 4 && i.maxLength <= 8)
              || i.autocomplete === 'one-time-code' || /otp/i.test(`${i.name} ${i.id} ${i.placeholder}`)));
      }).catch(() => false);
    },
  };
}
