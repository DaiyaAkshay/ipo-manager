import { Fragment, useEffect, useState, useCallback, useRef, useMemo, useId } from 'react';
import { TOTP } from 'totp-generator';
import auLogo from '../assets/logos/au.png';
import yesLogo from '../assets/logos/yes.png';
import sbiLogo from '../assets/logos/sbi.png';
import kotakLogo from '../assets/logos/kotak.png';
import iciciLogo from '../assets/logos/icici.png';
import bobLogo from '../assets/logos/bob.png';
import pnbLogo from '../assets/logos/pnb.png';
import hdfcLogo from '../assets/logos/hdfc.svg';
import axisLogo from '../assets/logos/axis.svg';
import zerodhaLogo from '../assets/logos/zerodha.png';
import dhanLogo from '../assets/logos/dhan.png';
import angelLogo from '../assets/logos/angel.png';
import miraeLogo from '../assets/logos/mirae.png';
import shoonyaLogo from '../assets/logos/shoonya.png';
import fyersLogo from '../assets/logos/fyers.png';
import growwLogo from '../assets/logos/groww.png';
import { MarketIntelPage } from './MarketIntel';
import { DevCredit } from '../components/DevCredit';
import { ModalShell } from '../components/ModalShell';
import { CountUp } from '../components/fx/CountUp';
import { Sparkline } from '../components/fx/Sparkline';
import { FreshnessRing } from '../components/fx/FreshnessRing';
import { ChangeChip } from '../components/fx/ChangeChip';
import { fireConfetti } from '../components/fx/confetti';
import { playSound, speak, soundSpec, soundDuration, SOUND_NAMES, SOUND_LABELS, type SoundName } from '../fx/sound';
import { getUiPrefs, setUiPrefs, useUiPref, useUiPrefs, type SoundPack, type ThemeName } from '../fx/prefs';
import { applyTheme } from '../fx/theme';
import { useReducedMotion } from '../fx/motion';
import {
  FAMILY_PALETTE, familyAccent, familyAccentStyle, familyPaletteIndex, hasFamilyAccentOverride,
  setFamilyAccent, useFamilyAccents,
} from '../fx/familyColor';
import { greetingText, mainboardIpoLine, snapshotMissesOpenIssues, type IpoLike } from '../fx/greeting';
import {
  buildDailySeries, totalsAsOf, startOfLocalDay, localDateKey,
  type BalanceObservation, type AccountRef, type AccountState, type Totals, type TotalsFn,
} from '../fx/history';
import { isSameLocalDay, parseTimestamp } from '../fx/time';
import { changeChipText } from '../fx/change';
import { useMinuteTick } from '../fx/ticker';
import { dropFinishedTurns } from '../fx/turns';

// â"€â"€ Types â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

interface Family { id: number; family_name: string; notes?: string; member_count: number; display_order: number; min_balance: number; }
interface BankRow {
  id: number;
  bank_code: string;
  account_last4: string | null;
  balance: string | null;
  balance_fetched_at: string | null;
  has_password: number;
}
interface BrokerRow {
  id: number;
  broker_code: string;
  has_password: number;
  balance: string | null;
  balance_fetched_at: string | null;
  portfolio_value?: number | null;
  portfolio_fetched_at?: string | null;
}
type MemberDocumentType = 'PAN' | 'AADHAAR' | 'BIRTH_CERTIFICATE' | 'CHEQUE';
interface MemberDocumentSummary {
  docType: MemberDocumentType;
  hasFile: boolean;
  originalName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  uploadedAt: string | null;
}
type MemberDocumentSummaryMap = Record<MemberDocumentType, MemberDocumentSummary>;
interface MemberDocumentDraft extends MemberDocumentSummary {
  selectedPath: string | null;
  remove: boolean;
  existingHasFile: boolean;
  existingOriginalName: string | null;
  existingMimeType: string | null;
  existingFileSize: number | null;
  existingUploadedAt: string | null;
}
type MemberDocumentDraftMap = Record<MemberDocumentType, MemberDocumentDraft>;
interface Member {
  id: number;
  full_name: string;
  member_type: 'INDIVIDUAL' | 'HUF';
  mobile?: string | null;
  email?: string | null;
  pan: string | null;
  aadhaar: string | null;
  pan_last4: string | null;
  aadhaar_last4: string | null;
  documents: MemberDocumentSummaryMap;
  banks: BankRow[];
  brokers: BrokerRow[];
}
/** Summary of a finished bulk refresh, shown as "6 of 7 updated" in its toast. */
interface ToastDone { fetched: number; total: number; tone: 'ok' | 'partial' | 'failed'; }
interface Toast { id: number; kind: 'success' | 'error' | 'info'; text: string; done?: ToastDone; /** "… needs you": see fx/turns.ts. */ turnFor?: string | null; }
interface GmailStatus {
  state: 'connected' | 'not_connected' | 'needs_reauth' | 'missing_credentials' | 'error';
  configured: boolean;
  hasRefreshToken: boolean;
  label: string;
  detail?: string;
}
interface BrokerPortfolioSummary {
  sheet_name: string;
  asset_scope: 'EQUITY' | 'MUTUAL_FUNDS' | 'COMBINED';
  client_id: string | null;
  statement_title: string | null;
  as_of_date: string | null;
  invested_value: number | null;
  present_value: number | null;
  unrealized_pnl: number | null;
  unrealized_pnl_pct: number | null;
}
interface BrokerPortfolioHolding {
  sheet_name: string;
  asset_scope: 'EQUITY' | 'MUTUAL_FUNDS' | 'COMBINED';
  is_combined_view: number;
  row_order: number;
  symbol: string;
  isin: string | null;
  sector: string | null;
  instrument_type: string | null;
  quantity_available: number | null;
  quantity_discrepant: number | null;
  quantity_long_term: number | null;
  quantity_pledged_margin: number | null;
  quantity_pledged_loan: number | null;
  average_price: number | null;
  previous_closing_price: number | null;
  unrealized_pnl: number | null;
  unrealized_pnl_pct: number | null;
}
interface BrokerPortfolioReport {
  reportId: number;
  brokerCode: string;
  reportKind: string;
  asOfDate: string | null;
  fileName: string | null;
  filePath: string;
  downloadedAt: string;
  summaries: BrokerPortfolioSummary[];
  holdings: BrokerPortfolioHolding[];
}

interface IpoBidHistoryEntry {
  id: number;
  bankCode: string;
  brokerCode: string | null;
  issueName: string;
  bidType: 'CUTOFF' | 'LIMIT';
  quantity: number;
  lotSize: number | null;
  enteredPrice: number | null;
  effectivePrice: number;
  blockedAmount: number;
  dematAccountLast4: string | null;
  panLast4: string | null;
  readyToSubmit: boolean;
  status: string;
  bankReference: string | null;
  pageUrl: string | null;
  warnings: string[];
  preparedAt: string | null;
  submittedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AuBidDraftOptions {
  member: { id: number; fullName: string; panLast4: string | null; };
  banks: { id: number; bank_code: string; }[];
  history: IpoBidHistoryEntry[];
}

interface IpoCatalogIssue {
  issueName: string;
  symbol: string | null;
  exchangePlatform: string | null;
  issueType: string | null;
  status: 'LIVE' | 'FORTHCOMING' | 'UNKNOWN';
  openDate: string | null;
  closeDate: string | null;
  priceMin: number | null;
  priceMax: number | null;
  lotSize: number | null;
  minimumBidQuantity: number | null;
  faceValue: number | null;
  detailUrl: string | null;
  fetchedAt?: string | null;
}

interface AuBidForm {
  bankId: number | null;
  issueName: string;
  lots: string;
  lotSize: string;
  bidType: 'CUTOFF' | 'LIMIT';
  bidPrice: string;
}

interface PreparedAuBid {
  id: number;
  memberId: number;
  memberName: string;
  bankId: number;
  bankCode: string;
  brokerId: number | null;
  brokerCode: string | null;
  issueName: string;
  bidType: 'CUTOFF' | 'LIMIT';
  quantity: number;
  lotSize: number | null;
  enteredPrice: number | null;
  effectivePrice: number;
  blockedAmount: number;
  dematAccountLast4: string | null;
  panLast4: string | null;
  readyToSubmit: boolean;
  warnings: string[];
  pageUrl: string;
  detectedIssueName: string | null;
  detectedDemat: string | null;
  detectedAmount: string | null;
  preparedAt: string;
}

const BANKS = ['AU', 'YES', 'SBI', 'KOTAK', 'ICICI', 'BOB', 'PNB', 'HDFC', 'AXIS'];
const BROKERS = ['ZERODHA', 'DHAN', 'ANGEL', 'MIRAE', 'SHOONYA', 'FYERS', 'GROWW', 'SURESH', 'UPSTOX'];
const MEMBER_DOCUMENT_TYPES: MemberDocumentType[] = ['PAN', 'AADHAAR', 'BIRTH_CERTIFICATE', 'CHEQUE'];

const BANK_THUMB: Record<string, string> = {
  AU: 'AU',
  YES: 'YB',
  SBI: 'SB',
  KOTAK: 'KT',
  ICICI: 'IC',
  BOB: 'BO',
  PNB: 'PN',
  HDFC: 'HD',
  AXIS: 'AX',
};

const BROKER_THUMB: Record<string, string> = {
  ZERODHA: 'ZE',
  DHAN: 'DH',
  ANGEL: 'AN',
  MIRAE: 'MS',
  SHOONYA: 'SH',
  FYERS: 'FY',
  FYRES: 'FY',
  GROWW: 'GW',
  SURESH: 'SR',
  UPSTOX: 'UP',
};

const BANK_LOGO_SRC: Record<string, string> = {
  AU: auLogo,
  YES: yesLogo,
  SBI: sbiLogo,
  KOTAK: kotakLogo,
  ICICI: iciciLogo,
  BOB: bobLogo,
  PNB: pnbLogo,
  HDFC: hdfcLogo,
  AXIS: axisLogo,
};

const BROKER_LOGO_SRC: Record<string, string> = {
  ZERODHA: zerodhaLogo,
  DHAN: dhanLogo,
  ANGEL: angelLogo,
  MIRAE: miraeLogo,
  SHOONYA: shoonyaLogo,
  FYERS: fyersLogo,
  FYRES: fyersLogo,
  GROWW: growwLogo,
};

const blankBank   = (code: string) => ({ bank_code: code, user_id: '', password: '', account_number: '', customer_id: '', ifsc: '' });
const blankBroker = (code: string) => ({ broker_code: code, user_id: '', password: '', client_id: '', totp_secret: '', broker_mobile: '', broker_email: '' });

function documentLabel(docType: MemberDocumentType): string {
  switch (docType) {
    case 'PAN': return 'PAN';
    case 'AADHAAR': return 'Aadhaar';
    case 'BIRTH_CERTIFICATE': return 'Birth Certificate';
    case 'CHEQUE': return 'Cheque';
    default: return docType;
  }
}

function createDocumentSummary(docType: MemberDocumentType, summary?: Partial<MemberDocumentSummary>): MemberDocumentSummary {
  return {
    docType,
    hasFile: !!summary?.hasFile,
    originalName: summary?.originalName || null,
    mimeType: summary?.mimeType || null,
    fileSize: summary?.fileSize ?? null,
    uploadedAt: summary?.uploadedAt || null,
  };
}

function emptyMemberDocuments(): MemberDocumentSummaryMap {
  return MEMBER_DOCUMENT_TYPES.reduce((acc, docType) => {
    acc[docType] = createDocumentSummary(docType);
    return acc;
  }, {} as MemberDocumentSummaryMap);
}

function createDocumentDraft(docType: MemberDocumentType, summary?: Partial<MemberDocumentSummary>): MemberDocumentDraft {
  const base = createDocumentSummary(docType, summary);
  return {
    ...base,
    selectedPath: null,
    remove: false,
    existingHasFile: base.hasFile,
    existingOriginalName: base.originalName,
    existingMimeType: base.mimeType,
    existingFileSize: base.fileSize,
    existingUploadedAt: base.uploadedAt,
  };
}

function createDocumentDrafts(summaries?: Partial<MemberDocumentSummaryMap>): MemberDocumentDraftMap {
  return MEMBER_DOCUMENT_TYPES.reduce((acc, docType) => {
    acc[docType] = createDocumentDraft(docType, summaries?.[docType]);
    return acc;
  }, {} as MemberDocumentDraftMap);
}

interface MemberForm {
  full_name: string; member_type: 'INDIVIDUAL' | 'HUF'; dob: string;
  mobile: string; email: string; email_password: string;
  pan: string; aadhaar: string;
  documents: MemberDocumentDraftMap;
  banks:   { bank_code: string; user_id: string; password: string; account_number: string; customer_id: string; ifsc: string; }[];
  brokers: { broker_code: string; user_id: string; password: string; client_id: string; totp_secret: string; broker_mobile: string; broker_email: string; }[];
}

const emptyMemberForm = (): MemberForm => ({
  full_name: '', member_type: 'INDIVIDUAL', dob: '', mobile: '', email: '', email_password: '',
  pan: '', aadhaar: '',
  documents: createDocumentDrafts(),
  banks: [], brokers: [],
});

const emptyAuBidForm = (): AuBidForm => ({
  bankId: null,
  issueName: '',
  lots: '',
  lotSize: '',
  bidType: 'CUTOFF',
  bidPrice: '',
});

/**
 * Parse a timestamp from the vault. SQLite's CURRENT_TIMESTAMP is UTC but has
 * no zone marker ("2026-09-26 08:30:00"); plain `new Date()` reads that as
 * LOCAL time — 5h30m off in IST — so normalise it to ISO-with-Z first.
 */
function parseDbTime(value: string | null | undefined): number {
  if (!value) return NaN;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? value.replace(' ', 'T') + 'Z'
    : value;
  return new Date(normalized).getTime();
}

/**
 * A broker's portfolio figure can come from two places: the "Portfolio:" part
 * of the last login balance fetch, or the last downloaded holdings report.
 * Show whichever is newer — before, the login value always won, so a fresh
 * report download changed neither the figure nor the "updated" time.
 */
function latestBrokerPortfolio(
  balancePortfolio: number | null,
  balanceAt: string | null | undefined,
  reportPortfolio: number | null | undefined,
  reportAt: string | null | undefined,
): { value: number | null; updatedAt: string | null } {
  const bt = parseDbTime(balanceAt);
  const rt = parseDbTime(reportAt);
  const reportNewer = Number.isFinite(rt) && (!Number.isFinite(bt) || rt >= bt);
  const value = reportNewer
    ? (reportPortfolio ?? balancePortfolio ?? null)
    : (balancePortfolio ?? reportPortfolio ?? null);
  const updatedAt = reportNewer ? (reportAt ?? null) : (balanceAt ?? reportAt ?? null);
  return { value, updatedAt };
}

/**
 * One staleness rule for banks and brokers: a figure older than this is shown
 * greyed with an amber clock, so a total never quietly includes month-old data.
 */
const STALE_AFTER_DAYS = 3;
function isStale(iso: string | null | undefined): boolean {
  const t = parseDbTime(iso);
  return Number.isFinite(t) && (Date.now() - t) / 86_400_000 > STALE_AFTER_DAYS;
}

/**
 * The "Updated" cell. Amber while its row is being fetched (`pending`), then it
 * fades back to its normal colour when a fresh figure lands (`fresh`; re-key
 * the cell to replay that). A stale figure keeps its amber text and tooltip;
 * the ⏱ glyph gave way to the freshness ring round the row's logo, and screen
 * readers hear "(stale)" instead.
 */
function AgeCell({ iso, pending = false, fresh = false }: { iso: string | null | undefined; pending?: boolean; fresh?: boolean }) {
  const fx = pending ? ' fx-updated-pending' : fresh ? ' fx-updated-fresh' : '';
  if (!iso) return <td className={`account-time-cell${fx}`}>—</td>;
  const stale = isStale(iso);
  return (
    <td className={`account-time-cell${stale ? ' is-stale' : ''}${fx}`}
      title={stale ? `Older than ${STALE_AFTER_DAYS} days — refresh before relying on it` : undefined}>
      {formatAge(iso)}
      {stale && <span className="fx-sr-only"> (stale)</span>}
    </td>
  );
}

function formatAge(iso: string | null): string {
  if (!iso) return '';
  const parsed = parseDbTime(iso);
  if (!Number.isFinite(parsed)) return '';
  const diff = Date.now() - parsed;
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function describeDocumentDraft(doc: MemberDocumentDraft): string {
  if (doc.remove) return 'Will be removed when you save this member.';
  if (doc.selectedPath) {
    const size = formatFileSize(doc.fileSize);
    return `${doc.originalName || 'Selected file'}${size ? ` · ${size}` : ''} · save member to store it.`;
  }
  if (doc.hasFile) {
    const age = formatAge(doc.uploadedAt);
    return `${doc.originalName || 'Saved document'}${age ? ` · uploaded ${age}` : ''}`;
  }
  return 'No softcopy uploaded yet.';
}

interface BalanceParts {
  savings: number;
  deposit: number;
  /** Loan / overdraft account (Kotak): never counted in savings or FD totals. */
  loan: boolean;
  withdrawable: number;
  outstanding: number;
}

/** Keyboard activation for clickable non-button elements (sidebar items). */
function activateOnEnterOrSpace(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    e.currentTarget.click();
  }
}

/** AU IPO picker: savings below this are flagged (≈ one mainboard lot). */
const AU_IPO_LOW_BALANCE = 15_000;

/** Banks whose accounts in this app are loan / overdraft accounts. */
const LOAN_BANK_CODES = new Set(['KOTAK']);

/**
 * Split a bank balance string into savings (liquid) and deposit (FD) amounts.
 *
 * Recognised formats:
 *   "Savings: ₹8,141.37 | Deposit: ₹2,00,000.00"            → AU Bank
 *   "Withdrawable: ₹2,74,571.80 | Savings: ₹74,571.80 | FD Sweep-in: ₹2,00,000.00"  → Kotak
 *   "₹74,571.80"                                              → SBI / YES (all savings)
 *
 * "Deposit" label  → deposit bucket (FD, Deposit Account Balance, FD Sweep-in)
 * "Savings" label  → savings bucket (Savings Account Balance, Account Balance)
 * Plain ₹X or Withdrawable only → savings bucket (no FD component)
 *
 * Kotak (LOAN_BANK_CODES) or any "Outstanding:" string is a loan / overdraft
 * account: "Withdrawable: ₹x | Outstanding: ₹y" → loan=true, savings=deposit=0,
 * so it never inflates the savings / FD totals.
 */
function parseBalanceParts(balance: string | null, bankCode?: string): BalanceParts {
  const empty: BalanceParts = { savings: 0, deposit: 0, loan: false, withdrawable: 0, outstanding: 0 };
  const isLoan = (!!bankCode && LOAN_BANK_CODES.has(bankCode)) || /Outstanding\s*:/i.test(balance || '');
  if (!balance) return { ...empty, loan: isLoan };

  const amt = (s: string) => parseFloat(s.replace(/,/g, ''));

  // Named-component extraction helpers
  const find = (re: RegExp) => { const m = balance.match(re); return m ? amt(m[1]) : 0; };

  // Loan / overdraft: show what can be drawn and what is owed, but keep it out
  // of every savings / FD total.
  if (isLoan) {
    return {
      ...empty,
      loan: true,
      withdrawable: find(/Withdrawable[^|₹]*:\s*₹\s*([\d,]+(?:\.\d{1,2})?)/i),
      outstanding: find(/Outstanding[^|₹]*:\s*₹\s*([\d,]+(?:\.\d{1,2})?)/i),
    };
  }

  const deposit = find(/(?:FD\s*Sweep[\s-]?in|Deposit(?:\s+Account\s+Balance)?)\s*[^|₹]*:\s*₹\s*([\d,]+\.\d{2})/i);
  const savings = find(/(?:Savings(?:\s+Account\s+Balance)?|Account\s+Balance)\s*[^|₹]*:\s*₹\s*([\d,]+\.\d{2})/i);

  // If we found at least one named component, trust those values
  if (savings > 0 || deposit > 0) return { ...empty, savings, deposit };

  // Fallback: if only "Withdrawable" or a bare ₹X.XX, treat entire amount as savings
  const withdrawable = find(/Withdrawable[^|₹]*:\s*₹\s*([\d,]+\.\d{2})/i);
  if (withdrawable > 0) return { ...empty, savings: withdrawable };

  const plain = balance.match(/₹\s*([\d,]+\.\d{2})/);
  return { ...empty, savings: plain ? amt(plain[1]) : 0 };
}

interface BrokerBalanceParts { funds: number | null; portfolio: number | null; positions: number | null; }

/**
 * Split a broker balance string into funds / portfolio / positions amounts.
 *
 * Recognised formats:
 *   "Funds: ₹1,23,456.78 | Portfolio: ₹4,56,789.00 | Positions: ₹0.00"
 *   "Funds: ₹1,23,456.78"
 *   "₹1,23,456.78"   (legacy single-value broker balance, treated as funds)
 *
 * `null` = the label wasn't in the string. `0` = label present, value is zero.
 * The UI uses this distinction to render zero-value chips (so the user can
 * tell the data was fetched) while hiding chips for unfetched categories.
 */
function parseBrokerBalance(balance: string | null): BrokerBalanceParts {
  if (!balance) return { funds: null, portfolio: null, positions: null };
  const amt = (s: string) => parseFloat(s.replace(/,/g, ''));
  // Match label + signed amount. Sign can sit before OR after ₹
  // ("Positions: -₹500.00" or "Positions: ₹-500.00") — both forms occur.
  const findSigned = (label: string): number | null => {
    const re = new RegExp(`${label}\\s*:\\s*(-?)₹\\s*(-?)([\\d,]+(?:\\.\\d{1,2})?)`, 'i');
    const m = balance.match(re);
    if (!m) return null;
    const sign = (m[1] === '-' || m[2] === '-') ? -1 : 1;
    return sign * amt(m[3]);
  };

  const funds     = findSigned('Funds');
  const portfolio = findSigned('Portfolio');
  const positions = findSigned('Positions');

  if (funds !== null || portfolio !== null || positions !== null) {
    return { funds, portfolio, positions };
  }

  // Fallback: bare "₹X" (legacy broker balance format) → treat as funds
  const plain = balance.match(/₹\s*([\d,]+(?:\.\d{1,2})?)/);
  return { funds: plain ? amt(plain[1]) : null, portfolio: null, positions: null };
}

/** One member's broker money: free funds + equity holdings (portfolio value). */
interface BrokerMoney { funds: number; holdings: number; byBroker: Array<{ code: string; funds: number | null; holdings: number | null }> }

function computeMemberBrokerMoney(member: Pick<Member, 'brokers'>): BrokerMoney {
  const out: BrokerMoney = { funds: 0, holdings: 0, byBroker: [] };
  for (const b of member.brokers) {
    if (!b.has_password) continue;
    const bp = parseBrokerBalance(b.balance);
    const holdings = latestBrokerPortfolio(bp.portfolio, b.balance_fetched_at, b.portfolio_value, b.portfolio_fetched_at).value;
    out.funds += bp.funds ?? 0;
    out.holdings += holdings ?? 0;
    out.byBroker.push({ code: b.broker_code, funds: bp.funds, holdings });
  }
  return out;
}

function computeFamilyBrokerMoney(memberList: Array<Pick<Member, 'brokers'>>): { funds: number; holdings: number } {
  return memberList.reduce((acc, m) => {
    const x = computeMemberBrokerMoney(m);
    return { funds: acc.funds + x.funds, holdings: acc.holdings + x.holdings };
  }, { funds: 0, holdings: 0 });
}

/** Aggregate savings + deposit totals across all members of a family. */
function computeFamilyParts(memberList: Array<Pick<Member, 'banks'>>): BalanceParts {
  return memberList.reduce((acc, m) => {
    m.banks.forEach(b => {
      const p = parseBalanceParts(b.balance, b.bank_code);
      acc.savings += p.savings;
      acc.deposit += p.deposit;
      acc.withdrawable += p.withdrawable;
      acc.outstanding += p.outstanding;
    });
    return acc;
  }, { savings: 0, deposit: 0, loan: false, withdrawable: 0, outstanding: 0 });
}

/**
 * Totals chips: Savings · FD · Bank total · Holdings · Broker funds · Loan O/S ·
 * Overall. "Bank total" is savings + FD only; "Overall" = bank total + holdings
 * + broker funds − loan/overdraft outstanding (Kotak). Earlier the bank-only sum
 * was labelled just "Total" and sat before Holdings, so it read as a grand total.
 */
function TotalsRow({ parts, broker, className = 'grand-total-row', trends = null, changes = null, animate = true }: {
  parts: BalanceParts;
  broker: { funds: number; holdings: number };
  className?: string;
  /** Grand totals only: 30-day sparklines under Savings, Holdings and Overall. */
  trends?: TotalsTrends | null;
  /** Grand totals only: "since yesterday" chips for Holdings and Overall. */
  changes?: TotalsChanges | null;
  /** false: figures change without rolling or flashing (the grand row while families load). */
  animate?: boolean;
}) {
  const bankTotal = parts.savings + parts.deposit;
  const overall = computeOverall(parts, broker);
  const anyBroker = broker.holdings > 0 || broker.funds !== 0;
  if (bankTotal <= 0 && !anyBroker && parts.outstanding <= 0) return null;
  const money = (value: number, goodWhen: 'up' | 'down' = 'up') => (
    <CountUp value={value} format={formatTableAmount} flash={animate} durationMs={animate ? undefined : 0} goodWhen={goodWhen} />
  );
  return (
    <div className={className}>
      {parts.savings > 0 && (
        <TrendChip tone="savings" label="Savings" values={trends?.savings} labels={trends?.labels}>
          <span className="grand-total-chip savings"><span className="chip-label">Savings</span>{money(parts.savings)}</span>
        </TrendChip>
      )}
      {parts.deposit > 0 && (
        <span className="grand-total-chip deposit"><span className="chip-label">FD</span>{money(parts.deposit)}</span>
      )}
      {parts.savings > 0 && parts.deposit > 0 && (
        <span className="grand-total-chip total" title="Savings + FD (bank accounts only)"><span className="chip-label">Bank total</span>{money(bankTotal)}</span>
      )}
      {broker.holdings > 0 && (
        <TrendChip tone="holdings" label="Holdings" values={trends?.holdings} labels={trends?.labels} delta={changes ? changes.holdings : null}>
          <span className="grand-total-chip holdings" title="Equity holdings (latest portfolio value)"><span className="chip-label">Holdings</span>{money(broker.holdings)}</span>
        </TrendChip>
      )}
      {broker.funds !== 0 && (
        <span className="grand-total-chip funds" title="Free funds in broker accounts"><span className="chip-label">Broker funds</span>{money(broker.funds)}</span>
      )}
      {parts.outstanding > 0 && (
        <span className="grand-total-chip outstanding" title="Loan / overdraft outstanding (Kotak) — subtracted from Overall"><span className="chip-label">Loan O/S</span>{money(parts.outstanding, 'down')}</span>
      )}
      {(anyBroker || parts.outstanding > 0) && (
        <TrendChip tone="overall" label="Overall" values={trends?.overall} labels={trends?.labels} delta={changes ? changes.overall : null}>
          <span className="grand-total-chip overall" title="Bank total + holdings + broker funds − loan outstanding"><span className="chip-label">Overall</span>{money(overall)}</span>
        </TrendChip>
      )}
    </div>
  );
}

/** "Overall" exactly as the totals chips work it out; the balance history reuses it. */
function computeOverall(parts: BalanceParts, broker: { funds: number; holdings: number }): number {
  const bankTotal = parts.savings + parts.deposit;
  return bankTotal + broker.holdings + broker.funds - parts.outstanding;
}

/** Daily grand totals for the sparklines: oldest day first, today (the live figures) last. */
interface TotalsTrends { labels: string[]; savings: number[]; holdings: number[]; overall: number[]; }
/** Live figure minus the figure at the end of yesterday; null = not enough history. */
interface TotalsChanges { holdings: number | null; overall: number | null; }

/** "₹1,23,456" / "-₹5,000" (whole rupees, like the chips). */
function formatRupees(n: number): string {
  const s = formatTableAmount(n);
  return s.startsWith('-') ? `-₹${s.slice(1)}` : `₹${s}`;
}

/**
 * A totals chip with its 30-day sparkline underneath and, for Holdings and
 * Overall, the change since yesterday below that. With no history (or under
 * two days of it) it is the bare chip, exactly as before.
 */
function TrendChip({ tone, label, values, labels, delta, children }: {
  tone: 'savings' | 'holdings' | 'overall';
  label: string;
  values?: number[];
  labels?: string[];
  delta?: number | null;
  children: React.ReactNode;
}) {
  const line = values && values.length >= 2 ? values : null;
  const change = delta === undefined ? null : changeChipText(delta, formatRupees);
  if (!line && !change) return <>{children}</>;
  const from = line && labels?.[0] ? ` on ${labels[0]}` : '';
  return (
    <span className={`fx-chip-trend ${tone}`}>
      {children}
      {line && (
        <Sparkline
          values={line}
          labels={labels}
          formatValue={formatRupees}
          ariaLabel={`${label}, last ${line.length} days: ${formatRupees(line[0])}${from}, ${formatRupees(line[line.length - 1])} today`}
        />
      )}
      {change && <ChangeChip delta={delta ?? null} format={formatRupees} />}
    </span>
  );
}

// ── Balance history (sparklines, "since yesterday") ─────────────────────────

/** Days of history to ask main for: the 30 on the sparkline plus one before them. */
const HISTORY_FETCH_DAYS = 31;
const TREND_DAYS = 30;
/** A live figure this much newer than its last observation counts as a new reading. */
const LIVE_NEWER_MARGIN_MS = 5_000;
/** History is re-read this long after a fetch (a burst of fetches → one read). */
const HISTORY_REFRESH_DELAY_MS = 1_500;
/** How long a row shows its ✓ after a fresh figure (the ✓ fades out by ~2.7 s). */
const JUST_UPDATED_MS = 2_800;
/** Gold sheen on the AU IPO button after a bid is filed (two 1.2 s passes). */
const AU_BID_SHINE_MS = 2_500;

/** 'YYYY-MM-DD' (a local day) → "17 Dec". */
function formatTrendDay(key: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return key;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    .toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/**
 * History totals with the chips' own rules: each account state becomes a bank
 * or broker row and goes through computeFamilyParts / computeFamilyBrokerMoney
 * (parseBalanceParts, parseBrokerBalance, latestBrokerPortfolio), and Overall is
 * computeOverall. `codes` maps "BANK:<id>" / "BROKER:<id>" to the bank or
 * broker code (Kotak's code makes it a loan account).
 */
function makeHistoryTotals(codes: Map<string, string>): TotalsFn {
  return (states: AccountState[]): Totals => {
    const banks: BankRow[] = [];
    const brokers: BrokerRow[] = [];
    for (const s of states) {
      const code = codes.get(`${s.kind}:${s.accountId}`) ?? '';
      if (s.kind === 'BANK') {
        banks.push({ id: s.accountId, bank_code: code, account_last4: null, balance: s.balance, balance_fetched_at: s.balanceAt, has_password: 1 });
      } else {
        brokers.push({
          id: s.accountId, broker_code: code, has_password: 1,
          balance: s.balance, balance_fetched_at: s.balanceAt,
          portfolio_value: s.reportValue, portfolio_fetched_at: s.reportAt,
        });
      }
    }
    const parts = computeFamilyParts([{ banks }]);
    const broker = computeFamilyBrokerMoney([{ brokers }]);
    return { savings: parts.savings, holdings: broker.holdings, overall: computeOverall(parts, broker) };
  };
}

/**
 * 30-day lines and "since yesterday" changes for the grand totals chips.
 *
 * Covers exactly the accounts those chips count: every bank account and every
 * broker account with saved credentials, in the families shown. Main's history
 * is filled in from the live rows where it has a gap (an account it never saw,
 * or a live figure newer than its last observation): without that, such an
 * account would be missing from "yesterday" and its whole balance would read as
 * a change. Filled-in points never reach back before main's first real one.
 * Today's point is the live chips. Nothing shows until main has history for at
 * least one of these accounts.
 */
function grandHistory(
  observations: readonly BalanceObservation[],
  families: Family[],
  members: Record<number, Member[]>,
  live: Totals,
  now: Date,
): { trends: TotalsTrends | null; changes: TotalsChanges | null } {
  const none = { trends: null, changes: null };
  const accounts: AccountRef[] = [];
  const codes = new Map<string, string>();
  const liveRows: Array<{
    kind: 'BANK' | 'BROKER'; accountId: number; memberId: number; code: string;
    balance: string | null; balanceAt: string | null; report: number | null; reportAt: string | null;
  }> = [];
  for (const f of families) {
    for (const m of members[f.id] || []) {
      for (const b of m.banks) {
        accounts.push({ kind: 'BANK', accountId: b.id });
        codes.set(`BANK:${b.id}`, b.bank_code);
        liveRows.push({ kind: 'BANK', accountId: b.id, memberId: m.id, code: b.bank_code, balance: b.balance, balanceAt: b.balance_fetched_at, report: null, reportAt: null });
      }
      for (const b of m.brokers) {
        if (!b.has_password) continue;
        accounts.push({ kind: 'BROKER', accountId: b.id });
        codes.set(`BROKER:${b.id}`, b.broker_code);
        liveRows.push({
          kind: 'BROKER', accountId: b.id, memberId: m.id, code: b.broker_code,
          balance: b.balance, balanceAt: b.balance_fetched_at,
          report: b.portfolio_value ?? null, reportAt: b.portfolio_fetched_at ?? null,
        });
      }
    }
  }
  if (!accounts.length) return none;

  // Newest real observation per account and series ("B" balance, "R" report),
  // and the earliest real one of any listed account.
  const listed = new Set(accounts.map(a => `${a.kind}:${a.accountId}`));
  const newest = new Map<string, number>();
  let first = Infinity;
  for (const o of observations) {
    // The same entries fx/history.ts would use, so `first` matches its own.
    const kind = o.kind === 'BANK' ? 'BANK' : o.kind === 'BROKER' || o.kind === 'BROKER_REPORT' ? 'BROKER' : null;
    if (!kind) continue;
    if (o.kind === 'BROKER_REPORT' ? !Number.isFinite(o.portfolioValue) : typeof o.balance !== 'string') continue;
    const key = `${kind}:${o.accountId}`;
    if (!listed.has(key)) continue;
    const t = parseTimestamp(o.at);
    if (!Number.isFinite(t)) continue;
    const seriesKey = `${o.kind === 'BROKER_REPORT' ? 'R' : 'B'}:${key}`;
    const prev = newest.get(seriesKey);
    if (prev === undefined || t > prev) newest.set(seriesKey, t);
    if (t < first) first = t;
  }
  if (!Number.isFinite(first)) return none;

  const filled: BalanceObservation[] = [];
  const fillAt = (seriesKey: string, liveAt: string | null): string | null => {
    const t = parseTimestamp(liveAt);
    const seen = newest.get(seriesKey);
    if (seen === undefined) return new Date(Number.isFinite(t) ? Math.max(t, first) : first).toISOString();
    return Number.isFinite(t) && t > seen + LIVE_NEWER_MARGIN_MS ? new Date(t).toISOString() : null;
  };
  for (const r of liveRows) {
    const key = `${r.kind}:${r.accountId}`;
    if (r.balance) {
      const at = fillAt(`B:${key}`, r.balanceAt);
      if (at) filled.push({ kind: r.kind, accountId: r.accountId, memberId: r.memberId, code: r.code, balance: r.balance, at });
    }
    if (r.report !== null && Number.isFinite(r.report)) {
      const at = fillAt(`R:${key}`, r.reportAt);
      if (at) filled.push({ kind: 'BROKER_REPORT', accountId: r.accountId, memberId: r.memberId, code: r.code, portfolioValue: r.report, at });
    }
  }
  const all = filled.length ? [...observations, ...filled] : observations;

  const totals = makeHistoryTotals(codes);
  const series = buildDailySeries(all, accounts, totals, { days: TREND_DAYS, now });
  const todayKey = localDateKey(now);
  if (series.length && series[series.length - 1].date === todayKey) {
    series[series.length - 1] = { date: todayKey, savings: live.savings, holdings: live.holdings, overall: live.overall };
  }
  const trends: TotalsTrends | null = series.length >= 2
    ? {
        labels: series.map(p => formatTrendDay(p.date)),
        savings: series.map(p => p.savings),
        holdings: series.map(p => p.holdings),
        overall: series.map(p => p.overall),
      }
    : null;
  const yesterday = totalsAsOf(all, accounts, totals, new Date(startOfLocalDay(now).getTime() - 1));
  const changes: TotalsChanges | null = yesterday
    ? { holdings: live.holdings - yesterday.holdings, overall: live.overall - yesterday.overall }
    : null;
  return { trends, changes };
}

/**
 * "Fresh today ✓": shown while every timestamp given falls on today's local
 * date. Re-checks on the shared minute tick, so it goes after midnight even
 * when nothing else re-renders.
 */
function FreshTodayBadge({ stamps, text, title }: { stamps: Array<string | null | undefined>; text: string; title: string }) {
  const now = useMinuteTick();
  if (!stamps.length || !stamps.every(s => isSameLocalDay(s, now))) return null;
  return <span className="fx-badge-fresh" title={title}>{text}</span>;
}

/**
 * Fetch times of every saved account (has_password) of these members — for a
 * broker the time its Updated cell shows — and how many members have one.
 */
function freshnessOfMembers(memberList: Array<Pick<Member, 'banks' | 'brokers'>>): { members: number; stamps: Array<string | null> } {
  let withAccounts = 0;
  const stamps: Array<string | null> = [];
  for (const m of memberList) {
    const before = stamps.length;
    for (const b of m.banks) {
      if (b.has_password) stamps.push(b.balance_fetched_at);
    }
    for (const b of m.brokers) {
      if (!b.has_password) continue;
      const bp = parseBrokerBalance(b.balance);
      stamps.push(latestBrokerPortfolio(bp.portfolio, b.balance_fetched_at, b.portfolio_value, b.portfolio_fetched_at).updatedAt);
    }
    if (stamps.length > before) withAccounts += 1;
  }
  return { members: withAccounts, stamps };
}

/** Bank / broker logo, initials when the image is missing. `pulse` while its row is being fetched. */
function LogoThumb({ kind, code, pulse = false }: { kind: 'bank' | 'broker'; code: string; pulse?: boolean }) {
  const [failed, setFailed] = useState(false);
  const initials = kind === 'bank'
    ? (BANK_THUMB[code] || code.slice(0, 2))
    : (BROKER_THUMB[code] || code.slice(0, 2));
  const src = kind === 'bank' ? BANK_LOGO_SRC[code] : BROKER_LOGO_SRC[code];

  return (
    <span className={`thumb thumb-${kind} thumb-${code.toLowerCase()}${pulse ? ' fx-logo-pulse' : ''}`}>
      {!failed && src ? (
        <img
          className="thumb-logo"
          src={src}
          alt={`${code} logo`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="thumb-fallback">{initials}</span>
      )}
    </span>
  );
}

/** Class names joined, or undefined when there are none (no empty class attribute). */
function cx(...names: Array<string | false | null | undefined>): string | undefined {
  const joined = names.filter(Boolean).join(' ');
  return joined || undefined;
}

/** Format a number in Indian Rupee notation: ₹2,08,141.37 */
function formatINR(amount: number): string {
  if (amount <= 0) return '';
  return formatINRRaw(amount);
}

/** Like formatINR but renders ₹0.00 instead of an empty string. */
function formatINRRaw(amount: number): string {
  const [intPart, dec] = Math.abs(amount).toFixed(2).split('.');
  const lastThree = intPart.slice(-3);
  const rest = intPart.slice(0, -3);
  const grouped = rest
    ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree
    : lastThree;
  return `${amount < 0 ? '-' : ''}₹${grouped}.${dec}`;
}

function formatTableAmount(amount: number): string {
  if (!Number.isFinite(amount)) return '—';
  const rounded = Math.round(amount);
  const raw = String(Math.abs(rounded));
  const lastThree = raw.slice(-3);
  const rest = raw.slice(0, -3);
  const grouped = rest
    ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree
    : lastThree;
  return `${rounded < 0 ? '-' : ''}${grouped}`;
}

function formatTableAmountText(value: string): string {
  const match = value.match(/(-?)\s*(?:₹|INR|Rs\.?)?\s*(-?)\s*([\d,]+(?:\.\d+)?)/i);
  if (!match) return value.replace(/₹|INR|Rs\.?/gi, '').trim();
  const sign = match[1] === '-' || match[2] === '-' ? -1 : 1;
  const amount = Number((match[3] || '').replace(/,/g, '')) * sign;
  return Number.isFinite(amount) ? formatTableAmount(amount) : value.replace(/₹|INR|Rs\.?/gi, '').trim();
}

function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function formatNullableNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (digits === 0) return String(Math.round(value));
  return value.toFixed(digits);
}

function formatIpoDate(value: string | null | undefined): string {
  if (!value) return '—';
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatIpoPriceBand(issue: IpoCatalogIssue | null): string {
  if (!issue) return '—';
  if (issue.priceMin !== null && issue.priceMax !== null) {
    if (issue.priceMin === issue.priceMax) return formatINRRaw(issue.priceMax);
    return `${formatINRRaw(issue.priceMin)} – ${formatINRRaw(issue.priceMax)}`;
  }
  if (issue.priceMax !== null) return formatINRRaw(issue.priceMax);
  if (issue.priceMin !== null) return formatINRRaw(issue.priceMin);
  return '—';
}

function holdingTotalQuantity(holding: BrokerPortfolioHolding): number {
  return (holding.quantity_available || 0)
    + (holding.quantity_discrepant || 0)
    + (holding.quantity_pledged_margin || 0)
    + (holding.quantity_pledged_loan || 0);
}

function holdingDerivedMetrics(holding: BrokerPortfolioHolding) {
  const quantity = holdingTotalQuantity(holding);
  const invested = quantity > 0 && holding.average_price !== null ? quantity * holding.average_price : 0;
  const present = quantity > 0 && holding.previous_closing_price !== null ? quantity * holding.previous_closing_price : 0;
  const pnl = present - invested;
  const pnlPct = invested > 0 ? (pnl / invested) * 100 : present > 0 ? 100 : 0;
  return { quantity, invested, present, pnl, pnlPct };
}

type Modal =
  | { type: 'none' }
  | { type: 'add-family' }
  | { type: 'edit-family'; family: Family }
  | { type: 'add-member'; familyId: number }
  | { type: 'edit-member'; memberId: number; familyId: number }
  | { type: 'view-portfolio'; memberId: number; brokerId: number; brokerCode: string; memberName: string }
  | { type: 'prepare-au-bid'; memberId: number; familyId: number; memberName: string }
  | { type: 'review-au-bid'; memberId: number; familyId: number; memberName: string }
  | { type: 'service-config'; service: 'gmail' }
  | { type: 'change-master-password' }
  | { type: 'backup-settings' }
  | { type: 'restore-backup' }
  | { type: 'sync-conflict' }
  | { type: 'member-card'; memberId: number; memberName: string }
  | { type: 'appearance'; focus?: AppearanceFocus };

/** Which part of the Appearance & sound dialog takes the keyboard focus when it opens. */
type AppearanceFocus = 'theme' | 'name';

interface SyncConflictInfo {
  detectedAt: string;
  reason: 'local-unsynced-changes' | 'diverged';
  remoteSnapshotId: string;
  remoteHost: string | null;
  remoteTimestamp: string | null;
  localBaseSnapshotId: string | null;
}

interface BackupInfo {
  hasR2Secret?: boolean;
  config: {
    enabled: boolean;
    target?: 'folder' | 'r2';
    folder: string | null;
    r2?: { accountId: string; bucket: string; accessKeyId: string; prefix: string } | null;
    mirrorFolder?: string | null;
    vaultId: string;
  };
  state: {
    lastMirrorError?: string | null;
    lastBackupAt: string | null;
    lastBackupError: string | null;
    lastSnapshotId: string | null;
    inProgress: boolean;
    lastPullAt?: string | null;
    lastPullSourceHost?: string | null;
    lastSyncError?: string | null;
    conflict?: SyncConflictInfo | null;
  };
  sync?: {
    thisHost: string;
    dirty: boolean;
    folderMissing: boolean;
    head: { id: string; sourceHost: string | null; timestamp: string | null } | null;
    pendingRemoteId: string | null;
    target?: 'folder' | 'r2';
    remoteError?: string | null;
    remoteOkAt?: string | null;
    remoteWarning?: string | null;
  };
}

/** Where backups go, for display — null when not set up yet. */
function backupDestination(info: BackupInfo | null): string | null {
  if (!info) return null;
  if (info.config.target === 'r2') return info.config.r2 ? `Cloudflare R2 · ${info.config.r2.bucket}/${info.config.r2.prefix}` : null;
  return info.config.folder;
}

interface R2Form {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secret: string;
  prefix: string;
  seed: boolean;
}

const EMPTY_R2_FORM: R2Form = { accountId: '', bucket: '', accessKeyId: '', secret: '', prefix: 'ipo-manager', seed: true };

// 'all' = View All, 'spreadsheet' = every member's balances in one table,
// 'recharge' = SIM recharge tracker, 'totp' = Zerodha TOTP, number = specific family id
type SelectedView = 'all' | 'spreadsheet' | 'holdings' | 'recharge' | 'totp' | 'market' | number;

// â"€â"€ Dashboard â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

interface UpdaterState {
  kind: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'error' | 'up-to-date';
  version?: string;
  percent?: number;
  message?: string;
}

export default function Dashboard() {
  const [families,      setFamilies]      = useState<Family[]>([]);
  const [selectedView,  setSelectedView]  = useState<SelectedView>('all');
  const [updater,       setUpdater]       = useState<UpdaterState>({ kind: 'idle' });
  const [installing,    setInstalling]    = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [appVersion,    setAppVersion]    = useState<string>('');
  const [members,       setMembers]       = useState<Record<number, Member[]>>({});
  // Families load one by one, so the grand figures step up a few times. False
  // until all are in: no roll or green flash for that (it is not money arriving).
  const [grandSettled,  setGrandSettled]  = useState(false);
  const [busy,          setBusy]          = useState<string | null>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const [bulkBusy,      setBulkBusy]      = useState<string | null>(null);
  const [toasts,        setToasts]        = useState<Toast[]>([]);
  const [modal,         setModal]         = useState<Modal>({ type: 'none' });
  const [familyName,      setFamilyName]      = useState('');
  const [familyDeleteText, setFamilyDeleteText] = useState('');
  const [familyMinBalance, setFamilyMinBalance] = useState('');
  // Edit Family → Colour: the chosen hex, or null for the family's default. Applied on Save.
  const [familyColorDraft, setFamilyColorDraft] = useState<string | null>(null);
  const [memberForm,    setMemberForm]    = useState<MemberForm>(emptyMemberForm());
  const [saving,        setSaving]        = useState(false);
  const [bankToAdd,     setBankToAdd]     = useState('');
  const [brokerToAdd,   setBrokerToAdd]   = useState('');
  const [totpCode,      setTotpCode]      = useState<{ broker_code: string; code: string } | null>(null);
  // A generated code is keyed only by broker, so it must not survive a change
  // of modal/member — otherwise member B's Zerodha row showed member A's code.
  const modalMemberId = (modal as { memberId?: number }).memberId;
  useEffect(() => { setTotpCode(null); }, [modal.type, modalMemberId]);
  const [gmailStatus,   setGmailStatus]   = useState<GmailStatus | null>(null);
  const [backupInfo, setBackupInfo] = useState<BackupInfo | null>(null);
  const [memberDetail, setMemberDetail] = useState<any | null>(null);
  const [memberDetailLoading, setMemberDetailLoading] = useState(false);
  const [backupSnapshots, setBackupSnapshots] = useState<Array<{
    id: string; timestamp: string; dbBytes: number; documentCount: number; totalBlobBytes: number;
    band: 'last-24h' | 'last-7d' | 'last-30d' | 'last-6mo' | 'older';
    sourceHost?: string | null; appVersion?: string | null;
    location?: 'local' | 'cloud'; isHead?: boolean;
  }>>([]);
  const [restoreSourceFolder, setRestoreSourceFolder] = useState<string | null>(null);
  const [backupDestTab, setBackupDestTab] = useState<'r2' | 'folder'>('r2');
  const [r2Form, setR2Form] = useState<R2Form>(EMPTY_R2_FORM);
  const [serviceConfigValue, setServiceConfigValue] = useState('');
  const [gmailDialogError, setGmailDialogError] = useState<string | null>(null);
  const [gmailDialogNote, setGmailDialogNote] = useState<string | null>(null);
  const [passwordChangeForm, setPasswordChangeForm] = useState({ current: '', next: '', confirm: '' });
  const [portfolioReport, setPortfolioReport] = useState<BrokerPortfolioReport | null>(null);
  const [portfolioAssetScope, setPortfolioAssetScope] = useState<'EQUITY' | 'MUTUAL_FUNDS' | 'COMBINED'>('EQUITY');
  const [auBidOptions, setAuBidOptions] = useState<AuBidDraftOptions | null>(null);
  const [ipoCatalog, setIpoCatalog] = useState<IpoCatalogIssue[]>([]);
  const [ipoCategory, setIpoCategory] = useState<'mainboard' | 'sme'>('mainboard');
  const [auBidForm, setAuBidForm] = useState<AuBidForm>(emptyAuBidForm());
  const [auBidHistory, setAuBidHistory] = useState<IpoBidHistoryEntry[]>([]);
  const [preparedAuBid, setPreparedAuBid] = useState<PreparedAuBid | null>(null);
  const [auIpoDropdownOpen, setAuIpoDropdownOpen] = useState(false);
  const [auIpoSelectedIds, setAuIpoSelectedIds] = useState<Set<number>>(new Set());
  const [auIpoMemberQueue, setAuIpoMemberQueue] = useState<Array<{member: Member; family: Family}>>([]);
  const [auIpoQueueIndex, setAuIpoQueueIndex] = useState(0);
  const [expandedFamilies, setExpandedFamilies] = useState<Set<number>>(new Set());
  const [editMode, setEditMode] = useState(false);
  const dragFamilyId   = useRef<number | null>(null);
  const dragMemberData = useRef<{ id: number; familyId: number } | null>(null);
  const bulkCancelRequested = useRef(false);
  const auIpoDropdownRef = useRef<HTMLDivElement>(null);
  // Refs so the window-close auto-advance listener always sees current values
  // even though it is registered once (avoids stale closure over state).
  const auIpoQueueRef      = useRef<Array<{member: Member; family: Family}>>([]);
  const auIpoQueueIndexRef = useRef(0);
  // FX: rows that just got a fresh figure ("bank-<id>" / "broker-<id>") → a
  // token that re-keys the row's ✓ and Updated cell so they replay each time.
  const [justUpdated, setJustUpdated] = useState<Record<string, number>>({});
  const justUpdatedSeq = useRef(0);
  // FX: balance history behind the grand totals' sparklines and change chips.
  const [observations, setObservations] = useState<BalanceObservation[]>([]);
  const historySeq = useRef(0);
  // FX: gold sheen on the AU IPO button after a bid is filed (seq re-keys it to replay).
  const [auBidShine, setAuBidShine] = useState({ on: false, seq: 0 });
  // FX timers by name, all cleared on unmount.
  const fxTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const fxMounted = useRef(true);
  // FX: each family's accent colour (sidebar dot, card and page-head edge).
  const accentOf = useFamilyAccents();
  // â"€â"€ Data loading â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  // `durationMs` (default 4 s) keeps a toast up longer, e.g. "SBI needs you in the browser".
  const showToast = useCallback((kind: Toast['kind'], text: string, extra?: { done?: ToastDone; durationMs?: number; turnFor?: string | null }) => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, kind, text, done: extra?.done, turnFor: extra?.turnFor }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), extra?.durationMs ?? 4000);
  }, []);

  // ── FX: timers, "just updated" rows, balance history ──────────────────────

  useEffect(() => {
    fxMounted.current = true;
    const timers = fxTimers.current;
    return () => {
      fxMounted.current = false;
      timers.forEach(t => clearTimeout(t));
      timers.clear();
    };
  }, []);

  /** Run `fn` after `ms`, replacing a pending timer of the same name. Never after unmount. */
  const fxLater = useCallback((name: string, ms: number, fn: () => void) => {
    const timers = fxTimers.current;
    const pending = timers.get(name);
    if (pending) clearTimeout(pending);
    timers.set(name, setTimeout(() => {
      timers.delete(name);
      if (fxMounted.current) fn();
    }, Math.max(0, ms)));
  }, []);

  /** A row got a fresh figure: ✓ by its name and its Updated cell fading back from amber. */
  const markJustUpdated = useCallback((rowKey: string) => {
    const token = ++justUpdatedSeq.current;
    setJustUpdated(prev => ({ ...prev, [rowKey]: token }));
    fxLater(`updated:${rowKey}`, JUST_UPDATED_MS, () => {
      setJustUpdated(prev => {
        if (prev[rowKey] !== token) return prev;
        const next = { ...prev };
        delete next[rowKey];
        return next;
      });
    });
  }, [fxLater]);

  const loadHistory = useCallback(async () => {
    const seq = ++historySeq.current;
    try {
      const list = await window.api.history.observations(HISTORY_FETCH_DAYS);
      if (seq === historySeq.current && fxMounted.current) setObservations(Array.isArray(list) ? list : []);
    } catch {
      // Decoration only: the chips keep showing the live figures.
    }
  }, []);

  /** Re-read the history shortly after a fetch (several fetches in a row → one read). */
  const scheduleHistoryRefresh = useCallback(() => {
    fxLater('history', HISTORY_REFRESH_DELAY_MS, () => { void loadHistory(); });
  }, [fxLater, loadHistory]);

  useEffect(() => {
    void loadHistory();
    // A pull from the other PC replaces the vault; its balance history comes with it.
    const offSynced = window.api.events.onAutoSynced(() => scheduleHistoryRefresh());
    return () => { offSynced(); };
  }, [loadHistory, scheduleHistoryRefresh]);

  /** Gold sheen on the AU IPO button for a moment after a bid is filed. */
  const shineAuIpoButton = useCallback(() => {
    setAuBidShine(s => ({ on: true, seq: s.seq + 1 }));
    fxLater('au-bid-shine', AU_BID_SHINE_MS, () => setAuBidShine(s => ({ ...s, on: false })));
  }, [fxLater]);

  const copyText = useCallback(async (label: string, value: string | null | undefined) => {
    if (!value) {
      showToast('error', `${label} not available`);
      return;
    }
    // Auto-clear the clipboard for credential-ish values so a copied password /
    // TOTP / PAN doesn't sit on the OS clipboard (and Windows clipboard history)
    // indefinitely. Only fires on the modern clipboard path and only clears if
    // the clipboard still holds what we wrote — so it never wipes something the
    // user copied afterwards.
    const SENSITIVE = /password|pan|aadhaar|aadhar|totp|otp|secret|cvv|\bpin\b|account|customer/i;
    const sensitive = SENSITIVE.test(label);
    const CLEAR_AFTER_MS = 45_000;
    try {
      let modernPath = false;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        modernPath = true;
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      if (sensitive && modernPath) {
        const snapshot = value;
        window.setTimeout(async () => {
          try {
            const current = await navigator.clipboard.readText();
            if (current === snapshot) await navigator.clipboard.writeText('');
          } catch { /* clipboard unreadable — leave it rather than risk wiping new content */ }
        }, CLEAR_AFTER_MS);
        showToast('success', `${label} copied — clears in ${CLEAR_AFTER_MS / 1000}s`);
      } else {
        showToast('success', `${label} copied`);
      }
    } catch {
      showToast('error', `Could not copy ${label}`);
    }
  }, [showToast]);

  function beginBulkActivity(key: string) {
    bulkCancelRequested.current = false;
    setBulkBusy(key);
  }

  function bulkWasStopped(): boolean {
    return bulkCancelRequested.current;
  }

  async function stopCurrentActivity() {
    if (!bulkBusy && !loginBusy) return;
    bulkCancelRequested.current = true;
    showToast('info', 'Stopping current activity...');
    const result: any = await window.api.automation.cancelCurrent();
    if (!result?.ok) showToast('error', result?.error || 'Could not stop current activity');
  }

  function openChangeMasterPassword() {
    setPasswordChangeForm({ current: '', next: '', confirm: '' });
    setModal({ type: 'change-master-password' });
  }

  /** Appearance & sound: theme, motion, sounds, desktop alerts, greeting name. */
  function openAppearance(focus: AppearanceFocus = 'theme') {
    setModal({ type: 'appearance', focus });
  }

  async function lockVault() {
    try {
      await window.api.vault.lock();
      // The main process broadcasts vault:locked → App.tsx flips to unlock screen.
    } catch (e: any) {
      showToast('error', `Could not lock: ${e?.message || String(e)}`);
    }
  }

  async function changeMasterPassword() {
    const current = passwordChangeForm.current;
    const next = passwordChangeForm.next;
    const confirm = passwordChangeForm.confirm;
    if (!current || !next || !confirm) {
      showToast('error', 'Fill all password fields');
      return;
    }
    if (next !== confirm) {
      showToast('error', 'New passwords do not match');
      return;
    }
    setBusy('change-master-password');
    try {
      const result: any = await window.api.vault.changePassword(current, next);
      if (result?.ok) {
        showToast('success', 'Master password changed');
        setPasswordChangeForm({ current: '', next: '', confirm: '' });
        setModal({ type: 'none' });
      } else if (Array.isArray(result?.issues) && result.issues.length) {
        showToast('error', result.issues.join(' '));
      } else {
        showToast('error', result?.error || 'Could not change master password');
      }
    } finally {
      setBusy(null);
    }
  }

  const loadFamilies = useCallback(async () => {
    const list = await window.api.families.list();
    setFamilies(list as Family[]);
  }, []);

  const loadGmailStatus = useCallback(async (force = false) => {
    try {
      const status = await window.api.gmail.status({ force });
      setGmailStatus(status as GmailStatus);
    } catch (e: any) {
      setGmailStatus({
        state: 'error',
        configured: false,
        hasRefreshToken: false,
        label: 'Gmail status error',
        detail: e?.message || String(e)
      });
    }
  }, []);

  const loadMembers = useCallback(async (familyId: number): Promise<Member[]> => {
    const list = await window.api.families.members(familyId);
    const typed = (list as any[]).map(member => ({
      ...member,
      documents: MEMBER_DOCUMENT_TYPES.reduce((acc, docType) => {
        acc[docType] = createDocumentSummary(docType, member?.documents?.[docType]);
        return acc;
      }, emptyMemberDocuments()),
    })) as Member[];
    setMembers(m => ({ ...m, [familyId]: typed }));
    return typed;
  }, []);

  const loadBackupStatus = useCallback(async () => {
    try {
      const info: any = await window.api.backup.status();
      setBackupInfo(info);
    } catch (e: any) {
      setBackupInfo(null);
    }
  }, []);

  /** The vault was replaced underneath the UI (sync pull, import, restore): forget every cached member list. */
  function dropMembers() {
    setMembers({});
    setGrandSettled(false);
  }

  // Initial load
  useEffect(() => { loadFamilies(); loadGmailStatus(); loadBackupStatus(); }, []);

  // Sync notifications from main. A pull (at unlock or while open) replaces the
  // vault underneath the UI, so drop every cached member list — balances
  // included — and reload from scratch.
  const lastGmailToastAt = useRef(0);
  useEffect(() => {
    const offSynced = window.api.events.onAutoSynced(data => {
      const diffMin = Math.round((Date.now() - new Date(data.snapshotTimestamp).getTime()) / 60000);
      const ago = !Number.isFinite(diffMin) || diffMin < 2 ? 'just now' : diffMin < 60 ? `${diffMin}m ago` : `${Math.round(diffMin / 60)}h ago`;
      showToast('info', `Synced changes from ${data.sourceHost || 'your other PC'} (saved ${ago}).`);
      dropMembers();
      loadFamilies();
      loadBackupStatus();
    });
    const offConflict = window.api.events.onSyncConflict(() => {
      loadBackupStatus();
      setModal(m => (m.type === 'none' ? { type: 'sync-conflict' } : m));
      showToast('error', 'Sync conflict — both PCs changed data. Choose which copy to keep.');
    });
    const offBackup = window.api.events.onBackupStatusChanged(() => { loadBackupStatus(); });
    const offGmail = window.api.gmail.onStatusChanged(() => {
      loadGmailStatus(true);
      // One toast a minute is enough during a bulk run (each login re-reports it).
      if (Date.now() - lastGmailToastAt.current > 60_000) {
        lastGmailToastAt.current = Date.now();
        showToast('error', 'Gmail needs you to sign in again — until then, type OTPs in the bank window.');
      }
    });
    return () => { offSynced(); offConflict(); offBackup(); offGmail(); };
  }, []);

  // Balance re-fetch — fires when the user clicks the in-browser "↻ Balance"
  // button (e.g. after transferring funds out). The main process has already
  // persisted the new value; here we patch it into the on-screen state.
  useEffect(() => {
    const unsub = window.api.events.onBalanceUpdated(({ kind, accountId, balance, balanceFetchedAt }) => {
      if (!balance) return;
      setMembers(prev => {
        let changed = false;
        const next: Record<number, Member[]> = {};
        for (const [fid, list] of Object.entries(prev)) {
          next[Number(fid)] = list.map(m => {
            if (kind === 'BANK') {
              if (!m.banks.some(b => b.id === accountId)) return m;
              changed = true;
              return { ...m, banks: m.banks.map(b => b.id === accountId ? { ...b, balance, balance_fetched_at: balanceFetchedAt } : b) };
            }
            if (!m.brokers.some(b => b.id === accountId)) return m;
            changed = true;
            return { ...m, brokers: m.brokers.map(b => b.id === accountId ? { ...b, balance, balance_fetched_at: balanceFetchedAt } : b) };
          });
        }
        return changed ? next : prev;
      });
      showToast('success', `Balance refreshed . ${balance}`);
      markJustUpdated(`${kind === 'BANK' ? 'bank' : 'broker'}-${accountId}`);
      playSound(kind === 'BANK' ? 'success-bank' : 'success-broker');
      scheduleHistoryRefresh();
    });
    return () => { if (typeof unsub === 'function') unsub(); };
  }, []);

  // "Your turn": a bank or broker window is waiting for an OTP, a CAPTCHA or a
  // security step. Main has already throttled the alert, shown the Windows
  // notification and flashed the taskbar (when that setting is on); here: the
  // sound (when a pack is on) and a toast that stays up longer than usual.
  useEffect(() => {
    const off = window.api.events.onUserTurn(e => {
      playSound('your-turn');
      showToast('info', `${e.label} needs you in the browser — ${e.title}`, { durationMs: USER_TURN_TOAST_MS, turnFor: busyRef.current });
    });
    return () => { if (typeof off === 'function') off(); };
  }, [showToast]);

  // The step is over once its login has ended: don't go on saying "needs you".
  useEffect(() => { setToasts(t => dropFinishedTurns(t, busy)); }, [busy]);

  // Sound packs: a soft click when a main action button is pressed. One
  // listener for the whole page; playSound stays silent while sounds are Off.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return;
      const button = e.target instanceof Element ? e.target.closest(CLICK_SOUND_SELECTOR) : null;
      if (!button || button.matches(':disabled, [aria-disabled="true"]')) return;
      playSound('click');
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  // True while a *user-initiated* update check is in flight, so we can show
  // explicit "you're on the latest version" feedback for manual checks without
  // nagging on every silent launch check. A ref (not state) so the mount-time
  // onStatus subscription reads the current value instead of a stale closure.
  const manualUpdateCheckRef = useRef(false);

  // Auto-updater — listen for update lifecycle events from main process.
  // We also fetch the app version and the last known status on mount so we
  // never miss events that fired before this component subscribed (the
  // updater caches its last status in main and we pull it synchronously here).
  useEffect(() => {
    // Fetch the running app version once and display it in the sidebar.
    window.api.updater.currentVersion().then((v: string) => {
      if (v) setAppVersion(v);
    }).catch(() => {});

    // Catch up: if the update check already ran before we subscribed, pull
    // the cached status so the banner/toast shows immediately.
    window.api.updater.getStatus().then((s: any) => {
      if (s && s.kind !== 'idle') {
        setUpdater(s as UpdaterState);
        // Show the toast only for the most actionable states.
        if (s.kind === 'available') {
          showToast('info', `Update available: v${s.version}. Downloading…`);
        } else if (s.kind === 'downloaded') {
          showToast('success', `Update v${s.version} ready. Click "Restart now" in the banner.`);
        }
      }
    }).catch(() => {});

    // Subscribe to live events for everything that happens after mount.
    const unsub = window.api.updater.onStatus((s) => {
      setUpdater(s as UpdaterState);
      const wasManual = manualUpdateCheckRef.current;
      if (s.kind === 'available') {
        manualUpdateCheckRef.current = false;
        setCheckingUpdate(false);
        showToast('info', `Update available: v${s.version}. Downloading…`);
      } else if (s.kind === 'downloaded') {
        manualUpdateCheckRef.current = false;
        setCheckingUpdate(false);
        showToast('success', `Update v${s.version} ready. Click "Restart now" in the banner.`);
      } else if (s.kind === 'up-to-date') {
        // Only surface "you're on the latest" for a manual check — stay silent
        // on the automatic launch check so we don't nag on every startup.
        if (wasManual) {
          showToast('success', `You're on the latest version${s.version ? ` (v${s.version})` : ''}.`);
        }
        manualUpdateCheckRef.current = false;
        setCheckingUpdate(false);
      } else if (s.kind === 'error') {
        if (wasManual) showToast('error', `Update check failed: ${s.message || 'GitHub unreachable.'}`);
        else console.warn('[Updater]', s.message); // silent on passive checks
        manualUpdateCheckRef.current = false;
        setCheckingUpdate(false);
      }
    });
    return () => { if (typeof unsub === 'function') unsub(); };
  }, []);

  async function installUpdateNow() {
    setInstalling(true);
    try {
      await window.api.updater.installNow();
      // App will quit and restart — nothing more to do here.
    } catch (e: any) {
      setInstalling(false);
      showToast('error', `Could not install the update: ${e?.message || e}`);
    }
  }

  // Manual "check for updates" — gives the user an explicit way to confirm they
  // are on the latest version. Feedback is delivered by the onStatus handler
  // above (which reads manualUpdateCheckRef), so this just kicks off the check.
  async function checkForUpdates() {
    if (checkingUpdate) return;
    manualUpdateCheckRef.current = true;
    setCheckingUpdate(true);
    showToast('info', 'Checking for updates…');
    try {
      const res: any = await window.api.updater.checkNow();
      if (!res?.ok) {
        manualUpdateCheckRef.current = false;
        setCheckingUpdate(false);
        // In dev mode the updater is disabled; surface a clear message.
        showToast('error', `Update check failed: ${res?.error || 'updates are only available in the installed app.'}`);
        return;
      }
      // On success, feedback comes from the broadcast status events (handled in
      // the onStatus subscription). Safety net: if no terminal event arrives
      // within 20s, clear the in-flight flag so the spinner can't get stuck.
      setTimeout(() => {
        if (manualUpdateCheckRef.current) {
          manualUpdateCheckRef.current = false;
          setCheckingUpdate(false);
        }
      }, 20_000);
    } catch (e: any) {
      manualUpdateCheckRef.current = false;
      setCheckingUpdate(false);
      showToast('error', `Update check failed: ${e?.message || String(e)}`);
    }
  }

  // Ctrl+L (or Cmd+L on mac) → lock the vault immediately.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'l' || e.key === 'L')) {
        e.preventDefault();
        void lockVault();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Escape closes the open dialog — same effect as clicking its backdrop.
  useEffect(() => {
    if (modal.type === 'none') return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (modal.type === 'prepare-au-bid' || modal.type === 'review-au-bid') cancelAuIpoBatch();
      else setModal({ type: 'none' });
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal.type]);

  // Poll backup status every 30s — picks up auto-backup completions
  useEffect(() => {
    const t = setInterval(loadBackupStatus, 30_000);
    return () => clearInterval(t);
  }, [loadBackupStatus]);

  // Pre-load ALL family members so balance status pills are always visible
  useEffect(() => {
    families.forEach(f => { if (!members[f.id]) loadMembers(f.id); });
  }, [families]);

  // When switching to a single-family view, ensure that family is loaded
  useEffect(() => {
    if (typeof selectedView === 'number' && !members[selectedView]) {
      loadMembers(selectedView);
    }
  }, [selectedView]);

  // Close AU IPO dropdown when clicking outside
  useEffect(() => {
    if (!auIpoDropdownOpen) return undefined;
    function handleClickOutside(e: MouseEvent) {
      if (auIpoDropdownRef.current && !auIpoDropdownRef.current.contains(e.target as Node)) {
        setAuIpoDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [auIpoDropdownOpen]);

  // Keep refs in sync so the auto-advance listener always reads current values
  // even between effect re-registrations.
  useEffect(() => { auIpoQueueRef.current = auIpoMemberQueue; }, [auIpoMemberQueue]);
  useEffect(() => { auIpoQueueIndexRef.current = auIpoQueueIndex; }, [auIpoQueueIndex]);

  // Auto-advance: when the user closes a Chromium IPO window (whether the bid
  // was placed or not), automatically open the next queued member's bid window.
  // Re-registered on queue/index change so advanceToNextQueueMember always
  // captures the correct, non-stale auIpoMemberQueue value.
  useEffect(() => {
    if (!auIpoMemberQueue.length) return;
    return window.api.ipo.onWindowClosed(({ memberId }) => {
      const current = auIpoMemberQueue[auIpoQueueIndex];
      if (!current || current.member.id !== memberId) return;  // already advanced past this member

      const nextIdx = auIpoQueueIndex + 1;
      if (nextIdx < auIpoMemberQueue.length) {
        advanceToNextQueueMember(nextIdx);
      } else {
        // Last member's window closed — clean up the whole batch
        setAuIpoMemberQueue([]);
        setAuIpoQueueIndex(0);
        setModal({ type: 'none' });
        setPreparedAuBid(null);
        showToast('info', 'AU IPO batch complete — all windows processed.');
      }
    });
  }, [auIpoMemberQueue, auIpoQueueIndex]); // re-register so closure is always fresh

  /**
   * Abandon the AU IPO flow entirely. Closing the modal alone left the batch
   * queue armed, so closing a leftover AU window later popped the prepare
   * dialog for the next member of a batch the user thought was cancelled.
   */
  function cancelAuIpoBatch() {
    setAuIpoMemberQueue([]);
    setAuIpoQueueIndex(0);
    setPreparedAuBid(null);
    setModal({ type: 'none' });
  }

  // â"€â"€ View selection â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  function selectAll() { setSelectedView('all'); }

  async function selectFamily(id: number) {
    setSelectedView(id);
    if (!members[id]) await loadMembers(id);
  }

  /** Toggle a family open/closed in the bird's-eye accordion view. */
  function toggleFamily(id: number) {
    setExpandedFamilies(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        if (!members[id]) loadMembers(id);
      }
      return next;
    });
  }


  // â"€â"€ Family DnD (sidebar) â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  function onFamilyDragStart(e: React.DragEvent, id: number) {
    dragFamilyId.current = id;
    e.dataTransfer.effectAllowed = 'move';
  }
  function onFamilyDragOver(e: React.DragEvent) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
  async function onFamilyDrop(e: React.DragEvent, targetId: number) {
    e.preventDefault();
    const srcId = dragFamilyId.current;
    if (!srcId || srcId === targetId) return;
    dragFamilyId.current = null;
    const reordered = [...families];
    const srcIdx = reordered.findIndex(f => f.id === srcId);
    const tgtIdx = reordered.findIndex(f => f.id === targetId);
    const [moved] = reordered.splice(srcIdx, 1);
    reordered.splice(tgtIdx, 0, moved);
    setFamilies(reordered);
    await window.api.families.reorder(reordered.map(f => f.id));
  }

  // â"€â"€ Member DnD â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  function onMemberDragStart(e: React.DragEvent, memberId: number, familyId: number) {
    dragMemberData.current = { id: memberId, familyId };
    e.dataTransfer.effectAllowed = 'move';
    e.stopPropagation();
  }
  function onMemberDragOver(e: React.DragEvent) { e.preventDefault(); e.stopPropagation(); }
  async function onMemberDrop(e: React.DragEvent, targetMemberId: number, familyId: number) {
    e.preventDefault(); e.stopPropagation();
    const src = dragMemberData.current;
    if (!src || src.id === targetMemberId || src.familyId !== familyId) return;
    dragMemberData.current = null;
    const current = members[familyId] || [];
    const reordered = [...current];
    const srcIdx = reordered.findIndex(m => m.id === src.id);
    const tgtIdx = reordered.findIndex(m => m.id === targetMemberId);
    const [moved] = reordered.splice(srcIdx, 1);
    reordered.splice(tgtIdx, 0, moved);
    setMembers(m => ({ ...m, [familyId]: reordered }));
    await window.api.member.reorder(familyId, reordered.map(m => m.id));
  }

  // â"€â"€ Family CRUD â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  function openAddFamily() { setFamilyName(''); setFamilyMinBalance(''); setModal({ type: 'add-family' }); }
  function openEditFamily(f: Family) {
    setFamilyName(f.family_name);
    setFamilyMinBalance(f.min_balance ? String(f.min_balance) : '');
    setFamilyDeleteText('');
    setFamilyColorDraft(hasFamilyAccentOverride(f.id) ? familyAccent(f.id) : null);
    setModal({ type: 'edit-family', family: f });
  }

  async function saveFamily() {
    if (!familyName.trim()) return;
    setSaving(true);
    const minBal = parseInt(familyMinBalance.replace(/[^\d]/g, ''), 10) || 0;
    try {
      if (modal.type === 'add-family') {
        await window.api.families.create(familyName.trim(), minBal);
        showToast('success', 'Family added');
      } else if (modal.type === 'edit-family') {
        await window.api.families.update(modal.family.id, familyName.trim(), undefined, minBal);
        // The colour is a per-PC display preference (localStorage), not vault data.
        setFamilyAccent(modal.family.id, familyColorDraft);
        showToast('success', 'Family updated');
      }
      await loadFamilies();
      setModal({ type: 'none' });
    } catch (e: any) { showToast('error', e.message); }
    finally { setSaving(false); }
  }

  /** Called only from the Edit Family popup after the name has been typed. */
  async function deleteFamily(id: number, name: string) {
    try {
      await window.api.families.delete(id);
      setFamilies(f => f.filter(x => x.id !== id));
      if (selectedView === id) setSelectedView('all');
      setModal({ type: 'none' });
      setFamilyDeleteText('');
      showToast('success', `Family "${name}" deleted`);
    } catch (e: any) {
      showToast('error', `Could not delete ${name}: ${e?.message || e}`);
    }
  }

  // â"€â"€ Member CRUD â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  function setMemberDocument(docType: MemberDocumentType, updater: (current: MemberDocumentDraft) => MemberDocumentDraft) {
    setMemberForm(form => ({
      ...form,
      documents: {
        ...form.documents,
        [docType]: updater(form.documents[docType]),
      },
    }));
  }

  function restoreExistingMemberDocument(doc: MemberDocumentDraft): MemberDocumentDraft {
    return {
      ...doc,
      hasFile: doc.existingHasFile,
      originalName: doc.existingOriginalName,
      mimeType: doc.existingMimeType,
      fileSize: doc.existingFileSize,
      uploadedAt: doc.existingUploadedAt,
      selectedPath: null,
      remove: false,
    };
  }

  async function pickMemberDocument(docType: MemberDocumentType) {
    const key = `doc-pick-${docType}`;
    setBusy(key);
    try {
      const result: any = await window.api.documents.pick(docType);
      if (result?.ok && result.file) {
        const file = result.file;
        setMemberDocument(docType, current => ({
          ...current,
          hasFile: true,
          originalName: file.originalName || current.originalName,
          mimeType: file.mimeType || current.mimeType,
          fileSize: typeof file.fileSize === 'number' ? file.fileSize : current.fileSize,
          uploadedAt: current.uploadedAt,
          selectedPath: file.selectedPath || null,
          remove: false,
        }));
        showToast('success', `${documentLabel(docType)} file selected`);
      } else if (!result?.cancelled) {
        showToast('error', result?.error || `Could not select ${documentLabel(docType)} file`);
      }
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  function clearMemberDocument(docType: MemberDocumentType) {
    setMemberDocument(docType, current => {
      if (current.selectedPath) return restoreExistingMemberDocument(current);
      if (current.existingHasFile && !current.remove) {
        return {
          ...current,
          hasFile: false,
          originalName: null,
          mimeType: null,
          fileSize: null,
          uploadedAt: null,
          selectedPath: null,
          remove: true,
        };
      }
      if (current.remove) return restoreExistingMemberDocument(current);
      return {
        ...current,
        hasFile: false,
        originalName: null,
        mimeType: null,
        fileSize: null,
        uploadedAt: null,
        selectedPath: null,
        remove: false,
      };
    });
  }

  async function downloadStoredDocument(memberId: number, docType: MemberDocumentType) {
    const key = `doc-download-${memberId}-${docType}`;
    setBusy(key);
    showToast('info', `Downloading ${documentLabel(docType)} softcopy...`);
    try {
      const result: any = await window.api.documents.download(memberId, docType);
      if (result?.ok) {
        showToast('success', `${documentLabel(docType)} saved to Downloads as ${result.fileName || 'document'}`);
      } else {
        showToast('error', result?.error || `${documentLabel(docType)} download failed`);
      }
      return result;
    } catch (e: any) {
      const message = e?.message || String(e);
      showToast('error', message);
      return { ok: false, error: message };
    } finally {
      setBusy(null);
    }
  }

  function openAddMember(familyId: number) {
    setMemberForm(emptyMemberForm()); setBankToAdd(''); setBrokerToAdd('');
    setModal({ type: 'add-member', familyId });
  }

  async function openEditMember(memberId: number, familyId: number) {
    const detail: any = await window.api.member.fullDetail(memberId);
    if (!detail) return;
    const filledBanks = (detail.banks as any[])
      .filter(b => b.user_id || b.password || b.account_number || b.customer_id)
      .map(b => ({ bank_code: b.bank_code, user_id: b.user_id || '', password: b.password || '', account_number: b.account_number || '', customer_id: b.customer_id || '', ifsc: b.ifsc || '' }));
    const filledBrokers = (detail.brokers as any[])
      .filter(b => b.user_id || b.password || b.client_id)
      .map(b => ({ broker_code: b.broker_code, user_id: b.user_id || '', password: b.password || '', client_id: b.client_id || '', totp_secret: b.totp_secret || '', broker_mobile: b.broker_mobile || '', broker_email: b.broker_email || '' }));
    setMemberForm({
      full_name: detail.full_name || '', member_type: detail.member_type || 'INDIVIDUAL',
      dob: detail.dob || '', mobile: detail.mobile || '', email: detail.email || '',
      email_password: detail.email_password || '',
      pan: detail.pan || '', aadhaar: detail.aadhaar || '',
      documents: createDocumentDrafts(detail.documents || emptyMemberDocuments()),
      banks: filledBanks, brokers: filledBrokers,
    });
    setBankToAdd(''); setBrokerToAdd('');
    setModal({ type: 'edit-member', memberId, familyId });
  }

  async function saveMember() {
    if (!memberForm.full_name.trim()) return;
    setSaving(true);
    try {
      const familyId = modal.type === 'add-member' ? modal.familyId : (modal as any).familyId;
      const payloadDocuments = MEMBER_DOCUMENT_TYPES.reduce((acc, docType) => {
        const doc = memberForm.documents[docType];
        acc[docType] = {
          selectedPath: doc.selectedPath,
          originalName: doc.originalName,
          mimeType: doc.mimeType,
          fileSize: doc.fileSize,
          remove: doc.remove,
        };
        return acc;
      }, {} as Record<MemberDocumentType, {
        selectedPath: string | null;
        originalName: string | null;
        mimeType: string | null;
        fileSize: number | null;
        remove: boolean;
      }>);
      const payload  = { ...memberForm, documents: payloadDocuments, family_id: familyId };
      if (modal.type === 'add-member') {
        await window.api.member.create(payload);
        showToast('success', 'Member added');
      } else if (modal.type === 'edit-member') {
        await window.api.member.update({ ...payload, id: (modal as any).memberId });
        showToast('success', 'Member updated');
      }
      await loadMembers(familyId);
      await loadFamilies(); // refresh member_count
      setModal({ type: 'none' });
    } catch (e: any) { showToast('error', e.message); }
    finally { setSaving(false); }
  }

  async function deleteMember(memberId: number, familyId: number, name: string) {
    if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
    try {
      await window.api.member.delete(memberId);
      setMembers(m => ({ ...m, [familyId]: (m[familyId] || []).filter(x => x.id !== memberId) }));
      setFamilies(f => f.map(x => x.id === familyId ? { ...x, member_count: x.member_count - 1 } : x));
      showToast('success', 'Member deleted');
    } catch (e: any) {
      showToast('error', `Could not delete ${name}: ${e?.message || e}`);
    }
  }

  function handleIdentityDocumentClick(member: Member, docType: MemberDocumentType) {
    const doc = member.documents?.[docType];
    if (!doc?.hasFile) {
      showToast('error', `${documentLabel(docType)} softcopy not uploaded`);
      return;
    }
    void downloadStoredDocument(member.id, docType);
  }

  // â"€â"€ Login â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  function patchBankResult(memberId: number, bank: BankRow, familyId: number, result: any) {
    if (!result?.balance) return;
    setMembers(prev => {
      const list = prev[familyId] ?? [];
      return {
        ...prev,
        [familyId]: list.map(m => m.id !== memberId ? m : {
          ...m,
          banks: m.banks.map(b => b.id !== bank.id ? b : {
            ...b,
            balance: result.balance,
            balance_fetched_at: result.balanceFetchedAt
          })
        })
      };
    });
  }

  function patchBrokerResult(memberId: number, broker: BrokerRow, familyId: number, result: any) {
    if (!result?.balance) return;
    setMembers(prev => {
      const list = prev[familyId] ?? [];
      return {
        ...prev,
        [familyId]: list.map(m => m.id !== memberId ? m : {
          ...m,
          brokers: m.brokers.map(b => b.id !== broker.id ? b : {
            ...b,
            balance: result.balance,
            balance_fetched_at: result.balanceFetchedAt
          })
        })
      };
    });
  }

  async function loginBank(memberId: number, bank: BankRow, familyId: number, opts?: { silent?: boolean; closeAfterFetch?: boolean }) {
    const key = `bank-${bank.id}`;
    const silent = !!opts?.silent;
    const closeAfterFetch = !!opts?.closeAfterFetch;
    setBusy(key);
    if (!silent) showToast('info', `Opening ${bank.bank_code} login...`);
    try {
      const result: any = await window.api.login.bank(memberId, bank.id, { closeAfterFetch });
      if (result.ok) {
        if (!silent) showToast('success', `${bank.bank_code} - logged in${result.balance ? ` . ${result.balance}` : ''}`);
        patchBankResult(memberId, bank, familyId, result);
        if (result.balance) {
          markJustUpdated(key);
          scheduleHistoryRefresh();
          // A bulk run chimes once at the end instead of for every row.
          if (!silent) playSound('success-bank');
        }
      } else if (!silent) {
        showToast('error', `${bank.bank_code}: ${result.error}`);
        playSound('error');
      }
      return result;
    } catch (e: any) {
      const message = e?.message || String(e);
      if (!silent) {
        showToast('error', `${bank.bank_code}: ${message}`);
        playSound('error');
      }
      return { ok: false, error: message };
    } finally {
      setBusy(null);
    }
  }

  async function loginBroker(memberId: number, broker: BrokerRow, familyId: number, opts?: { silent?: boolean; fetchBalance?: boolean; closeAfterFetch?: boolean }) {
    const key = `broker-${broker.id}`;
    const silent = !!opts?.silent;
    const fetchBalance = !!opts?.fetchBalance;
    const closeAfterFetch = !!opts?.closeAfterFetch;
    setBusy(key);
    if (!silent) showToast('info', fetchBalance
      ? `Refreshing ${broker.broker_code}...`
      : `Opening ${broker.broker_code} login...`);
    try {
      const result: any = await window.api.login.broker(memberId, broker.id, fetchBalance, { closeAfterFetch });
      if (result.ok) {
        if (!silent) showToast('success', fetchBalance
          ? `${broker.broker_code} refreshed${result.balance ? ` . ${result.balance}` : ''}`
          : `${broker.broker_code} - logged in`);
        patchBrokerResult(memberId, broker, familyId, result);
        if (result.balance) {
          markJustUpdated(key);
          scheduleHistoryRefresh();
          if (!silent) playSound('success-broker');
        }
      } else if (!silent) {
        showToast('error', `${broker.broker_code}: ${result.error}`);
        playSound('error');
      }
      return result;
    } catch (e: any) {
      const message = e?.message || String(e);
      if (!silent) {
        showToast('error', `${broker.broker_code}: ${message}`);
        playSound('error');
      }
      return { ok: false, error: message };
    } finally {
      setBusy(null);
    }
  }

  function canDownloadBrokerPortfolio(brokerCode: string): boolean {
    return brokerCode === 'ZERODHA' || brokerCode === 'DHAN' || brokerCode === 'ANGEL';
  }

  async function downloadBrokerPortfolio(memberId: number, broker: BrokerRow, familyId: number) {
    const key = `report-${broker.id}`;
    setBusy(key);
    showToast('info', `Downloading ${broker.broker_code} portfolio report...`);
    try {
      const result: any = await window.api.reports.downloadBrokerPortfolio(memberId, broker.id);
      if (result?.ok) {
        if (result.figuresRead === false) {
          // The file is saved, but nothing on the row changed: no chime, no ✓.
          showToast('error', result.passwordProtected
            ? `${broker.broker_code} report saved, but it is password-protected and this member's saved PAN, client ID, date of birth and mobile did not open it. The portfolio figure is unchanged.`
            : `${broker.broker_code} report saved, but its figures could not be read. The portfolio figure is unchanged.`,
            { durationMs: 12_000 }); // a long one to read
          playSound('error');
          return result;
        }
        const parsedNote = typeof result.parsedHoldingCount === 'number'
          ? ` . Parsed ${result.parsedHoldingCount} holdings`
          : '';
        showToast(
          'success',
          `${broker.broker_code} portfolio saved as ${result.fileName || 'portfolio-report'}${parsedNote}`
        );
        await loadMembers(familyId);
        // Chime and ✓ together with the new portfolio figure.
        playSound('success-broker');
        markJustUpdated(`broker-${broker.id}`);
        scheduleHistoryRefresh();
      } else {
        showToast('error', `${broker.broker_code}: ${result?.error || 'Portfolio download failed'}`);
        playSound('error');
      }
      return result;
    } catch (e: any) {
      const message = e?.message || String(e);
      showToast('error', `${broker.broker_code}: ${message}`);
      playSound('error');
      return { ok: false, error: message };
    } finally {
      setBusy(null);
    }
  }

  async function openBrokerPortfolioViewer(member: Member, broker: BrokerRow) {
    const key = `portfolio-view-${broker.id}`;
    setBusy(key);
    showToast('info', `Loading ${broker.broker_code} portfolio...`);
    try {
      const result: any = await window.api.reports.latestBrokerPortfolio(member.id, broker.id);
      if (!result?.ok || !result.report) {
        showToast('error', `${broker.broker_code}: ${result?.error || 'Portfolio not available'}`);
        return;
      }

      const report = result.report as BrokerPortfolioReport;
      const preferredScope =
        report.holdings.some(h => h.asset_scope === 'EQUITY' && !h.is_combined_view) ? 'EQUITY'
        : report.holdings.some(h => h.asset_scope === 'MUTUAL_FUNDS' && !h.is_combined_view) ? 'MUTUAL_FUNDS'
        : 'COMBINED';

      setPortfolioReport(report);
      setPortfolioAssetScope(preferredScope);
      setModal({
        type: 'view-portfolio',
        memberId: member.id,
        brokerId: broker.id,
        brokerCode: broker.broker_code,
        memberName: member.full_name,
      });
    } catch (e: any) {
      showToast('error', `${broker.broker_code}: ${e?.message || String(e)}`);
    } finally {
      setBusy(null);
    }
  }

  async function openBrokerReportFolder(member: Member, broker: BrokerRow) {
    const key = `report-folder-${broker.id}`;
    setBusy(key);
    showToast('info', `Opening ${broker.broker_code} report folder...`);
    try {
      const result: any = await window.api.reports.openLatestBrokerPortfolioFolder(member.id, broker.id);
      if (result?.ok) {
        showToast('success', `${broker.broker_code} report folder opened`);
      } else {
        showToast('error', `${broker.broker_code}: ${result?.error || 'Report folder not available'}`);
      }
      return result;
    } catch (e: any) {
      const message = e?.message || String(e);
      showToast('error', `${broker.broker_code}: ${message}`);
      return { ok: false, error: message };
    } finally {
      setBusy(null);
    }
  }

  /** Returns true when an issue is an SME IPO (NSE Emerge / BSE SME). */
  function isSmeListing(issue: IpoCatalogIssue): boolean {
    const platform = (issue.exchangePlatform || '').toLowerCase();
    const type = (issue.issueType || '').toLowerCase();
    return platform === 'sme' || type.includes('sme');
  }

  function getDefaultIpoIssue(issues: IpoCatalogIssue[], preferredIssueName?: string | null): IpoCatalogIssue | null {
    if (preferredIssueName) {
      const matched = issues.find(issue => issue.issueName === preferredIssueName);
      if (matched) return matched;
    }
    // Default to a live mainboard issue first, then any live issue, then the first one.
    return issues.find(issue => issue.status === 'LIVE' && !isSmeListing(issue))
      ?? issues.find(issue => issue.status === 'LIVE')
      ?? issues[0]
      ?? null;
  }

  function buildAuBidFormForIssue(bankId: number | null, issue: IpoCatalogIssue | null): AuBidForm {
    const lotSize = issue?.lotSize ?? null;
    const minBidQty = issue?.minimumBidQuantity ?? null;
    const defaultLots = issue
      ? (lotSize && minBidQty ? Math.max(1, Math.round(minBidQty / lotSize)) : 1)
      : null;
    const defaultPrice = issue?.priceMax ?? issue?.priceMin ?? null;
    return {
      bankId,
      issueName: issue?.issueName || '',
      lots: defaultLots !== null ? String(defaultLots) : '',
      lotSize: lotSize ? String(lotSize) : '',
      bidType: 'CUTOFF',
      bidPrice: defaultPrice !== null ? String(defaultPrice) : '',
    };
  }

  function applyIpoSelectionToForm(issueName: string, bankId?: number | null) {
    const issue = ipoCatalog.find(entry => entry.issueName === issueName) ?? null;
    if (!issue) {
      setAuBidForm(f => ({
        ...f,
        bankId: bankId !== undefined ? bankId : f.bankId,
        issueName,
      }));
      return;
    }
    setAuBidForm(buildAuBidFormForIssue(bankId !== undefined ? bankId : auBidForm.bankId, issue));
  }

  async function loadIpoCatalog(forceRefresh = false, preferredIssueName?: string | null, bankId?: number | null) {
    const key = forceRefresh ? 'ipo-catalog-refresh' : 'ipo-catalog-load';
    setBusy(key);
    try {
      const result: any = forceRefresh
        ? await window.api.ipo.refreshCatalog()
        : await window.api.ipo.listCatalog();

      const issues = Array.isArray(result?.issues) ? result.issues as IpoCatalogIssue[] : [];
      setIpoCatalog(issues);

      if (issues.length) {
        const selected = getDefaultIpoIssue(issues, preferredIssueName ?? auBidForm.issueName);
        if (selected) {
          setAuBidForm(buildAuBidFormForIssue(bankId !== undefined ? bankId : auBidForm.bankId, selected));
        }
      } else if (forceRefresh) {
        showToast('info', result?.error || 'No IPO issues were available to refresh right now.');
      }

      return issues;
    } catch (e: any) {
      const message = e?.message || String(e);
      showToast('error', message);
      return [] as IpoCatalogIssue[];
    } finally {
      setBusy(null);
    }
  }

  async function openPrepareAuBid(member: Member, family: Family) {
    const key = `ipo-options-${member.id}`;
    setBusy(key);
    showToast('info', `Loading AU IPO options for ${member.full_name}...`);
    try {
      const result: any = await window.api.ipo.getMemberDraftOptions(member.id);
      if (!result?.ok) {
        showToast('error', result?.error || 'Could not load AU IPO options');
        return;
      }

      const options = result as AuBidDraftOptions & { ok: true };
      if (!(options.banks || []).length) {
        showToast('error', `${member.full_name} does not have an AU bank account with credentials.`);
        return;
      }

      setAuBidOptions({
        member: options.member,
        banks: options.banks,
        history: options.history || [],
      });
      setAuBidHistory(options.history || []);
      setPreparedAuBid(null);
      setIpoCatalog([]);
      setAuBidForm(buildAuBidFormForIssue(options.banks[0]?.id ?? null, null));
      setModal({
        type: 'prepare-au-bid',
        memberId: member.id,
        familyId: family.id,
        memberName: member.full_name,
      });
      const issues = await loadIpoCatalog(false, null, options.banks[0]?.id ?? null);
      if (!issues.length) {
        showToast('info', 'IPO list could not be prefetched right now. You can still type the issue name manually.');
      }
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function prepareAuBid() {
    if (modal.type !== 'prepare-au-bid') return;
    const key = `ipo-prepare-${modal.memberId}`;
    const lots = parseInt(auBidForm.lots, 10);
    const lotSize = auBidForm.lotSize.trim() ? parseInt(auBidForm.lotSize, 10) : null;
    const quantity = lotSize && lots > 0 ? lots * lotSize : lots;
    const bidPrice = parseFloat(auBidForm.bidPrice);
    if (!auBidForm.bankId) {
      showToast('error', 'Select the AU bank account first.');
      return;
    }
    if (!auBidForm.issueName.trim()) {
      showToast('error', 'Enter the IPO issue name.');
      return;
    }
    if (!Number.isFinite(lots) || lots <= 0) {
      showToast('error', 'Enter number of lots (must be 1 or more).');
      return;
    }
    if (!Number.isFinite(bidPrice) || bidPrice <= 0) {
      showToast('error', 'Enter a valid price.');
      return;
    }
    const selectedIssue = ipoCatalog.find(issue => issue.issueName === auBidForm.issueName) ?? null;
    if (selectedIssue?.minimumBidQuantity && quantity < selectedIssue.minimumBidQuantity) {
      const minLots = lotSize ? Math.ceil(selectedIssue.minimumBidQuantity / lotSize) : selectedIssue.minimumBidQuantity;
      showToast('error', `Minimum is ${minLots} lot${minLots > 1 ? 's' : ''} (${selectedIssue.minimumBidQuantity} shares) for ${selectedIssue.issueName}.`);
      return;
    }
    if (selectedIssue && auBidForm.bidType === 'LIMIT') {
      if (selectedIssue.priceMin !== null && bidPrice < selectedIssue.priceMin) {
        showToast('error', `Bid price cannot be below ${formatINRRaw(selectedIssue.priceMin)}.`);
        return;
      }
      if (selectedIssue.priceMax !== null && bidPrice > selectedIssue.priceMax) {
        showToast('error', `Bid price cannot be above ${formatINRRaw(selectedIssue.priceMax)}.`);
        return;
      }
    }

    setBusy(key);
    showToast('info', `Preparing AU IPO bid for ${auBidForm.issueName.trim()}...`);
    try {
      const result: any = await window.api.ipo.prepareAuBid({
        memberId: modal.memberId,
        bankId: auBidForm.bankId,
        issueName: auBidForm.issueName.trim(),
        quantity,
        lotSize,
        bidType: auBidForm.bidType,
        bidPrice,
      });

      if (!result?.ok || !result.bidRun) {
        showToast('error', result?.error || 'AU IPO preparation failed');
        return;
      }

      const prepared = result.bidRun as PreparedAuBid;
      setPreparedAuBid(prepared);
      const refreshedHistory: any = await window.api.ipo.listMemberBids(modal.memberId);
      if (refreshedHistory?.ok) setAuBidHistory(refreshedHistory.history as IpoBidHistoryEntry[]);
      setModal({
        type: 'review-au-bid',
        memberId: modal.memberId,
        familyId: modal.familyId,
        memberName: modal.memberName,
      });
      showToast(
        prepared.readyToSubmit ? 'success' : 'info',
        prepared.readyToSubmit
          ? `AU bid prepared for ${prepared.issueName}. Review and confirm when ready.`
          : `AU session opened for ${prepared.issueName}. Review warnings before submitting.`
      );
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function confirmAuBid() {
    if (modal.type !== 'review-au-bid' || !preparedAuBid) return;
    const key = `ipo-confirm-${preparedAuBid.id}`;
    setBusy(key);
    showToast('info', `Submitting AU IPO bid for ${preparedAuBid.issueName}...`);
    try {
      const result: any = await window.api.ipo.confirmAuBid(preparedAuBid.id);
      if (!result?.ok) {
        showToast('error', result?.error || 'AU IPO submission failed');
        return;
      }
      const refreshedHistory: any = await window.api.ipo.listMemberBids(modal.memberId);
      if (refreshedHistory?.ok) setAuBidHistory(refreshedHistory.history as IpoBidHistoryEntry[]);
      const successMsg = result.bankReference
        ? `AU bid submitted. Ref: ${result.bankReference}`
        : 'AU bid submitted. Check the AU window for the final acknowledgement.';
      showToast('success', successMsg);
      playSound('ka-ching');
      shineAuIpoButton();
      setModal({ type: 'none' });
      setPreparedAuBid(null);
      const nextIdx = auIpoQueueIndex + 1;
      if (nextIdx < auIpoMemberQueue.length) {
        await advanceToNextQueueMember(nextIdx);
      } else {
        setAuIpoMemberQueue([]);
        setAuIpoQueueIndex(0);
      }
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function advanceToNextQueueMember(nextIdx: number) {
    const next = auIpoMemberQueue[nextIdx];
    if (!next) return;
    const savedIssueName = auBidForm.issueName;
    const savedLots      = auBidForm.lots;
    const savedLotSize   = auBidForm.lotSize;
    const savedBidType   = auBidForm.bidType;
    const savedBidPrice  = auBidForm.bidPrice;
    const key = `ipo-options-${next.member.id}`;
    setBusy(key);
    showToast('info', `Loading AU IPO options for ${next.member.full_name}...`);
    try {
      const result: any = await window.api.ipo.getMemberDraftOptions(next.member.id);
      if (!result?.ok) {
        showToast('error', result?.error || 'Could not load AU IPO options');
        return;
      }
      const options = result as AuBidDraftOptions & { ok: true };
      if (!(options.banks || []).length) {
        showToast('error', `${next.member.full_name} does not have an AU bank account with credentials.`);
        return;
      }
      setAuBidOptions({ member: options.member, banks: options.banks, history: options.history || [] });
      setAuBidHistory(options.history || []);
      setPreparedAuBid(null);
      setAuIpoQueueIndex(nextIdx);
      setAuBidForm({
        bankId: options.banks[0]?.id ?? null,
        issueName: savedIssueName,
        lots: savedLots,
        lotSize: savedLotSize,
        bidType: savedBidType,
        bidPrice: savedBidPrice,
      });
      setModal({
        type: 'prepare-au-bid',
        memberId: next.member.id,
        familyId: next.family.id,
        memberName: next.member.full_name,
      });
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  /** Skip the current member in the batch and move to the next one (or close if last). */
  async function skipCurrentQueueMember() {
    const nextIdx = auIpoQueueIndex + 1;
    if (nextIdx < auIpoMemberQueue.length) {
      showToast('info', `Skipping — moving to ${auIpoMemberQueue[nextIdx].member.full_name}…`);
      await advanceToNextQueueMember(nextIdx);
    } else {
      setAuIpoMemberQueue([]);
      setAuIpoQueueIndex(0);
      setModal({ type: 'none' });
      setPreparedAuBid(null);
      showToast('info', 'AU IPO batch finished.');
    }
  }

  async function startAuIpoBatch() {
    if (auIpoSelectedIds.size === 0) {
      showToast('error', 'Select at least one member for AU IPO.');
      return;
    }
    const queue: Array<{member: Member; family: Family}> = [];
    for (const fam of families) {
      for (const member of (members[fam.id] || [])) {
        if (auIpoSelectedIds.has(member.id) && member.banks.some(b => b.has_password && b.bank_code === 'AU')) {
          queue.push({ member, family: fam });
        }
      }
    }
    if (queue.length === 0) {
      showToast('error', 'No valid AU bank members found in selection.');
      return;
    }
    setAuIpoMemberQueue(queue);
    setAuIpoQueueIndex(0);
    setAuIpoDropdownOpen(false);
    setAuIpoSelectedIds(new Set());
    await openPrepareAuBid(queue[0].member, queue[0].family);
  }

  /**
   * End of a bulk refresh that ran to the end (not stopped): its final toast
   * leads with "<fetched> of <total> updated", then one 'all-done' chime
   * ('error' when every account failed), the count spoken aloud when that
   * setting is on, and confetti + 'celebrate' when nothing failed. `fetched`
   * counts accounts that came back with a balance; `ok` successful logins.
   */
  function finishBulkRun(kind: Toast['kind'], text: string, run: { fetched: number; total: number; ok: number; failed: number }) {
    const allFailed = run.ok === 0 && run.failed > 0;
    const tone: ToastDone['tone'] = allFailed ? 'failed'
      : run.failed > 0 || run.fetched < run.total ? 'partial'
      : 'ok';
    showToast(kind, text, { done: { fetched: run.fetched, total: run.total, tone } });

    const pack = getUiPrefs().soundPack;
    const lengthMs = (name: SoundName) => (pack === 'off' ? 0 : Math.round(soundDuration(soundSpec(name, pack)) * 1000));
    const chime: SoundName = allFailed ? 'error' : 'all-done';
    playSound(chime);
    let quietAfterMs = lengthMs(chime);
    if (run.failed === 0 && run.ok > 0 && run.fetched > 0) {
      fireConfetti();
      const celebrateAt = Math.round(lengthMs(chime) * 0.8); // overlaps the chime's tail
      fxLater('celebrate', celebrateAt, () => playSound('celebrate'));
      quietAfterMs = Math.max(quietAfterMs, celebrateAt + lengthMs('celebrate'));
    }
    // Speak once the chimes are done, so the voice does not talk over them.
    fxLater('speak-summary', quietAfterMs, () => speak(`${run.fetched} of ${run.total} updated`));
    scheduleHistoryRefresh();
  }

  async function runFamilyBankLogins(family: Family) {
    if (loginBusy) {
      showToast('info', 'Another bank or broker login is already in progress.');
      return;
    }

    const familyMembers = members[family.id] ?? await loadMembers(family.id);
    const targets = familyMembers.flatMap(member =>
      member.banks
        .filter(bank => bank.has_password)
        .map(bank => ({ member, bank }))
    );

    if (targets.length === 0) {
      showToast('info', `No bank accounts with credentials found in ${family.family_name}.`);
      return;
    }

    beginBulkActivity(`family-banks-${family.id}`);
    showToast('info', `Running bank logins for ${targets.length} account${targets.length === 1 ? '' : 's'} in ${family.family_name}...`);

    let successCount = 0;
    let fetched = 0;
    const failures: string[] = [];

    try {
      for (const { member, bank } of targets) {
        if (bulkWasStopped()) break;
        const result: any = await loginBank(member.id, bank, family.id, { silent: true });
        if (bulkWasStopped()) break;
        if (result?.balance) fetched += 1;
        if (result?.ok) successCount += 1;
        else failures.push(`${member.full_name} (${bank.bank_code})${result?.error ? `: ${result.error}` : ''}`);
      }
    } finally {
      setBulkBusy(null);
      setBusy(null);
      await loadMembers(family.id);
    }

    if (bulkWasStopped()) {
      showToast('info', `Stopped bank login after ${successCount} account${successCount === 1 ? '' : 's'} in ${family.family_name}.`);
      return;
    }

    const run = { fetched, total: targets.length, ok: successCount, failed: failures.length };
    if (failures.length === 0) {
      finishBulkRun('success', `Completed bank login for ${successCount} account${successCount === 1 ? '' : 's'} in ${family.family_name}.`, run);
      return;
    }

    const preview = failures.slice(0, 2).join('; ');
    finishBulkRun('error', `Banks finished: ${successCount} success, ${failures.length} failed${preview ? `. ${preview}${failures.length > 2 ? '...' : ''}` : ''}`, run);
  }

  async function runFamilyAuBankRefresh(family: Family) {
    if (loginBusy) {
      showToast('info', 'Another bank or broker login is already in progress.');
      return;
    }

    const familyMembers = members[family.id] ?? await loadMembers(family.id);
    const targets = familyMembers.flatMap(member =>
      member.banks
        .filter(bank => bank.has_password && bank.bank_code === 'AU')
        .map(bank => ({ member, bank }))
    );

    if (targets.length === 0) {
      showToast('info', `No AU bank accounts with credentials found in ${family.family_name}.`);
      return;
    }

    beginBulkActivity(`family-au-banks-${family.id}`);
    showToast('info', `Refreshing AU balances for ${targets.length} account${targets.length === 1 ? '' : 's'} in ${family.family_name}...`);

    let successCount = 0;
    let fetched = 0;
    const failures: string[] = [];

    try {
      for (const { member, bank } of targets) {
        if (bulkWasStopped()) break;
        const result: any = await loginBank(member.id, bank, family.id, { silent: true, closeAfterFetch: true });
        if (bulkWasStopped()) break;
        if (result?.balance) fetched += 1;
        if (result?.ok) successCount += 1;
        else failures.push(`${member.full_name} (${bank.bank_code})${result?.error ? `: ${result.error}` : ''}`);
      }
    } finally {
      setBulkBusy(null);
      setBusy(null);
      await loadMembers(family.id);
    }

    if (bulkWasStopped()) {
      showToast('info', `Stopped AU refresh after ${successCount} account${successCount === 1 ? '' : 's'} in ${family.family_name}.`);
      return;
    }

    const run = { fetched, total: targets.length, ok: successCount, failed: failures.length };
    if (failures.length === 0) {
      finishBulkRun('success', `Refreshed AU balances for ${successCount} account${successCount === 1 ? '' : 's'} in ${family.family_name}.`, run);
      return;
    }

    const preview = failures.slice(0, 2).join('; ');
    finishBulkRun('error', `AU refresh finished: ${successCount} success, ${failures.length} failed${preview ? `. ${preview}${failures.length > 2 ? '...' : ''}` : ''}`, run);
  }

  async function runFamilyBrokerLogins(family: Family) {
    if (loginBusy) {
      showToast('info', 'Another bank or broker login is already in progress.');
      return;
    }

    const familyMembers = members[family.id] ?? await loadMembers(family.id);
    const targets = familyMembers.flatMap(member =>
      member.brokers
        .filter(broker => broker.has_password)
        .map(broker => ({ member, broker }))
    );

    if (targets.length === 0) {
      showToast('info', `No broker accounts with credentials found in ${family.family_name}.`);
      return;
    }

    beginBulkActivity(`family-brokers-${family.id}`);
    showToast('info', `Running broker logins for ${targets.length} account${targets.length === 1 ? '' : 's'} in ${family.family_name}...`);

    let successCount = 0;
    let fetched = 0;
    const failures: string[] = [];

    try {
      for (const { member, broker } of targets) {
        if (bulkWasStopped()) break;
        const result: any = await loginBroker(member.id, broker, family.id, { silent: true, fetchBalance: true, closeAfterFetch: true });
        if (bulkWasStopped()) break;
        if (result?.balance) fetched += 1;
        if (result?.ok) successCount += 1;
        else failures.push(`${member.full_name} (${broker.broker_code})${result?.error ? `: ${result.error}` : ''}`);
      }
    } finally {
      setBulkBusy(null);
      setBusy(null);
      await loadMembers(family.id);
    }

    if (bulkWasStopped()) {
      showToast('info', `Stopped broker refresh after ${successCount} account${successCount === 1 ? '' : 's'} in ${family.family_name}.`);
      return;
    }

    const run = { fetched, total: targets.length, ok: successCount, failed: failures.length };
    if (failures.length === 0) {
      finishBulkRun('success', `Completed broker login for ${successCount} account${successCount === 1 ? '' : 's'} in ${family.family_name}.`, run);
      return;
    }

    const preview = failures.slice(0, 2).join('; ');
    finishBulkRun('error', `Brokers finished: ${successCount} success, ${failures.length} failed${preview ? `. ${preview}${failures.length > 2 ? '...' : ''}` : ''}`, run);
  }

  async function runMemberBankLogins(member: Member, family: Family) {
    if (loginBusy) {
      showToast('info', 'Another bank or broker login is already in progress.');
      return;
    }

    const targets = member.banks.filter(bank => bank.has_password);
    if (targets.length === 0) {
      showToast('info', `No bank accounts with credentials found for ${member.full_name}.`);
      return;
    }

    beginBulkActivity(`member-banks-${member.id}`);
    showToast('info', `Running bank logins for ${member.full_name}...`);

    let successCount = 0;
    let fetched = 0;
    const failures: string[] = [];

    try {
      for (const bank of targets) {
        if (bulkWasStopped()) break;
        const result: any = await loginBank(member.id, bank, family.id, { silent: true });
        if (bulkWasStopped()) break;
        if (result?.balance) fetched += 1;
        if (result?.ok) successCount += 1;
        else failures.push(`${bank.bank_code}${result?.error ? `: ${result.error}` : ''}`);
      }
    } finally {
      setBulkBusy(null);
      setBusy(null);
      await loadMembers(family.id);
    }

    if (bulkWasStopped()) {
      showToast('info', `Stopped bank login for ${member.full_name} after ${successCount} account${successCount === 1 ? '' : 's'}.`);
      return;
    }

    const run = { fetched, total: targets.length, ok: successCount, failed: failures.length };
    if (failures.length === 0) {
      finishBulkRun('success', `Completed bank login for ${member.full_name} (${successCount} account${successCount === 1 ? '' : 's'}).`, run);
      return;
    }

    finishBulkRun('error', `${member.full_name}: ${successCount} bank success, ${failures.length} failed. ${failures.slice(0, 2).join('; ')}${failures.length > 2 ? '...' : ''}`, run);
  }

  async function runAllAuBankRefresh() {
    if (loginBusy) {
      showToast('info', 'Another bank or broker login is already in progress.');
      return;
    }

    const familyEntries = await Promise.all(families.map(async family => ({
      family,
      members: members[family.id] ?? await loadMembers(family.id),
    })));

    const targets = familyEntries.flatMap(({ family, members: familyMembers }) =>
      familyMembers.flatMap(member =>
        member.banks
          .filter(bank => bank.has_password && bank.bank_code === 'AU')
          .map(bank => ({ family, member, bank }))
      )
    );

    if (targets.length === 0) {
      showToast('info', 'No AU bank accounts with credentials found across all families.');
      return;
    }

    beginBulkActivity('all-au-banks');
    showToast('info', `Refreshing AU balances for ${targets.length} account${targets.length === 1 ? '' : 's'} across all families...`);

    let successCount = 0;
    let fetched = 0;
    const failures: string[] = [];
    const touchedFamilyIds = new Set<number>();

    try {
      for (const { family, member, bank } of targets) {
        if (bulkWasStopped()) break;
        touchedFamilyIds.add(family.id);
        const result: any = await loginBank(member.id, bank, family.id, { silent: true, closeAfterFetch: true });
        if (bulkWasStopped()) break;
        if (result?.balance) fetched += 1;
        if (result?.ok) successCount += 1;
        else failures.push(`${member.full_name} / ${family.family_name}${result?.error ? `: ${result.error}` : ''}`);
      }
    } finally {
      setBulkBusy(null);
      setBusy(null);
      await Promise.all(Array.from(touchedFamilyIds).map(id => loadMembers(id)));
    }

    if (bulkWasStopped()) {
      showToast('info', `Stopped AU refresh after ${successCount} account${successCount === 1 ? '' : 's'} across all families.`);
      return;
    }

    const run = { fetched, total: targets.length, ok: successCount, failed: failures.length };
    if (failures.length === 0) {
      finishBulkRun('success', `Refreshed AU balances for ${successCount} account${successCount === 1 ? '' : 's'} across all families.`, run);
      return;
    }

    const preview = failures.slice(0, 2).join('; ');
    finishBulkRun('error', `AU refresh finished: ${successCount} success, ${failures.length} failed${preview ? `. ${preview}${failures.length > 2 ? '...' : ''}` : ''}`, run);
  }

  async function runMemberBrokerLogins(member: Member, family: Family) {
    if (loginBusy) {
      showToast('info', 'Another bank or broker login is already in progress.');
      return;
    }

    const targets = member.brokers.filter(broker => broker.has_password);
    if (targets.length === 0) {
      showToast('info', `No broker accounts with credentials found for ${member.full_name}.`);
      return;
    }

    beginBulkActivity(`member-brokers-${member.id}`);
    showToast('info', `Running broker logins for ${member.full_name}...`);

    let successCount = 0;
    let fetched = 0;
    const failures: string[] = [];

    try {
      for (const broker of targets) {
        if (bulkWasStopped()) break;
        const result: any = await loginBroker(member.id, broker, family.id, { silent: true, fetchBalance: true, closeAfterFetch: true });
        if (bulkWasStopped()) break;
        if (result?.balance) fetched += 1;
        if (result?.ok) successCount += 1;
        else failures.push(`${broker.broker_code}${result?.error ? `: ${result.error}` : ''}`);
      }
    } finally {
      setBulkBusy(null);
      setBusy(null);
      await loadMembers(family.id);
    }

    if (bulkWasStopped()) {
      showToast('info', `Stopped broker refresh for ${member.full_name} after ${successCount} account${successCount === 1 ? '' : 's'}.`);
      return;
    }

    const run = { fetched, total: targets.length, ok: successCount, failed: failures.length };
    if (failures.length === 0) {
      finishBulkRun('success', `Completed broker login for ${member.full_name} (${successCount} account${successCount === 1 ? '' : 's'}).`, run);
      return;
    }

    finishBulkRun('error', `${member.full_name}: ${successCount} broker success, ${failures.length} failed. ${failures.slice(0, 2).join('; ')}${failures.length > 2 ? '...' : ''}`, run);
  }

  async function runImport() {
    if (busy === 'import') return; // nav items are divs — guard double-clicks
    setBusy('import');
    try {
      const result: any = await window.api.importer.pickAndRun();
      if (result?.cancelled) return;
      if (result?.ok) {
        showToast('success', `Imported ${result.familiesImported} families, ${result.membersImported} members`);
        dropMembers();
        loadFamilies();
      } else {
        showToast('error', result?.error || 'Import failed');
      }
    } catch (e: any) {
      showToast('error', `Import failed: ${e?.message || e}`);
    } finally {
      setBusy(null);
    }
  }

  async function runExport() {
    if (busy === 'export') return;
    setBusy('export');
    try {
      const result: any = await window.api.exporter.pickAndRun();
      if (result?.cancelled) return;
      result?.ok
        ? showToast('success', `Exported ${result.membersExported} members (${result.banksExported} banks, ${result.brokersExported} brokers)`)
        : showToast('error', result?.error || 'Export failed');
    } catch (e: any) {
      showToast('error', `Export failed: ${e?.message || e}`);
    } finally {
      setBusy(null);
    }
  }

  /**
   * Google sign-in for Gmail OTP reading. Returns true when Gmail ends up
   * connected. Errors are shown inline in the Gmail dialog (it stays open);
   * on success the dialog closes.
   */
  async function connectGmailFromDialog(): Promise<boolean> {
    setBusy('gmail-connect');
    setGmailDialogError(null);
    setGmailDialogNote('Complete the Google sign-in that opened in your browser…');
    try {
      const result: any = await window.api.gmail.connect();
      const status = result?.status as GmailStatus | undefined;
      if (status) setGmailStatus(status);
      if (result?.ok && status?.state === 'connected') {
        showToast('success', 'Gmail connected');
        closeGmailDialog();
        return true;
      }
      setGmailDialogError(result?.error || status?.detail || status?.label || 'Gmail sign-in failed');
      return false;
    } catch (e: any) {
      setGmailDialogError(e?.message || 'Gmail sign-in failed');
      return false;
    } finally {
      setGmailDialogNote(null);
      setBusy(null);
      await loadGmailStatus(true);
    }
  }

  function configureGmailCredentials() {
    setServiceConfigValue('');
    setGmailDialogError(null);
    setGmailDialogNote(null);
    setModal({ type: 'service-config', service: 'gmail' });
  }

  function closeGmailDialog() {
    setModal(m => (m.type === 'service-config' ? { type: 'none' } : m));
    setServiceConfigValue('');
    setGmailDialogError(null);
    setGmailDialogNote(null);
  }

  async function clearGmailCredentials() {
    if (!window.confirm('Remove the saved Google OAuth JSON and Gmail sign-in from this app?')) return;
    setBusy('gmail-clear');
    setGmailDialogError(null);
    try {
      const result: any = await window.api.gmail.clearCredentials();
      if (result?.ok && result.status) {
        setGmailStatus(result.status as GmailStatus);
        showToast('success', 'Google OAuth setup removed');
        closeGmailDialog();
      } else {
        setGmailDialogError(result?.error || 'Could not clear Google OAuth setup');
      }
    } catch (e: any) {
      setGmailDialogError(e?.message || 'Could not clear Google OAuth setup');
    } finally {
      setBusy(null);
      await loadGmailStatus();
    }
  }

  // ── Member detail card (click name → copyable credentials) ─────────────────
  async function openMemberCard(memberId: number, memberName: string) {
    setMemberDetailLoading(true);
    setMemberDetail(null);
    setModal({ type: 'member-card', memberId, memberName });
    try {
      const detail = await window.api.member.fullDetail(memberId);
      setMemberDetail(detail);
    } catch (e: any) {
      showToast('error', e?.message || 'Could not load member details');
    } finally {
      setMemberDetailLoading(false);
    }
  }

  // ── Backup helpers ──────────────────────────────────────────────────────────
  /** Most recent push or pull — when this PC last matched the backup folder. */
  function lastSyncAt(): string | null {
    const push = backupInfo?.state.lastBackupAt || null;
    const pull = backupInfo?.state.lastPullAt || null;
    if (!push) return pull;
    if (!pull) return push;
    return new Date(push).getTime() >= new Date(pull).getTime() ? push : pull;
  }

  function backupTone(): 'good' | 'warn' | 'bad' | 'muted' {
    if (!backupInfo?.config.enabled || !backupDestination(backupInfo)) return 'muted';
    if (backupInfo.state.conflict || backupInfo.sync?.folderMissing || backupInfo.sync?.remoteError || backupInfo.state.lastBackupError) return 'bad';
    if (backupInfo.state.inProgress) return 'good';
    if (backupInfo.state.lastSyncError || backupInfo.state.lastMirrorError || backupInfo.sync?.pendingRemoteId || !lastSyncAt()) return 'warn';
    return 'good';
  }

  function backupLabel(): string {
    if (!backupInfo) return 'Sync: checking...';
    if (!backupInfo.config.enabled || !backupDestination(backupInfo)) return 'Backup: off';
    if (backupInfo.state.conflict) return '⚠ Sync conflict — resolve';
    if (backupInfo.sync?.remoteError) return 'Sync: R2 offline — retrying';
    if (backupInfo.sync?.folderMissing) return 'Sync: backup folder missing';
    if (backupInfo.state.inProgress) return 'Sync: syncing...';
    if (backupInfo.sync?.pendingRemoteId) return 'Sync: other PC uploading…';
    if (backupInfo.state.lastSyncError || backupInfo.state.lastBackupError) return 'Sync: needs attention';
    if (backupInfo.sync?.dirty) return 'Sync: saving changes…';
    const last = lastSyncAt();
    return last ? `Synced ${formatAge(last)}` : 'Sync: pending';
  }

  function backupTooltip(): string {
    if (!backupInfo || !backupDestination(backupInfo)) return 'Click to set up backup & sync';
    const s = backupInfo.state;
    const lines = [
      `This PC: ${backupInfo.sync?.thisHost || 'unknown'}`,
      s.lastBackupAt ? `Last upload: ${formatAge(s.lastBackupAt)}` : 'Last upload: never',
      s.lastPullAt ? `Last download: ${formatAge(s.lastPullAt)}${s.lastPullSourceHost ? ` from ${s.lastPullSourceHost}` : ''}` : null,
      `Backups go to: ${backupDestination(backupInfo)}`,
      backupInfo.config.mirrorFolder ? `Extra copy: ${backupInfo.config.mirrorFolder}` : null,
      s.lastSyncError ? `⚠ ${s.lastSyncError}` : null,
      s.lastMirrorError ? `⚠ ${s.lastMirrorError}` : null,
      s.lastBackupError ? `⚠ Last upload failed: ${s.lastBackupError}` : null,
    ];
    return lines.filter(Boolean).join('\n');
  }

  function openBackupSettings() {
    void loadBackupStatus();
    const r2 = backupInfo?.config.r2;
    setBackupDestTab(backupInfo?.config.target !== 'r2' && backupInfo?.config.folder ? 'folder' : 'r2');
    setR2Form(r2 ? { ...EMPTY_R2_FORM, ...r2, secret: '', seed: false } : { ...EMPTY_R2_FORM, seed: !!backupInfo?.config.folder });
    setModal(backupInfo?.state.conflict ? { type: 'sync-conflict' } : { type: 'backup-settings' });
  }

  async function resolveSyncConflict(choice: 'keep-local' | 'use-remote') {
    const other = backupInfo?.state.conflict?.remoteHost || 'the other PC';
    const warning = choice === 'keep-local'
      ? `Keep THIS PC's data?\n\nChanges saved on ${other} that this PC doesn't have will be discarded ` +
        'on every synced PC (they remain in the backup folder\'s history for a while).'
      : `Use ${other}'s data?\n\nChanges on this PC that were never synced will be replaced. ` +
        'A copy of this PC\'s current vault is kept as a vault.db.pre-restore-* file.';
    if (!confirm(warning)) return;
    setBusy('sync-resolve');
    try {
      const result: any = await window.api.backup.resolveConflict(choice);
      if (result?.ok) {
        showToast('success', choice === 'keep-local' ? 'Kept this PC\'s data — other PCs will pick it up.' : `Now using ${other}'s data.`);
        setModal({ type: 'none' });
      } else {
        showToast('error', result?.error || 'Could not resolve the conflict');
      }
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
      await loadBackupStatus();
    }
  }

  async function chooseBackupFolder() {
    try {
      const result: any = await window.api.backup.pickFolder();
      if (!result?.ok) return;
      await window.api.backup.setConfig({ folder: result.folder, enabled: true });
      await loadBackupStatus();
      showToast('success', 'Backup folder set');
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    }
  }

  function r2Payload() {
    return {
      accountId: r2Form.accountId, bucket: r2Form.bucket, accessKeyId: r2Form.accessKeyId,
      secret: r2Form.secret || undefined, prefix: r2Form.prefix,
    };
  }

  async function testR2Connection() {
    setBusy('r2-test');
    try {
      const result: any = await window.api.backup.testR2(r2Payload());
      if (result?.ok) showToast('success', result.note ? `Connected · ${result.note}` : 'Connected to Cloudflare R2');
      else showToast('error', result?.error || 'Could not connect');
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function saveR2Settings() {
    if (backupInfo?.config.target !== 'r2' && !confirm(
      'Switch backups to Cloudflare R2?\n\n' +
      'Switch EVERY PC that shares this vault — a PC still on the Google Drive folder will not see ' +
      'changes made on an R2 PC, and vice versa.'
    )) return;
    setBusy('r2-save');
    try {
      const result: any = await window.api.backup.enableR2({ ...r2Payload(), seedFromFolder: r2Form.seed });
      if (result?.ok) {
        showToast('success',
          `Backups now go to Cloudflare R2${result.seeded ? ` · ${result.seeded} existing snapshot(s) uploaded` : ''}` +
          (result.note ? ` · ${result.note}` : ''));
        setR2Form(f => ({ ...f, secret: '', seed: false }));
      } else {
        showToast('error', result?.error || 'Could not switch to R2');
      }
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
      await loadBackupStatus();
    }
  }

  async function useFolderTarget() {
    if (!confirm('Stop using Cloudflare R2 and go back to the backup folder on every sync? Switch the other PCs too.')) return;
    await window.api.backup.setConfig({ target: 'folder' });
    await loadBackupStatus();
  }

  async function chooseMirrorFolder() {
    try {
      const result: any = await window.api.backup.pickFolder();
      if (!result?.ok) return;
      await window.api.backup.setConfig({ mirrorFolder: result.folder });
      await loadBackupStatus();
      showToast('success', 'Extra copy folder set — it is refreshed after every upload');
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    }
  }

  async function clearMirrorFolder() {
    await window.api.backup.setConfig({ mirrorFolder: null });
    await loadBackupStatus();
  }

  async function toggleBackupEnabled(enabled: boolean) {
    try {
      await window.api.backup.setConfig({ enabled });
      await loadBackupStatus();
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    }
  }

  async function runBackupNow() {
    setBusy('backup-run');
    try {
      const result: any = await window.api.backup.runNow();
      if (result?.ok && 'pulledFrom' in result) {
        showToast('info', `This PC was behind — downloaded the newer data from ${result.pulledFrom || 'your other PC'} first.`);
      } else if (result?.ok && result.uploadError) {
        showToast('error', result.uploadError);
      } else if (result?.ok) {
        showToast('success',
          `Uploaded · ${result.documentsCopied || 0} new docs · ${result.documentsReused || 0} reused · ${result.durationMs || 0}ms`);
      } else {
        showToast('error', result?.error || 'Backup failed');
      }
      await loadBackupStatus();
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function openRestoreDialog() {
    setBusy('backup-list');
    try {
      const result: any = await window.api.backup.listSnapshots();
      if (result?.ok) {
        setBackupSnapshots(result.snapshots || []);
        setRestoreSourceFolder(null);
        setModal({ type: 'restore-backup' });
      } else {
        showToast('error', result?.error || 'Could not list backups');
      }
    } finally {
      setBusy(null);
    }
  }

  async function pickRestoreFolder() {
    setBusy('backup-list');
    try {
      const folderResult: any = await window.api.backup.pickFolder();
      if (!folderResult?.ok) return;
      const listResult: any = await window.api.backup.listSnapshotsFromFolder(folderResult.folder);
      if (listResult?.ok) {
        setBackupSnapshots(listResult.snapshots || []);
        setRestoreSourceFolder(folderResult.folder);
      } else {
        showToast('error', listResult?.error || 'Could not read snapshots in that folder');
      }
    } finally {
      setBusy(null);
    }
  }

  async function clearBrowserSessions() {
    if (!confirm('Clear all cached bank/broker browser sessions? You will need to log in to each bank/broker again on the next refresh.')) return;
    setBusy('clear-sessions');
    try {
      const result: any = await window.api.automation.clearBrowserSessions();
      if (result?.ok) {
        showToast('success',
          `Cleared ${result.profilesDeleted || 0} browser profile${result.profilesDeleted === 1 ? '' : 's'}` +
          (result.contextsClosed ? ` (closed ${result.contextsClosed} active session${result.contextsClosed === 1 ? '' : 's'})` : ''));
      } else {
        showToast('error', result?.error || 'Could not clear browser sessions');
      }
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function resetVault() {
    const phrase = window.prompt(
      'This will permanently delete your vault, all credentials, all documents,\n' +
      'all logs, all browser sessions, and the Gmail token.\n\n' +
      'Your backup folder will NOT be touched — restore from there if you need\n' +
      'this data back later.\n\n' +
      'Type RESET (in capitals) to confirm:'
    );
    if (phrase !== 'RESET') {
      if (phrase !== null) showToast('error', 'Confirmation phrase did not match — nothing was deleted.');
      return;
    }
    // Require the current master password too — second factor protecting
    // against accidental confirmation OR a malicious script that knows the
    // RESET phrase but not the password.
    const password = window.prompt(
      'Enter your current master password to confirm reset:'
    );
    if (!password) {
      showToast('error', 'Password not entered — nothing was deleted.');
      return;
    }
    setBusy('vault-reset');
    try {
      const result: any = await window.api.vault.reset(phrase, password);
      if (result?.ok) {
        showToast('success', 'Vault reset — restart on the unlock screen now.');
      } else {
        showToast('error', result?.error || 'Reset failed');
      }
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  async function restoreSelectedSnapshot(snapshotId: string) {
    const snap = backupSnapshots.find(x => x.id === snapshotId);
    const when = snap ? new Date(snap.timestamp).toLocaleString() : snapshotId;
    if (!confirm(
      `Restore the backup from ${when}${snap?.sourceHost ? ` (${snap.sourceHost})` : ''}?\n\n` +
      'This will REPLACE your current vault' +
      (backupInfo?.config.enabled ? ' on this PC AND on every PC that syncs with it' : '') +
      '. A copy of the old vault will be saved next to vault.db as a .pre-restore-* file ' +
      'in case you need to roll back.' +
      (snap?.location === 'cloud' ? '\n\nThis backup is in Cloudflare R2 only; it will be downloaded first.' : '')
    )) return;
    setBusy('backup-restore');
    try {
      const result: any = await window.api.backup.restore(snapshotId, restoreSourceFolder || undefined);
      if (result?.ok) {
        showToast('success', `Restored · ${result.documentsRestored || 0} documents`);
        if (result.published === false) {
          showToast('error', `Restored on this PC, but not yet sent to the other PCs — it will retry automatically. ${result.publishError || ''}`.trim());
        }
        setModal({ type: 'none' });
        // Reload everything from the restored DB, its balance history too: the
        // replaced vault's readings would show a false change since yesterday.
        dropMembers();
        setObservations([]);
        void loadHistory();
        await loadFamilies();
        await loadBackupStatus();
      } else {
        showToast('error', result?.error || 'Restore failed');
      }
    } catch (e: any) {
      showToast('error', e?.message || String(e));
    } finally {
      setBusy(null);
    }
  }

  /**
   * Gmail dialog primary action. With pasted JSON: save it, then go straight
   * on to Google sign-in (closing on success). Without JSON: sign in / OK.
   */
  async function saveServiceConfig() {
    if (modal.type !== 'service-config') return;
    if (busy === 'gmail-configure' || busy === 'gmail-connect' || busy === 'gmail-clear') return;
    const value = serviceConfigValue.trim();

    if (!value) {
      if (gmailStatus?.state === 'connected') { closeGmailDialog(); return; }
      if (gmailStatus?.configured) { await connectGmailFromDialog(); return; }
      setGmailDialogError('Paste the Google OAuth client JSON first.');
      return;
    }

    setBusy('gmail-configure');
    setGmailDialogError(null);
    let saved: GmailStatus | null = null;
    try {
      const result: any = await window.api.gmail.setCredentials(value);
      if (result?.ok && result.status) {
        saved = result.status as GmailStatus;
        setGmailStatus(saved);
        setServiceConfigValue('');
      } else {
        setGmailDialogError(result?.error || 'Could not save Google OAuth JSON');
      }
    } catch (e: any) {
      setGmailDialogError(e?.message || 'Could not save Google OAuth JSON');
    } finally {
      setBusy(null);
    }
    if (!saved) { await loadGmailStatus(); return; }

    if (saved.state === 'connected') {
      showToast('success', 'Google OAuth JSON saved');
      closeGmailDialog();
      return;
    }
    // JSON saved — the next step is Google sign-in, so start it right away.
    await connectGmailFromDialog();
  }

  function gmailTone(state: GmailStatus['state'] | undefined): 'good' | 'warn' | 'bad' | 'muted' {
    if (state === 'connected') return 'good';
    if (state === 'not_connected' || state === 'needs_reauth') return 'warn';
    if (state === 'missing_credentials' || state === 'error') return 'bad';
    return 'muted';
  }

  // â"€â"€ Member form helpers â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  function setBank  (code: string, field: string, v: string) { setMemberForm(f => ({ ...f, banks:   f.banks.map(b   => b.bank_code   === code ? { ...b,   [field]: v } : b)   })); }
  function setBroker(code: string, field: string, v: string) { setMemberForm(f => ({ ...f, brokers: f.brokers.map(b => b.broker_code === code ? { ...b,   [field]: v } : b)   })); }
  function addBank(code: string) {
    if (!code || memberForm.banks.find(b => b.bank_code === code)) return;
    setMemberForm(f => ({ ...f, banks: [...f.banks, blankBank(code)] })); setBankToAdd('');
  }
  function removeBank(code: string)   { setMemberForm(f => ({ ...f, banks:   f.banks.filter(b   => b.bank_code   !== code) })); }
  function addBroker(code: string) {
    if (!code || memberForm.brokers.find(b => b.broker_code === code)) return;
    setMemberForm(f => ({ ...f, brokers: [...f.brokers, blankBroker(code)] })); setBrokerToAdd('');
  }
  function removeBroker(code: string) { setMemberForm(f => ({ ...f, brokers: f.brokers.filter(b => b.broker_code !== code) })); }

  // â"€â"€ Derived â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  const totalMembers  = families.reduce((s, f) => s + f.member_count, 0);
  const hasAnyAuBanks = families.some(family =>
    (members[family.id] || []).some(member => member.banks.some(bank => bank.has_password && bank.bank_code === 'AU'))
  );
  const isModalOpen   = modal.type !== 'none';
  const isMemberModal = modal.type === 'add-member' || modal.type === 'edit-member';
  const isFamilyModal = modal.type === 'add-family' || modal.type === 'edit-family';
  const isPortfolioModal = modal.type === 'view-portfolio';
  const isAuBidModal = modal.type === 'prepare-au-bid' || modal.type === 'review-au-bid';
  const isServiceConfigModal = modal.type === 'service-config';
  const selectedFamily = selectedView !== 'all'
    ? families.find(f => f.id === selectedView) ?? null : null;
  const loginBusy = !!bulkBusy || !!busy && (
    busy.startsWith('bank-')
    || busy.startsWith('broker-')
    || busy.startsWith('report-')
    || busy.startsWith('ipo-')
  );
  const bulkStopLabel = bulkBusy
    ? bulkBusy === 'all-au-banks'
      ? 'Refreshing AU for all families'
      : bulkBusy.includes('brokers')
        ? 'Refreshing broker accounts'
        : bulkBusy.includes('au-banks')
          ? 'Refreshing AU accounts'
          : 'Running bank accounts'
    : null;
  const auBidLots = parseInt(auBidForm.lots || '0', 10);
  const auBidLotSizeNum = parseInt(auBidForm.lotSize || '0', 10);
  const auBidQuantity = auBidLots > 0 && auBidLotSizeNum > 0 ? auBidLots * auBidLotSizeNum : auBidLots;
  const auBidPrice = parseFloat(auBidForm.bidPrice || '0');
  const selectedIpoIssue = ipoCatalog.find(issue => issue.issueName === auBidForm.issueName) ?? null;
  const auBidBlockedAmount = Number.isFinite(auBidQuantity) && Number.isFinite(auBidPrice) && auBidQuantity > 0 && auBidPrice > 0
    ? auBidQuantity * auBidPrice
    : 0;

  /** Grand savings + deposit totals across all families (fetched balances only). */
  const grandBroker = families.reduce((acc, f) => {
    const x = computeFamilyBrokerMoney(members[f.id] || []);
    return { funds: acc.funds + x.funds, holdings: acc.holdings + x.holdings };
  }, { funds: 0, holdings: 0 });

  const grandParts = families.reduce<BalanceParts>((acc, f) => {
    const p = computeFamilyParts(members[f.id] || []);
    return {
      ...acc,
      savings: acc.savings + p.savings,
      deposit: acc.deposit + p.deposit,
      withdrawable: acc.withdrawable + p.withdrawable,
      outstanding: acc.outstanding + p.outstanding,
    };
  }, { savings: 0, deposit: 0, loan: false, withdrawable: 0, outstanding: 0 });

  // Sparklines + "since yesterday" for the grand chips. todayKey is a dependency
  // so the lines roll over to a new day at midnight (the 30 s backup poll
  // re-renders the dashboard) even when no figure changed.
  const grandOverall = computeOverall(grandParts, grandBroker);
  const todayKey = localDateKey(new Date());
  const grandFx = useMemo(
    () => grandHistory(
      observations, families, members,
      { savings: grandParts.savings, holdings: grandBroker.holdings, overall: grandOverall },
      new Date(),
    ),
    [observations, families, members, grandParts.savings, grandBroker.holdings, grandOverall, todayKey],
  );

  // Settled one render after the last family is in, so that step does not
  // animate either.
  const allMembersLoaded = families.length > 0 && families.every(f => !!members[f.id]);
  useEffect(() => {
    if (allMembersLoaded && !grandSettled) setGrandSettled(true);
  }, [allMembersLoaded, grandSettled]);

  // "All N members fresh today ✓" — only once every family's members are loaded.
  const grandFresh = allMembersLoaded
    ? freshnessOfMembers(families.flatMap(f => members[f.id] || []))
    : null;

  function FamilyBulkButtons({ family, familyBanks, familyBrokers, compact = false, stopClicks = false }: {
    family: Family;
    familyBanks: string[];
    familyBrokers: string[];
    compact?: boolean;
    stopClicks?: boolean;
  }) {
    const bankBusyKey = `family-banks-${family.id}`;
    const auBusyKey = `family-au-banks-${family.id}`;
    const brokerBusyKey = `family-brokers-${family.id}`;
    const hasAuBank = familyBanks.includes('AU');

    const wrapClick = (runner: (family: Family) => Promise<void>) => async (e: React.MouseEvent) => {
      if (stopClicks) e.stopPropagation();
      await runner(family);
    };

    if (familyBanks.length === 0 && familyBrokers.length === 0) return null;

    return (
      <div className={`family-bulk-actions ${compact ? 'compact' : ''}`}>
        {familyBanks.length > 0 && (
          <button
            className="btn-bank btn-bulk"
            disabled={loginBusy}
            title="Log in and fetch balances for all bank accounts in this family"
            onClick={wrapClick(runFamilyBankLogins)}
          >
            {bulkBusy === bankBusyKey ? 'Running Banks...' : 'All Banks'}
          </button>
        )}
        {hasAuBank && (
          <button
            className="btn-bank btn-bulk"
            disabled={loginBusy}
            title="Refresh balances only for AU bank accounts in this family"
            onClick={wrapClick(runFamilyAuBankRefresh)}
          >
            {bulkBusy === auBusyKey ? 'Refreshing AU...' : 'Refresh AU'}
          </button>
        )}
        {familyBrokers.length > 0 && (
          <button
            className="btn-broker btn-bulk"
            disabled={loginBusy}
            title="Log in and fetch balances for all broker accounts in this family"
            onClick={wrapClick(runFamilyBrokerLogins)}
          >
            {bulkBusy === brokerBusyKey ? 'Refreshing...' : 'Refresh Brokers'}
          </button>
        )}
      </div>
    );
  }

  function MemberBulkButtons({ member, family, compact = false }: {
    member: Member;
    family: Family;
    compact?: boolean;
  }) {
    const memberBanks = member.banks.filter(bank => bank.has_password);
    const memberBrokers = member.brokers.filter(broker => broker.has_password);
    const bankBusyKey = `member-banks-${member.id}`;
    const brokerBusyKey = `member-brokers-${member.id}`;

    if (memberBanks.length === 0 && memberBrokers.length === 0) return null;

    return (
      <div className={`member-bulk-actions ${compact ? 'compact' : ''}`}>
        {memberBanks.length > 0 && (
          <button
            className="btn-bank btn-bulk"
            disabled={loginBusy}
            title="Log in and fetch balances for all bank accounts of this member"
            onClick={() => runMemberBankLogins(member, family)}
          >
            {bulkBusy === bankBusyKey ? 'Banks...' : 'All Banks'}
          </button>
        )}
        {memberBrokers.length > 0 && (
          <button
            className="btn-broker btn-bulk"
            disabled={loginBusy}
            title="Log in and fetch balances for all broker accounts of this member"
            onClick={() => runMemberBrokerLogins(member, family)}
          >
            {bulkBusy === brokerBusyKey ? 'Refreshing...' : 'Refresh Brokers'}
          </button>
        )}
      </div>
    );
  }

  // â"€â"€ Member row (shared between both views) â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  // Called as a plain function, {MemberRow({...})} inside a keyed Fragment, not
  // as <MemberRow/>: declared inside Dashboard, a component gets a new identity
  // on every render, so React remounted every member row each time and the
  // count-ups, fetch shimmer and ✓ restarted or never ran. Keep it hook-free.
  function MemberRow({ m, family, familyBanks, familyBrokers, showTableHeaders = true }: {
    m: Member; family: Family; familyBanks: string[]; familyBrokers: string[]; showTableHeaders?: boolean;
  }) {
    const visibleBanks = m.banks.filter(b => b.has_password);
    const visibleBrokers = m.brokers.filter(b => b.has_password);

    return (
      <div className="member"
        draggable
        onDragStart={e => onMemberDragStart(e, m.id, family.id)}
        onDragOver={onMemberDragOver}
        onDrop={e => onMemberDrop(e, m.id, family.id)}>

        <span className="drag-handle member-drag" title="Drag to reorder">::</span>

        <div className="member-info">
          <div className="member-name">
            <span
              className="member-title-text member-name-clickable"
              onClick={() => openMemberCard(m.id, m.full_name)}
              title="Click to view all saved credentials"
            >{m.full_name}</span>
            {m.member_type === 'HUF' && <span className="member-tag huf">HUF</span>}
            {(m.pan || m.pan_last4) && (
              <span
                className={`member-inline-id ${m.documents?.PAN?.hasFile ? 'click-copy member-inline-id-download' : 'member-inline-id-muted'}`}
                onClick={() => handleIdentityDocumentClick(m, 'PAN')}
                title={m.documents?.PAN?.hasFile ? 'Click to download PAN softcopy' : 'PAN softcopy not uploaded'}
              >
                PAN {m.pan || `****${m.pan_last4}`}
              </span>
            )}
            {(m.aadhaar || m.aadhaar_last4) && (
              <span
                className={`member-inline-id ${m.documents?.AADHAAR?.hasFile ? 'click-copy member-inline-id-download' : 'member-inline-id-muted'}`}
                onClick={() => handleIdentityDocumentClick(m, 'AADHAAR')}
                title={m.documents?.AADHAAR?.hasFile ? 'Click to download Aadhaar softcopy' : 'Aadhaar softcopy not uploaded'}
              >
                AADHAAR {m.aadhaar || `****${m.aadhaar_last4}`}
              </span>
            )}
          </div>
        </div>

        <div className="account-sections">
          <section className="account-section account-section-banks">
            <div className="account-table-wrap">
              <table className="account-table bank-table">
                <colgroup>
                  <col className="bank-col-name" />
                  <col className="bank-col-balance" />
                  <col className="bank-col-updated" />
                </colgroup>
                {showTableHeaders && (
                  <thead>
                    <tr>
                      <th>Bank</th>
                      <th>Balance Fetched</th>
                      <th>Updated</th>
                    </tr>
                  </thead>
                )}
                <tbody>
                  {visibleBanks.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="account-empty-cell">No bank accounts saved</td>
                    </tr>
                  ) : visibleBanks.map(bank => {
                    const parts = parseBalanceParts(bank.balance, bank.bank_code);
                    const rowKey = `bank-${bank.id}`;
                    const fetching = busy === rowKey;
                    const updated = justUpdated[rowKey];
                    return (
                      <tr key={bank.id} className={cx(bank.balance && isStale(bank.balance_fetched_at) && 'row-stale', fetching && 'fx-row-fetching fx-bank')}>
                        <td>
                          <button
                            className="account-name-button bank-name-button"
                            disabled={loginBusy}
                            onClick={() => loginBank(m.id, bank, family.id)}
                          >
                            <FreshnessRing iso={bank.balance_fetched_at} size={22} staleAfterHours={STALE_AFTER_DAYS * 24}>
                              <LogoThumb key={bank.bank_code} kind="bank" code={bank.bank_code} pulse={fetching} />
                            </FreshnessRing>
                            {fetching ? <span className="fx-fetch-label">Fetching</span> : <span>{bank.bank_code}</span>}
                          </button>
                          {updated !== undefined && (
                            <span key={updated} className="fx-tick fx-tick-transient fx-row-tick" role="img" aria-label="Updated">✓</span>
                          )}
                        </td>
                        <td>
                          {bank.balance ? (
                            <div className="account-inline-metrics">
                              {parts.savings > 0 && (
                                <span className="account-inline-metric savings">
                                  <span>Sav</span>
                                  <strong><CountUp value={parts.savings} format={formatTableAmount} /></strong>
                                </span>
                              )}
                              {parts.deposit > 0 && (
                                <span className="account-inline-metric deposit">
                                  <span>FD</span>
                                  <strong><CountUp value={parts.deposit} format={formatTableAmount} /></strong>
                                </span>
                              )}
                              {parts.loan && parts.withdrawable > 0 && (
                                <span className="account-inline-metric savings" title="Loan / overdraft: amount you can still draw (not counted in savings totals)">
                                  <span>Avail</span>
                                  <strong><CountUp value={parts.withdrawable} format={formatTableAmount} /></strong>
                                </span>
                              )}
                              {parts.loan && parts.outstanding > 0 && (
                                <span className="account-inline-metric deposit" title="Loan / overdraft: amount outstanding" style={{ color: 'var(--danger)' }}>
                                  <span>O/S</span>
                                  <strong><CountUp value={parts.outstanding} format={formatTableAmount} goodWhen="down" /></strong>
                                </span>
                              )}
                              {parts.savings === 0 && parts.deposit === 0 && !(parts.loan && (parts.withdrawable > 0 || parts.outstanding > 0)) && (
                                <span className="account-inline-metric savings">
                                  <span>Bal</span>
                                  <strong>{formatTableAmountText(bank.balance)}</strong>
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="account-empty-value">Not fetched</span>
                          )}
                        </td>
                        <AgeCell key={`age-${updated ?? 0}`} iso={bank.balance_fetched_at} pending={fetching} fresh={updated !== undefined} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="account-section account-section-brokers">
            <div className="account-table-wrap">
              <table className="account-table broker-table">
                <colgroup>
                  <col className="broker-col-name" />
                  <col className="broker-col-funds" />
                  <col className="broker-col-portfolio" />
                  <col className="broker-col-positions" />
                  <col className="broker-col-updated" />
                </colgroup>
                {showTableHeaders && (
                  <thead>
                    <tr>
                      <th>Broker</th>
                      <th>Funds</th>
                      <th>Portfolio</th>
                      <th>Positions</th>
                      <th>Updated</th>
                    </tr>
                  </thead>
                )}
                <tbody>
                  {visibleBrokers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="account-empty-cell">No broker accounts saved</td>
                    </tr>
                  ) : visibleBrokers.map(broker => {
                    const bp = parseBrokerBalance(broker.balance);
                    const latest = latestBrokerPortfolio(bp.portfolio, broker.balance_fetched_at, broker.portfolio_value, broker.portfolio_fetched_at);
                    const portfolioValue = latest.value;
                    const brokerUpdatedAt = latest.updatedAt;
                    const rowKey = `broker-${broker.id}`;
                    const opening = busy === rowKey;
                    // A row is "fetching" while its login runs or its report downloads.
                    const fetching = opening || busy === `report-${broker.id}`;
                    const updated = justUpdated[rowKey];
                    return (
                      <tr key={broker.id} className={cx(brokerUpdatedAt && isStale(brokerUpdatedAt) && 'row-stale', fetching && 'fx-row-fetching fx-broker')}>
                        <td>
                          <button
                            className="account-name-button broker-name-button"
                            disabled={loginBusy}
                            onClick={() => loginBroker(m.id, broker, family.id, { fetchBalance: false })}
                          >
                            <FreshnessRing iso={brokerUpdatedAt} size={22} staleAfterHours={STALE_AFTER_DAYS * 24}>
                              <LogoThumb key={broker.broker_code} kind="broker" code={broker.broker_code} pulse={fetching} />
                            </FreshnessRing>
                            {opening
                              // A bulk run fetches balances; a single click only opens the login.
                              ? <span className="fx-fetch-label">{bulkBusy ? 'Fetching' : 'Opening'}</span>
                              : <span>{broker.broker_code}</span>}
                          </button>
                          {updated !== undefined && (
                            <span key={updated} className="fx-tick fx-tick-transient fx-row-tick" role="img" aria-label="Updated">✓</span>
                          )}
                        </td>
                        <td className="account-number-cell funds">
                          {bp.funds !== null ? <CountUp value={bp.funds} format={formatTableAmount} /> : '—'}
                        </td>
                        <td className="account-number-cell portfolio">
                          <div className="broker-portfolio-cell">
                            <span>{portfolioValue !== null ? <CountUp value={portfolioValue} format={formatTableAmount} /> : '—'}</span>
                            {canDownloadBrokerPortfolio(broker.broker_code) && (
                              <span className="broker-table-actions">
                                <button
                                  className="btn-row broker-report-btn"
                                  disabled={loginBusy}
                                  title={`Save latest ${broker.broker_code} holdings report and open its folder`}
                                  onClick={() => downloadBrokerPortfolio(m.id, broker, family.id)}
                                >
                                  {busy === `report-${broker.id}` ? 'Saving...' : 'Save & Open'}
                                </button>
                                <button
                                  className="btn-row broker-report-btn broker-report-folder-btn"
                                  disabled={loginBusy}
                                  title={`Open saved ${broker.broker_code} report folder`}
                                  onClick={() => openBrokerReportFolder(m, broker)}
                                >
                                  {busy === `report-folder-${broker.id}` ? 'Opening...' : 'Folder'}
                                </button>
                                <button
                                  className="btn-row broker-report-btn broker-report-view-btn"
                                  disabled={loginBusy}
                                  title={`View latest parsed ${broker.broker_code} portfolio`}
                                  onClick={() => openBrokerPortfolioViewer(m, broker)}
                                >
                                  {busy === `portfolio-view-${broker.id}` ? 'Loading...' : 'View'}
                                </button>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="account-number-cell positions">
                          {/* No open positions → "—", not a big purple 0 */}
                          {bp.positions !== null && bp.positions !== 0 ? <CountUp value={bp.positions} format={formatTableAmount} /> : '—'}
                        </td>
                        <AgeCell key={`age-${updated ?? 0}`} iso={brokerUpdatedAt} pending={fetching} fresh={updated !== undefined} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="member-row-actions">
          <MemberBulkButtons member={m} family={family} compact />
          {editMode && <button className="btn-row" onClick={() => openEditMember(m.id, family.id)} title="Edit">Edit</button>}
          {editMode && <button className="btn-row danger" onClick={() => deleteMember(m.id, family.id, m.full_name)} title="Delete">✕</button>}
        </div>
      </div>
    );
  }

  // â"€â"€ Render â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

  return (
    <div className="app">

      {/* â"€â"€ Sidebar â"€â"€ */}
      <aside className="sidebar">

        {/* Brand — always visible at top */}
        <div className="brand">
          <div className="brand-mark" style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            IPO Manager
            {appVersion && (
              <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-faint)', letterSpacing: 0 }}>
                v{appVersion}
              </span>
            )}
            <button
              onClick={checkForUpdates}
              disabled={checkingUpdate}
              title="Check for updates"
              aria-label="Check for updates"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-dim)',
                cursor: checkingUpdate ? 'wait' : 'pointer',
                fontSize: 12,
                padding: 0,
                lineHeight: 1,
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              <span className={checkingUpdate ? 'fx-spin' : undefined} style={{ display: 'inline-block' }}>⟳</span>
            </button>
          </div>
          <div className="brand-sub">
            <span className="status-dot" />vault unlocked
            <button
              className="lock-now-btn"
              onClick={lockVault}
              title="Lock vault now (Ctrl+L)"
              aria-label="Lock vault"
            >🔒 Lock</button>
          </div>
          <div className="gmail-status-row">
            <button
              className={`gmail-status-pill ${gmailTone(gmailStatus?.state)}`}
              onClick={configureGmailCredentials}
              title={gmailStatus?.detail || 'Click to configure Gmail'}
            >
              <span className="status-dot" />
              {gmailStatus?.label || 'Checking Gmail...'}
            </button>
            <SpeakerToggle />
          </div>
          <div className="gmail-status-row">
            <button
              className={`gmail-status-pill ${backupTone()}`}
              onClick={openBackupSettings}
              title={backupTooltip()}
              aria-label={`${backupLabel()}. Open backup and sync settings`}
            >
              <span className="status-dot" />
              {backupLabel()}
            </button>
          </div>
        </div>

        {/* Scrollable nav area */}
        <div className="sidebar-nav">
          <div className="nav-section-row">
            <span className="nav-section-label">Families</span>
            <button className="btn-icon" title="Add family" onClick={openAddFamily}>+</button>
          </div>

          {/* View All */}
          <div
            className={`nav-item ${selectedView === 'all' ? 'active' : ''}`}
            onClick={selectAll}
            role="button"
            tabIndex={0}
            aria-current={selectedView === 'all' ? 'page' : undefined}
            onKeyDown={activateOnEnterOrSpace}
          >
            <span className="nav-item-name">View All</span>
            <span className="nav-count">{totalMembers}</span>
          </div>


          {/* Individual families */}
          {families.map(f => (
            <div
              key={f.id}
              className={`nav-item ${selectedView === f.id ? 'active' : ''}`}
              draggable
              onDragStart={e => onFamilyDragStart(e, f.id)}
              onDragOver={onFamilyDragOver}
              onDrop={e => onFamilyDrop(e, f.id)}
            >
              <span className="drag-handle" title="Drag to reorder">::</span>
              <span className="fx-family-dot" style={familyAccentStyle(accentOf(f.id))} aria-hidden="true" />
              <span className="nav-item-name" role="button" tabIndex={0} aria-current={selectedView === f.id ? 'page' : undefined}
                onClick={() => selectFamily(f.id)} onKeyDown={activateOnEnterOrSpace}>{f.family_name}</span>
              <span className="nav-count">{f.member_count}</span>
              <div className="nav-item-actions">
                <button className="btn-icon" title="Edit family (rename, minimum balance, colour, delete)"
                  onClick={e => { e.stopPropagation(); openEditFamily(f); }}>Edit</button>
              </div>
            </div>
          ))}

          <div className="nav-section" style={{ marginTop: 24 }}>Tools</div>
          <div
            className={`nav-item ${selectedView === 'market' ? 'active' : ''}`}
            onClick={() => setSelectedView('market')}
            role="button"
            tabIndex={0}
            aria-current={selectedView === 'market' ? 'page' : undefined}
            onKeyDown={activateOnEnterOrSpace}
            title="Open and upcoming IPOs with GMP and subscription, bonus/rights record dates, and shareholder-quota picks"
          >
            <span className="nav-item-name">Market Watch</span>
          </div>
          <div
            className={`nav-item ${selectedView === 'spreadsheet' ? 'active' : ''}`}
            onClick={() => setSelectedView('spreadsheet')}
            role="button"
            tabIndex={0}
            aria-current={selectedView === 'spreadsheet' ? 'page' : undefined}
            onKeyDown={activateOnEnterOrSpace}
            title="Every member's bank and broker balances in one sortable, filterable table"
          >
            <span className="nav-item-name">All Balances (table)</span>
          </div>
          <div
            className={`nav-item ${selectedView === 'holdings' ? 'active' : ''}`}
            onClick={() => setSelectedView('holdings')}
            role="button"
            tabIndex={0}
            aria-current={selectedView === 'holdings' ? 'page' : undefined}
            onKeyDown={activateOnEnterOrSpace}
            title="Equity holdings and broker funds per family, with tick boxes to choose what goes into the total"
          >
            <span className="nav-item-name">Holdings &amp; Funds</span>
          </div>
          <div
            className={`nav-item ${selectedView === 'recharge' ? 'active' : ''}`}
            onClick={() => setSelectedView('recharge')}
            role="button"
            tabIndex={0}
            aria-current={selectedView === 'recharge' ? 'page' : undefined}
            onKeyDown={activateOnEnterOrSpace}
          >
            <span className="nav-item-name">SIM Recharge Tracker</span>
          </div>
          <div
            className={`nav-item ${selectedView === 'totp' ? 'active' : ''}`}
            onClick={() => setSelectedView('totp')}
            role="button"
            tabIndex={0}
            aria-current={selectedView === 'totp' ? 'page' : undefined}
            onKeyDown={activateOnEnterOrSpace}
          >
            <span className="nav-item-name">Zerodha TOTP</span>
          </div>
        </div>

        {/* One-off actions, kept apart from the pages above so they don't read
            as places to go. Backup and Gmail status pills stay at the top. */}
        <details className="sidebar-settings">
          <summary>⚙ Settings &amp; data</summary>
          <div className="sidebar-settings-list">
            <button type="button" onClick={() => openAppearance()}>Appearance &amp; sound…</button>
            <button type="button" onClick={openBackupSettings}>Backup &amp; sync…</button>
            <button type="button" onClick={configureGmailCredentials}>Gmail for OTPs…</button>
            <button type="button" onClick={runImport} disabled={busy === 'import'}>
              {busy === 'import' ? 'Importing…' : 'Import from Excel…'}
            </button>
            <button type="button" onClick={runExport} disabled={busy === 'export'}>
              {busy === 'export' ? 'Exporting…' : 'Export to Excel…'}
            </button>
            <button type="button" onClick={openChangeMasterPassword}>Change master password…</button>
          </div>
        </details>

        {/* Developer credit — always visible at bottom */}
        <DevCredit />
      </aside>

      {/* â"€â"€ Main panel â"€â"€ */}
      <main className="main">
        {/* Auto-update banner — only shows when an update is available, downloading, or ready. */}
        {(updater.kind === 'available' || updater.kind === 'downloading' || updater.kind === 'downloaded') && (
          <div
            style={{
              background: updater.kind === 'downloaded' ? 'linear-gradient(90deg, #1e6e3e, #14532d)' : 'linear-gradient(90deg, #1e3a8a, #1e40af)',
              color: 'white',
              padding: '10px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 13,
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 16 }}>{updater.kind === 'downloaded' ? '✓' : '⬇'}</span>
              <div>
                <strong>
                  {updater.kind === 'available' && `Update available: v${updater.version}`}
                  {updater.kind === 'downloading' && `Downloading update v${updater.version}…`}
                  {updater.kind === 'downloaded' && `Update v${updater.version} ready to install`}
                </strong>
                {updater.kind === 'downloading' && (
                  <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>{updater.percent ?? 0}% downloaded</div>
                )}
              </div>
            </div>
            {updater.kind === 'downloaded' && (
              <button
                onClick={installUpdateNow}
                disabled={installing}
                style={{
                  background: 'white',
                  color: '#1e40af',
                  border: 'none',
                  padding: '6px 14px',
                  borderRadius: 4,
                  fontWeight: 600,
                  cursor: installing ? 'wait' : 'pointer',
                }}
              >
                {installing ? 'Restarting…' : 'Restart and install'}
              </button>
            )}
          </div>
        )}
        {bulkStopLabel && (
          <div className="activity-stop-panel">
            <div>
              <div className="activity-stop-title">{bulkStopLabel}</div>
              <div className="activity-stop-sub">You can stop the batch now. The current browser window will be closed and remaining accounts will be skipped.</div>
            </div>
            <button className="btn btn-danger-ghost" onClick={stopCurrentActivity}>
              Stop
            </button>
          </div>
        )}

        {/* ── SIM Recharge Tracker ── */}
        {selectedView === 'holdings' && (
          <HoldingsFundsView families={families} members={members} />
        )}

        {selectedView === 'spreadsheet' && (
          <SpreadsheetView families={families} members={members} onMemberClick={openMemberCard} />
        )}

        {selectedView === 'recharge' && <RechargeTrackerPage />}

        {selectedView === 'market' && <MarketIntelPage />}

        {/* ── Zerodha TOTP ── */}
        {selectedView === 'totp' && <ZerodhaTotpPage />}


        {/* ── View All ── */}
        {selectedView === 'all' && (
          <>
            <WhatsNewCard onChooseTheme={() => openAppearance('theme')} />
            <div className="page-head" tabIndex={-1}>
              <div>
                <Greeting onAddName={() => openAppearance('name')} onOpenMarket={() => setSelectedView('market')} />
                <div className="page-title">All Members</div>
                <div className="page-meta" style={{ marginTop: 4 }}>
                  {families.length} {families.length === 1 ? 'family' : 'families'} · {totalMembers} {totalMembers === 1 ? 'member' : 'members'}
                  {grandFresh && grandFresh.members > 0 && (
                    <FreshTodayBadge
                      stamps={grandFresh.stamps}
                      text={grandFresh.members === 1 ? '1 member fresh today ✓' : `All ${grandFresh.members} members fresh today ✓`}
                      title="Every saved bank and broker account was refreshed today"
                    />
                  )}
                </div>
                <TotalsRow parts={grandParts} broker={grandBroker} trends={grandFx.trends} changes={grandFx.changes} animate={grandSettled} />
                <div className="grand-total-row grand-actions-row">
                  <button
                    className={`btn-row${editMode ? ' active-edit-mode' : ''}`}
                    title={editMode ? 'Exit edit mode' : 'Edit families and members'}
                    onClick={() => setEditMode(e => !e)}
                    style={editMode ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
                  >
                    {editMode ? 'Done' : 'Edit'}
                  </button>
                  <button
                    className="btn-bank btn-bulk"
                    title="Check upcoming IPOs on Chittorgarh"
                    onClick={() => window.api.shell.openExternal('https://www.chittorgarh.com/ipo/ipo_dashboard.asp')}
                  >
                    Chittorgarh
                  </button>
                  <button
                    className="btn-bank btn-bulk"
                    title="Check live IPO GMP on InvestorGain"
                    onClick={() => window.api.shell.openExternal('https://www.investorgain.com/report/ipo-gmp-live/331/ipo/')}
                  >
                    GMP
                  </button>
                  {hasAnyAuBanks && (
                    <>
                      <button
                        className="btn-bank btn-bulk"
                        disabled={loginBusy}
                        title="Refresh balances only for AU bank accounts across all families"
                        onClick={runAllAuBankRefresh}
                      >
                        {bulkBusy === 'all-au-banks' ? 'Refreshing...' : 'Refresh All AU'}
                      </button>
                      <div className="au-ipo-dropdown-wrap" ref={auIpoDropdownRef}>
                        <button
                          // Re-keyed per filed bid so the gold sheen replays.
                          key={`au-ipo-${auBidShine.seq}`}
                          className={cx('btn-bank btn-bulk', auBidShine.on && 'fx-gold-shimmer')}
                          disabled={loginBusy}
                          title="File AU IPO bids for multiple members"
                          onClick={() => setAuIpoDropdownOpen(o => !o)}
                        >
                          AU IPO {auIpoDropdownOpen ? '▲' : '▼'}
                        </button>
                        {auIpoDropdownOpen && (
                          <div className="au-ipo-member-dropdown">
                            {/* Scrollable member list — footer never scrolls away */}
                            <div className="au-ipo-dropdown-scroll">
                              {families.map(fam => {
                                const auMembers = (members[fam.id] || []).filter(m =>
                                  m.banks.some(b => b.has_password && b.bank_code === 'AU')
                                );
                                if (auMembers.length === 0) return null;
                                const allSelected = auMembers.length > 0 && auMembers.every(m => auIpoSelectedIds.has(m.id));
                                const someSelected = auMembers.some(m => auIpoSelectedIds.has(m.id));
                                const partial = someSelected && !allSelected;
                                return (
                                  <div key={fam.id}>
                                    <label className="au-ipo-dropdown-family au-ipo-dropdown-family-select">
                                      <input
                                        type="checkbox"
                                        checked={allSelected}
                                        ref={el => { if (el) el.indeterminate = partial; }}
                                        onChange={e => {
                                          setAuIpoSelectedIds(prev => {
                                            const next = new Set(prev);
                                            if (e.target.checked) auMembers.forEach(m => next.add(m.id));
                                            else auMembers.forEach(m => next.delete(m.id));
                                            return next;
                                          });
                                        }}
                                      />
                                      {fam.family_name}
                                    </label>
                                    {auMembers.map(m => (
                                      <label key={m.id} className="au-ipo-dropdown-member">
                                        <input
                                          type="checkbox"
                                          checked={auIpoSelectedIds.has(m.id)}
                                          onChange={e => {
                                            setAuIpoSelectedIds(prev => {
                                              const next = new Set(prev);
                                              if (e.target.checked) next.add(m.id);
                                              else next.delete(m.id);
                                              return next;
                                            });
                                          }}
                                        />
                                        <span className="au-ipo-member-name">{m.full_name}</span>
                                        {(() => {
                                          // AU savings next to each name, so a member who can't cover a
                                          // lot isn't picked blind. ₹15,000 ≈ a typical one-lot mainboard
                                          // application; flagged, not blocked (they may top up first).
                                          const au = m.banks.find(b => b.has_password && b.bank_code === 'AU');
                                          if (!au?.balance) return <span className="au-ipo-member-bal muted">no balance</span>;
                                          const sav = parseBalanceParts(au.balance, 'AU').savings;
                                          const low = sav < AU_IPO_LOW_BALANCE;
                                          return (
                                            <span
                                              className={`au-ipo-member-bal${low ? ' low' : ''}`}
                                              title={low ? `Below ₹${formatTableAmount(AU_IPO_LOW_BALANCE)} — likely not enough for one lot` : 'AU savings balance'}
                                            >
                                              {formatTableAmount(sav)}
                                              {au.balance_fetched_at ? ` · ${formatAge(au.balance_fetched_at)}` : ''}
                                            </span>
                                          );
                                        })()}
                                      </label>
                                    ))}
                                  </div>
                                );
                              })}
                            </div>
                            {/* Footer always visible — outside the scroll container */}
                            <div className="au-ipo-dropdown-footer">
                              <button
                                className="btn"
                                disabled={auIpoSelectedIds.size === 0 || loginBusy}
                                onClick={startAuIpoBatch}
                              >
                                Start {auIpoSelectedIds.size > 0 ? `(${auIpoSelectedIds.size})` : ''}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
              <div className="page-meta">{new Date().toLocaleDateString('en-IN', {
                weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
              })}</div>
            </div>

            {families.length === 0 && (
              <div className="empty">
                <div className="empty-title">No families yet</div>
                <div className="empty-sub">Import your Demat_Sheet.xlsx or add a family manually.</div>
                <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
                  <button className="btn" onClick={openAddFamily}>Add Family</button>
                  <button className="btn btn-ghost" onClick={runImport} disabled={busy === 'import'}>
                    {busy === 'import' ? 'Importing...' : 'Import Excel'}
                  </button>
                </div>
              </div>
            )}

            {families.map(family => {
              const isExpanded    = expandedFamilies.has(family.id);
              const memberList    = members[family.id] || [];
              const loaded        = !!members[family.id];
              const fp            = computeFamilyParts(memberList);
              const fbm           = computeFamilyBrokerMoney(memberList);
              const hasBalances   = fp.savings > 0 || fp.deposit > 0;
              const familyBanks   = BANKS.filter(code => memberList.some(m => m.banks.some(b => b.has_password && b.bank_code === code)));
              const familyBrokers = BROKERS.filter(code => memberList.some(m => m.brokers.some(b => b.has_password && b.broker_code === code)));

              // ── Balance Management computations ─────────────────────────────
              const STALE_DAYS = STALE_AFTER_DAYS;
              const OK_BUFFER  = 5_000;
              const minLimit   = family.min_balance || 0;

              type BmRow = { member: string; bank: string; savings: number; deposit: number; fetchedAt: string | null };
              const bmRows: BmRow[] = [];
              const missingBal: { member: string; bank: string }[] = [];

              memberList.forEach(m => {
                m.banks.forEach(b => {
                  if (!b.has_password) return;
                  if (b.balance !== null) {
                    const p = parseBalanceParts(b.balance, b.bank_code);
                    if (p.loan) return; // loan / overdraft accounts don't count toward the family minimum
                    bmRows.push({ member: m.full_name, bank: b.bank_code, savings: p.savings, deposit: p.deposit, fetchedAt: b.balance_fetched_at });
                  } else {
                    missingBal.push({ member: m.full_name, bank: b.bank_code });
                  }
                });
              });

              const totalSavings = bmRows.reduce((s, r) => s + r.savings, 0);
              const totalDeposit = bmRows.reduce((s, r) => s + r.deposit, 0);
              const hasBmData    = bmRows.length > 0;
              const diff         = (hasBmData && minLimit) ? totalSavings - minLimit : null;

              const bmStatus: 'ok' | 'attention' | 'nolimit' | 'nodata' | 'loading' =
                !loaded                                                                       ? 'loading'
                : !minLimit                                                                   ? 'nolimit'
                : !hasBmData                                                                  ? 'nodata'
                : totalSavings >= minLimit && totalSavings <= minLimit + OK_BUFFER ? 'ok'
                : 'attention';

              const staleRows = bmRows.filter(r => {
                if (!r.fetchedAt) return false;
                return (Date.now() - parseDbTime(r.fetchedAt)) / 86_400_000 > STALE_DAYS;
              });
              const staleBrokerCount = memberList.reduce((n, m) => n + m.brokers.filter(b => {
                if (!b.has_password) return false;
                const bp = parseBrokerBalance(b.balance);
                const at = latestBrokerPortfolio(bp.portfolio, b.balance_fetched_at, b.portfolio_value, b.portfolio_fetched_at).updatedAt;
                return !!at && isStale(at);
              }).length, 0);
              const staleTotal = staleRows.length + staleBrokerCount;
              const familyFresh = freshnessOfMembers(memberList);

              const diffLabel = diff === null ? null
                : diff === 0 ? '0'
                : diff > 0   ? `+${formatTableAmount(diff)}`
                : `-${formatTableAmount(-diff)}`;

              return (
                <div key={family.id} className="family-accordion">
                  {/* ── Summary row (always visible) ── */}
                  {/* The family's accent edge sits on this row: it paints its own
                      background (hover, open), which would cover a card-level edge. */}
                  <div
                    className={"family-summary-row fx-family-edge" + (isExpanded ? " is-expanded" : "")}
                    style={familyAccentStyle(accentOf(family.id))}
                    onClick={() => toggleFamily(family.id)}
                  >
                    <span className={"family-chevron" + (isExpanded ? " open" : "")}>&#8250;</span>
                    <span className="family-summary-name">{family.family_name}</span>
                    <span className="family-summary-count">{family.member_count} {family.member_count === 1 ? "member" : "members"}</span>

                    {hasBalances && (
                      <span className="family-balance-group">
                        {fp.savings > 0 && (
                          <span className="family-bal-chip savings">
                            <span className="chip-label">Savings</span>
                            <CountUp value={fp.savings} format={formatTableAmount} />
                          </span>
                        )}
                        {fp.deposit > 0 && (
                          <span className="family-bal-chip deposit">
                            <span className="chip-label">FD</span>
                            <CountUp value={fp.deposit} format={formatTableAmount} />
                          </span>
                        )}
                      </span>
                    )}

                    {(fbm.holdings > 0 || fbm.funds > 0) && (
                      <span className="family-balance-group" title="Equity holdings and free funds across this family's broker accounts">
                        {fbm.holdings > 0 && (
                          <span className="family-bal-chip holdings">
                            <span className="chip-label">Holdings</span>
                            <CountUp value={fbm.holdings} format={formatTableAmount} />
                          </span>
                        )}
                        {fbm.funds !== 0 && (
                          <span className="family-bal-chip funds">
                            <span className="chip-label">Broker funds</span>
                            <CountUp value={fbm.funds} format={formatTableAmount} />
                          </span>
                        )}
                      </span>
                    )}

                    {/* Balance status pill */}
                    {bmStatus === 'ok' && (
                      <span className="bm-pill bm-pill-ok">✓ OK{diffLabel ? ` · ${diffLabel}` : ''}</span>
                    )}
                    {/* Short = red; Over (more than the minimum) is not an alarm. */}
                    {bmStatus === 'attention' && diff !== null && diff < 0 && (
                      <span className="bm-pill bm-pill-attention">⚠ Short {formatTableAmount(-diff)}</span>
                    )}
                    {bmStatus === 'attention' && !(diff !== null && diff < 0) && (
                      <span className="bm-pill bm-pill-over" title="Savings are above the family minimum">Over {diffLabel}</span>
                    )}
                    {bmStatus === 'nolimit' && (
                      <span className="bm-pill bm-pill-muted">No limit</span>
                    )}
                    {bmStatus === 'nodata' && (
                      <span className="bm-pill bm-pill-muted">No data</span>
                    )}
                    {staleTotal > 0 && bmStatus !== 'loading' && (
                      <span className="bm-pill bm-pill-stale"
                        title={`${staleRows.length} bank and ${staleBrokerCount} broker figure(s) older than ${STALE_AFTER_DAYS} days`}>
                        ⏱ {staleTotal} stale
                      </span>
                    )}
                    {loaded && familyFresh.members > 0 && (
                      <FreshTodayBadge
                        stamps={familyFresh.stamps}
                        text="Fresh today ✓"
                        title={`Every saved bank and broker account of ${familyFresh.members === 1 ? 'this member' : `these ${familyFresh.members} members`} was refreshed today`}
                      />
                    )}

                    <div className="family-summary-actions" onClick={e => e.stopPropagation()}>
                      <FamilyBulkButtons
                        family={family}
                        familyBanks={familyBanks}
                        familyBrokers={familyBrokers}
                        compact
                        stopClicks
                      />
                      {editMode && <button className="btn-row" onClick={() => openAddMember(family.id)}>+ Member</button>}
                      {editMode && <button className="btn-row" onClick={() => openEditFamily(family)}>Edit</button>}
                    </div>
                  </div>

                  {/* ── Expanded panel ── */}
                  {isExpanded && (
                    <div className="family-members-panel">

                      {/* Balance strip */}
                      {loaded && (minLimit > 0 || hasBmData || missingBal.length > 0) && (
                        <div className={`bm-strip bm-strip-${bmStatus === 'attention' && !(diff !== null && diff < 0) ? 'over' : bmStatus}`}>
                          <div className="bm-strip-metrics">
                            <div className="bm-strip-item">
                              <span className="bm-strip-label">Min Limit</span>
                              <span className="bm-strip-value">
                                {minLimit ? formatTableAmount(minLimit) : <span className="bm-strip-nil">Not set</span>}
                              </span>
                            </div>
                            <div className="bm-strip-sep" />
                            <div className="bm-strip-item">
                              <span className="bm-strip-label">Total Savings</span>
                              <span className="bm-strip-value">
                                {hasBmData ? formatTableAmount(totalSavings) : <span className="bm-strip-nil">No data</span>}
                              </span>
                            </div>
                            {totalDeposit > 0 && (
                              <>
                                <div className="bm-strip-sep" />
                                <div className="bm-strip-item">
                                  <span className="bm-strip-label">FD / Deposit</span>
                                  <span className="bm-strip-value bm-strip-fd">{formatTableAmount(totalDeposit)}</span>
                                </div>
                              </>
                            )}
                            {diff !== null && (
                              <>
                                <div className="bm-strip-sep" />
                                <div className="bm-strip-item">
                                  <span className="bm-strip-label">{diff >= 0 ? 'Excess' : 'Shortfall'}</span>
                                  <span className={cx('bm-strip-value', bmStatus === 'ok' && 'bm-strip-good', diff < 0 && 'bm-strip-bad')}>
                                    {diffLabel}
                                  </span>
                                </div>
                              </>
                            )}
                            <div className="bm-strip-spacer" />
                            <button
                              className="btn-row"
                              style={{ flexShrink: 0 }}
                              onClick={e => { e.stopPropagation(); openEditFamily(family); }}
                            >
                              {minLimit ? 'Edit Limit' : 'Set Limit'}
                            </button>
                          </div>

                          {/* Inline warnings */}
                          {staleRows.length > 0 && (
                            <div className="bm-strip-warn stale">
                              <span>⏱</span>
                              <span>
                                Stale balance (over {STALE_DAYS}d):{' '}
                                {staleRows.map((r, i) => {
                                  const days = Math.floor((Date.now() - parseDbTime(r.fetchedAt)) / 86_400_000);
                                  return (
                                    <span key={i}>
                                      <strong>{r.member}</strong> ({r.bank}) — {days}d old{i < staleRows.length - 1 ? '; ' : ''}
                                    </span>
                                  );
                                })}
                                . Please log in to refresh.
                              </span>
                            </div>
                          )}
                          {missingBal.length > 0 && (
                            <div className="bm-strip-warn info">
                              <span>ℹ</span>
                              <span>
                                Balance not fetched:{' '}
                                {missingBal.map((e, i) => (
                                  <span key={i}><strong>{e.member}</strong> ({e.bank}){i < missingBal.length - 1 ? ', ' : ''}</span>
                                ))}
                                . Click the bank button below to log in.
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Member rows */}
                      {memberList.length === 0 ? (
                        <div className="family-section-empty">No members yet — click + Member to add one.</div>
                      ) : (
                        memberList.map((m, index) => (
                          // A function call, not <MemberRow/>: see the note on MemberRow.
                          <Fragment key={m.id}>
                            {MemberRow({ m, family, familyBanks, familyBrokers, showTableHeaders: index === 0 })}
                          </Fragment>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}

        {/* ── Single-family view ── */}
        {selectedFamily && (() => {
          const sfMembers     = members[selectedFamily.id] || [];
          const sfp           = computeFamilyParts(sfMembers);
          const familyBanks   = BANKS.filter(code => sfMembers.some(m => m.banks.some(b => b.has_password && b.bank_code === code)));
          const familyBrokers = BROKERS.filter(code => sfMembers.some(m => m.brokers.some(b => b.has_password && b.broker_code === code)));
          return (
            <>
              <div className="page-head fx-family-edge" style={familyAccentStyle(accentOf(selectedFamily.id))}>
                <div>
                  <div className="page-title">{selectedFamily.family_name}</div>
                  <div className="page-meta" style={{ marginTop: 4 }}>
                    {sfMembers.length} {sfMembers.length === 1 ? 'member' : 'members'}
                  </div>
                  <TotalsRow parts={sfp} broker={computeFamilyBrokerMoney(sfMembers)} />
                  {(() => {
                    // Same minimum-balance check as View All: OK within
                    // min…min+5,000, Short (red) below, Over (neutral) above.
                    const min = selectedFamily.min_balance || 0;
                    if (!min) return null;
                    const diff = sfp.savings - min;
                    const ok = diff >= 0 && diff <= 5_000;
                    return (
                      <div className="grand-total-row" style={{ marginTop: 8 }}>
                        <span className="bm-pill bm-pill-muted">Min limit {formatTableAmount(min)}</span>
                        {ok && <span className="bm-pill bm-pill-ok">✓ OK · +{formatTableAmount(diff)}</span>}
                        {diff < 0 && <span className="bm-pill bm-pill-attention">⚠ Short {formatTableAmount(-diff)}</span>}
                        {diff > 5_000 && <span className="bm-pill bm-pill-over">Over +{formatTableAmount(diff)}</span>}
                      </div>
                    );
                  })()}
                </div>
                <div className="page-head-actions">
                  <FamilyBulkButtons
                    family={selectedFamily}
                    familyBanks={familyBanks}
                    familyBrokers={familyBrokers}
                  />
                  <button className="btn btn-ghost" onClick={() => openEditFamily(selectedFamily)}>Edit</button>
                  <button className="btn" onClick={() => openAddMember(selectedFamily.id)}>+ Add Member</button>
                </div>
              </div>

              {sfMembers.length === 0 && (
                <div className="empty">
                  <div className="empty-title">No members yet</div>
                  <div className="empty-sub">Add the first member to {selectedFamily.family_name}.</div>
                  <button className="btn" onClick={() => openAddMember(selectedFamily.id)}>+ Add Member</button>
                </div>
              )}

              {sfMembers.map((m, index) =>
                // A function call, not <MemberRow/>: see the note on MemberRow.
                <Fragment key={m.id}>
                  {MemberRow({ m, family: selectedFamily, familyBanks, familyBrokers, showTableHeaders: index === 0 })}
                </Fragment>
              )}
            </>
          );
        })()}
      </main>

      {/* â"€â"€ Modals â"€â"€ */}
      {isModalOpen && (
        <ModalShell
          className={cx(isPortfolioModal && 'portfolio-modal', modal.type === 'member-card' && 'member-card-modal')}
          onBackdrop={() => (modal.type === 'prepare-au-bid' || modal.type === 'review-au-bid' ? cancelAuIpoBatch() : setModal({ type: 'none' }))}
        >

            {modal.type === 'appearance' && (
              <AppearanceSettings focus={modal.focus ?? 'theme'} onClose={() => setModal({ type: 'none' })} />
            )}

            {isPortfolioModal && (() => {
              const report = portfolioReport;
              const scopes = (report?.holdings ?? []).some(h => !h.is_combined_view)
                ? (['EQUITY', 'MUTUAL_FUNDS'] as const).filter(scope =>
                    report?.holdings.some(h => h.asset_scope === scope && !h.is_combined_view)
                  )
                : (['COMBINED'] as const);
              const visibleHoldings = (report?.holdings ?? []).filter(h =>
                portfolioAssetScope === 'COMBINED'
                  ? !!h.is_combined_view
                  : h.asset_scope === portfolioAssetScope && !h.is_combined_view
              );
              const visibleDerived = visibleHoldings.map(holding => ({
                holding,
                metrics: holdingDerivedMetrics(holding),
              }));
              const summaryTotals = visibleDerived.reduce((acc, item) => {
                acc.invested += item.metrics.invested;
                acc.present += item.metrics.present;
                acc.pnl += item.metrics.pnl;
                return acc;
              }, { invested: 0, present: 0, pnl: 0 });
              const summaryPnlPct = summaryTotals.invested > 0
                ? (summaryTotals.pnl / summaryTotals.invested) * 100
                : summaryTotals.present > 0 ? 100 : 0;
              const primarySummary = report?.summaries.find(s => s.asset_scope === portfolioAssetScope)
                ?? report?.summaries.find(s => s.asset_scope === 'COMBINED')
                ?? report?.summaries[0]
                ?? null;

              return (
                <>
                  <div className="modal-head">
                    {modal.memberName} · {modal.brokerCode} Portfolio
                  </div>
                  <div className="modal-body modal-body-scroll portfolio-body">
                    {!report ? (
                      <div className="empty">
                        <div className="empty-title">Portfolio not loaded</div>
                        <div className="empty-sub">Try downloading the latest broker portfolio first.</div>
                      </div>
                    ) : (
                      <>
                        <div className="portfolio-meta-row">
                          <span>Client {primarySummary?.client_id || '—'}</span>
                          <span>As of {report.asOfDate || primarySummary?.as_of_date || '—'}</span>
                          <span>{report.fileName || 'portfolio.xlsx'}</span>
                          <span>{formatAge(report.downloadedAt)}</span>
                        </div>

                        {primarySummary && (
                          <div className="portfolio-summary-grid">
                            <div className="portfolio-summary-card">
                              <div className="portfolio-summary-label">Invested</div>
                              <div className="portfolio-summary-value">
                                {formatINRRaw(summaryTotals.invested)}
                              </div>
                            </div>
                            <div className="portfolio-summary-card">
                              <div className="portfolio-summary-label">Present</div>
                              <div className="portfolio-summary-value">
                                {formatINRRaw(summaryTotals.present)}
                              </div>
                            </div>
                            <div className="portfolio-summary-card">
                              <div className="portfolio-summary-label">Unrealized P&L</div>
                              <div className={`portfolio-summary-value ${summaryTotals.pnl < 0 ? 'neg' : 'pos'}`}>
                                {formatINRRaw(summaryTotals.pnl)}
                              </div>
                            </div>
                            <div className="portfolio-summary-card">
                              <div className="portfolio-summary-label">P&L %</div>
                              <div className={`portfolio-summary-value ${summaryPnlPct < 0 ? 'neg' : 'pos'}`}>
                                {formatPct(summaryPnlPct)}
                              </div>
                            </div>
                          </div>
                        )}

                        {scopes.length > 1 && (
                          <div className="portfolio-scope-tabs">
                            {scopes.map(scope => (
                              <button
                                key={scope}
                                className={`btn-row portfolio-scope-tab ${portfolioAssetScope === scope ? 'active' : ''}`}
                                onClick={() => setPortfolioAssetScope(scope)}
                              >
                                {scope === 'EQUITY' ? 'Equity' : scope === 'MUTUAL_FUNDS' ? 'Mutual Funds' : 'Combined'}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="portfolio-table-wrap">
                          <table className="portfolio-table">
                            <thead>
                              <tr>
                                <th>Symbol</th>
                                <th>ISIN</th>
                                <th>{portfolioAssetScope === 'MUTUAL_FUNDS' ? 'Instrument' : 'Sector'}</th>
                                <th className="portfolio-col-r">Total Qty</th>
                                <th className="portfolio-col-r">Avg</th>
                                <th className="portfolio-col-r">Prev</th>
                                <th className="portfolio-col-r">Present</th>
                                <th className="portfolio-col-r">Unrealized</th>
                                <th className="portfolio-col-r">P&L %</th>
                              </tr>
                            </thead>
                            <tbody>
                              {visibleHoldings.length === 0 ? (
                                <tr>
                                  <td colSpan={9} className="portfolio-empty-cell">No holdings available for this view.</td>
                                </tr>
                              ) : visibleDerived.map(({ holding, metrics }) => (
                                <tr key={`${holding.sheet_name}-${holding.row_order}-${holding.symbol}`}>
                                  <td className="portfolio-symbol-cell">
                                    <strong>{holding.symbol}</strong>
                                  </td>
                                  <td>{holding.isin || '—'}</td>
                                  <td>{holding.instrument_type || holding.sector || '—'}</td>
                                  <td className="portfolio-col-r">{formatNullableNumber(metrics.quantity, 3)}</td>
                                  <td className="portfolio-col-r">{holding.average_price !== null && holding.average_price > 0 ? formatINRRaw(holding.average_price) : 'Nil'}</td>
                                  <td className="portfolio-col-r">{holding.previous_closing_price !== null ? formatINRRaw(holding.previous_closing_price) : '—'}</td>
                                  <td className="portfolio-col-r">
                                    {formatINRRaw(metrics.present)}
                                  </td>
                                  <td className={`portfolio-col-r ${metrics.pnl < 0 ? 'neg' : 'pos'}`}>
                                    {formatINRRaw(metrics.pnl)}
                                  </td>
                                  <td className={`portfolio-col-r ${metrics.pnlPct < 0 ? 'neg' : 'pos'}`}>
                                    {formatPct(metrics.pnlPct)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="modal-foot">
                    <button className="btn btn-ghost" onClick={() => setModal({ type: 'none' })}>Close</button>
                  </div>
                </>
              );
            })()}

            {modal.type === 'prepare-au-bid' && (
              <>
                <div className="modal-head">
                  Prepare AU IPO Bid · {modal.memberName}
                </div>
                <div className="modal-body modal-body-scroll">
                  <div className="au-ipo-grid">
                    <div className="form-field form-field-span-2">
                      <label>AU Bank Account</label>
                      <select
                        value={auBidForm.bankId ?? ''}
                        onChange={e => setAuBidForm(f => ({ ...f, bankId: parseInt(e.target.value, 10) || null }))}
                      >
                        <option value="">Select AU account</option>
                        {(auBidOptions?.banks || []).map(bank => (
                          <option key={bank.id} value={bank.id}>{bank.bank_code} · #{bank.id}</option>
                        ))}
                      </select>
                    </div>
                    <div className="form-field form-field-span-2">
                      <div className="au-ipo-field-head">
                        <label>IPO Issue</label>
                        <button
                          type="button"
                          className="btn-row au-ipo-refresh-btn"
                          disabled={busy === 'ipo-catalog-refresh'}
                          onClick={() => loadIpoCatalog(true, auBidForm.issueName, auBidForm.bankId)}
                        >
                          {busy === 'ipo-catalog-refresh' ? 'Refreshing...' : 'Refresh List'}
                        </button>
                      </div>
                      {ipoCatalog.length > 0 ? (
                        <>
                          {/* Category tabs — Mainboard (default) / SME */}
                          {(() => {
                            const mainboardList = ipoCatalog.filter(i => !isSmeListing(i));
                            const smeList = ipoCatalog.filter(i => isSmeListing(i));
                            const activeList = ipoCategory === 'sme' ? smeList : mainboardList;
                            return (
                              <>
                                <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
                                  <button
                                    type="button"
                                    className={`btn-row${ipoCategory === 'mainboard' ? ' active' : ''}`}
                                    style={{
                                      padding: '3px 10px', fontSize: 12,
                                      background: ipoCategory === 'mainboard' ? 'var(--selected-bg)' : undefined,
                                      color: ipoCategory === 'mainboard' ? 'var(--on-selected)' : undefined,
                                    }}
                                    onClick={() => setIpoCategory('mainboard')}
                                  >
                                    Mainboard {mainboardList.length > 0 ? `(${mainboardList.length})` : ''}
                                  </button>
                                  <button
                                    type="button"
                                    className={`btn-row${ipoCategory === 'sme' ? ' active' : ''}`}
                                    style={{
                                      padding: '3px 10px', fontSize: 12,
                                      background: ipoCategory === 'sme' ? 'var(--selected-bg)' : undefined,
                                      color: ipoCategory === 'sme' ? 'var(--on-selected)' : undefined,
                                    }}
                                    onClick={() => setIpoCategory('sme')}
                                  >
                                    SME {smeList.length > 0 ? `(${smeList.length})` : ''}
                                  </button>
                                </div>
                                {activeList.length > 0 ? (
                                  <select
                                    autoFocus
                                    value={auBidForm.issueName}
                                    onChange={e => applyIpoSelectionToForm(e.target.value)}
                                  >
                                    <option value="">Select {ipoCategory === 'sme' ? 'SME' : 'mainboard'} IPO</option>
                                    {activeList.map(issue => (
                                      <option key={issue.issueName} value={issue.issueName}>
                                        {issue.issueName}{issue.status === 'LIVE' ? ' · Live' : issue.status === 'FORTHCOMING' ? ' · Forthcoming' : ''}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <div style={{ fontSize: 12, color: 'var(--text-subtle)', padding: '6px 0' }}>
                                    No {ipoCategory === 'sme' ? 'SME' : 'mainboard'} IPOs in the current list.
                                    {ipoCategory === 'sme'
                                      ? ' Switch to Mainboard or type the name manually below.'
                                      : ' Try refreshing or type the name manually below.'}
                                  </div>
                                )}
                                <input
                                  style={{ marginTop: 6 }}
                                  value={auBidForm.issueName}
                                  onChange={e => setAuBidForm(f => ({ ...f, issueName: e.target.value }))}
                                  placeholder="Or type issue name manually…"
                                />
                              </>
                            );
                          })()}
                        </>
                      ) : (
                        <input
                          autoFocus
                          value={auBidForm.issueName}
                          onChange={e => setAuBidForm(f => ({ ...f, issueName: e.target.value }))}
                          placeholder="Type IPO issue name manually"
                        />
                      )}
                    </div>
                    {selectedIpoIssue && (
                      <div className="au-ipo-prefill-grid form-field-span-2">
                        <div className="au-ipo-prefill-item">
                          <span>Status</span>
                          <strong>{selectedIpoIssue.status === 'LIVE' ? 'Live' : selectedIpoIssue.status === 'FORTHCOMING' ? 'Forthcoming' : 'Issue'}</strong>
                        </div>
                        <div className="au-ipo-prefill-item">
                          <span>Price Band</span>
                          <strong>{formatIpoPriceBand(selectedIpoIssue)}</strong>
                        </div>
                        <div className="au-ipo-prefill-item">
                          <span>Lot Size</span>
                          <strong>{selectedIpoIssue.lotSize || '—'}</strong>
                        </div>
                        <div className="au-ipo-prefill-item">
                          <span>Min Qty</span>
                          <strong>{selectedIpoIssue.minimumBidQuantity || selectedIpoIssue.lotSize || '—'}</strong>
                        </div>
                        <div className="au-ipo-prefill-item">
                          <span>Open</span>
                          <strong>{formatIpoDate(selectedIpoIssue.openDate)}</strong>
                        </div>
                        <div className="au-ipo-prefill-item">
                          <span>Close</span>
                          <strong>{formatIpoDate(selectedIpoIssue.closeDate)}</strong>
                        </div>
                      </div>
                    )}
                    {!selectedIpoIssue && ipoCatalog.length === 0 && (
                      <div className="au-ipo-catalog-note form-field-span-2">
                        Live IPO catalog could not be prefetched right now. You can still type the issue name manually and continue.
                      </div>
                    )}
                    <div className="form-field form-field-span-2">
                      <label>Lots</label>
                      <div className="lot-input-row">
                        <button
                          type="button"
                          className="lot-btn"
                          onClick={() => setAuBidForm(f => ({ ...f, lots: String(Math.max(1, parseInt(f.lots || '1', 10) - 1)) }))}
                        >−</button>
                        <input
                          className="au-lot-input"
                          type="number"
                          min="1"
                          value={auBidForm.lots}
                          onChange={e => setAuBidForm(f => ({ ...f, lots: e.target.value }))}
                          placeholder="1"
                        />
                        <button
                          type="button"
                          className="lot-btn"
                          onClick={() => setAuBidForm(f => ({ ...f, lots: String(parseInt(f.lots || '0', 10) + 1) }))}
                        >+</button>
                        {auBidLotSizeNum > 0 && auBidLots > 0 && (
                          <span className="lot-computed-qty">= {auBidQuantity} shares</span>
                        )}
                      </div>
                    </div>
                    <div className="form-field">
                      <label>Bid Type</label>
                      <select
                        value={auBidForm.bidType}
                        onChange={e => {
                          const newType = e.target.value as 'CUTOFF' | 'LIMIT';
                          const newPrice = newType === 'CUTOFF' && selectedIpoIssue?.priceMax
                            ? String(selectedIpoIssue.priceMax)
                            : auBidForm.bidPrice;
                          setAuBidForm(f => ({ ...f, bidType: newType, bidPrice: newPrice }));
                        }}
                      >
                        <option value="CUTOFF">Cut-Off</option>
                        <option value="LIMIT">Limit</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label>{auBidForm.bidType === 'CUTOFF' ? 'Cap Price (frozen)' : 'Bid Price'}</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={auBidForm.bidPrice}
                        readOnly={auBidForm.bidType === 'CUTOFF'}
                        disabled={auBidForm.bidType === 'CUTOFF'}
                        onChange={e => setAuBidForm(f => ({ ...f, bidPrice: e.target.value }))}
                        placeholder={auBidForm.bidType === 'CUTOFF' ? 'Auto from price band' : 'e.g. 321'}
                        style={auBidForm.bidType === 'CUTOFF' ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                      />
                    </div>
                  </div>

                  <div className="au-ipo-summary-card">
                    <div className="au-ipo-summary-row">
                      <span>Blocked amount</span>
                      <strong>{auBidBlockedAmount > 0 ? formatINRRaw(auBidBlockedAmount) : '—'}</strong>
                    </div>
                  </div>

                  {auBidHistory.length > 0 && (
                    <div className="au-ipo-history">
                      <div className="form-section">Recent AU IPO Runs</div>
                      <div className="au-ipo-history-list">
                        {auBidHistory.slice(0, 5).map(entry => (
                          <div key={entry.id} className="au-ipo-history-item">
                            <div>
                              <strong>{entry.issueName}</strong>
                              <span className={`au-ipo-status au-ipo-status-${entry.status.toLowerCase()}`}>{entry.status}</span>
                            </div>
                            <div className="au-ipo-history-meta">
                              <span>{entry.quantity} qty</span>
                              <span>{formatINRRaw(entry.blockedAmount)}</span>
                              <span>{entry.submittedAt ? formatAge(entry.submittedAt) : formatAge(entry.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="modal-foot">
                  <button className="btn btn-ghost" onClick={cancelAuIpoBatch}>
                    {auIpoMemberQueue.length > 1 ? 'Cancel batch' : 'Cancel'}
                  </button>
                  {auIpoMemberQueue.length > 1 && (
                    <span style={{ color: 'var(--text-2)', fontSize: 12, margin: '0 auto' }}>
                      {auIpoQueueIndex + 1} of {auIpoMemberQueue.length}
                    </span>
                  )}
                  {auIpoMemberQueue.length > 1 && (
                    <button className="btn btn-ghost" onClick={skipCurrentQueueMember} disabled={!!busy && busy.startsWith('ipo-')}>
                      Skip →
                    </button>
                  )}
                  <button className="btn" onClick={prepareAuBid} disabled={!!busy && busy.startsWith('ipo-')}>
                    {busy === `ipo-prepare-${modal.memberId}` ? 'Preparing...' : 'Open AU & Prepare'}
                  </button>
                </div>
              </>
            )}

            {modal.type === 'review-au-bid' && preparedAuBid && (
              <>
                <div className="modal-head">
                  Review AU IPO Bid · {preparedAuBid.memberName}
                </div>
                <div className="modal-body modal-body-scroll">
                  <div className="au-ipo-summary-card review">
                    <div className="au-ipo-review-grid">
                      <div><span className="au-ipo-label">Issue</span><strong>{preparedAuBid.issueName}</strong></div>
                      <div><span className="au-ipo-label">Bid Type</span><strong>{preparedAuBid.bidType}</strong></div>
                      <div><span className="au-ipo-label">Quantity</span><strong>{preparedAuBid.quantity}</strong></div>
                      <div><span className="au-ipo-label">Price</span><strong>{formatINRRaw(preparedAuBid.effectivePrice)}</strong></div>
                      <div className="form-field-span-2"><span className="au-ipo-label">Blocked</span><strong>{formatINRRaw(preparedAuBid.blockedAmount)}</strong></div>
                    </div>
                    <div className={`au-ipo-ready-banner ${preparedAuBid.readyToSubmit ? 'ready' : 'warn'}`}>
                      {preparedAuBid.readyToSubmit
                        ? 'AU page looks ready for final submission. Review the visible bank window, then confirm here.'
                        : 'AU preparation completed with warnings. Review the AU window carefully before attempting submission.'}
                    </div>
                    {preparedAuBid.detectedAmount && (
                      <div className="au-ipo-summary-row muted">
                        <span>Detected on AU page</span>
                        <span>{preparedAuBid.detectedAmount}</span>
                      </div>
                    )}
                    {preparedAuBid.pageUrl && (
                      <div className="au-ipo-summary-row muted">
                        <span>AU page</span>
                        <span className="truncate-text">{preparedAuBid.pageUrl}</span>
                      </div>
                    )}
                  </div>

                  {preparedAuBid.warnings.length > 0 && (
                    <div className="au-ipo-warning-box">
                      <div className="form-section">Warnings</div>
                      <ul className="au-ipo-warning-list">
                        {preparedAuBid.warnings.map((warning, idx) => (
                          <li key={idx}>{warning}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <div className="modal-foot">
                  <button className="btn btn-ghost" onClick={cancelAuIpoBatch} disabled={busy === `ipo-confirm-${preparedAuBid.id}`}>
                    {auIpoMemberQueue.length > 1 ? 'Cancel batch' : 'Cancel'}
                  </button>
                  <button className="btn btn-ghost" onClick={() => setModal({ type: 'prepare-au-bid', memberId: modal.memberId, familyId: modal.familyId, memberName: modal.memberName })}>
                    Back
                  </button>
                  {auIpoMemberQueue.length > 1 && (
                    <span style={{ color: 'var(--text-2)', fontSize: 12, margin: '0 auto' }}>
                      {auIpoQueueIndex + 1} of {auIpoMemberQueue.length}
                    </span>
                  )}
                  {auIpoMemberQueue.length > 1 && (
                    <button
                      className="btn btn-ghost"
                      onClick={skipCurrentQueueMember}
                      disabled={busy === `ipo-confirm-${preparedAuBid.id}`}
                    >
                      Skip →
                    </button>
                  )}
                  <button
                    className="btn"
                    onClick={confirmAuBid}
                    disabled={!preparedAuBid.readyToSubmit || busy === `ipo-confirm-${preparedAuBid.id}`}
                  >
                    {busy === `ipo-confirm-${preparedAuBid.id}`
                      ? 'Submitting...'
                      : auIpoQueueIndex + 1 < auIpoMemberQueue.length
                        ? 'Confirm & Next Member'
                        : 'Confirm Submit'}
                  </button>
                </div>
              </>
            )}

            {isServiceConfigModal && (() => {
              const gmailBusy = busy === 'gmail-configure' || busy === 'gmail-connect' || busy === 'gmail-clear';
              const hasJson = !!serviceConfigValue.trim();
              const connected = gmailStatus?.state === 'connected';
              const canSignIn = !!gmailStatus?.configured && !connected;
              const primaryLabel = busy === 'gmail-configure'
                ? 'Saving…'
                : busy === 'gmail-connect'
                  ? 'Waiting for Google sign-in…'
                  : hasJson
                    ? (connected ? 'Save' : 'Save & sign in')
                    : connected
                      ? 'OK'
                      : canSignIn
                        ? (gmailStatus?.state === 'not_connected' ? 'Sign in' : 'Reconnect')
                        : 'Save';
              const primaryDisabled = gmailBusy || (!hasJson && !connected && !canSignIn);
              return (
              <>
                <div className="modal-head" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ flex: 1 }}>Configure Gmail OAuth</span>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={closeGmailDialog}
                    title="Close (Esc)"
                    aria-label="Close Gmail settings"
                  >✕</button>
                </div>
                <div className="modal-body-scroll">
                  {gmailStatus && (
                    <div
                      className={`bm-strip-warn ${connected ? 'info' : 'stale'}`}
                      style={{ marginBottom: 14, flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
                    >
                      <strong>{gmailStatus.label}</strong>
                      {gmailStatus.detail && <span style={{ lineHeight: 1.5 }}>{gmailStatus.detail}</span>}
                      {connected && (
                        <span>OTP emails are read automatically. Paste a new JSON below only to switch OAuth clients.</span>
                      )}
                    </div>
                  )}
                  <div className="form-field">
                    <label>Google OAuth Client JSON</label>
                    <textarea
                      autoFocus={!gmailStatus?.configured}
                      rows={gmailStatus?.configured ? 5 : 10}
                      value={serviceConfigValue}
                      disabled={gmailBusy}
                      onChange={e => { setServiceConfigValue(e.target.value); setGmailDialogError(null); }}
                      onKeyDown={e => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') void saveServiceConfig();
                      }}
                      placeholder={'Paste the Desktop App OAuth JSON downloaded from Google Cloud.\n\nIt should include installed.client_id and installed.client_secret.'}
                      style={{ width: '100%', resize: 'vertical', fontFamily: 'var(--mono)' }}
                    />
                  </div>
                  <div className="empty-sub">
                    The JSON is stored in the app data folder. After saving, Google sign-in opens in your browser.
                    Without Gmail, type bank OTPs directly in the bank window.
                  </div>
                  {gmailDialogNote && (
                    <div className="bm-strip-warn info" role="status" style={{ marginTop: 12 }}>
                      {gmailDialogNote}
                    </div>
                  )}
                  {gmailDialogError && (
                    <div
                      className="bm-strip-warn"
                      role="alert"
                      style={{ marginTop: 12, color: 'var(--danger)', background: 'rgba(var(--tint-danger-rgb),0.08)' }}
                    >
                      {gmailDialogError}
                    </div>
                  )}
                </div>
                <div className="modal-foot">
                  {gmailStatus?.configured && (
                    <button
                      className="btn btn-ghost btn-danger-ghost"
                      onClick={clearGmailCredentials}
                      disabled={gmailBusy}
                      style={{ marginRight: 'auto' }}
                    >
                      {busy === 'gmail-clear' ? 'Removing…' : 'Clear Gmail'}
                    </button>
                  )}
                  {hasJson && canSignIn && (
                    <button
                      className="btn btn-ghost"
                      onClick={() => void connectGmailFromDialog()}
                      disabled={gmailBusy}
                      title="Sign in with the OAuth JSON already saved, ignoring the pasted text."
                    >
                      {gmailStatus?.state === 'not_connected' ? 'Sign in' : 'Reconnect'}
                    </button>
                  )}
                  <button className="btn btn-ghost" onClick={closeGmailDialog}>
                    {hasJson || gmailBusy ? 'Cancel' : 'Close'}
                  </button>
                  <button
                    className="btn"
                    onClick={() => void saveServiceConfig()}
                    disabled={primaryDisabled}
                    title={canSignIn && !hasJson ? 'Opens Google sign-in in your browser. Your current access keeps working until the new sign-in succeeds.' : undefined}
                  >
                    {primaryLabel}
                  </button>
                </div>
              </>
              );
            })()}

            {modal.type === 'change-master-password' && (
              <>
                <div className="modal-head">Change Master Password</div>
                <div className="modal-body">
                  <div className="form-grid">
                    <div className="form-field">
                      <label>Current master password</label>
                      <input
                        autoFocus
                        type="password"
                        value={passwordChangeForm.current}
                        onChange={e => setPasswordChangeForm(prev => ({ ...prev, current: e.target.value }))}
                        autoComplete="current-password"
                      />
                    </div>
                    <div className="form-field">
                      <label>New master password</label>
                      <input
                        type="password"
                        value={passwordChangeForm.next}
                        onChange={e => setPasswordChangeForm(prev => ({ ...prev, next: e.target.value }))}
                        autoComplete="new-password"
                      />
                    </div>
                    <div className="form-field">
                      <label>Confirm new password</label>
                      <input
                        type="password"
                        value={passwordChangeForm.confirm}
                        onChange={e => setPasswordChangeForm(prev => ({ ...prev, confirm: e.target.value }))}
                        onKeyDown={e => e.key === 'Enter' && changeMasterPassword()}
                        autoComplete="new-password"
                      />
                    </div>
                  </div>
                  <div className="empty-sub">
                    Future exports will use the new master password. Old exported Excel files keep the password they were created with.
                  </div>
                </div>
                <div className="modal-foot">
                  <button
                    className="btn btn-ghost"
                    onClick={() => { setModal({ type: 'none' }); setPasswordChangeForm({ current: '', next: '', confirm: '' }); }}
                  >
                    Cancel
                  </button>
                  <button
                    className="btn"
                    onClick={changeMasterPassword}
                    disabled={
                      busy === 'change-master-password'
                      || !passwordChangeForm.current
                      || !passwordChangeForm.next
                      || !passwordChangeForm.confirm
                    }
                  >
                    {busy === 'change-master-password' ? 'Changing...' : 'Change Password'}
                  </button>
                </div>
              </>
            )}

            {/* Backup settings modal */}
            {modal.type === 'backup-settings' && (
              <>
                <div className="modal-head">Backup &amp; Sync</div>
                <div className="modal-body">
                  {backupInfo?.state.conflict && (
                    <div className="bm-strip-warn stale" style={{ marginBottom: 14, gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                      <span>
                        ⚠ Sync conflict: this PC and {backupInfo.state.conflict.remoteHost || 'another PC'} both
                        changed data. Nothing syncs until you choose which copy to keep.
                      </span>
                      <button className="btn" onClick={() => setModal({ type: 'sync-conflict' })}>Resolve…</button>
                    </div>
                  )}
                  <div className="form-field">
                    <label>Where backups go</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className={backupDestTab === 'r2' ? 'btn' : 'btn btn-ghost'} onClick={() => setBackupDestTab('r2')}>
                        Cloudflare R2{backupInfo?.config.target === 'r2' ? ' ✓' : ''}
                      </button>
                      <button className={backupDestTab === 'folder' ? 'btn' : 'btn btn-ghost'} onClick={() => setBackupDestTab('folder')}>
                        Folder (Google Drive / OneDrive){backupInfo?.config.target !== 'r2' && backupInfo?.config.folder ? ' ✓' : ''}
                      </button>
                    </div>
                  </div>

                  {backupDestTab === 'r2' && (
                    <div className="form-field" style={{ marginTop: 10 }}>
                      <div className="empty-sub" style={{ marginBottom: 8 }}>
                        Uploads straight to your own Cloudflare R2 bucket — no Drive app to be signed out of.
                        Everything is encrypted on this PC before upload; Cloudflare only stores scrambled files.
                        Use an R2 API token with <strong>Object Read &amp; Write</strong> on this one bucket only.
                      </div>
                      <div className="form-grid">
                        <div className="form-field">
                          <label>Account ID</label>
                          <input value={r2Form.accountId} placeholder="32-character id from the R2 dashboard"
                            onChange={e => setR2Form(f => ({ ...f, accountId: e.target.value }))} style={{ fontFamily: 'var(--mono)' }} />
                        </div>
                        <div className="form-field">
                          <label>Bucket</label>
                          <input value={r2Form.bucket} placeholder="ipo-manager-backup"
                            onChange={e => setR2Form(f => ({ ...f, bucket: e.target.value }))} style={{ fontFamily: 'var(--mono)' }} />
                        </div>
                        <div className="form-field">
                          <label>Access Key ID</label>
                          <input value={r2Form.accessKeyId} autoComplete="off"
                            onChange={e => setR2Form(f => ({ ...f, accessKeyId: e.target.value }))} style={{ fontFamily: 'var(--mono)' }} />
                        </div>
                        <div className="form-field">
                          <label>Secret Access Key</label>
                          <input type="password" value={r2Form.secret} autoComplete="new-password"
                            placeholder={backupInfo?.hasR2Secret ? 'Saved in Windows Credential Manager — leave blank to keep' : ''}
                            onChange={e => setR2Form(f => ({ ...f, secret: e.target.value }))} />
                        </div>
                        <div className="form-field">
                          <label>Folder inside the bucket</label>
                          <input value={r2Form.prefix}
                            onChange={e => setR2Form(f => ({ ...f, prefix: e.target.value }))} style={{ fontFamily: 'var(--mono)' }} />
                        </div>
                      </div>
                      {backupInfo?.config.target !== 'r2' && backupInfo?.config.folder && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                          <input type="checkbox" checked={r2Form.seed} onChange={e => setR2Form(f => ({ ...f, seed: e.target.checked }))} />
                          Upload the existing backup history from {backupInfo.config.folder}
                        </label>
                      )}
                      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button className="btn btn-ghost" onClick={testR2Connection} disabled={busy === 'r2-test' || busy === 'r2-save'}>
                          {busy === 'r2-test' ? 'Testing...' : 'Test connection'}
                        </button>
                        <button className="btn" onClick={saveR2Settings} disabled={busy === 'r2-test' || busy === 'r2-save'}>
                          {busy === 'r2-save' ? 'Saving & uploading...' : backupInfo?.config.target === 'r2' ? 'Save R2 settings' : 'Use Cloudflare R2'}
                        </button>
                      </div>
                      {backupInfo?.sync?.remoteWarning && (
                        <div className="empty-sub" style={{ marginTop: 6 }}>Note: {backupInfo.sync.remoteWarning}</div>
                      )}
                    </div>
                  )}

                  {backupDestTab === 'folder' && (
                    <div className="form-field" style={{ marginTop: 10 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          readOnly
                          value={backupInfo?.config.folder || ''}
                          placeholder="Not set — click Choose folder"
                          style={{ fontFamily: 'var(--mono)', flex: 1 }}
                        />
                        <button className="btn btn-ghost" onClick={chooseBackupFolder}>Choose folder...</button>
                        {backupInfo?.config.target === 'r2' && backupInfo?.config.folder && (
                          <button className="btn btn-ghost" onClick={useFolderTarget}>Use this folder instead of R2</button>
                        )}
                      </div>
                      <div className="empty-sub" style={{ marginTop: 6 }}>
                        A folder inside OneDrive / Google Drive / Dropbox syncs backups across PCs — but only while
                        that app is running and signed in. Documents are stored once and reused across snapshots.
                      </div>
                    </div>
                  )}

                  <div className="form-field" style={{ marginTop: 14 }}>
                    <label>Extra copy (optional)</label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input
                        readOnly
                        value={backupInfo?.config.mirrorFolder || ''}
                        placeholder="None — e.g. a USB disk or NAS folder"
                        style={{ fontFamily: 'var(--mono)', flex: 1 }}
                      />
                      <button className="btn btn-ghost" onClick={chooseMirrorFolder}>Choose...</button>
                      {backupInfo?.config.mirrorFolder && <button className="btn btn-ghost" onClick={clearMirrorFolder}>Remove</button>}
                    </div>
                    <div className="empty-sub" style={{ marginTop: 6 }}>
                      After every upload the full encrypted history is also copied to "IPO Manager backup copy" inside this folder.
                      To restore from it, use Restore → choose that subfolder.
                    </div>
                    {backupInfo?.state.lastMirrorError && (
                      <div className="empty-sub" style={{ marginTop: 4, color: 'var(--warn)' }}>⚠ {backupInfo.state.lastMirrorError}</div>
                    )}
                  </div>
                  <div className="form-field" style={{ marginTop: 14 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={!!backupInfo?.config.enabled}
                        onChange={e => toggleBackupEnabled(e.target.checked)}
                      />
                      Keep this PC in sync — uploads changes about 2 minutes after you make them and
                      picks up the other PC's changes automatically while the app is open
                    </label>
                  </div>
                  <div className="form-field" style={{ marginTop: 14 }}>
                    <label>Status</label>
                    <div className="empty-sub" style={{ lineHeight: 1.7 }}>
                      This PC: <strong>{backupInfo?.sync?.thisHost || '—'}</strong>
                      {backupInfo?.sync?.dirty && <> · changes waiting to upload</>}<br />
                      Last upload: {backupInfo?.state.lastBackupAt
                        ? `${new Date(backupInfo.state.lastBackupAt).toLocaleString()} (${formatAge(backupInfo.state.lastBackupAt)})`
                        : 'never'}<br />
                      Last download: {backupInfo?.state.lastPullAt
                        ? `${new Date(backupInfo.state.lastPullAt).toLocaleString()} (${formatAge(backupInfo.state.lastPullAt)})` +
                          (backupInfo.state.lastPullSourceHost ? ` from ${backupInfo.state.lastPullSourceHost}` : '')
                        : 'never'}<br />
                      {backupInfo?.sync?.target === 'r2' && (
                        <>Cloudflare R2: {backupInfo.sync.remoteError
                          ? <span style={{ color: 'var(--danger)' }}>not reachable — {backupInfo.sync.remoteError}</span>
                          : backupInfo.sync.remoteOkAt ? `connected · last checked ${formatAge(backupInfo.sync.remoteOkAt)}` : 'not checked yet'}<br /></>
                      )}
                      {backupInfo?.sync?.head && (
                        <>Newest backup: {backupInfo.sync.head.sourceHost || 'older app version'}
                          {backupInfo.sync.head.timestamp ? ` · ${formatAge(backupInfo.sync.head.timestamp)}` : ''}<br /></>
                      )}
                      {backupInfo?.state.lastSyncError && (
                        <span style={{ color: 'var(--warn)' }}>⚠ {backupInfo.state.lastSyncError}<br /></span>
                      )}
                      {backupInfo?.state.lastBackupError && (
                        <span style={{ color: 'var(--danger)' }}>Last upload error: {backupInfo.state.lastBackupError}</span>
                      )}
                    </div>
                  </div>
                  <div className="form-field" style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className="btn"
                      onClick={runBackupNow}
                      disabled={busy === 'backup-run' || !backupDestination(backupInfo) || !!backupInfo?.state.conflict}
                      title={backupInfo?.state.conflict ? 'Resolve the sync conflict first' : 'Upload this PC\'s changes now (or download newer ones first)'}
                    >
                      {busy === 'backup-run' ? 'Syncing...' : 'Sync now'}
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={openRestoreDialog}
                      disabled={busy === 'backup-list'}
                    >
                      Restore...
                    </button>
                  </div>

                  <div className="form-section" style={{ marginTop: 24, color: 'var(--danger)' }}>Danger zone</div>

                  <div className="empty-sub" style={{ marginBottom: 6 }}>
                    Clear cached bank/broker session cookies stored in the Playwright
                    browser profiles. This forces every adapter to log in from scratch
                    next time. Sessions also clear automatically on every lock.
                  </div>
                  <button
                    className="btn btn-ghost"
                    style={{ marginBottom: 18 }}
                    onClick={clearBrowserSessions}
                    disabled={busy === 'clear-sessions'}
                  >
                    {busy === 'clear-sessions' ? 'Clearing...' : 'Clear browser sessions'}
                  </button>

                  <div className="empty-sub" style={{ marginBottom: 10 }}>
                    Uninstalling the app does NOT delete your vault data (that's stored in
                    %APPDATA%\ipo-manager and survives reinstalls — by design, so you don't
                    lose data by accident). Use the button below to wipe everything: vault DB,
                    documents, browser sessions, Gmail token, and CAPTCHA AI key. This cannot
                    be undone — restore from a backup if you need this data later.
                  </div>
                  <button
                    className="btn btn-danger-ghost"
                    onClick={resetVault}
                    disabled={busy === 'vault-reset'}
                  >
                    {busy === 'vault-reset' ? 'Resetting...' : 'Reset everything…'}
                  </button>
                </div>
                <div className="modal-foot">
                  <button className="btn btn-ghost" onClick={() => setModal({ type: 'none' })}>Close</button>
                </div>
              </>
            )}

            {/* Restore backup modal */}
            {modal.type === 'restore-backup' && (
              <>
                <div className="modal-head">Restore from Backup</div>
                <div className="modal-body" style={{ maxHeight: '60vh', overflow: 'auto' }}>
                  <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div className="empty-sub">
                      {restoreSourceFolder
                        ? <>Browsing backups in <strong>{restoreSourceFolder}</strong></>
                        : backupInfo?.config.target === 'r2'
                          ? <>Backups in Cloudflare R2. The newest one is what every PC is using now.</>
                          : <>Backups in the backup folder. The newest one is what every PC is using now.</>}
                    </div>
                    <button className="btn btn-ghost" onClick={pickRestoreFolder} disabled={busy === 'backup-list'}
                      title="For example the extra-copy folder on a USB disk">
                      Restore from a folder…
                    </button>
                  </div>
                  {(['last-24h', 'last-7d', 'last-30d', 'last-6mo', 'older'] as const).map(band => {
                    const inBand = backupSnapshots.filter(s => s.band === band);
                    if (inBand.length === 0) return null;
                    const label = band === 'last-24h' ? 'Last 24 hours'
                      : band === 'last-7d' ? 'Last 7 days'
                      : band === 'last-30d' ? 'Last 30 days'
                      : band === 'last-6mo' ? 'Last 6 months'
                      : 'Older than 6 months';
                    return (
                      <div key={band} style={{ marginBottom: 16 }}>
                        <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-2)', marginBottom: 6 }}>
                          {label} ({inBand.length})
                        </div>
                        {inBand.map(snap => (
                          <div
                            key={snap.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '8px 12px',
                              border: '1px solid var(--line)',
                              borderRadius: 6,
                              marginBottom: 6,
                            }}
                          >
                            <div>
                              <div style={{ fontFamily: 'var(--mono)', fontSize: 12 }}>
                                {new Date(snap.timestamp).toLocaleString()}
                                {snap.isHead && !restoreSourceFolder && <span className="empty-sub" style={{ marginLeft: 8, color: 'var(--good, inherit)' }}>· current</span>}
                                {snap.location === 'cloud' && <span className="empty-sub" style={{ marginLeft: 8 }}>· in R2 only</span>}
                              </div>
                              <div className="empty-sub" style={{ fontSize: 11 }}>
                                {snap.sourceHost ? `from ${snap.sourceHost} · ` : ''}
                                {snap.documentCount} documents · {formatFileSize(snap.dbBytes)} vault · {formatFileSize(snap.totalBlobBytes)} files
                              </div>
                            </div>
                            <button
                              className="btn btn-ghost"
                              onClick={() => restoreSelectedSnapshot(snap.id)}
                              disabled={busy === 'backup-restore'}
                            >
                              {busy === 'backup-restore' ? 'Restoring...' : 'Restore'}
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                  {backupSnapshots.length === 0 && (
                    <div className="empty">
                      <div className="empty-title">No snapshots found</div>
                      <div className="empty-sub">Run a backup first, or point to a folder that has one.</div>
                    </div>
                  )}
                </div>
                <div className="modal-foot">
                  <button className="btn btn-ghost" onClick={() => setModal({ type: 'backup-settings' })}>Back</button>
                </div>
              </>
            )}

            {/* Sync conflict — both PCs changed data; the user picks the winner */}
            {modal.type === 'sync-conflict' && (() => {
              const conflict = backupInfo?.state.conflict;
              const other = conflict?.remoteHost || 'your other PC';
              return (
                <>
                  <div className="modal-head">Sync conflict — choose which copy to keep</div>
                  <div className="modal-body">
                    {!conflict ? (
                      <div className="empty">
                        <div className="empty-title">No conflict</div>
                        <div className="empty-sub">Both PCs are in sync.</div>
                      </div>
                    ) : (
                      <>
                        <div className="empty-sub" style={{ marginBottom: 14, lineHeight: 1.6 }}>
                          {conflict.reason === 'local-unsynced-changes'
                            ? <>This PC has changes that were never uploaded, and {other} has since saved newer data.</>
                            : <>{other} saved data without having this PC's latest changes.</>}
                          {' '}Merging isn't possible, so one copy has to win. Until you choose, this PC
                          neither uploads nor downloads — nothing is overwritten.
                        </div>
                        <div className="portfolio-summary-grid">
                          <div className="portfolio-summary-card">
                            <div style={{ fontWeight: 600, marginBottom: 4 }}>This PC · {backupInfo?.sync?.thisHost || '—'}</div>
                            <div className="empty-sub" style={{ marginBottom: 10 }}>
                              {backupInfo?.state.lastBackupAt ? `Last uploaded ${formatAge(backupInfo.state.lastBackupAt)}` : 'Never uploaded'}
                              {conflict.reason === 'local-unsynced-changes' ? ' · has newer local changes' : ''}
                            </div>
                            <button className="btn" disabled={busy === 'sync-resolve'} onClick={() => resolveSyncConflict('keep-local')}>
                              Keep this PC's data
                            </button>
                          </div>
                          <div className="portfolio-summary-card">
                            <div style={{ fontWeight: 600, marginBottom: 4 }}>{other}</div>
                            <div className="empty-sub" style={{ marginBottom: 10 }}>
                              {conflict.remoteTimestamp ? `Saved ${formatAge(conflict.remoteTimestamp)}` : 'Newest backup in the folder'}
                            </div>
                            <button className="btn btn-ghost" disabled={busy === 'sync-resolve'} onClick={() => resolveSyncConflict('use-remote')}>
                              Use {other}'s data
                            </button>
                          </div>
                        </div>
                        <div className="empty-sub" style={{ marginTop: 12, fontSize: 11 }}>
                          Not sure? Pick the PC you used most recently for real work (balance refreshes,
                          new members, IPO bids). The other copy stays in Backup → Restore… history for a while.
                        </div>
                      </>
                    )}
                  </div>
                  <div className="modal-foot">
                    <button className="btn btn-ghost" onClick={() => setModal({ type: 'none' })}>Decide later</button>
                  </div>
                </>
              );
            })()}

            {/* Member detail card (click member name → copyable creds) */}
            {modal.type === 'member-card' && (
              <>
                <div className="modal-head">{(modal as any).memberName}</div>
                <div className="modal-body" style={{ maxHeight: '70vh', overflow: 'auto' }}>
                  {memberDetailLoading || !memberDetail ? (
                    <div className="empty"><div className="empty-title">Loading...</div></div>
                  ) : (
                    <MemberCardBody detail={memberDetail} onCopy={(label, value) => { void copyText(label, value); }} />
                  )}
                </div>
                <div className="modal-foot">
                  <button className="btn btn-ghost" onClick={() => setModal({ type: 'none' })}>Close</button>
                </div>
              </>
            )}

            {/* Family modal */}
            {isFamilyModal && (
              <>
                <div className="modal-head">
                  {modal.type === 'add-family' ? 'Add Family' : 'Edit Family'}
                </div>
                <div className="modal-body">
                  <div className="form-field">
                    <label>Family Name</label>
                    <input autoFocus value={familyName}
                      onChange={e => setFamilyName(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && saveFamily()}
                      placeholder="e.g. Sharma Family" />
                  </div>
                  <div className="form-field" style={{ marginTop: 14 }}>
                    <label>Minimum Bank Balance (₹) — savings threshold for Balance Management</label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input
                        type="number"
                        min="0"
                        step="5000"
                        value={familyMinBalance}
                        onChange={e => setFamilyMinBalance(e.target.value)}
                        placeholder="e.g. 100000  (leave blank = no limit)"
                        style={{ fontFamily: 'var(--mono)', flex: 1 }}
                      />
                      {familyMinBalance !== '' && (
                        <button
                          type="button"
                          className="btn-row"
                          title="Remove the minimum balance limit for this family"
                          onClick={() => setFamilyMinBalance('')}
                        >
                          Clear (nil)
                        </button>
                      )}
                    </div>
                    {familyMinBalance !== '' && parseInt(familyMinBalance) > 0 && (
                      <div style={{ marginTop: 5, fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--text-2)' }}>
                        OK zone: {formatINR(parseInt(familyMinBalance))} – {formatINR(parseInt(familyMinBalance) + 5000)}
                      </div>
                    )}
                    {familyMinBalance === '' && (
                      <div style={{ marginTop: 5, fontSize: 11, fontFamily: 'var(--mono)', color: 'var(--text-3)' }}>
                        Blank or 0 = no minimum limit set
                      </div>
                    )}
                  </div>
                  {modal.type === 'edit-family' && (
                    <FamilyColorPicker
                      familyId={modal.family.id}
                      value={familyColorDraft}
                      onChange={setFamilyColorDraft}
                    />
                  )}
                  {modal.type === 'edit-family' && (() => {
                    const fam = (modal as any).family as Family;
                    const count = (members[fam.id] || []).length || fam.member_count;
                    const matches = familyDeleteText.trim() === fam.family_name.trim();
                    return (
                      <div className="danger-zone">
                        <div className="danger-zone-title">Delete family</div>
                        <div className="danger-zone-text">
                          Deletes <b>{fam.family_name}</b> and its {count} member{count === 1 ? '' : 's'} with all saved
                          logins and documents. This cannot be undone. Type the family name to confirm.
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                          <input value={familyDeleteText} onChange={e => setFamilyDeleteText(e.target.value)}
                            placeholder={fam.family_name} style={{ flex: 1 }} aria-label="Type the family name to confirm deletion" />
                          <button className="btn btn-danger" disabled={!matches}
                            onClick={() => void deleteFamily(fam.id, fam.family_name)}>Delete</button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
                <div className="modal-foot">
                  <button className="btn btn-ghost" onClick={() => setModal({ type: 'none' })}>Cancel</button>
                  <button className="btn" onClick={saveFamily} disabled={saving || !familyName.trim()}>
                    {saving ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </>
            )}

            {/* Member modal */}
            {isMemberModal && (
              <>
                <div className="modal-head">
                  {modal.type === 'add-member' ? 'Add Member' : 'Edit Member'}
                </div>
                <div className="modal-body modal-body-scroll">

                  <div className="form-section">Personal Details</div>
                  <div className="form-grid-2">
                    <div className="form-field">
                      <label>Full Name *</label>
                      <input value={memberForm.full_name} onChange={e => setMemberForm(f => ({ ...f, full_name: e.target.value }))} placeholder="Full legal name" />
                    </div>
                    <div className="form-field">
                      <label>Type</label>
                      <select value={memberForm.member_type} onChange={e => setMemberForm(f => ({ ...f, member_type: e.target.value as any }))}>
                        <option value="INDIVIDUAL">Individual</option>
                        <option value="HUF">HUF</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label>Date of Birth</label>
                      <input type="date" value={memberForm.dob} onChange={e => setMemberForm(f => ({ ...f, dob: e.target.value }))} />
                    </div>
                    <div className="form-field">
                      <label>Mobile</label>
                      <input value={memberForm.mobile} onChange={e => setMemberForm(f => ({ ...f, mobile: e.target.value }))} placeholder="10-digit number" />
                    </div>
                    <div className="form-field">
                      <label>Email</label>
                      <input type="email" value={memberForm.email} onChange={e => setMemberForm(f => ({ ...f, email: e.target.value }))} placeholder="email@example.com" />
                    </div>
                    <div className="form-field">
                      <label>Email Password</label>
                      <div className="copy-field">
                        <input className="plain-secret" type="text" value={memberForm.email_password}
                          onChange={e => setMemberForm(f => ({ ...f, email_password: e.target.value }))}
                          placeholder="Email password (encrypted)" />
                        <button className="btn-row copy-btn" type="button"
                          onClick={() => copyText('Email password', memberForm.email_password)}>Copy</button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label>PAN</label>
                      <input value={memberForm.pan} onChange={e => setMemberForm(f => ({ ...f, pan: e.target.value.toUpperCase() }))} placeholder="ABCDE1234F" maxLength={10} style={{ fontFamily: 'var(--mono)' }} />
                    </div>
                    <div className="form-field">
                      <label>Aadhaar</label>
                      <input value={memberForm.aadhaar} onChange={e => setMemberForm(f => ({ ...f, aadhaar: e.target.value.replace(/\D/g, '') }))} placeholder="12-digit number" maxLength={12} style={{ fontFamily: 'var(--mono)' }} />
                    </div>
                  </div>

                  <div className="form-section">Document Softcopies (PDF/JPEG)</div>
                  <div className="document-row">
                    {MEMBER_DOCUMENT_TYPES.map(docType => {
                      const doc = memberForm.documents[docType];
                      const isDownloadable = modal.type === 'edit-member' && doc.existingHasFile && !doc.remove && !doc.selectedPath;
                      const isBusyPick = busy === `doc-pick-${docType}`;
                      const isBusyDownload = modal.type === 'edit-member' && busy === `doc-download-${modal.memberId}-${docType}`;
                      const hasAny = doc.hasFile || doc.selectedPath;
                      const dotClass = doc.remove ? 'removed' : doc.selectedPath ? 'pending' : hasAny ? 'present' : 'absent';
                      return (
                        <div key={docType}
                          className={`document-pill${doc.selectedPath ? ' pending' : ''}${doc.remove ? ' removed' : ''}`}
                          title={describeDocumentDraft(doc)}
                        >
                          <span className={`document-pill-dot ${dotClass}`} />
                          <span className="document-pill-name">{documentLabel(docType)}</span>
                          <div className="document-pill-actions">
                            <button className="btn-row" type="button" onClick={() => pickMemberDocument(docType)} disabled={isBusyPick}>
                              {isBusyPick ? '...' : (hasAny && !doc.remove ? '↻' : '+')}
                            </button>
                            {isDownloadable && (
                              <button className="btn-row" type="button"
                                onClick={() => modal.type === 'edit-member' && downloadStoredDocument(modal.memberId, docType)}
                                disabled={!!isBusyDownload}
                                title="Download stored softcopy"
                              >{isBusyDownload ? '...' : '↓'}</button>
                            )}
                            {(doc.hasFile || doc.selectedPath || doc.remove) && (
                              <button className="btn-row danger" type="button" onClick={() => clearMemberDocument(docType)}
                                title={doc.remove ? 'Undo remove' : doc.selectedPath ? 'Clear selection' : 'Remove'}
                              >{doc.remove ? '↶' : '✕'}</button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="form-section">Bank Accounts</div>
                  {memberForm.banks.map(bank => (
                    <div key={bank.bank_code} className="cred-block">
                      <div className="cred-block-title">
                        <span>{bank.bank_code} Bank</span>
                        <button className="btn-row danger" onClick={() => removeBank(bank.bank_code)}>Remove</button>
                      </div>
                      <div className="form-grid-2">
                        <div className="form-field"><label>User ID</label>
                          <input value={bank.user_id} onChange={e => setBank(bank.bank_code, 'user_id', e.target.value)} placeholder="Login username" /></div>
                        <div className="form-field"><label>Password</label>
                          <div className="copy-field">
                            <input className="plain-secret" type="text" value={bank.password} onChange={e => setBank(bank.bank_code, 'password', e.target.value)} placeholder="Password" />
                            <button className="btn-row copy-btn" type="button" onClick={() => copyText(`${bank.bank_code} password`, bank.password)}>Copy</button>
                          </div></div>
                        <div className="form-field"><label>Account Number</label>
                          <input value={bank.account_number} onChange={e => setBank(bank.bank_code, 'account_number', e.target.value)} placeholder="Account number" /></div>
                        <div className="form-field"><label>IFSC</label>
                          <input value={bank.ifsc} onChange={e => setBank(bank.bank_code, 'ifsc', e.target.value.toUpperCase())} placeholder="AUBL0002083" /></div>
                        <div className="form-field"><label>Customer ID</label>
                          <input value={bank.customer_id} onChange={e => setBank(bank.bank_code, 'customer_id', e.target.value)} placeholder="Customer ID (if different)" /></div>
                      </div>
                    </div>
                  ))}
                  {(() => {
                    const remaining = BANKS.filter(b => !memberForm.banks.find(x => x.bank_code === b));
                    if (!remaining.length) return null;
                    return (
                      <div className="add-account-row">
                        <select value={bankToAdd} onChange={e => setBankToAdd(e.target.value)}>
                          <option value="">Select bank...</option>
                          {remaining.map(b => <option key={b} value={b}>{b} Bank</option>)}
                        </select>
                        <button className="btn btn-ghost" onClick={() => addBank(bankToAdd)} disabled={!bankToAdd}>Add</button>
                      </div>
                    );
                  })()}

                  <div className="form-section">Broker / Demat Accounts</div>
                  {memberForm.brokers.map(broker => {
                    // Brokers whose user-id field is the registered mobile number
                    const isMobileLogin = ['DHAN', 'ANGEL', 'MIRAE'].includes(broker.broker_code);
                    // Brokers that use a numeric PIN/MPIN instead of a text password
                    const isPinLogin    = ['DHAN', 'ANGEL'].includes(broker.broker_code);
                    const userIdLabel       = isMobileLogin ? 'Mobile Number' : 'User ID';
                    const userIdPlaceholder = isMobileLogin ? '10-digit registered mobile' : 'Login username';
                    const passwordLabel       = isPinLogin ? 'PIN' : 'Password';
                    const passwordPlaceholder = isPinLogin ? 'Login PIN' : 'Password';
                    // TOTP is not used by the mobile-login brokers, but their demat number
                    // is still needed for AU IPO bidding.
                    const hideTotp = isMobileLogin;
                    return (
                    <div key={broker.broker_code} className="cred-block">
                      <div className="cred-block-title">
                        <span>{broker.broker_code}</span>
                        <button className="btn-row danger" onClick={() => removeBroker(broker.broker_code)}>Remove</button>
                      </div>
                      <div className="form-grid-2">
                        <div className="form-field"><label>{userIdLabel}</label>
                          <input value={broker.user_id} onChange={e => setBroker(broker.broker_code, 'user_id', e.target.value)} placeholder={userIdPlaceholder} /></div>
                        <div className="form-field"><label>{passwordLabel}</label>
                          <div className="copy-field">
                            <input className="plain-secret" type="text" value={broker.password} onChange={e => setBroker(broker.broker_code, 'password', e.target.value)} placeholder={passwordPlaceholder} />
                            <button className="btn-row copy-btn" type="button" onClick={() => copyText(`${broker.broker_code} ${passwordLabel.toLowerCase()}`, broker.password)}>Copy</button>
                          </div></div>
                        <div className="form-field"><label>Demat Account / Client ID</label>
                          <input value={broker.client_id} onChange={e => setBroker(broker.broker_code, 'client_id', e.target.value)} placeholder="Demat account number" /></div>
                        {!hideTotp && (
                          <div className="form-field"><label>TOTP Secret</label>
                            <div className="copy-field">
                              <input className="plain-secret" type="text" value={broker.totp_secret} onChange={e => { setBroker(broker.broker_code, 'totp_secret', e.target.value); setTotpCode(null); }} placeholder="Base32 key from authenticator setup" />
                              <button className="btn-row copy-btn" type="button" onClick={() => copyText(`${broker.broker_code} TOTP secret`, broker.totp_secret)}>Copy</button>
                            </div>
                            {broker.totp_secret && (
                              <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <button className="btn btn-ghost" type="button" onClick={async () => {
                                  const result = await TOTP.generate(broker.totp_secret.replace(/\s/g, ''));
                                  setTotpCode({ broker_code: broker.broker_code, code: result.otp });
                                }}>Generate Code</button>
                                {totpCode?.broker_code === broker.broker_code && (
                                  <>
                                    <span style={{ fontFamily: 'monospace', fontSize: '1.4em', letterSpacing: 4, fontWeight: 700 }}>{totpCode.code}</span>
                                    <button className="btn-row copy-btn" type="button" onClick={() => copyText('TOTP code', totpCode.code)}>Copy</button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                        <div className="form-field"><label>Registered Mobile</label>
                          <input value={broker.broker_mobile} onChange={e => setBroker(broker.broker_code, 'broker_mobile', e.target.value)} placeholder="Mobile for OTP" /></div>
                        <div className="form-field"><label>Registered Email</label>
                          <input value={broker.broker_email} onChange={e => setBroker(broker.broker_code, 'broker_email', e.target.value)} placeholder={isMobileLogin ? 'Email where broker OTP is sent' : 'Email for OTP'} /></div>
                      </div>
                    </div>
                    );
                  })}
                  {(() => {
                    const remaining = BROKERS.filter(b => !memberForm.brokers.find(x => x.broker_code === b));
                    if (!remaining.length) return null;
                    return (
                      <div className="add-account-row">
                        <select value={brokerToAdd} onChange={e => setBrokerToAdd(e.target.value)}>
                          <option value="">Select broker...</option>
                          {remaining.map(b => <option key={b} value={b}>{b}</option>)}
                        </select>
                        <button className="btn btn-ghost" onClick={() => addBroker(brokerToAdd)} disabled={!brokerToAdd}>Add</button>
                      </div>
                    );
                  })()}
                </div>

                <div className="modal-foot">
                  <button className="btn btn-ghost" onClick={() => setModal({ type: 'none' })}>Cancel</button>
                  <button className="btn" onClick={saveMember} disabled={saving || !memberForm.full_name.trim()}>
                    {saving ? 'Saving...' : 'Save Member'}
                  </button>
                </div>
              </>
            )}
        </ModalShell>
      )}

      {/* â"€â"€ Toasts â"€â"€ */}
      {toasts.map((t, i) => t.done ? (
        // End of a bulk refresh: "6 of 7 updated", then the run's own summary.
        <div key={t.id} role="status"
          className={`toast ${t.kind} fx-toast-done${t.done.tone === 'ok' ? '' : ` ${t.done.tone}`}`}
          style={{ bottom: 24 + i * 56 }}>
          <span className="fx-toast-done-icon" aria-hidden="true">
            {t.done.tone === 'ok' ? '✓' : t.done.tone === 'partial' ? '!' : '✕'}
          </span>
          <span className="fx-toast-done-count">{t.done.fetched} of {t.done.total}</span>
          <span className="fx-toast-done-text">updated</span>
          <span className="fx-toast-done-detail">{t.text}</span>
        </div>
      ) : (
        <div key={t.id} className={`toast ${t.kind}`} style={{ bottom: 24 + i * 56 }}>{t.text}</div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Appearance & sound, greeting, "What's new", speaker toggle, family colours.
// Components at module level that each read only the settings they show, so a
// volume drag or a typed name re-renders that piece, never the whole dashboard.
// All of these settings are per PC (localStorage, or main's ui-prefs.json for
// desktop alerts); none of them is vault data.
// ─────────────────────────────────────────────────────────────────────────────

/** How long the "<bank> needs you in the browser" toast stays up (other toasts: 4 s). */
const USER_TURN_TOAST_MS = 15_000;
/** Main action buttons that make a soft click when a sound pack is on. */
const CLICK_SOUND_SELECTOR = '.btn-bulk, .account-name-button, .btn-row, .btn-primary';
/** The greeting re-reads Market Watch this often (main caches the snapshot for 10 min). */
const GREETING_IPO_REFRESH_MS = 30 * 60_000;
/** The "What's new" card shows until this version is dismissed. */
const WHATS_NEW_VERSION = 'fun-ui-1';

const PACK_LABELS: Record<SoundPack, string> = { off: 'Off', minimal: 'Minimal', classic: 'Classic' };

/** Sidebar speaker: sound effects on (the last pack used) ↔ off. */
function SpeakerToggle() {
  const pack = useUiPref('soundPack');
  const lastPack = useUiPref('lastSoundPack');
  const on = pack !== 'off';
  const title = pack !== 'off'
    ? `Sounds: on (${PACK_LABELS[pack]}) — click to mute`
    : `Sounds: off — click to turn on (${PACK_LABELS[lastPack]})`;
  return (
    <button
      type="button"
      className="fx-speaker-toggle"
      aria-pressed={on}
      aria-label="Sound effects"
      title={title}
      onClick={() => {
        if (pack !== 'off') {
          setUiPrefs({ soundPack: 'off', lastSoundPack: pack });
        } else {
          setUiPrefs({ soundPack: lastPack });
          playSound('click');
        }
      }}
    >
      <span aria-hidden="true">{on ? '🔈' : '🔇'}</span>
    </button>
  );
}

/**
 * "Good morning, <name>" and today's mainboard IPO line from Market Watch,
 * which opens Market Watch when clicked. The line is hidden while the snapshot
 * cannot be read. Re-reads the snapshot every 30 minutes; the shared minute
 * tick rolls the day part and "today" over on their own.
 */
function Greeting({ onAddName, onOpenMarket }: { onAddName: () => void; onOpenMarket: () => void }) {
  const userName = useUiPref('userName');
  const nowMs = useMinuteTick();
  const [ipos, setIpos] = useState<IpoLike[] | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await window.api.market.getSnapshot(false) as { ok?: boolean; snapshot?: { ipos?: unknown; errors?: unknown } } | null;
        const snap = res?.ok ? res.snapshot : null;
        const usable = !!snap && Array.isArray(snap.ipos)
          && !snapshotMissesOpenIssues(Array.isArray(snap.errors) ? snap.errors : null);
        if (alive) setIpos(usable ? (snap!.ipos as IpoLike[]) : null);
      } catch {
        if (alive) setIpos(null);
      }
    };
    void load();
    const timer = setInterval(() => { void load(); }, GREETING_IPO_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const now = new Date(nowMs);
  const name = userName.replace(/\s+/g, ' ').trim();
  const line = ipos ? mainboardIpoLine(ipos, now) : null;
  return (
    <div className="fx-greeting">
      <span className="fx-greeting-hello">
        {greetingText(now)}{name && <>, <span className="fx-greeting-name">{name}</span></>}
      </span>
      {line && (
        <button
          type="button"
          className={cx('fx-greeting-ipos', line.open === 0 && 'is-quiet')}
          onClick={onOpenMarket}
          title="Open Market Watch"
        >
          <span className="fx-greeting-dot" aria-hidden="true" />
          {line.text}
          <span className="fx-sr-only"> — open Market Watch</span>
        </button>
      )}
      {!name && (
        <button type="button" className="fx-greeting-add" onClick={onAddName}>Add your name</button>
      )}
    </div>
  );
}

const WHATS_NEW_ITEMS: Array<{ icon: string; title: string; text: string }> = [
  { icon: '▲', title: 'Live numbers', text: 'balances count up and flash ▲ / ▼; a row shimmers while it fetches.' },
  { icon: '◔', title: 'Freshness rings & trends', text: 'each logo’s ring drains as its figure ages; 30-day lines under the totals.' },
  { icon: '✦', title: 'Celebrations', text: 'confetti when a bulk refresh finishes with nothing failed.' },
  { icon: '◐', title: 'Themes', text: 'Dark, AMOLED black or Ledger (light).' },
  { icon: '♪', title: 'Sounds & desktop alerts', text: 'a nudge when a bank window needs your OTP. Sounds stay off until you turn them on.' },
];

/** One-time "What's new" card at the top of All Members. Escape or ✕ dismisses it. */
function WhatsNewCard({ onChooseTheme }: { onChooseTheme: () => void }) {
  const seen = useUiPref('whatsNewSeen');
  const pack = useUiPref('soundPack');
  const cardRef = useRef<HTMLElement>(null);
  if (seen === WHATS_NEW_VERSION) return null;
  const dismiss = () => {
    // The focused button goes with the card: hand the focus to the page header
    // below it, so the next Tab carries on from here and not from the sidebar.
    const card = cardRef.current;
    const next = card?.contains(document.activeElement) ? card.nextElementSibling : null;
    if (next instanceof HTMLElement) next.focus({ preventScroll: true });
    setUiPrefs({ whatsNewSeen: WHATS_NEW_VERSION });
  };
  return (
    <section
      ref={cardRef}
      className="fx-whats-new"
      aria-labelledby="fx-whats-new-title"
      onKeyDown={e => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        dismiss();
      }}
    >
      <button type="button" className="fx-whats-new-close" aria-label="Dismiss what's new" title="Dismiss" onClick={dismiss}>✕</button>
      <h3 className="fx-whats-new-title" id="fx-whats-new-title">New: a livelier dashboard</h3>
      <p className="fx-whats-new-sub">Small touches that make the daily check quicker to read.</p>
      <ul className="fx-whats-new-list">
        {WHATS_NEW_ITEMS.map(item => (
          <li key={item.title} className="fx-whats-new-item">
            <span className="fx-whats-new-icon" aria-hidden="true">{item.icon}</span>
            <span><strong>{item.title}</strong> — {item.text}</span>
          </li>
        ))}
      </ul>
      <div className="fx-whats-new-actions">
        {/* aria-disabled rather than disabled once sounds are on, so keyboard
            focus stays on the button instead of dropping to the page. */}
        <button
          type="button"
          className="btn fx-btn-sm"
          aria-disabled={pack !== 'off' ? true : undefined}
          onClick={() => {
            if (getUiPrefs().soundPack !== 'off') return;
            setUiPrefs({ soundPack: 'minimal' });
            playSound('success-bank');
          }}
        >
          {pack === 'off' ? 'Turn sounds on' : 'Sounds on ✓'}
        </button>
        <button type="button" className="btn btn-ghost fx-btn-sm" onClick={onChooseTheme}>Choose a theme…</button>
        <button type="button" className="btn btn-ghost fx-btn-sm" onClick={dismiss}>Got it</button>
      </div>
    </section>
  );
}

/** A theme's own colours, for its thumbnail in the theme picker. */
interface ThemeSwatchColors {
  page: string; side: string; card: string; line: string;
  text: string; muted: string; accent: string; good: string; info: string;
}

/** Thumbnails use each theme's real values (styles.css / themes.css), not the current theme's. */
const THEME_CHOICES: Array<{ id: ThemeName; label: string; description: string; swatch: ThemeSwatchColors }> = [
  {
    id: 'dark', label: 'Dark', description: 'The original look.',
    swatch: { page: '#0a0c11', side: '#11151e', card: '#131721', line: '#3a4458', text: '#f2f5fb', muted: '#97a1b2', accent: '#d4a574', good: '#91d39a', info: '#8ec7e2' },
  },
  {
    id: 'amoled', label: 'AMOLED black', description: 'Pure black; easy on OLED screens at night.',
    swatch: { page: '#000000', side: '#030304', card: '#050506', line: '#2c3443', text: '#f2f5fb', muted: '#97a1b2', accent: '#d4a574', good: '#91d39a', info: '#8ec7e2' },
  },
  {
    id: 'ledger', label: 'Ledger (light)', description: 'Warm paper and ink, for daylight.',
    swatch: { page: '#f4efe4', side: '#f8f4ec', card: '#fbf8f1', line: '#d5c9b3', text: '#1d1a16', muted: '#6b604f', accent: '#845a26', good: '#2a6f45', info: '#2a6a89' },
  },
];

function ThemeSwatch({ c }: { c: ThemeSwatchColors }) {
  return (
    <span className="fx-theme-swatch" style={{ background: c.page, borderColor: c.line }} aria-hidden="true">
      <span className="fx-theme-swatch-side" style={{ background: c.side, borderColor: c.line }} />
      <span className="fx-theme-swatch-card" style={{ background: c.card, borderColor: c.line }}>
        <span className="fx-theme-swatch-bar" style={{ background: c.text }} />
        <span className="fx-theme-swatch-bar short" style={{ background: c.muted }} />
        <span className="fx-theme-swatch-chips">
          <span style={{ background: c.good }} />
          <span style={{ background: c.info }} />
          <span style={{ background: c.accent }} />
        </span>
      </span>
    </span>
  );
}

const SOUND_PACK_CHOICES: Array<{ id: SoundPack; title: string; desc: string }> = [
  { id: 'off', title: 'Off', desc: 'Only the short unlock chime, as before. The default.' },
  { id: 'minimal', title: 'Minimal', desc: 'Soft clicks and tones.' },
  { id: 'classic', title: 'Classic', desc: 'Richer tones, ka-ching when an IPO bid is filed.' },
];

/** Keys that move a range input: a volume preview plays when they are released. */
const VOLUME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

/** A labelled radio option card (motion, sound pack). */
function ChoiceOption({ name, checked, onSelect, title, desc }: {
  name: string; checked: boolean; onSelect: () => void; title: string; desc: string;
}) {
  const descId = useId();
  return (
    <label className={cx('fx-choice', checked && 'is-selected')}>
      <input type="radio" name={name} checked={checked} onChange={onSelect} aria-label={title} aria-describedby={descId} />
      <span className="fx-choice-text">
        <span className="fx-choice-title">{title}</span>
        <span className="fx-choice-desc" id={descId}>{desc}</span>
      </span>
    </label>
  );
}

/** A checkbox with a title and a one-line explanation under it. */
function ToggleOption({ checked, disabled, onChange, title, desc }: {
  checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; title: string; desc: string;
}) {
  const descId = useId();
  return (
    <label className="fx-toggle">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={e => onChange(e.target.checked)}
        aria-label={title}
        aria-describedby={descId}
      />
      <span className="fx-toggle-text">
        <span className="fx-toggle-title">{title}</span>
        <span className="fx-toggle-desc" id={descId}>{desc}</span>
      </span>
    </label>
  );
}

type DesktopAlertsState =
  | { status: 'loading' }
  | { status: 'ready'; on: boolean; saving: boolean; error: string | null }
  | { status: 'failed'; error: string };

/**
 * The "Appearance & sound" dialog body (head, body, foot inside the shared
 * .modal). Every change applies at once; Done just closes it.
 */
function AppearanceSettings({ focus, onClose }: { focus: AppearanceFocus; onClose: () => void }) {
  const [prefs, setPrefs] = useUiPrefs();
  const reducedNow = useReducedMotion();
  const [alerts, setAlerts] = useState<DesktopAlertsState>({ status: 'loading' });

  // Desktop alerts live in main (they fire while this window is in the background).
  useEffect(() => {
    let alive = true;
    window.api.uiPrefs.get()
      .then(p => { if (alive) setAlerts({ status: 'ready', on: p?.desktopAlerts !== false, saving: false, error: null }); })
      .catch(() => { if (alive) setAlerts({ status: 'failed', error: 'Could not read this setting. Close this dialog and open it again to retry.' }); });
    return () => { alive = false; };
  }, []);

  async function changeDesktopAlerts(on: boolean) {
    if (alerts.status !== 'ready' || alerts.saving) return;
    setAlerts(a => (a.status === 'ready' ? { ...a, on, saving: true, error: null } : a));
    try {
      const saved = await window.api.uiPrefs.set({ desktopAlerts: on });
      setAlerts({ status: 'ready', on: saved?.desktopAlerts !== false, saving: false, error: null });
    } catch {
      setAlerts({ status: 'ready', on: !on, saving: false, error: 'Could not save this setting. Try again.' });
    }
  }

  const chooseTheme = (theme: ThemeName) => {
    applyTheme(theme, { animate: true });
    setPrefs({ theme });
  };
  const choosePack = (pack: SoundPack) => {
    setPrefs({ soundPack: pack });
    if (pack !== 'off') playSound('success-bank', { force: true, pack });
  };
  const soundsOff = prefs.soundPack === 'off';
  const volumePct = Math.round(prefs.volume * 100);
  const previewVolume = () => {
    const pack = getUiPrefs().soundPack;
    if (pack !== 'off') playSound('success-bank', { force: true, pack });
  };

  return (
    <>
      <div className="modal-head">Appearance &amp; sound</div>
      <div className="modal-body fx-settings">
        <div className="form-section" id="fx-set-theme">Theme</div>
        <div className="fx-theme-cards" role="radiogroup" aria-labelledby="fx-set-theme">
          {THEME_CHOICES.map(t => {
            const selected = prefs.theme === t.id;
            return (
              <label key={t.id} className={cx('fx-theme-card', selected && 'is-selected')}>
                <input
                  type="radio"
                  name="fx-theme"
                  value={t.id}
                  className="fx-sr-only"
                  checked={selected}
                  onChange={() => chooseTheme(t.id)}
                  autoFocus={focus === 'theme' && selected}
                  aria-label={t.label}
                  aria-describedby={`fx-theme-desc-${t.id}`}
                />
                <ThemeSwatch c={t.swatch} />
                <span className="fx-theme-card-name">
                  {t.label}
                  {selected && <span className="fx-theme-card-check" aria-hidden="true">✓</span>}
                </span>
                <span className="fx-theme-card-desc" id={`fx-theme-desc-${t.id}`}>{t.description}</span>
              </label>
            );
          })}
        </div>

        <div className="form-section" id="fx-set-motion">Motion</div>
        <div className="fx-choice-grid cols-2" role="radiogroup" aria-labelledby="fx-set-motion">
          <ChoiceOption
            name="fx-motion"
            checked={prefs.motion === 'auto'}
            onSelect={() => setPrefs({ motion: 'auto' })}
            title="Follow Windows"
            desc="Animations on, unless Windows “Animation effects” is turned off."
          />
          <ChoiceOption
            name="fx-motion"
            checked={prefs.motion === 'reduced'}
            onSelect={() => setPrefs({ motion: 'reduced' })}
            title="Reduced"
            desc="No rolling numbers, shimmer, confetti or fades."
          />
        </div>
        {prefs.motion === 'auto' && reducedNow && (
          <div className="fx-settings-note">Windows has animation effects turned off, so motion is reduced anyway.</div>
        )}

        <div className="form-section" id="fx-set-sound">Sounds</div>
        <div className="fx-choice-grid cols-3" role="radiogroup" aria-labelledby="fx-set-sound">
          {SOUND_PACK_CHOICES.map(c => (
            <ChoiceOption
              key={c.id}
              name="fx-sound-pack"
              checked={prefs.soundPack === c.id}
              onSelect={() => choosePack(c.id)}
              title={c.title}
              desc={c.desc}
            />
          ))}
        </div>
        <div className="fx-volume-row">
          <label htmlFor="fx-volume" className="fx-volume-label">Volume</label>
          <input
            id="fx-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={volumePct}
            aria-valuetext={`${volumePct}%`}
            onChange={e => setPrefs({ volume: Number(e.target.value) / 100 })}
            onPointerUp={previewVolume}
            onKeyUp={e => { if (VOLUME_KEYS.has(e.key)) previewVolume(); }}
          />
          <output htmlFor="fx-volume" className="fx-volume-value">{volumePct}%</output>
        </div>
        {volumePct === 0 && (
          <div className="fx-settings-note">Volume is at 0%: everything stays silent, the unlock chime and the spoken summary too.</div>
        )}
        <div className="fx-sound-tests" role="group" aria-label="Try each sound">
          {SOUND_NAMES.map(name => (
            <button
              key={name}
              type="button"
              className="btn btn-ghost fx-btn-sm"
              disabled={soundsOff}
              onClick={() => playSound(name, { force: true, pack: prefs.soundPack })}
            >
              <span aria-hidden="true">▶</span> {SOUND_LABELS[name]}
            </button>
          ))}
        </div>
        {soundsOff && (
          <div className="fx-settings-note">Sounds are off. Pick Minimal or Classic to try them.</div>
        )}
        <div className="fx-toggle-row">
          <ToggleOption
            checked={prefs.speakSummary}
            onChange={on => setPrefs({ speakSummary: on })}
            title="Speak bulk-refresh results"
            desc="Says “6 of 7 updated” aloud when a bulk refresh finishes. Works with sounds off too."
          />
          <button
            type="button"
            className="btn btn-ghost fx-btn-sm"
            aria-label="Test the spoken summary"
            onClick={() => speak('6 of 7 updated', { force: true })}
          >
            <span aria-hidden="true">▶</span> Test
          </button>
        </div>

        <div className="form-section" id="fx-set-alerts">Alerts</div>
        <div className="fx-toggle-row">
          {/* Not disabled while saving: that would drop keyboard focus. A click
              during the (brief) save is ignored instead. */}
          <ToggleOption
            checked={alerts.status === 'ready' ? alerts.on : false}
            disabled={alerts.status !== 'ready'}
            onChange={on => { void changeDesktopAlerts(on); }}
            title="Desktop alert and taskbar flash when a bank needs you in the browser"
            desc="For an OTP, a CAPTCHA or a security step. The in-app message, and the chime when sounds are on, come either way."
          />
        </div>
        {alerts.status === 'loading' && <div className="fx-settings-note">Loading…</div>}
        {(alerts.status === 'failed' || (alerts.status === 'ready' && alerts.error)) && (
          <div className="fx-settings-note is-error" role="alert">{alerts.error}</div>
        )}

        <div className="form-section" id="fx-set-name">Your name</div>
        <div className="form-field">
          <label htmlFor="fx-user-name">Name</label>
          <input
            id="fx-user-name"
            type="text"
            maxLength={40}
            value={prefs.userName}
            onChange={e => setPrefs({ userName: e.target.value })}
            placeholder="Your first name"
            autoFocus={focus === 'name'}
            spellCheck={false}
            autoComplete="off"
          />
        </div>
        <div className="fx-settings-note">
          Shown as “Good morning, …” on All Members; leave it blank for no name. Everything here applies at once and stays on this PC.
        </div>
      </div>
      <div className="modal-foot">
        <button type="button" className="btn" onClick={onClose}>Done</button>
      </div>
    </>
  );
}

/** Palette names, in FAMILY_PALETTE's order (fx/familyColor.ts). */
const FAMILY_COLOR_NAMES = ['Rose', 'Orange', 'Gold', 'Olive', 'Green', 'Teal', 'Azure', 'Blue', 'Violet', 'Magenta'];

/** Edit Family → Colour: the ten palette colours plus "Default" (null). */
function FamilyColorPicker({ familyId, value, onChange }: {
  familyId: number;
  value: string | null;
  onChange: (color: string | null) => void;
}) {
  const colorName = (i: number) => FAMILY_COLOR_NAMES[i] ?? `Colour ${i + 1}`;
  const defaultIndex = familyPaletteIndex(familyId);
  const selected = value === null ? null : value.toLowerCase();
  return (
    <div className="fx-form-row">
      <div className="fx-form-label" id="fx-family-colour-label">Colour</div>
      <div className="fx-swatches" role="radiogroup" aria-labelledby="fx-family-colour-label">
        <label className={cx('fx-swatch fx-swatch-default', selected === null && 'is-selected')} title={`Default (${colorName(defaultIndex)})`}>
          <input
            type="radio"
            name="fx-family-colour"
            className="fx-sr-only"
            checked={selected === null}
            onChange={() => onChange(null)}
            aria-label={`Default colour (${colorName(defaultIndex)})`}
          />
          <span className="fx-swatch-dot" style={familyAccentStyle(FAMILY_PALETTE[defaultIndex])} aria-hidden="true" />
          <span className="fx-swatch-text" aria-hidden="true">Default</span>
        </label>
        {FAMILY_PALETTE.map((hex, i) => (
          <label key={hex} className={cx('fx-swatch', selected === hex && 'is-selected')} title={colorName(i)}>
            <input
              type="radio"
              name="fx-family-colour"
              className="fx-sr-only"
              checked={selected === hex}
              onChange={() => onChange(hex)}
              aria-label={colorName(i)}
            />
            <span className="fx-swatch-dot" style={familyAccentStyle(hex)} aria-hidden="true" />
          </label>
        ))}
      </div>
      <div className="fx-settings-note">
        On this family&apos;s card and page edge, its sidebar dot and its Holdings &amp; Funds row. Applied when you press Save; kept on this PC only.
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Member detail card — click any row to copy that value
// ─────────────────────────────────────────────────────────────────────────────

function MemberCardBody({ detail, onCopy }: { detail: any; onCopy: (label: string, value: string) => void }) {
  // Secrets (passwords / PINs / TOTP) are masked by default so they aren't
  // exposed to shoulder-surfers the moment the card opens. The user can reveal
  // them on demand with the toggle below; click-copy always copies the real
  // value regardless of reveal state.
  const [revealSecrets, setRevealSecrets] = useState(false);

  // A copyable cell — click anywhere on it copies the raw value
  const Cell = ({ label, value }: { label: string; value: string | null | undefined }) => {
    const v = value || '';
    return (
      <td
        className={`mc-cell${v ? '' : ' empty'}`}
        onClick={() => onCopy(label, v)}
        title={v ? `Click to copy ${label}` : `${label} is empty`}
      >
        {v ? maskSecret(label, v, revealSecrets) : '—'}
      </td>
    );
  };

  const banks = (detail.banks || []) as any[];
  const brokers = (detail.brokers || []) as any[];

  return (
    <div className="member-card">
      {/* Reveal toggle — masked by default; passwords/PINs/TOTP shown on demand. */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setRevealSecrets(r => !r)}
          title={revealSecrets ? 'Hide passwords, PINs and TOTP secrets' : 'Show passwords, PINs and TOTP secrets'}
          style={{ fontSize: 12, padding: '4px 10px' }}
        >
          {revealSecrets ? '🙈 Hide passwords' : '👁 Show passwords'}
        </button>
      </div>

      {/* ── Identity — two compact tables stacked, each auto-sized to content ── */}
      <div className="mc-section">Identity</div>
      <table className="mc-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>PAN</th>
            <th>Aadhaar</th>
            <th>DOB</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <Cell label="Full name" value={detail.full_name} />
            <Cell label="PAN" value={detail.pan} />
            <Cell label="Aadhaar" value={detail.aadhaar} />
            <Cell label="DOB" value={detail.dob} />
          </tr>
        </tbody>
      </table>
      <table className="mc-table">
        <thead>
          <tr>
            <th>Mobile</th>
            <th>Email</th>
            <th>Email Password</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <Cell label="Mobile" value={detail.mobile} />
            <Cell label="Email" value={detail.email} />
            <Cell label="Email password" value={detail.email_password} />
          </tr>
        </tbody>
      </table>

      {/* ── Banks table ── */}
      {banks.length > 0 && (
        <>
          <div className="mc-section">Banks</div>
          <table className="mc-table">
            <thead>
              <tr>
                <th>Bank</th>
                <th>User ID</th>
                <th>Password</th>
                <th>Customer ID</th>
                <th>Account No.</th>
                <th>IFSC</th>
              </tr>
            </thead>
            <tbody>
              {banks.map((b: any) => (
                <tr key={`bank-${b.bank_code}`}>
                  <td className="mc-code">{b.bank_code}</td>
                  <Cell label={`${b.bank_code} user id`} value={b.user_id} />
                  <Cell label={`${b.bank_code} password`} value={b.password} />
                  <Cell label={`${b.bank_code} customer id`} value={b.customer_id} />
                  <Cell label={`${b.bank_code} account no.`} value={b.account_number} />
                  <Cell label={`${b.bank_code} IFSC`} value={b.ifsc} />
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {/* ── Brokers table ── */}
      {brokers.length > 0 && (
        <>
          <div className="mc-section">Brokers</div>
          <table className="mc-table">
            <thead>
              <tr>
                <th>Broker</th>
                <th>User ID</th>
                <th>Password</th>
                <th>Client ID</th>
                <th>TOTP Secret</th>
                <th>Mobile</th>
                <th>Email</th>
              </tr>
            </thead>
            <tbody>
              {brokers.map((b: any) => (
                <tr key={`broker-${b.broker_code}`}>
                  <td className="mc-code">{b.broker_code}</td>
                  <Cell label={`${b.broker_code} user id`} value={b.user_id} />
                  <Cell label={`${b.broker_code} password`} value={b.password} />
                  <Cell label={`${b.broker_code} client id`} value={b.client_id} />
                  <Cell label={`${b.broker_code} TOTP secret`} value={b.totp_secret} />
                  <Cell label={`${b.broker_code} mobile`} value={b.broker_mobile} />
                  <Cell label={`${b.broker_code} email`} value={b.broker_email} />
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

function maskSecret(label: string, value: string, reveal = false): string {
  // Display passwords/PINs/TOTP secrets as bullets in the card unless the user
  // has toggled reveal on. The click-copy still copies the real value to the
  // clipboard either way.
  const isSecret = /password|pin|secret|totp/i.test(label);
  if (!isSecret || reveal) return value;
  return '•'.repeat(Math.min(value.length, 12));
}

// ─────────────────────────────────────────────────────────────────────────────
// Spreadsheet view — flat table of all members across all families
// Rows = members. Columns = identity + each bank/broker code with balances.
// ─────────────────────────────────────────────────────────────────────────────

interface SpreadsheetRow {
  memberId: number;
  memberName: string;
  familyName: string;
  mobile: string;
  email: string;
  banks: Record<string, { balance: string | null; parts: BalanceParts; hasAccount: boolean }>;
  brokers: Record<string, { balance: string | null; portfolio: number | null; hasAccount: boolean }>;
  totalSavings: number;
  totalDeposit: number;
}

// ── Zerodha TOTP ─────────────────────────────────────────────────────────────

interface ZerodhaMember {
  brokerAccountId: number;
  memberId: number;
  memberName: string;
}

function ZerodhaTotpPage() {
  const [members, setMembers] = useState<ZerodhaMember[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [otp, setOtp] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    window.api.totp.listZerodhaMembers().then((list: ZerodhaMember[]) => {
      setMembers(list);
      if (list.length === 1) setSelectedId(list[0].brokerAccountId);
    });
    return () => { if (refreshTimerRef.current) clearInterval(refreshTimerRef.current); };
  }, []);

  useEffect(() => {
    if (selectedId == null) return;
    void fetchTotp(selectedId);
    if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
    refreshTimerRef.current = setInterval(() => {
      const nowSec = Math.floor(Date.now() / 1000);
      const remaining = 30 - (nowSec % 30);
      setSecondsLeft(remaining);
      if (remaining === 30) void fetchTotp(selectedId);
    }, 1000);
    return () => { if (refreshTimerRef.current) clearInterval(refreshTimerRef.current); };
  }, [selectedId]);

  async function fetchTotp(brokerAccountId: number) {
    setLoading(true);
    try {
      const res = await window.api.totp.generate(brokerAccountId) as any;
      if (res?.ok) {
        setOtp(res.otp);
        setSecondsLeft(res.secondsRemaining);
      } else {
        setOtp(null);
      }
    } catch {
      // e.g. a malformed TOTP secret, or the vault auto-locked
      setOtp(null);
    } finally {
      setLoading(false);
    }
  }

  function copyOtp() {
    if (!otp) return;
    const snapshot = otp;
    navigator.clipboard.writeText(snapshot);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    // Clear the OTP from the clipboard after 45s (compare-and-clear so we don't
    // wipe anything copied afterwards). The TOTP itself rotates every 30s, but
    // this keeps it from lingering in clipboard history.
    window.setTimeout(async () => {
      try {
        const current = await navigator.clipboard.readText();
        if (current === snapshot) await navigator.clipboard.writeText('');
      } catch { /* leave it */ }
    }, 45_000);
  }

  const progressPct = (secondsLeft / 30) * 100;
  const progressColor = secondsLeft <= 5 ? 'var(--signal-danger)' : secondsLeft <= 10 ? 'var(--signal-warn)' : 'var(--signal-ok)';

  return (
    <div style={{ padding: '24px 28px', maxWidth: 480 }}>
      <h2 style={{ margin: '0 0 20px', fontSize: 18, fontWeight: 600 }}>Zerodha TOTP</h2>

      <div style={{ marginBottom: 20 }}>
        <label style={{ fontSize: 12, color: 'var(--text-muted, #888)', display: 'block', marginBottom: 6 }}>Select Member</label>
        {members.length === 0 ? (
          <div style={{ color: 'var(--text-muted, #888)', fontSize: 13 }}>
            No Zerodha accounts with TOTP secret found. Add the TOTP secret in the member's broker account.
          </div>
        ) : (
          <select
            className="form-input"
            value={selectedId ?? ''}
            onChange={e => setSelectedId(e.target.value ? Number(e.target.value) : null)}
            style={{ width: '100%' }}
          >
            <option value="">— choose a member —</option>
            {members.map(m => (
              <option key={m.brokerAccountId} value={m.brokerAccountId}>{m.memberName}</option>
            ))}
          </select>
        )}
      </div>

      {selectedId != null && (
        <div style={{ background: 'var(--surface-2, #23272e)', border: '1px solid var(--border, #333)', borderRadius: 12, padding: '24px 28px', textAlign: 'center' }}>
          {loading ? (
            <div style={{ color: 'var(--text-muted, #888)', fontSize: 14 }}>Generating…</div>
          ) : otp ? (
            <>
              <div
                onClick={copyOtp}
                title="Click to copy"
                style={{ fontSize: 44, fontWeight: 700, fontFamily: 'monospace', letterSpacing: 10, cursor: 'pointer', userSelect: 'none', color: progressColor }}
              >
                {otp}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted, #888)', marginTop: 6 }}>
                {copied ? '✓ Copied!' : 'Click code to copy'}
              </div>
              <div style={{ marginTop: 16 }}>
                <div style={{ height: 6, borderRadius: 3, background: 'var(--border, #333)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${progressPct}%`, background: progressColor, transition: 'width 1s linear, background 0.3s' }} />
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted, #888)', marginTop: 6 }}>
                  Expires in {secondsLeft}s
                </div>
              </div>
            </>
          ) : (
            <div style={{ color: 'var(--signal-danger)', fontSize: 13 }}>Failed to generate TOTP. Check that the TOTP secret is set correctly.</div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Recharge Tracker ─────────────────────────────────────────────────────────

interface RechargeEntry {
  id: number;
  name: string;
  mobile_number: string;
  mobile_model: string | null;
  recharge_date: string | null;
  validity_days: number | null;
  display_order: number;
  notes: string | null;
}

interface RechargeForm {
  name: string;
  mobile_number: string;
  mobile_model: string;
  recharge_date: string;
  validity_days: string;
  notes: string;
}

function formatDuration(absDays: number): string {
  if (absDays < 30) return `${absDays}d`;
  const months = Math.floor(absDays / 30);
  const days = absDays % 30;
  return days > 0 ? `${months}m ${days}d` : `${months}m`;
}

function computeRechargeStatus(recharge_date: string | null, validity_days: number | null): {
  expiryDate: string | null;
  daysLeft: number | null;
  status: 'expired' | 'expiring-soon' | 'active' | 'unknown';
  label: string;
} {
  if (!recharge_date || validity_days == null) {
    return { expiryDate: null, daysLeft: null, status: 'unknown', label: 'Unknown' };
  }
  const recharge = new Date(recharge_date);
  const expiry = new Date(recharge);
  expiry.setDate(expiry.getDate() + validity_days);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  expiry.setHours(0, 0, 0, 0);
  const diffMs = expiry.getTime() - today.getTime();
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const expiryDate = expiry.toISOString().slice(0, 10);
  if (daysLeft < 0) {
    return { expiryDate, daysLeft, status: 'expired', label: `Expired ${formatDuration(Math.abs(daysLeft))} ago` };
  }
  if (daysLeft <= 7) {
    return { expiryDate, daysLeft, status: 'expiring-soon', label: `Expires in ${formatDuration(daysLeft)}` };
  }
  return { expiryDate, daysLeft, status: 'active', label: `${formatDuration(daysLeft)} left` };
}

function emptyRechargeForm(): RechargeForm {
  return { name: '', mobile_number: '', mobile_model: '', recharge_date: '', validity_days: '', notes: '' };
}

function RechargeTrackerPage() {
  const [entries, setEntries] = useState<RechargeEntry[]>([]);
  const [form, setForm] = useState<RechargeForm>(emptyRechargeForm());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const dragId = useRef<number | null>(null);

  async function load() {
    const rows = await window.api.recharge.list() as RechargeEntry[];
    setEntries(rows);
  }

  function onDragStart(e: React.DragEvent, id: number) {
    dragId.current = id;
    e.dataTransfer.effectAllowed = 'move';
  }
  function onDragOver(e: React.DragEvent) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
  async function onDrop(e: React.DragEvent, targetId: number) {
    e.preventDefault();
    const srcId = dragId.current;
    if (srcId == null || srcId === targetId) return;
    const reordered = [...entries];
    const srcIdx = reordered.findIndex(r => r.id === srcId);
    const tgtIdx = reordered.findIndex(r => r.id === targetId);
    const [moved] = reordered.splice(srcIdx, 1);
    reordered.splice(tgtIdx, 0, moved);
    setEntries(reordered);
    await window.api.recharge.reorder(reordered.map(r => r.id));
    dragId.current = null;
  }

  useEffect(() => { void load(); }, []);

  function openAdd() {
    setEditingId(null);
    setForm(emptyRechargeForm());
    setShowForm(true);
  }

  function openEdit(e: RechargeEntry) {
    setEditingId(e.id);
    setForm({
      name: e.name,
      mobile_number: e.mobile_number,
      mobile_model: e.mobile_model || '',
      recharge_date: e.recharge_date || '',
      validity_days: e.validity_days != null ? String(e.validity_days) : '',
      notes: e.notes || '',
    });
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyRechargeForm());
  }

  async function saveForm() {
    if (!form.name.trim() || !form.mobile_number.trim()) return;
    setSaving(true);
    const payload = {
      name: form.name.trim(),
      mobile_number: form.mobile_number.trim(),
      mobile_model: form.mobile_model.trim() || undefined,
      recharge_date: form.recharge_date || undefined,
      validity_days: form.validity_days !== '' ? parseInt(form.validity_days, 10) : undefined,
      notes: form.notes || undefined,
    };
    try {
      if (editingId != null) {
        await window.api.recharge.update({ id: editingId, ...payload });
      } else {
        await window.api.recharge.create(payload);
      }
      cancelForm();
      await load();
    } catch (e: any) {
      alert(`Could not save: ${e?.message || e}`);
    } finally {
      setSaving(false);
    }
  }

  async function deleteEntry(id: number) {
    if (!confirm('Delete this entry?')) return;
    try {
      await window.api.recharge.delete(id);
      await load();
    } catch (e: any) {
      alert(`Could not delete: ${e?.message || e}`);
    }
  }

  return (
    <div style={{ padding: '24px 28px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>SIM Recharge Tracker</h2>
        <button className="btn btn-primary" onClick={openAdd}>+ Add Number</button>
      </div>

      {showForm && (
        <div style={{ background: 'var(--surface-2, #23272e)', border: '1px solid var(--border, #333)', borderRadius: 8, padding: '16px 20px', marginBottom: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 16px' }}>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted, #888)', display: 'block', marginBottom: 4 }}>Name / Label *</label>
              <input
                className="form-input"
                placeholder="e.g. Madan Gopal"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted, #888)', display: 'block', marginBottom: 4 }}>Mobile Number *</label>
              <input
                className="form-input"
                placeholder="e.g. 9876543210"
                value={form.mobile_number}
                onChange={e => setForm(f => ({ ...f, mobile_number: e.target.value }))}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted, #888)', display: 'block', marginBottom: 4 }}>Mobile Model</label>
              <input
                className="form-input"
                placeholder="e.g. Samsung Galaxy A54"
                value={form.mobile_model}
                onChange={e => setForm(f => ({ ...f, mobile_model: e.target.value }))}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted, #888)', display: 'block', marginBottom: 4 }}>Date of Recharge</label>
              <input
                className="form-input"
                type="date"
                value={form.recharge_date}
                onChange={e => setForm(f => ({ ...f, recharge_date: e.target.value }))}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted, #888)', display: 'block', marginBottom: 4 }}>Validity (days)</label>
              <input
                className="form-input"
                type="number"
                min={1}
                placeholder="e.g. 84"
                value={form.validity_days}
                onChange={e => setForm(f => ({ ...f, validity_days: e.target.value }))}
              />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ fontSize: 12, color: 'var(--text-muted, #888)', display: 'block', marginBottom: 4 }}>Notes (optional)</label>
              <input
                className="form-input"
                placeholder="e.g. Jio 84-day plan"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button className="btn btn-primary" onClick={saveForm} disabled={saving || !form.name.trim() || !form.mobile_number.trim()}>
              {saving ? 'Saving…' : editingId != null ? 'Update' : 'Add'}
            </button>
            <button className="btn btn-ghost" onClick={cancelForm}>Cancel</button>
          </div>
        </div>
      )}

      {entries.length === 0 && !showForm ? (
        <div style={{ textAlign: 'center', color: 'var(--text-muted, #888)', marginTop: 60, fontSize: 14 }}>
          No numbers added yet. Click <strong>+ Add Number</strong> to get started.
        </div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border, #333)', textAlign: 'left' }}>
              <th style={{ padding: '8px 10px', width: 24 }}></th>
              <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--text-muted, #888)' }}>Name</th>
              <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--text-muted, #888)' }}>Mobile Number</th>
              <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--text-muted, #888)' }}>Model</th>
              <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--text-muted, #888)' }}>Recharge Date</th>
              <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--text-muted, #888)' }}>Validity</th>
              <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--text-muted, #888)' }}>Expiry Date</th>
              <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--text-muted, #888)' }}>Status</th>
              <th style={{ padding: '8px 10px', fontWeight: 600, color: 'var(--text-muted, #888)' }}></th>
            </tr>
          </thead>
          <tbody>
            {entries.map(e => {
              const { expiryDate, status, label } = computeRechargeStatus(e.recharge_date, e.validity_days);
              const statusColor = status === 'expired' ? 'var(--signal-danger)'
                : status === 'expiring-soon' ? 'var(--signal-warn)'
                : status === 'active' ? 'var(--signal-ok)'
                : 'var(--text-muted, #888)';
              return (
                <tr
                  key={e.id}
                  draggable
                  onDragStart={ev => onDragStart(ev, e.id)}
                  onDragOver={onDragOver}
                  onDrop={ev => onDrop(ev, e.id)}
                  style={{ borderBottom: '1px solid var(--border, #333)', cursor: 'grab' }}
                >
                  <td style={{ padding: '9px 6px', color: 'var(--text-muted, #888)', userSelect: 'none' }}>::</td>
                  <td style={{ padding: '9px 10px', fontWeight: 500 }}>{e.name}</td>
                  <td style={{ padding: '9px 10px', fontFamily: 'monospace' }}>{e.mobile_number}</td>
                  <td style={{ padding: '9px 10px' }}>{e.mobile_model || '—'}</td>
                  <td style={{ padding: '9px 10px' }}>{e.recharge_date || '—'}</td>
                  <td style={{ padding: '9px 10px' }}>{e.validity_days != null ? `${e.validity_days}d` : '—'}</td>
                  <td style={{ padding: '9px 10px' }}>{expiryDate || '—'}</td>
                  <td style={{ padding: '9px 10px' }}>
                    <span style={{ color: statusColor, fontWeight: 500 }}>{label}</span>
                  </td>
                  <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>
                    <button className="btn-icon" style={{ marginRight: 6 }} onClick={() => openEdit(e)}>Edit</button>
                    <button className="btn-icon btn-icon-danger" title="Delete" onClick={() => deleteEntry(e.id)}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

/**
 * Holdings & Funds: equity holdings (latest portfolio value) and free broker
 * funds, per member and per family, with tick boxes to choose what goes into
 * the grand total. Choices are remembered on this PC (localStorage).
 */
const HF_STORE_KEY = 'ipo.holdingsFunds.excluded.v1';

function HoldingsFundsView({ families, members }: { families: Family[]; members: Record<number, Member[]> }) {
  const accentOf = useFamilyAccents();
  const [excludedFamilies, setExcludedFamilies] = useState<Set<number>>(() => new Set());
  const [excludedMembers, setExcludedMembers] = useState<Set<number>>(() => new Set());
  const [openFamilies, setOpenFamilies] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HF_STORE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        setExcludedFamilies(new Set(saved.families || []));
        setExcludedMembers(new Set(saved.members || []));
      }
    } catch { /* storage unavailable — start with everything ticked */ }
  }, []);

  function persist(fam: Set<number>, mem: Set<number>) {
    try {
      localStorage.setItem(HF_STORE_KEY, JSON.stringify({ families: [...fam], members: [...mem] }));
    } catch { /* ignore */ }
  }
  function toggleFamily(id: number) {
    const next = new Set(excludedFamilies);
    if (next.has(id)) next.delete(id); else next.add(id);
    setExcludedFamilies(next); persist(next, excludedMembers);
  }
  function toggleMember(id: number) {
    const next = new Set(excludedMembers);
    if (next.has(id)) next.delete(id); else next.add(id);
    setExcludedMembers(next); persist(excludedFamilies, next);
  }
  function setAll(include: boolean) {
    const fam = include ? new Set<number>() : new Set(families.map(f => f.id));
    const mem = new Set<number>();
    setExcludedFamilies(fam); setExcludedMembers(mem); persist(fam, mem);
  }
  function toggleOpen(id: number) {
    setOpenFamilies(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  const rows = families.map(f => {
    const list = members[f.id] || [];
    // Bank side per member: savings + FD − loan/overdraft outstanding (Kotak).
    const memberRows = list.map(m => {
      const bp = computeFamilyParts([m]);
      return { member: m, money: computeMemberBrokerMoney(m), bank: bp.savings + bp.deposit - bp.outstanding };
    }).filter(r => r.money.byBroker.length > 0 || r.member.banks.some(b => b.has_password));
    const familyIncluded = !excludedFamilies.has(f.id);
    const included = memberRows.filter(r => familyIncluded && !excludedMembers.has(r.member.id));
    const sum = (rs: typeof memberRows) => rs.reduce(
      (a, r) => ({ funds: a.funds + r.money.funds, holdings: a.holdings + r.money.holdings, bank: a.bank + r.bank }),
      { funds: 0, holdings: 0, bank: 0 });
    return { family: f, memberRows, familyIncluded, all: sum(memberRows), selected: sum(included), includedCount: included.length };
  });
  const grand = rows.reduce((a, r) => ({
    funds: a.funds + r.selected.funds, holdings: a.holdings + r.selected.holdings,
    bank: a.bank + r.selected.bank, members: a.members + r.includedCount,
  }), { funds: 0, holdings: 0, bank: 0, members: 0 });
  const loading = families.some(f => !members[f.id]);

  const money = (v: number | null | undefined) => (v === null || v === undefined ? '—' : formatTableAmount(v));
  const tile = (label: string, value: number, accent?: string) => (
    <div style={{ background: 'var(--bg-1)', border: '1px solid var(--line)', borderRadius: 8, padding: '14px 16px', minWidth: 180 }}>
      <div style={{ fontSize: 11, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 600, marginTop: 4, fontFamily: 'var(--mono)', color: accent || 'var(--text-0)' }}>{formatTableAmount(value)}</div>
    </div>
  );

  return (
    <div style={{ padding: '24px 28px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Holdings &amp; Funds</h2>
          <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 4 }}>
            Ticked families and members make up the total · {grand.members} member{grand.members === 1 ? '' : 's'} included
            {loading ? ' · loading…' : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-row" onClick={() => setAll(true)}>Tick all</button>
          <button className="btn-row" onClick={() => setAll(false)}>Untick all</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
        {tile('Equity holdings', grand.holdings)}
        {tile('Broker funds', grand.funds)}
        {tile('Holdings + funds', grand.holdings + grand.funds)}
        {tile('Net worth', grand.bank + grand.holdings + grand.funds, 'var(--accent)')}
      </div>

      <div style={{ background: 'var(--bg-1)', border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden' }}>
        <table className="hf-table">
          <thead>
            <tr><th style={{ width: 36 }} /><th>Family / member</th><th>Brokers</th><th className="num">Holdings</th><th className="num">Broker funds</th><th className="num" title="Savings + FD − loan outstanding">Bank (net)</th><th className="num">Net worth</th></tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const open = openFamilies.has(r.family.id);
              return (
                <Fragment key={r.family.id}>
                  <tr className={`hf-family fx-family-edge${r.familyIncluded ? '' : ' hf-excluded'}`} style={familyAccentStyle(accentOf(r.family.id))}>
                    <td><input type="checkbox" checked={r.familyIncluded} onChange={() => toggleFamily(r.family.id)} title="Include this family in the total" /></td>
                    <td>
                      <button className="hf-expand" onClick={() => toggleOpen(r.family.id)}>{open ? '▾' : '▸'}</button>
                      <span className="fx-family-dot" aria-hidden="true" />
                      <b>{r.family.family_name}</b>
                      <span className="hf-sub"> · {r.memberRows.length} member{r.memberRows.length === 1 ? '' : 's'}</span>
                    </td>
                    <td className="hf-sub">{r.includedCount < r.memberRows.length && r.familyIncluded ? `${r.includedCount} of ${r.memberRows.length} ticked` : ''}</td>
                    {(() => {
                      const v = r.familyIncluded ? r.selected : r.all;
                      return (
                        <>
                          <td className="num">{money(v.holdings)}</td>
                          <td className="num">{money(v.funds)}</td>
                          <td className="num">{money(v.bank)}</td>
                          <td className="num"><b>{money(v.bank + v.holdings + v.funds)}</b></td>
                        </>
                      );
                    })()}
                  </tr>
                  {open && r.memberRows.map(({ member, money: mm, bank }) => {
                    const memberIncluded = r.familyIncluded && !excludedMembers.has(member.id);
                    return (
                      <tr key={member.id} className={`hf-member${memberIncluded ? '' : ' hf-excluded'}`}>
                        <td><input type="checkbox" disabled={!r.familyIncluded} checked={memberIncluded} onChange={() => toggleMember(member.id)} title="Include this member in the total" /></td>
                        <td style={{ paddingLeft: 34 }}>{member.full_name}</td>
                        <td className="hf-sub">
                          {mm.byBroker.map(b => `${b.code}: ${b.holdings !== null ? formatTableAmount(b.holdings) : '—'} / ${b.funds !== null ? formatTableAmount(b.funds) : '—'}`).join(' · ')}
                        </td>
                        <td className="num">{money(mm.holdings)}</td>
                        <td className="num">{money(mm.funds)}</td>
                        <td className="num">{money(bank)}</td>
                        <td className="num">{money(bank + mm.holdings + mm.funds)}</td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={7} className="hf-sub" style={{ padding: 16 }}>No families yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="hf-sub" style={{ marginTop: 8 }}>
        Holdings = latest portfolio value (downloaded report or last balance fetch, whichever is newer). Broker funds = the
        Funds figure from the last balance fetch. Bank (net) = savings + FD − loan/overdraft outstanding (Kotak's available
        limit is not counted). Net worth = bank (net) + holdings + broker funds. Per broker: holdings / funds. Refresh on the
        main dashboard to update.
      </div>
    </div>
  );
}

function SpreadsheetView({
  families,
  members,
  onMemberClick,
}: {
  families: Family[];
  members: Record<number, Member[]>;
  onMemberClick: (memberId: number, memberName: string) => void;
}) {
  const [filter, setFilter] = useState('');
  const [familyFilter, setFamilyFilter] = useState<'all' | number>('all');
  const [sortBy, setSortBy] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'family', dir: 'asc' });

  // Determine column set — only banks/brokers that exist somewhere
  const allBankCodes = useMemo(() => {
    const codes = new Set<string>();
    for (const fam of families) {
      for (const m of members[fam.id] || []) {
        for (const b of m.banks) if (b.has_password) codes.add(b.bank_code);
      }
    }
    return BANKS.filter(code => codes.has(code));
  }, [families, members]);

  const allBrokerCodes = useMemo(() => {
    const codes = new Set<string>();
    for (const fam of families) {
      for (const m of members[fam.id] || []) {
        for (const b of m.brokers) if (b.has_password) codes.add(b.broker_code);
      }
    }
    return BROKERS.filter(code => codes.has(code));
  }, [families, members]);

  const rows: SpreadsheetRow[] = useMemo(() => {
    const out: SpreadsheetRow[] = [];
    for (const fam of families) {
      if (familyFilter !== 'all' && familyFilter !== fam.id) continue;
      for (const m of members[fam.id] || []) {
        const banks: SpreadsheetRow['banks'] = {};
        for (const code of allBankCodes) {
          const acc = m.banks.find(b => b.bank_code === code && b.has_password);
          banks[code] = {
            hasAccount: !!acc,
            balance: acc?.balance || null,
            parts: parseBalanceParts(acc?.balance || '', code),
          };
        }
        const brokers: SpreadsheetRow['brokers'] = {};
        for (const code of allBrokerCodes) {
          const acc = m.brokers.find(b => b.broker_code === code && b.has_password);
          const bp = parseBrokerBalance(acc?.balance || '');
          brokers[code] = {
            hasAccount: !!acc,
            balance: acc?.balance || null,
            portfolio: latestBrokerPortfolio(bp.portfolio, acc?.balance_fetched_at, acc?.portfolio_value, acc?.portfolio_fetched_at).value,
          };
        }
        const totalSavings = Object.values(banks).reduce((acc, b) => acc + b.parts.savings, 0);
        const totalDeposit = Object.values(banks).reduce((acc, b) => acc + b.parts.deposit, 0);
        out.push({
          memberId: m.id,
          memberName: m.full_name,
          familyName: fam.family_name,
          mobile: m.mobile || '',
          email: m.email || '',
          banks, brokers, totalSavings, totalDeposit,
        });
      }
    }

    // Filter
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? out.filter(r => r.memberName.toLowerCase().includes(q)
          || r.familyName.toLowerCase().includes(q)
          || r.mobile.includes(q)
          || r.email.toLowerCase().includes(q))
      : out;

    // Sort
    const dir = sortBy.dir === 'asc' ? 1 : -1;
    const sorted = [...filtered].sort((a, b) => {
      if (sortBy.key === 'family') return dir * a.familyName.localeCompare(b.familyName);
      if (sortBy.key === 'name')   return dir * a.memberName.localeCompare(b.memberName);
      if (sortBy.key === 'mobile') return dir * a.mobile.localeCompare(b.mobile);
      if (sortBy.key === 'savings') return dir * (a.totalSavings - b.totalSavings);
      if (sortBy.key === 'deposit') return dir * (a.totalDeposit - b.totalDeposit);
      if (sortBy.key === 'total')   return dir * ((a.totalSavings + a.totalDeposit) - (b.totalSavings + b.totalDeposit));
      // Per-bank/broker column
      if (sortBy.key.startsWith('bank:')) {
        const c = sortBy.key.slice(5);
        return dir * ((a.banks[c]?.parts.savings || 0) - (b.banks[c]?.parts.savings || 0));
      }
      if (sortBy.key.startsWith('broker:')) {
        const c = sortBy.key.slice(7);
        return dir * ((a.brokers[c]?.portfolio || 0) - (b.brokers[c]?.portfolio || 0));
      }
      return 0;
    });
    return sorted;
  }, [families, members, allBankCodes, allBrokerCodes, filter, familyFilter, sortBy]);

  function toggleSort(key: string) {
    setSortBy(prev => prev.key === key
      ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: 'asc' });
  }

  const sortIndicator = (key: string) => sortBy.key === key ? (sortBy.dir === 'asc' ? ' ▲' : ' ▼') : '';

  const grandSavings = rows.reduce((s, r) => s + r.totalSavings, 0);
  const grandDeposit = rows.reduce((s, r) => s + r.totalDeposit, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="page-title">All Balances</div>
          <div className="page-meta" style={{ marginTop: 4 }}>
            {rows.length} {rows.length === 1 ? 'member' : 'members'} · ₹{formatTableAmount(grandSavings)} savings · ₹{formatTableAmount(grandDeposit)} FD
          </div>
        </div>
        <div className="page-head-actions" style={{ gap: 8 }}>
          <input
            placeholder="Search name, family, mobile, email..."
            value={filter}
            onChange={e => setFilter(e.target.value)}
            style={{ width: 280, padding: '6px 10px', background: 'var(--bg-1)', border: '1px solid var(--line)', borderRadius: 4, color: 'var(--text-0)', fontSize: 13 }}
          />
          <select value={familyFilter} onChange={e => setFamilyFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
            <option value="all">All families</option>
            {families.map(f => <option key={f.id} value={f.id}>{f.family_name}</option>)}
          </select>
        </div>
      </div>

      <div className="spreadsheet-wrap">
        <table className="spreadsheet">
          <thead>
            <tr>
              <th onClick={() => toggleSort('family')}>Family{sortIndicator('family')}</th>
              <th onClick={() => toggleSort('name')}>Member{sortIndicator('name')}</th>
              <th onClick={() => toggleSort('mobile')}>Mobile{sortIndicator('mobile')}</th>
              {allBankCodes.map(code => (
                <th key={`b-${code}`} onClick={() => toggleSort(`bank:${code}`)} title={`${code} bank balance`}>
                  {code}{sortIndicator(`bank:${code}`)}
                </th>
              ))}
              {allBrokerCodes.map(code => (
                <th key={`br-${code}`} onClick={() => toggleSort(`broker:${code}`)} title={`${code} broker portfolio`}>
                  {code}{sortIndicator(`broker:${code}`)}
                </th>
              ))}
              <th onClick={() => toggleSort('savings')} className="num">Savings{sortIndicator('savings')}</th>
              <th onClick={() => toggleSort('deposit')} className="num">FD{sortIndicator('deposit')}</th>
              <th onClick={() => toggleSort('total')} className="num" title="Savings + FD (bank accounts only)">Bank total{sortIndicator('total')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.memberId}>
                <td className="family-cell">{r.familyName}</td>
                <td>
                  <span className="member-name-clickable" onClick={() => onMemberClick(r.memberId, r.memberName)}>
                    {r.memberName}
                  </span>
                </td>
                <td className="mono-cell">{r.mobile || '—'}</td>
                {allBankCodes.map(code => {
                  const cell = r.banks[code];
                  if (!cell.hasAccount) return <td key={`b-${code}`} className="muted-cell">—</td>;
                  const sum = cell.parts.loan ? cell.parts.withdrawable : cell.parts.savings + cell.parts.deposit;
                  return (
                    <td key={`b-${code}`} className="num mono-cell" title={cell.balance || 'No balance fetched'}
                      style={cell.parts.loan ? { color: 'var(--text-2)', fontStyle: 'italic' } : undefined}>
                      {sum > 0 ? formatTableAmount(sum) : (cell.balance ? '·' : '—')}
                    </td>
                  );
                })}
                {allBrokerCodes.map(code => {
                  const cell = r.brokers[code];
                  if (!cell.hasAccount) return <td key={`br-${code}`} className="muted-cell">—</td>;
                  return (
                    <td key={`br-${code}`} className="num mono-cell" title={cell.balance || 'No balance fetched'}>
                      {cell.portfolio != null ? formatTableAmount(cell.portfolio) : (cell.balance ? '·' : '—')}
                    </td>
                  );
                })}
                <td className="num mono-cell"><strong>{r.totalSavings > 0 ? formatTableAmount(r.totalSavings) : '—'}</strong></td>
                <td className="num mono-cell"><strong>{r.totalDeposit > 0 ? formatTableAmount(r.totalDeposit) : '—'}</strong></td>
                <td className="num mono-cell">
                  <strong>{(r.totalSavings + r.totalDeposit) > 0 ? formatTableAmount(r.totalSavings + r.totalDeposit) : '—'}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="empty" style={{ marginTop: 24 }}>
            <div className="empty-title">No members match the current filter.</div>
          </div>
        )}
      </div>
    </>
  );
}

