/**
 * Open a bank's net banking in a normal Chrome window — no Playwright, no
 * remote-debugging connection — for the steps a bank won't let an automated
 * browser do.
 *
 * Why (2026-12-14): AU's site now loads Cloudflare's bot-detection script
 * (/cdn-cgi/challenge-platform). After an automated login the dashboard showed,
 * but menus and tiles stopped responding, while the same account worked in a
 * normal Chrome. The app does not try to hide its automation from a bank's
 * security checks; instead the user finishes in a plain browser.
 *
 * Each member × bank gets its own Chrome profile (browser-profiles/MANUAL-…),
 * separate from the automation profile, so the two can be open together and
 * the bank can remember that device. "Wipe browser profiles" removes these too.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { getBrowserProfilesBase, getPreferredBrowserExecutablePath } from './browser';

/** Current login pages (checked live in Oct–Dec 2026). */
export const MANUAL_LOGIN_URLS: Record<string, string> = {
  AU: 'https://netbanking.au.bank.in/drb/',
  YES: 'https://yesonline.yes.bank.in/',
  SBI: 'https://retail.sbi.bank.in/retail/login.htm',
  KOTAK: 'https://netbanking.kotak.bank.in/knb2/',
  ICICI: 'https://retailnetbanking.icici.bank.in/login-page',
  BOB: 'https://bobibanking.bankofbaroda.bank.in/',
  PNB: 'https://iretail.pnb.bank.in/corp/AuthenticationController?FORMSGROUP_ID__=AuthenticationFG&__START_TRAN_FLAG__=Y&__FG_BUTTONS__=LOAD&ACTION.LOAD=Y&AuthenticationFG.LOGIN_FLAG=1&BANK_ID=024',
  HDFC: 'https://now.hdfc.bank.in/retail-app/',
  AXIS: 'https://omni.axis.bank.in/axisretailbanking/',
};

export function manualProfileDir(bankCode: string, memberId: number): string {
  const safeCode = bankCode.replace(/[^A-Z0-9_-]/gi, '');
  return join(getBrowserProfilesBase(), `MANUAL-BANK-${safeCode}-${memberId}`);
}

export function openBankInManualChrome(bankCode: string, memberId: number): { ok: true; url: string } | { ok: false; error: string } {
  const url = MANUAL_LOGIN_URLS[bankCode];
  if (!url) return { ok: false, error: `No login address known for ${bankCode}` };
  const exe = getPreferredBrowserExecutablePath();
  if (!exe) return { ok: false, error: 'Chrome or Edge is not installed' };

  const profileDir = manualProfileDir(bankCode, memberId);
  if (!existsSync(profileDir)) mkdirSync(profileDir, { recursive: true });

  // Plain launch: no --remote-debugging-*, no automation switches.
  const child = spawn(exe, [
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--new-window',
    url,
  ], { detached: true, stdio: 'ignore', windowsHide: false });
  child.unref();
  console.log(`[ManualChrome] Opened ${bankCode} for member ${memberId} in a normal browser window.`);
  return { ok: true, url };
}
