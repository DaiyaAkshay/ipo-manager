import { describe, expect, it } from 'vitest';
import { passwordCandidates } from '../src/main/reports/unlock';

describe('passwordCandidates', () => {
  it('puts the PAN in capitals first, then client ID, DOB forms and mobile, without duplicates', () => {
    const c = passwordCandidates({ pan: 'abcde1234f', dob: '1990-07-05', clientId: 'A123456', userId: '9000000000', mobile: '+91 90000 00000' });
    expect(c[0]).toEqual({ kind: 'PAN', password: 'ABCDE1234F' });
    expect(c.map(x => x.password)).toEqual([
      'ABCDE1234F', 'abcde1234f', 'A123456', '9000000000',
      '05071990', '05/07/1990', '05-07-1990', '050790', '19900705', 'ABCDE1234F1990',
    ]);
  });
  it('copes with missing details', () => {
    expect(passwordCandidates({})).toEqual([]);
    expect(passwordCandidates({ clientId: 'x1' }).map(c => c.password)).toEqual(['x1', 'X1']);
  });
});

describe('unlockReportIfEncrypted (round trip on a synthetic file)', () => {
  it('unlocks with the matching candidate and leaves a readable workbook', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const XLSX = await import('xlsx');
    const { unlockReportIfEncrypted } = await import('../src/main/reports/unlock');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const officeCrypto = require('officecrypto-tool');
    XLSX.set_fs(fs);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Symbol', 'Qty', 'Current Value'], ['TESTCO', 10, 1234.5]]), 'Equity');
    const plain: Buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const locked: Buffer = await officeCrypto.encrypt(plain, { password: 'ABCDE1234F' });
    const file = path.join(os.tmpdir(), `ipo-unlock-test-${Date.now()}.xlsx`);
    fs.writeFileSync(file, locked);
    try {
      expect(officeCrypto.isEncrypted(fs.readFileSync(file))).toBe(true);
      const res = await unlockReportIfEncrypted(file, [{ kind: 'client ID', password: 'WRONG' }, { kind: 'PAN', password: 'ABCDE1234F' }]);
      expect(res).toEqual({ encrypted: true, unlocked: true, kind: 'PAN' });
      const rows = XLSX.utils.sheet_to_json<any[]>(XLSX.readFile(file).Sheets.Equity, { header: 1 });
      expect(rows[1]).toEqual(['TESTCO', 10, 1234.5]);
      // Not encrypted any more → reported as such.
      expect(await unlockReportIfEncrypted(file, [])).toEqual({ encrypted: false });
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  it('reports failure when no candidate opens it', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const XLSX = await import('xlsx');
    const { unlockReportIfEncrypted } = await import('../src/main/reports/unlock');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const officeCrypto = require('officecrypto-tool');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['a']]), 'S');
    const locked: Buffer = await officeCrypto.encrypt(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { password: 'secret' });
    const file = path.join(os.tmpdir(), `ipo-unlock-test2-${Date.now()}.xlsx`);
    fs.writeFileSync(file, locked);
    try {
      expect(await unlockReportIfEncrypted(file, [{ kind: 'PAN', password: 'nope' }])).toEqual({ encrypted: true, unlocked: false, tried: 1 });
    } finally {
      fs.rmSync(file, { force: true });
    }
  });
});
