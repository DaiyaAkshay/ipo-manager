import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Page } from 'playwright';
import {
  MANUAL_OTP_ERROR,
  clearPageHint,
  createUserTurnThrottle,
  friendlySiteName,
  getOtpOrWaitForManualEntry,
  notifyUserTurn,
  setUserTurnListener,
  showPageHint,
  type UserTurnEvent,
} from '../../src/main/automation/manualStep';

// Minimal Page stand-in (same style as manualStep.test.ts): showPageHint only
// needs isClosed(), url() and evaluate() (the banner, best-effort).
type FakePage = Page & { hints: number; closed: boolean };
function fakePage(url = 'https://retail.sbi.bank.in/retail/login.htm'): FakePage {
  const page = {
    hints: 0,
    closed: false,
    url: () => url,
    isClosed: () => page.closed,
    evaluate: async () => { page.hints += 1; },
  };
  return page as unknown as FakePage;
}

function recordTurns(): UserTurnEvent[] {
  const events: UserTurnEvent[] = [];
  setUserTurnListener(e => { events.push(e); });
  return events;
}

afterEach(() => {
  setUserTurnListener(null);
  vi.restoreAllMocks();
});

describe('showPageHint → "your turn" alert', () => {
  it('tells the listener, with the page and the given label', async () => {
    const events = recordTurns();
    const page = fakePage();
    await showPageHint(page, 'Type the CAPTCHA', 'Type the CAPTCHA and click Login.', 'AU Bank');
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ label: 'AU Bank', title: 'Type the CAPTCHA', message: 'Type the CAPTCHA and click Login.', page });
    expect(page.hints).toBe(1);
  });

  it('uses the separate alert text when given one, and leaves the banner as it was', async () => {
    const events = recordTurns();
    const page = fakePage();
    const show = () => showPageHint(page, 'Enter the OTP here', 'Type the OTP in this window.', 'SBI', {
      title: 'Enter the OTP', message: 'Type the OTP in the SBI window.',
    });
    await show();
    await show();
    expect(events).toEqual([{ label: 'SBI', title: 'Enter the OTP', message: 'Type the OTP in the SBI window.', page }]);
    expect(page.hints).toBe(2);
  });

  it('does not alert again for the same text on the same page (banner re-shown on every poll)', async () => {
    const events = recordTurns();
    const page = fakePage();
    for (let i = 0; i < 3; i += 1) await showPageHint(page, 'Enter the OTP here', 'Type the OTP.', 'SBI');
    expect(events).toHaveLength(1);
    expect(page.hints).toBe(3); // the banner itself is still put back each time
  });

  it('alerts for different text, and for the same text on another page', async () => {
    const events = recordTurns();
    const page = fakePage();
    const other = fakePage();
    await showPageHint(page, 'Type the CAPTCHA', 'Type it.', 'SBI');
    await showPageHint(page, 'Enter the OTP here', 'Type the OTP.', 'SBI');
    await showPageHint(page, 'Enter the OTP here', 'Type the OTP.', 'SBI');
    await showPageHint(other, 'Enter the OTP here', 'Type the OTP.', 'SBI');
    expect(events.map(e => [e.title, e.page === page])).toEqual([
      ['Type the CAPTCHA', true],
      ['Enter the OTP here', true],
      ['Enter the OTP here', false],
    ]);
  });

  it('alerts again for the same text once the hint was cleared (a new step)', async () => {
    const events = recordTurns();
    const page = fakePage();
    await showPageHint(page, 'Enter the OTP here', 'Type the OTP.', 'SBI');
    await clearPageHint(page);
    await showPageHint(page, 'Enter the OTP here', 'Type the OTP.', 'SBI');
    expect(events).toHaveLength(2);
  });

  it('names the bank from the page hostname when no label is given', async () => {
    const events = recordTurns();
    await showPageHint(fakePage('https://netbanking.kotak.bank.in/knb2/'), 'Check', 'Do it.');
    await showPageHint(fakePage('about:blank'), 'Check', 'Do it.');
    expect(events.map(e => e.label)).toEqual(['Kotak', 'Bank window']);
  });

  it('does nothing for a closed page', async () => {
    const events = recordTurns();
    const page = fakePage();
    page.closed = true;
    await showPageHint(page, 'Type the CAPTCHA', 'Type it.', 'SBI');
    expect(events).toHaveLength(0);
    expect(page.hints).toBe(0);
  });

  it('still shows the banner when the listener throws', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    setUserTurnListener(() => { throw new Error('renderer gone'); });
    const page = fakePage();
    await expect(showPageHint(page, 'Type the CAPTCHA', 'Type it.', 'SBI')).resolves.toBeUndefined();
    expect(page.hints).toBe(1);
  });
});

describe('setUserTurnListener / notifyUserTurn', () => {
  it('delivers explicit alerts to the listener', () => {
    const events = recordTurns();
    const page = fakePage();
    notifyUserTurn({ label: 'Groww', title: 'Enter the OTP', message: 'Type the SMS OTP.', page });
    expect(events).toEqual([{ label: 'Groww', title: 'Enter the OTP', message: 'Type the SMS OTP.', page }]);
  });

  it('can remove the listener', async () => {
    const events = recordTurns();
    setUserTurnListener(null);
    notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it.' });
    await showPageHint(fakePage(), 'Enter the OTP here', 'Type the OTP.', 'SBI');
    expect(events).toHaveLength(0);
  });

  it('replaces the previous listener', () => {
    const first = recordTurns();
    const second = recordTurns();
    notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it.' });
    expect(first).toHaveLength(0);
    expect(second).toHaveLength(1);
  });

  it('never throws when the listener throws or rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    setUserTurnListener(() => { throw new Error('boom'); });
    expect(() => notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it.' })).not.toThrow();
    expect(warn).toHaveBeenCalled();

    // An async listener's rejection is swallowed (vitest fails the run on an unhandled rejection).
    setUserTurnListener((async () => { throw new Error('async boom'); }) as unknown as (e: UserTurnEvent) => void);
    expect(() => notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it.' })).not.toThrow();
    await new Promise(resolve => setTimeout(resolve, 10));
  });

  it('is a no-op without a listener', () => {
    setUserTurnListener(null);
    expect(() => notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it.' })).not.toThrow();
  });
});

describe('alert wording in the adapters', () => {
  // The alert shows in a Windows notification and in the app window, so "here"
  // or "this window" would point at the wrong place.
  it('never says "here", "this window" or "this page"', () => {
    const dir = join(__dirname, '../../src/main/automation');
    const alerts = readdirSync(dir).filter(f => f.endsWith('.ts')).flatMap(file =>
      [...readFileSync(join(dir, file), 'utf8').matchAll(/notifyUserTurn\(\{([\s\S]*?)\}\);/g)]
        .map(m => ({ file, text: [...m[1].matchAll(/(?:title|message):\s*(['"`])([\s\S]*?)\1/g)].map(t => t[2]).join(' — ') })));
    expect(alerts.filter(a => a.text).length).toBeGreaterThan(12); // the scan still finds them
    expect(alerts.filter(a => /\b(?:here|this (?:window|page))\b/i.test(a.text))).toEqual([]);
  });
});

describe('getOtpOrWaitForManualEntry alerts', () => {
  it('alerts once, with the adapter label, while waiting for a typed OTP', async () => {
    const events = recordTurns();
    const page = fakePage();
    let polls = 0;
    const otp = await getOtpOrWaitForManualEntry(
      page,
      async () => { throw new Error(`${MANUAL_OTP_ERROR}: mobile OTP`); },
      { label: 'Test Bank', isOtpStepDone: async () => ++polls >= 6, pollMs: 5, timeoutMs: 1_000 },
    );
    expect(otp).toBeNull();
    expect(page.hints).toBeGreaterThan(1); // banner re-shown on several polls
    expect(events).toHaveLength(1);
    // Read in a Windows notification or in the app, so it names the window.
    expect(events[0]).toEqual({
      label: 'Test Bank',
      title: 'Enter the OTP',
      message: 'Type the OTP in the Test Bank window and submit it. The app continues automatically.',
      page,
    });
  });

  it('does not alert when the OTP arrives automatically (Gmail / TOTP)', async () => {
    const events = recordTurns();
    const otp = await getOtpOrWaitForManualEntry(fakePage(), async () => '482913', {
      label: 'Test Bank', isOtpStepDone: async () => false, pollMs: 5, timeoutMs: 1_000,
    });
    expect(otp).toBe('482913');
    expect(events).toHaveLength(0);
  });
});

describe('createUserTurnThrottle', () => {
  it('lets the same label + title through once per 20 s', () => {
    let now = 1_000_000;
    const allow = createUserTurnThrottle(20_000, () => now);
    expect(allow({ label: 'SBI', title: 'Type the CAPTCHA' })).toBe(true);
    now += 5_000;
    expect(allow({ label: 'SBI', title: 'Type the CAPTCHA' })).toBe(false);
    expect(allow({ label: 'SBI', title: 'Enter the OTP here' })).toBe(true);
    expect(allow({ label: 'AU Bank', title: 'Type the CAPTCHA' })).toBe(true);
    now += 14_999;
    expect(allow({ label: 'SBI', title: 'Type the CAPTCHA' })).toBe(false);
    now += 1;
    expect(allow({ label: 'SBI', title: 'Type the CAPTCHA' })).toBe(true);
  });

  it('does not stay muted when the clock is set back', () => {
    let now = 10_000_000;
    const allow = createUserTurnThrottle(20_000, () => now);
    expect(allow({ label: 'SBI', title: 'Type the CAPTCHA' })).toBe(true);
    now -= 3_600_000;
    expect(allow({ label: 'SBI', title: 'Type the CAPTCHA' })).toBe(true);
  });
});

describe('friendlySiteName', () => {
  it('knows the adapters\' login sites', () => {
    expect(friendlySiteName('https://yonoretail.sbi.bank.in/home')).toBe('SBI');
    expect(friendlySiteName('https://iposmart.au.bank.in/ipo-onnet-aub/')).toBe('AU Bank');
    expect(friendlySiteName('https://yesonline.yes.bank.in/')).toBe('YES Bank');
    expect(friendlySiteName('https://infinity.icicibank.com/corp/Login.jsp')).toBe('ICICI Bank');
    expect(friendlySiteName('https://bobibanking.bankofbaroda.bank.in/')).toBe('Bank of Baroda');
    expect(friendlySiteName('https://kite.zerodha.com/')).toBe('Zerodha');
    expect(friendlySiteName('https://trade.angelone.in/')).toBe('Angel One');
    expect(friendlySiteName('https://trade.mstock.com/')).toBe('mStock');
  });

  it('falls back to the main hostname label, then to "Bank window"', () => {
    expect(friendlySiteName('https://login.example.co.in/x')).toBe('Example');
    expect(friendlySiteName('https://www.example.com.au/')).toBe('Example'); // .au is a TLD, not AU Bank
    expect(friendlySiteName('https://www.bank.in/')).toBe('Bank window');
    expect(friendlySiteName('about:blank')).toBe('Bank window');
    expect(friendlySiteName('not a url')).toBe('Bank window');
  });
});
