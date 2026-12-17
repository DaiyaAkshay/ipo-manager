/**
 * Password-protected broker reports.
 *
 * Angel One's "Your Holding Details - <client>.xlsx" (2026-12-17) is an
 * encrypted OOXML file (OLE container). SheetJS cannot open it ("File is
 * password-protected"), so the figures never reached the dashboard. Brokers
 * usually protect statements with the PAN in capitals; the client code and
 * date of birth are the other common choices. We try those from the vault and,
 * on success, overwrite the app's own copy (in its report folder) with the
 * unlocked file. The copy in Downloads is left as the broker sent it.
 *
 * Passwords are never logged — only which kind matched.
 */
import { readFileSync, writeFileSync } from 'node:fs';

export interface UnlockInputs {
  pan?: string | null;
  dob?: string | null;      // ISO yyyy-mm-dd
  clientId?: string | null;
  userId?: string | null;
  mobile?: string | null;
}

export interface Candidate { kind: string; password: string }

/** Likely statement passwords, most likely first, de-duplicated. Pure. */
export function passwordCandidates(input: UnlockInputs): Candidate[] {
  const out: Candidate[] = [];
  const add = (kind: string, value: string | null | undefined) => {
    const v = (value || '').trim();
    if (v && !out.some(c => c.password === v)) out.push({ kind, password: v });
  };
  const pan = (input.pan || '').replace(/\s+/g, '');
  add('PAN', pan.toUpperCase());
  add('PAN (lower case)', pan.toLowerCase());
  add('client ID', input.clientId);
  add('client ID (upper case)', (input.clientId || '').toUpperCase());
  add('login ID', input.userId);
  const m = (input.dob || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const [, y, mo, d] = m;
    add('date of birth (DDMMYYYY)', `${d}${mo}${y}`);
    add('date of birth (DD/MM/YYYY)', `${d}/${mo}/${y}`);
    add('date of birth (DD-MM-YYYY)', `${d}-${mo}-${y}`);
    add('date of birth (DDMMYY)', `${d}${mo}${y.slice(2)}`);
    add('date of birth (YYYYMMDD)', `${y}${mo}${d}`);
  }
  const mobile = (input.mobile || '').replace(/\D/g, '').slice(-10);
  add('mobile', mobile);
  if (pan && m) add('PAN + birth year', `${pan.toUpperCase()}${m[1]}`);
  return out;
}

export type UnlockResult =
  | { encrypted: false }
  | { encrypted: true; unlocked: true; kind: string }
  | { encrypted: true; unlocked: false; tried: number };

/** If the file at `path` is encrypted, try each candidate and write the unlocked file back. */
export async function unlockReportIfEncrypted(path: string, candidates: Candidate[]): Promise<UnlockResult> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const officeCrypto = require('officecrypto-tool') as {
    isEncrypted: (b: Buffer) => boolean;
    decrypt: (b: Buffer, o: { password: string }) => Promise<Buffer>;
  };
  const input = readFileSync(path);
  if (!officeCrypto.isEncrypted(input)) return { encrypted: false };
  for (const c of candidates) {
    try {
      const out = await officeCrypto.decrypt(input, { password: c.password });
      if (out && out.length > 0) {
        writeFileSync(path, out);
        return { encrypted: true, unlocked: true, kind: c.kind };
      }
    } catch { /* wrong password — try the next */ }
  }
  return { encrypted: true, unlocked: false, tried: candidates.length };
}
