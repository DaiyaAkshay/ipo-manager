import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseZerodhaPortfolioReport } from '../../src/main/reports/zerodhaWorkbook';

// Synthetic workbooks in Zerodha's holdings layout.
const HEADER = ['Symbol', 'ISIN', 'Sector', 'Quantity Available', 'Quantity Discrepant', 'Quantity Long Term',
  'Quantity Pledged (Margin)', 'Quantity Pledged (Loan)', 'Average Price', 'Previous Closing Price', 'Unrealized P&L', 'Unrealized P&L Pct.'];
const ROWS = [
  ['TESTCO', 'INE000A00001', 'IT', 10, 0, 10, 0, 0, 100, 150, 500, 50],
  ['SAMPLELTD', 'INE000B00002', 'BANKS', 20, 0, 0, 5, 0, 40, 30, -250, -25],
];
type Rows = (string | number | null)[][];
const stated = (invested: number, present: number): Rows => [
  ['Client ID', 'AB1234'],
  ['Equity Holdings Statement as on 2026-12-22'],
  ['Summary'],
  ['Invested Value', invested],
  ['Present Value', present],
  ['Unrealized P&L', present - invested],
];

describe('parseZerodhaPortfolioReport', () => {
  let dir = '';
  beforeAll(() => { XLSX.set_fs(fs); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipo-zerodha-test-')); });
  afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  function parse(sheets: Record<string, Rows>) {
    const book = XLSX.utils.book_new();
    for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
    const file = path.join(dir, `${Math.random().toString(36).slice(2)}.xlsx`);
    XLSX.writeFile(book, file);
    return parseZerodhaPortfolioReport(file);
  }

  it('totals the holdings, pledged shares included', () => {
    const r = parse({ Equity: [...stated(1, 1), HEADER, ...ROWS] });
    expect(r.holdings).toHaveLength(2);
    expect(r.summaries).toMatchObject([{ sheetName: 'Equity', assetScope: 'EQUITY', investedValue: 2000, presentValue: 2250, unrealizedPnl: 250 }]);
    expect(r).toMatchObject({ clientId: 'AB1234', asOfDate: '2026-12-22' });
  });

  it('gives no figure, not 0, when neither the holdings nor a total can be read', () => {
    const renamed = HEADER.map(h => (h === 'Symbol' ? 'Scrip' : h));
    expect(parse({ Equity: [renamed, ...ROWS] }).summaries).toMatchObject([{ presentValue: null, investedValue: null }]);
    expect(parse({ Sheet1: [['Please log in again to download this report.']] }).summaries).toMatchObject([{ assetScope: 'COMBINED', presentValue: null }]);
  });

  it('falls back to the total the sheet states when the holdings or their prices are not recognised', () => {
    const noSymbol = HEADER.map(h => (h === 'Symbol' ? 'Scrip' : h));
    const noPrice = HEADER.map(h => (h === 'Previous Closing Price' ? 'LTP' : h));
    expect(parse({ Equity: [...stated(2000, 2250), noSymbol, ...ROWS] }).summaries).toMatchObject([{ investedValue: 2000, presentValue: 2250 }]);
    const r = parse({ Equity: [...stated(2000, 2250), noPrice, ...ROWS] });
    expect(r.holdings).toHaveLength(2);
    expect(r.summaries).toMatchObject([{ investedValue: 2000, presentValue: 2250 }]);
    expect(parse({ Equity: [noPrice, ...ROWS] }).summaries).toMatchObject([{ presentValue: null }]);
  });

  it('keeps a real 0 for an account that holds nothing', () => {
    expect(parse({ Equity: [...stated(0, 0), HEADER] }).summaries).toMatchObject([{ investedValue: 0, presentValue: 0 }]);
  });
});
