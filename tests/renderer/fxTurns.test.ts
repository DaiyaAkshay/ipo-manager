import { describe, expect, it } from 'vitest';
import { dropFinishedTurns } from '../../src/renderer/src/fx/turns';

const sbi = { text: 'SBI needs you', turnFor: 'bank-1' };
const fyers = { text: 'Fyers needs you', turnFor: null };
const saved = { text: 'Saved' };

describe('dropFinishedTurns', () => {
  it('keeps the message while its own login runs', () => {
    const all = [saved, sbi];
    expect(dropFinishedTurns(all, 'bank-1')).toBe(all);
  });
  it('drops it when that login ends, also when a bulk refresh goes straight to the next bank', () => {
    expect(dropFinishedTurns([saved, sbi], null)).toEqual([saved]);
    expect(dropFinishedTurns([saved, sbi], 'bank-2')).toEqual([saved]);
  });
  it('leaves a login handed over to the user alone, whatever else starts or ends', () => {
    const all = [fyers, saved];
    expect(dropFinishedTurns(all, 'broker-7')).toBe(all);
    expect(dropFinishedTurns(all, null)).toBe(all);
  });
});
