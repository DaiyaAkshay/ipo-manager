/**
 * Greeting header text (pure, unit-tested): "Good morning, Akshay" and today's
 * mainboard IPO line from a Market Watch snapshot ("2 mainboard IPOs open ·
 * 1 closes today"). Markup and styling: the .fx-greeting* classes in fx.css.
 */
import { addLocalDays, localDateKey } from './history';

export type DayPart = 'morning' | 'afternoon' | 'evening';

/** Local time: 05:00–11:59 morning, 12:00–16:59 afternoon, otherwise evening. */
export function dayPart(now: Date): DayPart {
  const h = now.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  return 'evening';
}

/** "Good morning, Akshay", or just "Good morning" when the name is blank. */
export function greetingText(now: Date, name?: string | null): string {
  const hello = `Good ${dayPart(now)}`;
  const clean = String(name ?? '').replace(/\s+/g, ' ').trim();
  return clean ? `${hello}, ${clean}` : hello;
}

/** The fields of a Market Watch IPO row this needs (IpoIntel has them all). */
export interface IpoLike {
  /** 'MAINBOARD' | 'SME' */
  segment: string;
  /** 'OPEN' | 'UPCOMING' | 'CLOSED' */
  status: string;
  /** 'YYYY-MM-DD' */
  openDate?: string | null;
  /** 'YYYY-MM-DD' */
  closeDate?: string | null;
}

export interface IpoSummary {
  /** Mainboard issues open today. */
  open: number;
  /** Of those, the ones whose last day is today. */
  closingToday: number;
  /** Mainboard issues that have not opened yet. */
  upcoming: number;
  /** "2 mainboard IPOs open · 1 closes today" / "No mainboard IPOs open · 2 upcoming" / "No mainboard IPOs open". */
  text: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: string | null | undefined): string | null => (typeof v === 'string' && DAY.test(v.trim()) ? v.trim() : null);

/**
 * Count today's mainboard IPOs. SME issues never count. The dates win over a
 * stale status: a snapshot fetched yesterday can still say OPEN for an issue
 * that has since closed, or UPCOMING for one that opened this morning.
 * `today` is a local 'YYYY-MM-DD' or a Date (its local day).
 */
export function summarizeMainboardIpos(ipos: readonly IpoLike[] | null | undefined, today: string | Date): IpoSummary {
  const todayKey = today instanceof Date ? localDateKey(today) : String(today).trim();
  let open = 0;
  let closingToday = 0;
  let upcoming = 0;

  for (const ipo of ipos ?? []) {
    if (!ipo || String(ipo.segment).toUpperCase() !== 'MAINBOARD') continue;
    const status = String(ipo.status).toUpperCase();
    if (status === 'CLOSED') continue;
    const opens = day(ipo.openDate);
    const closes = day(ipo.closeDate);
    if (closes && closes < todayKey) continue; // over, whatever the status says
    if (opens && opens > todayKey) {
      upcoming += 1;
      continue;
    }
    const isOpen = status === 'OPEN' || (status === 'UPCOMING' && opens !== null);
    if (isOpen) {
      open += 1;
      if (closes === todayKey) closingToday += 1;
    } else if (status === 'UPCOMING') {
      upcoming += 1; // no dates yet
    }
  }

  let text: string;
  if (open > 0) {
    text = `${open} mainboard IPO${open === 1 ? '' : 's'} open`;
    if (closingToday > 0) text += ` · ${closingToday} close${closingToday === 1 ? 's' : ''} today`;
  } else {
    text = upcoming > 0 ? `No mainboard IPOs open · ${upcoming} upcoming` : 'No mainboard IPOs open';
  }
  return { open, closingToday, upcoming, text };
}

export interface GreetingIpoLine {
  /** Mainboard issues open today. */
  open: number;
  /** Of those, the ones whose last day is today. */
  closingToday: number;
  /** Mainboard issues (not closed) whose first day is tomorrow. */
  openingTomorrow: number;
  /** "2 mainboard IPOs open · 1 closes today · 1 opens tomorrow" / "No mainboard IPOs open today". */
  text: string;
}

/**
 * The greeting header's second line. Open and closing-today counts follow
 * summarizeMainboardIpos (mainboard only, dates win over a stale status);
 * "opens tomorrow" counts mainboard issues, not closed, whose open date is
 * tomorrow's local date. Snapshot dates are 'YYYY-MM-DD' (NSE's Indian
 * calendar dates), compared with the local calendar day of `now`.
 */
export function mainboardIpoLine(ipos: readonly IpoLike[] | null | undefined, now: Date): GreetingIpoLine {
  const todayKey = localDateKey(now);
  const tomorrowKey = localDateKey(addLocalDays(now, 1));
  const { open, closingToday } = summarizeMainboardIpos(ipos, todayKey);
  let openingTomorrow = 0;
  for (const ipo of ipos ?? []) {
    if (!ipo || String(ipo.segment).toUpperCase() !== 'MAINBOARD') continue;
    if (String(ipo.status).toUpperCase() === 'CLOSED') continue;
    if (day(ipo.openDate) === tomorrowKey) openingTomorrow += 1;
  }
  const parts: string[] = [];
  if (open > 0) {
    parts.push(`${open} mainboard IPO${open === 1 ? '' : 's'} open`);
    if (closingToday > 0) parts.push(`${closingToday} close${closingToday === 1 ? 's' : ''} today`);
  } else {
    parts.push('No mainboard IPOs open today');
  }
  if (openingTomorrow > 0) parts.push(`${openingTomorrow} open${openingTomorrow === 1 ? 's' : ''} tomorrow`);
  return { open, closingToday, openingTomorrow, text: parts.join(' · ') };
}

/**
 * True when a Market Watch snapshot could not read NSE's list of current
 * issues (main records that as an error starting "NSE current issues"): its
 * "open today" count would be a guess, so the greeting hides the line.
 */
export function snapshotMissesOpenIssues(errors: readonly unknown[] | null | undefined): boolean {
  return Array.isArray(errors) && errors.some(e => typeof e === 'string' && e.startsWith('NSE current issues'));
}
