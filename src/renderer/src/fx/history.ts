/**
 * Balance history → "as of" account states, totals and 30-day daily series
 * (sparklines, "since yesterday" chips). Pure and deterministic: no DOM, no
 * clock (callers pass `now` / `cutoff`), local-time day buckets.
 *
 * Balance strings are not parsed here; the caller's TotalsFn turns account
 * states into figures with the same parsers the dashboard uses.
 */
import { parseTimestamp } from './time';

export type BalanceObservation =
  | { kind: 'BANK'; accountId: number; memberId: number; code: string; balance: string; at: string }
  | { kind: 'BROKER'; accountId: number; memberId: number; code: string; balance: string; at: string }
  | { kind: 'BROKER_REPORT'; accountId: number; memberId: number; code: string; portfolioValue: number; at: string };

export interface AccountState {
  kind: 'BANK' | 'BROKER';
  accountId: number;
  balance: string | null;
  balanceAt: string | null;
  reportValue: number | null;
  reportAt: string | null;
}

export interface Totals { savings: number; holdings: number; overall: number }
export type TotalsFn = (accounts: AccountState[]) => Totals;

export type AccountRef = { kind: 'BANK' | 'BROKER'; accountId: number };
export interface DailyTotals { date: string; savings: number; holdings: number; overall: number }

// ── local-day helpers ───────────────────────────────────────────────────────

/** Local midnight at the start of d's day. */
export function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Local midnight `n` days after d's day (calendar days, DST-safe). */
export function addLocalDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Last millisecond of d's local day. */
export function endOfLocalDay(d: Date): Date {
  return new Date(addLocalDays(d, 1).getTime() - 1);
}

/** 'YYYY-MM-DD' of d's local day. */
export function localDateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ── index ───────────────────────────────────────────────────────────────────

interface Timed<T> { t: number; at: string; value: T }

interface AccountHistory {
  ref: AccountRef;
  balances: Timed<string>[]; // BANK / BROKER observations, ascending by time
  reports: Timed<number>[];  // BROKER_REPORT observations, ascending by time
  first: number;             // earliest observation of either sort
}

interface HistoryIndex {
  accounts: AccountHistory[]; // listed accounts that were ever observed, in list order
  first: number;              // earliest observation of any listed account (Infinity if none)
}

const keyOf = (kind: 'BANK' | 'BROKER', accountId: number) => `${kind}:${accountId}`;

function sortByTime<T>(list: Timed<T>[]): void {
  for (let i = 1; i < list.length; i++) {
    if (list[i].t < list[i - 1].t) {
      list.sort((a, b) => a.t - b.t); // stable: equal times keep input order
      return;
    }
  }
}

function buildIndex(observations: readonly BalanceObservation[], accounts: readonly AccountRef[]): HistoryIndex {
  const listed = new Map<string, AccountRef>();
  for (const a of accounts) {
    if (!a || (a.kind !== 'BANK' && a.kind !== 'BROKER')) continue;
    const key = keyOf(a.kind, a.accountId);
    if (!listed.has(key)) listed.set(key, a);
  }

  const byKey = new Map<string, AccountHistory>();
  for (const o of observations ?? []) {
    if (!o || typeof o !== 'object') continue;
    const kind = o.kind === 'BANK' ? 'BANK' : o.kind === 'BROKER' || o.kind === 'BROKER_REPORT' ? 'BROKER' : null;
    if (!kind) continue;
    const key = keyOf(kind, o.accountId);
    const ref = listed.get(key);
    if (!ref) continue;
    const t = parseTimestamp(o.at);
    if (!Number.isFinite(t)) continue;

    let entry: Timed<string> | null = null;
    let report: Timed<number> | null = null;
    if (o.kind === 'BROKER_REPORT') {
      if (typeof o.portfolioValue !== 'number' || !Number.isFinite(o.portfolioValue)) continue;
      report = { t, at: o.at, value: o.portfolioValue };
    } else {
      if (typeof o.balance !== 'string') continue;
      entry = { t, at: o.at, value: o.balance };
    }

    let h = byKey.get(key);
    if (!h) {
      h = { ref, balances: [], reports: [], first: Infinity };
      byKey.set(key, h);
    }
    if (entry) h.balances.push(entry);
    if (report) h.reports.push(report);
    if (t < h.first) h.first = t;
  }

  const ordered: AccountHistory[] = [];
  let first = Infinity;
  for (const key of listed.keys()) {
    const h = byKey.get(key);
    if (!h) continue; // never observed → left out
    sortByTime(h.balances);
    sortByTime(h.reports);
    ordered.push(h);
    if (h.first < first) first = h.first;
  }
  return { accounts: ordered, first };
}

/**
 * Latest entry at or before `cutoff` (binary search); when every entry is
 * later, the earliest one — the value is assumed unchanged before first seen.
 */
function asOf<T>(list: Timed<T>[], cutoff: number): Timed<T> | null {
  if (!list.length) return null;
  let lo = 0;
  let hi = list.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].t <= cutoff) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return list[found >= 0 ? found : 0];
}

/**
 * Every account as the dashboard would have shown it at `cutoff`.
 *
 * Before an account was first observed it is taken to be as it was then, so
 * adding an account is not a change. After that, a series with nothing at or
 * before the cutoff yet (the first holdings report of an account whose balance
 * was read for weeks) lends its earliest value but no time: the caller shows
 * whichever of balance and report is newer, and a figure that was not there
 * yet must not outrank the one that was.
 */
function statesAt(index: HistoryIndex, cutoff: number): AccountState[] {
  return index.accounts.map(h => {
    const when = Math.max(cutoff, h.first);
    const b = asOf(h.balances, when);
    const r = asOf(h.reports, when);
    return {
      kind: h.ref.kind,
      accountId: h.ref.accountId,
      balance: b ? b.value : null,
      balanceAt: b && b.t <= when ? b.at : null,
      reportValue: r ? r.value : null,
      reportAt: r && r.t <= when ? r.at : null,
    };
  });
}

const finite = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? n : 0);

function safeTotals(totals: TotalsFn, states: AccountState[]): Totals {
  const t = totals(states) ?? ({} as Partial<Totals>);
  return { savings: finite(t.savings), holdings: finite(t.holdings), overall: finite(t.overall) };
}

// ── public API ──────────────────────────────────────────────────────────────

/**
 * Each listed account as of `cutoff`: its latest BANK/BROKER observation at or
 * before the cutoff (balance + balanceAt) and latest BROKER_REPORT (reportValue
 * + reportAt). An account first observed later is given as it was at that first
 * observation. Where only one of the two series has started, the other lends
 * its earliest value with a null time. Accounts that were never observed are
 * left out. Order follows `accounts`.
 */
export function accountStatesAsOf(
  observations: readonly BalanceObservation[],
  accounts: readonly AccountRef[],
  cutoff: Date,
): AccountState[] {
  return statesAt(buildIndex(observations, accounts), cutoff.getTime());
}

/** Totals as of `cutoff`; null when no listed account has any observation at or before it. */
export function totalsAsOf(
  observations: readonly BalanceObservation[],
  accounts: readonly AccountRef[],
  totals: TotalsFn,
  cutoff: Date,
): Totals | null {
  const index = buildIndex(observations, accounts);
  const c = cutoff.getTime();
  if (!(index.first <= c)) return null; // also covers no observations / invalid cutoff
  return safeTotals(totals, statesAt(index, c));
}

/**
 * One point per local day for the last `days` days, oldest first and today
 * last. A day's figures are as of the end of that day (today: `now`). Days
 * that end before the first observation of any listed account are dropped.
 */
export function buildDailySeries(
  observations: readonly BalanceObservation[],
  accounts: readonly AccountRef[],
  totals: TotalsFn,
  opts: { days: number; now: Date },
): DailyTotals[] {
  const days = Math.min(3660, Math.max(0, Math.floor(Number(opts.days) || 0)));
  const nowMs = opts.now.getTime();
  if (!days || !Number.isFinite(nowMs)) return [];
  const index = buildIndex(observations, accounts);
  if (!Number.isFinite(index.first)) return [];

  const today = startOfLocalDay(opts.now);
  const out: DailyTotals[] = [];
  for (let back = days - 1; back >= 0; back--) {
    const day = addLocalDays(today, -back);
    const cutoff = back === 0 ? nowMs : addLocalDays(day, 1).getTime() - 1;
    if (cutoff < index.first) continue;
    const t = safeTotals(totals, statesAt(index, cutoff));
    out.push({ date: localDateKey(day), savings: t.savings, holdings: t.holdings, overall: t.overall });
  }
  return out;
}
