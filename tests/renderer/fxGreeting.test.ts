import { describe, expect, it } from 'vitest';
import { dayPart, greetingText, summarizeMainboardIpos, type IpoLike } from '../../src/renderer/src/fx/greeting';
import { isSameLocalDay } from '../../src/renderer/src/fx/time';

// Local times, so the tests hold in any time zone.
const at = (h: number, m = 0) => new Date(2026, 11, 17, h, m);

describe('greeting', () => {
  it('picks the part of the day from local time', () => {
    expect(dayPart(at(4, 59))).toBe('evening');
    expect(dayPart(at(5))).toBe('morning');
    expect(dayPart(at(11, 59))).toBe('morning');
    expect(dayPart(at(12))).toBe('afternoon');
    expect(dayPart(at(16, 59))).toBe('afternoon');
    expect(dayPart(at(17))).toBe('evening');
    expect(dayPart(at(23, 30))).toBe('evening');
  });

  it('adds the name only when there is one', () => {
    expect(greetingText(at(9), 'Akshay')).toBe('Good morning, Akshay');
    expect(greetingText(at(14), '  Akshay   Daiya ')).toBe('Good afternoon, Akshay Daiya');
    expect(greetingText(at(20), '')).toBe('Good evening');
    expect(greetingText(at(20), '   ')).toBe('Good evening');
    expect(greetingText(at(20), null)).toBe('Good evening');
    expect(greetingText(at(20))).toBe('Good evening');
  });
});

describe('summarizeMainboardIpos', () => {
  const TODAY = '2026-12-17';
  const ipo = (over: Partial<IpoLike>): IpoLike => ({
    segment: 'MAINBOARD', status: 'OPEN', openDate: '2026-12-15', closeDate: '2026-12-19', ...over,
  });

  it('counts open mainboard issues and the ones closing today', () => {
    const s = summarizeMainboardIpos([
      ipo({}),
      ipo({ closeDate: TODAY }),
      ipo({ segment: 'SME', closeDate: TODAY }), // SME never counts
      ipo({ status: 'CLOSED', closeDate: '2026-12-12' }),
    ], TODAY);
    expect(s).toEqual({ open: 2, closingToday: 1, upcoming: 0, text: '2 mainboard IPOs open · 1 closes today' });
  });

  it('uses singular and plural forms', () => {
    expect(summarizeMainboardIpos([ipo({})], TODAY).text).toBe('1 mainboard IPO open');
    expect(summarizeMainboardIpos([ipo({ closeDate: TODAY }), ipo({ closeDate: TODAY })], TODAY).text)
      .toBe('2 mainboard IPOs open · 2 close today');
  });

  it('lets the dates override a stale status', () => {
    const s = summarizeMainboardIpos([
      ipo({ status: 'OPEN', closeDate: '2026-12-16' }), // closed yesterday
      ipo({ status: 'UPCOMING', openDate: TODAY, closeDate: '2026-12-19' }), // opened this morning
      ipo({ status: 'OPEN', openDate: '2026-12-18', closeDate: '2026-12-22' }), // not open yet
    ], TODAY);
    expect(s).toMatchObject({ open: 1, closingToday: 0, upcoming: 1 });
  });

  it('says so when nothing is open', () => {
    expect(summarizeMainboardIpos([], TODAY).text).toBe('No mainboard IPOs open');
    expect(summarizeMainboardIpos(null, TODAY).text).toBe('No mainboard IPOs open');
    expect(summarizeMainboardIpos([ipo({ status: 'UPCOMING', openDate: null, closeDate: null })], TODAY).text)
      .toBe('No mainboard IPOs open · 1 upcoming');
  });

  it('accepts a Date for today (its local day)', () => {
    expect(summarizeMainboardIpos([ipo({ closeDate: TODAY })], at(10)).closingToday).toBe(1);
  });
});

describe('isSameLocalDay', () => {
  it('compares local calendar days, ISO and SQLite times alike', () => {
    const now = at(15);
    expect(isSameLocalDay(at(0, 1).toISOString(), now)).toBe(true);
    expect(isSameLocalDay(new Date(2026, 11, 16, 23, 59).toISOString(), now)).toBe(false);
    expect(isSameLocalDay(new Date(2026, 11, 18, 0, 0).toISOString(), now.getTime())).toBe(false);
    const sqlite = at(9).toISOString().slice(0, 19).replace('T', ' '); // UTC, no zone
    expect(isSameLocalDay(sqlite, now)).toBe(true);
  });

  it('is false for missing or unusable values', () => {
    for (const v of [null, undefined, '', 'soon']) expect(isSameLocalDay(v, at(12))).toBe(false);
    expect(isSameLocalDay(at(9).toISOString(), Number.NaN)).toBe(false);
  });
});
