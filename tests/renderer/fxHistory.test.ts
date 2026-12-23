import { describe, expect, it } from 'vitest';
import {
  accountStatesAsOf,
  buildDailySeries,
  endOfLocalDay,
  localDateKey,
  startOfLocalDay,
  totalsAsOf,
  type AccountState,
  type BalanceObservation,
  type TotalsFn,
} from '../../src/renderer/src/fx/history';

// All times are built in LOCAL time and turned into ISO-with-Z strings, so the
// tests hold in any time zone (December: no DST change in the range).
const local = (day: number, h = 0, m = 0, s = 0, ms = 0) => new Date(2026, 11, day, h, m, s, ms);
const iso = (d: Date) => d.toISOString();

const bank = (accountId: number, d: Date, amount: number): BalanceObservation => ({
  kind: 'BANK', accountId, memberId: 1, code: 'AU', balance: `Savings: ₹${amount.toFixed(2)}`, at: iso(d),
});
const broker = (accountId: number, d: Date, funds: number, portfolio: number): BalanceObservation => ({
  kind: 'BROKER', accountId, memberId: 1, code: 'ZERODHA',
  balance: `Funds: ₹${funds.toFixed(2)} | Portfolio: ₹${portfolio.toFixed(2)} | Positions: ₹0.00`, at: iso(d),
});
const report = (accountId: number, d: Date, portfolioValue: number): BalanceObservation => ({
  kind: 'BROKER_REPORT', accountId, memberId: 1, code: 'ZERODHA', portfolioValue, at: iso(d),
});

const amountAfter = (text: string | null, label: string): number => {
  const m = text?.match(new RegExp(`${label}: ₹([\\d,]+(?:\\.\\d+)?)`));
  return m ? Number(m[1].replace(/,/g, '')) : 0;
};

/** Test totals: savings = bank amounts; holdings = report value, else the balance's Portfolio part. */
const totals: TotalsFn = (states: AccountState[]) => {
  let savings = 0;
  let holdings = 0;
  for (const s of states) {
    if (s.kind === 'BANK') savings += amountAfter(s.balance, 'Savings');
    else holdings += s.reportValue ?? amountAfter(s.balance, 'Portfolio');
  }
  return { savings, holdings, overall: savings + holdings };
};

const ACCOUNTS = [
  { kind: 'BANK' as const, accountId: 1 },
  { kind: 'BANK' as const, accountId: 2 },
  { kind: 'BROKER' as const, accountId: 1 }, // same id as bank 1: kinds must not mix
];

const OBS: BalanceObservation[] = [
  bank(99, local(1, 9), 777_777), // not listed → ignored
  bank(1, local(10, 9), 1000),
  broker(1, local(11, 10), 100, 2000),
  bank(1, local(12, 18), 1500),
  bank(2, local(13, 10), 500),
  report(1, local(14, 12), 2500),
  bank(1, local(15, 8), 1200),
];

describe('accountStatesAsOf', () => {
  it('takes the latest observation at or before the cutoff, in list order', () => {
    const states = accountStatesAsOf(OBS, ACCOUNTS, endOfLocalDay(local(12)));
    expect(states.map(s => `${s.kind}:${s.accountId}`)).toEqual(['BANK:1', 'BANK:2', 'BROKER:1']);
    expect(states[0]).toEqual({
      kind: 'BANK', accountId: 1, balance: 'Savings: ₹1500.00', balanceAt: iso(local(12, 18)), reportValue: null, reportAt: null,
    });
  });

  it('backfills an account seen only later with its earliest value', () => {
    const [, bank2, brokerState] = accountStatesAsOf(OBS, ACCOUNTS, endOfLocalDay(local(12)));
    expect(bank2.balance).toBe('Savings: ₹500.00');
    expect(bank2.balanceAt).toBe(iso(local(13, 10)));
    // broker: balance as of Dec 11, report only from Dec 14 → the report lends
    // its value but no time, so it cannot pass for the newer of the two
    expect(brokerState.balanceAt).toBe(iso(local(11, 10)));
    expect(brokerState.reportValue).toBe(2500);
    expect(brokerState.reportAt).toBeNull();
  });

  it('gives an account first seen later as it was at that first observation', () => {
    // Dec 5 is before the broker's first balance (Dec 11): that balance is
    // "real" there, the Dec 14 report is still only a stand-in.
    const [, , brokerState] = accountStatesAsOf(OBS, ACCOUNTS, endOfLocalDay(local(5)));
    expect(brokerState.balance).toContain('Portfolio: ₹2000.00');
    expect(brokerState.balanceAt).toBe(iso(local(11, 10)));
    expect(brokerState.reportAt).toBeNull();
  });

  it('carries report values separately from balances', () => {
    const states = accountStatesAsOf(OBS, ACCOUNTS, local(15, 12));
    const b = states.find(s => s.kind === 'BROKER')!;
    expect(b.balance).toContain('Portfolio: ₹2000.00');
    expect(b.reportValue).toBe(2500);
    expect(states.find(s => s.kind === 'BANK' && s.accountId === 1)!.balance).toBe('Savings: ₹1200.00');
  });

  it('counts an observation exactly at the cutoff', () => {
    const states = accountStatesAsOf(OBS, [{ kind: 'BANK', accountId: 1 }], local(12, 18));
    expect(states[0].balance).toBe('Savings: ₹1500.00');
    const before = accountStatesAsOf(OBS, [{ kind: 'BANK', accountId: 1 }], new Date(local(12, 18).getTime() - 1));
    expect(before[0].balance).toBe('Savings: ₹1000.00');
  });

  it('leaves out accounts that were never observed, and unlisted accounts', () => {
    const states = accountStatesAsOf(OBS, [{ kind: 'BANK', accountId: 3 }, { kind: 'BANK', accountId: 2 }], local(20));
    expect(states).toHaveLength(1);
    expect(states[0].accountId).toBe(2);
    expect(accountStatesAsOf(OBS, [], local(20))).toEqual([]);
  });

  it('does not depend on input order', () => {
    const shuffled = [OBS[4], OBS[6], OBS[1], OBS[3], OBS[0], OBS[5], OBS[2]];
    expect(accountStatesAsOf(shuffled, ACCOUNTS, local(13, 23))).toEqual(accountStatesAsOf(OBS, ACCOUNTS, local(13, 23)));
  });

  it('reads SQLite "YYYY-MM-DD HH:MM:SS" times as UTC', () => {
    const obs: BalanceObservation[] = [
      { kind: 'BANK', accountId: 5, memberId: 1, code: 'SBI', balance: 'Savings: ₹1.00', at: '2026-12-16T10:00:00.000Z' },
      { kind: 'BANK', accountId: 5, memberId: 1, code: 'SBI', balance: 'Savings: ₹2.00', at: '2026-12-16 20:00:00' },
    ];
    const at = new Date(Date.UTC(2026, 11, 16, 20, 0, 0));
    expect(accountStatesAsOf(obs, [{ kind: 'BANK', accountId: 5 }], at)[0].balance).toBe('Savings: ₹2.00');
    expect(accountStatesAsOf(obs, [{ kind: 'BANK', accountId: 5 }], new Date(at.getTime() - 1))[0].balance).toBe('Savings: ₹1.00');
  });

  it('skips unusable observations', () => {
    const obs = [
      { kind: 'BANK', accountId: 1, memberId: 1, code: 'AU', balance: 'Savings: ₹5.00', at: 'not a date' },
      { kind: 'BROKER_REPORT', accountId: 1, memberId: 1, code: 'Z', portfolioValue: Number.NaN, at: iso(local(1)) },
      { kind: 'SOMETHING', accountId: 1, at: iso(local(1)) },
    ] as unknown as BalanceObservation[];
    expect(accountStatesAsOf(obs, ACCOUNTS, local(20))).toEqual([]);
  });
});

/** The dashboard's rule (latestBrokerPortfolio): the newer of balance and report, the other when it has none. */
const newerWins: TotalsFn = (states: AccountState[]) => {
  let holdings = 0;
  for (const s of states) {
    const portfolio = s.balance?.includes('Portfolio:') ? amountAfter(s.balance, 'Portfolio') : null;
    const bt = Date.parse(s.balanceAt ?? '');
    const rt = Date.parse(s.reportAt ?? '');
    const reportNewer = Number.isFinite(rt) && (!Number.isFinite(bt) || rt >= bt);
    holdings += (reportNewer ? s.reportValue ?? portfolio : portfolio ?? s.reportValue) ?? 0;
  }
  return { savings: 0, holdings, overall: holdings };
};

describe('a broker whose balance and report history start on different days', () => {
  const ZERODHA = [{ kind: 'BROKER' as const, accountId: 7 }];
  const holdingsByDay = (obs: BalanceObservation[], now: Date) =>
    buildDailySeries(obs, ZERODHA, newerWins, { days: 6, now }).map(p => p.holdings);

  it('shows the balance figure on the days before the first holdings report', () => {
    // Balances from Dec 11 on; the first report ever is downloaded on Dec 16.
    const obs = [
      ...[11, 12, 13, 14, 15].map(day => broker(7, local(day, 10), 100, 4_598_490)),
      report(7, local(16, 11), 5_000_000),
    ];
    expect(holdingsByDay(obs, local(16, 12))).toEqual([4_598_490, 4_598_490, 4_598_490, 4_598_490, 4_598_490, 5_000_000]);
    expect(totalsAsOf(obs, ZERODHA, newerWins, endOfLocalDay(local(15)))?.holdings).toBe(4_598_490);
  });

  it('shows the report on the days before the first balance', () => {
    const obs = [report(7, local(11, 10), 4_000_000), report(7, local(13, 10), 4_100_000), broker(7, local(16, 10), 100, 4_200_000)];
    expect(holdingsByDay(obs, local(16, 12))).toEqual([4_000_000, 4_000_000, 4_100_000, 4_100_000, 4_100_000, 4_200_000]);
  });

  it('does not count a first portfolio figure as money that arrived that day', () => {
    // The balance never had a Portfolio part, so the report is the first figure seen.
    const fundsOnly: BalanceObservation = { kind: 'BROKER', accountId: 7, memberId: 1, code: 'ZERODHA', balance: 'Funds: ₹100.00', at: iso(local(11, 10)) };
    expect(holdingsByDay([fundsOnly, report(7, local(16, 11), 900_000)], local(16, 12))).toEqual(Array(6).fill(900_000));
  });

  it('has no step before the account was first seen, next to an older account', () => {
    const accounts = [{ kind: 'BANK' as const, accountId: 1 }, ...ZERODHA];
    const obs = [
      bank(1, local(11, 9), 10), // history starts Dec 11
      broker(7, local(14, 10), 100, 2_000_000), report(7, local(16, 11), 3_000_000),
    ];
    const series = buildDailySeries(obs, accounts, newerWins, { days: 6, now: local(16, 12) });
    expect(series.map(p => p.holdings)).toEqual([2_000_000, 2_000_000, 2_000_000, 2_000_000, 2_000_000, 3_000_000]);
  });
});

describe('totalsAsOf', () => {
  it('is null before any listed account was observed', () => {
    expect(totalsAsOf(OBS, ACCOUNTS, totals, endOfLocalDay(local(9)))).toBeNull();
    expect(totalsAsOf([], ACCOUNTS, totals, local(20))).toBeNull();
    // the unlisted Dec 1 observation does not count
    expect(totalsAsOf(OBS, [{ kind: 'BANK', accountId: 2 }], totals, local(12))).toBeNull();
  });

  it('totals the as-of states, backfilling accounts first seen later', () => {
    // Dec 10 10:00: bank 1 = 1000 (seen), bank 2 = 500 (backfilled), broker report 2500 (backfilled)
    expect(totalsAsOf(OBS, ACCOUNTS, totals, local(10, 10))).toEqual({ savings: 1500, holdings: 2500, overall: 4000 });
    expect(totalsAsOf(OBS, ACCOUNTS, totals, local(17))).toEqual({ savings: 1700, holdings: 2500, overall: 4200 });
  });
});

describe('buildDailySeries', () => {
  const now = local(17, 15);

  it('gives one point per local day, oldest first, dropping days before the first observation', () => {
    const series = buildDailySeries(OBS, ACCOUNTS, totals, { days: 10, now });
    expect(series.map(p => p.date)).toEqual([
      '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13',
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17',
    ]);
    expect(series.map(p => p.savings)).toEqual([1500, 1500, 2000, 2000, 2000, 1700, 1700, 1700]);
    expect(series.every(p => p.holdings === 2500)).toBe(true);
    expect(series.map(p => p.overall)).toEqual(series.map(p => p.savings + p.holdings));
  });

  it('puts an observation on the local day it happened (midnight boundaries)', () => {
    const obs = [bank(7, local(15, 23, 59, 59, 999), 10), bank(7, local(16, 0, 0, 0, 0), 20)];
    const series = buildDailySeries(obs, [{ kind: 'BANK', accountId: 7 }], totals, { days: 3, now });
    expect(series).toEqual([
      { date: '2026-12-15', savings: 10, holdings: 0, overall: 10 },
      { date: '2026-12-16', savings: 20, holdings: 0, overall: 20 },
      { date: '2026-12-17', savings: 20, holdings: 0, overall: 20 },
    ]);
  });

  it("uses `now` as today's cutoff", () => {
    const obs = [bank(8, local(16, 9), 10), bank(8, local(17, 16), 99)]; // 16:00 is after now (15:00)
    const series = buildDailySeries(obs, [{ kind: 'BANK', accountId: 8 }], totals, { days: 2, now });
    expect(series.map(p => p.savings)).toEqual([10, 10]);
  });

  it('handles empty input and non-positive day counts', () => {
    expect(buildDailySeries([], ACCOUNTS, totals, { days: 30, now })).toEqual([]);
    expect(buildDailySeries(OBS, ACCOUNTS, totals, { days: 0, now })).toEqual([]);
    expect(buildDailySeries(OBS, ACCOUNTS, totals, { days: -5, now })).toEqual([]);
    expect(buildDailySeries(OBS, [], totals, { days: 30, now })).toEqual([]);
  });

  it('keeps up with ~5,000 observations over 30 days', () => {
    const many: BalanceObservation[] = [];
    const accounts = Array.from({ length: 50 }, (_, i) => ({ kind: (i % 2 ? 'BROKER' : 'BANK') as 'BANK' | 'BROKER', accountId: i }));
    for (let i = 0; i < 5000; i++) {
      const a = accounts[i % accounts.length];
      const at = new Date(local(17).getTime() - (i % 40) * 86_400_000 - i * 1000);
      many.push(a.kind === 'BANK' ? bank(a.accountId, at, i) : report(a.accountId, at, i));
    }
    const started = performance.now();
    const series = buildDailySeries(many, accounts, totals, { days: 30, now });
    expect(series).toHaveLength(30);
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe('local-day helpers', () => {
  it('startOfLocalDay / endOfLocalDay / localDateKey', () => {
    const d = local(17, 15, 42, 7);
    expect(startOfLocalDay(d).getTime()).toBe(local(17).getTime());
    expect(endOfLocalDay(d).getTime()).toBe(local(18).getTime() - 1);
    expect(localDateKey(local(5, 23, 59))).toBe('2026-12-05');
  });
});
