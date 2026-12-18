import { describe, expect, it } from 'vitest';
import { mainboardIpoLine, snapshotMissesOpenIssues, type IpoLike } from '../../src/renderer/src/fx/greeting';

// Local times, so the tests hold in any time zone. 17 Dec 2026, 10:00.
const NOW = new Date(2026, 11, 17, 10, 0);
const TODAY = '2026-12-17';
const TOMORROW = '2026-12-18';

const ipo = (over: Partial<IpoLike>): IpoLike => ({
  segment: 'MAINBOARD', status: 'OPEN', openDate: '2026-12-15', closeDate: '2026-12-19', ...over,
});

describe('mainboardIpoLine', () => {
  it('counts open issues, the ones closing today and the ones opening tomorrow', () => {
    const line = mainboardIpoLine([
      ipo({}),
      ipo({ closeDate: TODAY }),
      ipo({ status: 'UPCOMING', openDate: TOMORROW, closeDate: '2026-12-22' }),
      ipo({ segment: 'SME', status: 'UPCOMING', openDate: TOMORROW, closeDate: '2026-12-22' }), // SME never counts
      ipo({ status: 'CLOSED', openDate: '2026-12-09', closeDate: '2026-12-11' }),
    ], NOW);
    expect(line).toEqual({
      open: 2, closingToday: 1, openingTomorrow: 1,
      text: '2 mainboard IPOs open · 1 closes today · 1 opens tomorrow',
    });
  });

  it('uses singular and plural forms', () => {
    expect(mainboardIpoLine([ipo({})], NOW).text).toBe('1 mainboard IPO open');
    expect(mainboardIpoLine([ipo({ closeDate: TODAY }), ipo({ closeDate: TODAY })], NOW).text)
      .toBe('2 mainboard IPOs open · 2 close today');
    expect(mainboardIpoLine([
      ipo({ status: 'UPCOMING', openDate: TOMORROW, closeDate: '2026-12-22' }),
      ipo({ status: 'UPCOMING', openDate: TOMORROW, closeDate: '2026-12-23' }),
    ], NOW).text).toBe('No mainboard IPOs open today · 2 open tomorrow');
  });

  it('says so when nothing is open today', () => {
    expect(mainboardIpoLine([], NOW).text).toBe('No mainboard IPOs open today');
    expect(mainboardIpoLine(null, NOW).text).toBe('No mainboard IPOs open today');
    // Upcoming but not tomorrow (or no dates yet): not mentioned.
    expect(mainboardIpoLine([
      ipo({ status: 'UPCOMING', openDate: '2026-12-21', closeDate: '2026-12-23' }),
      ipo({ status: 'UPCOMING', openDate: null, closeDate: null }),
    ], NOW).text).toBe('No mainboard IPOs open today');
  });

  it('trusts the dates over a stale status', () => {
    const line = mainboardIpoLine([
      ipo({ status: 'OPEN', closeDate: '2026-12-16' }), // closed yesterday
      ipo({ status: 'UPCOMING', openDate: TODAY, closeDate: '2026-12-19' }), // opened this morning
      ipo({ status: 'OPEN', openDate: TOMORROW, closeDate: '2026-12-22' }), // opens tomorrow
    ], NOW);
    expect(line).toMatchObject({ open: 1, closingToday: 0, openingTomorrow: 1 });
  });

  it('rolls "tomorrow" over at local midnight', () => {
    const lateEvening = new Date(2026, 11, 17, 23, 59);
    const justAfterMidnight = new Date(2026, 11, 18, 0, 1);
    const list = [ipo({ status: 'UPCOMING', openDate: TOMORROW, closeDate: '2026-12-22' })];
    expect(mainboardIpoLine(list, lateEvening).text).toBe('No mainboard IPOs open today · 1 opens tomorrow');
    expect(mainboardIpoLine(list, justAfterMidnight).text).toBe('1 mainboard IPO open');
  });

  it('ignores malformed dates', () => {
    expect(mainboardIpoLine([ipo({ status: 'UPCOMING', openDate: '18-12-2026', closeDate: 'soon' })], NOW).text)
      .toBe('No mainboard IPOs open today');
  });
});

describe('snapshotMissesOpenIssues', () => {
  it('is true only when NSE current issues could not be read', () => {
    expect(snapshotMissesOpenIssues(['NSE current issues: HTTP 401'])).toBe(true);
    expect(snapshotMissesOpenIssues(['GMP unavailable: timeout', 'NSE corporate actions: HTTP 503'])).toBe(false);
    expect(snapshotMissesOpenIssues([])).toBe(false);
    expect(snapshotMissesOpenIssues(null)).toBe(false);
    expect(snapshotMissesOpenIssues(undefined)).toBe(false);
    expect(snapshotMissesOpenIssues([42, null])).toBe(false);
  });
});
