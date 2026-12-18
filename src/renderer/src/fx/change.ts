/** Text for the "▲ ₹12,400 since yesterday" chip (pure, unit-tested). */

export interface ChangeChipText {
  direction: 'up' | 'down';
  arrow: '▲' | '▼';
  amount: string;
  suffix: string;
  /** Accessible sentence: "Up ₹12,400 since yesterday". */
  label: string;
}

/**
 * null when there is nothing to show: no delta, zero, not a number, or a change
 * so small that the formatted amount has no non-zero digit ("0", "₹0.00").
 */
export function changeChipText(
  delta: number | null | undefined,
  format: (n: number) => string,
  suffix = 'since yesterday',
): ChangeChipText | null {
  if (delta === null || delta === undefined || !Number.isFinite(delta) || delta === 0) return null;
  const amount = String(format(Math.abs(delta)) ?? '').trim();
  if (!/[1-9]/.test(amount)) return null;
  const up = delta > 0;
  const tail = (suffix ?? '').trim();
  return {
    direction: up ? 'up' : 'down',
    arrow: up ? '▲' : '▼',
    amount,
    suffix: tail,
    label: `${up ? 'Up' : 'Down'} ${amount}${tail ? ` ${tail}` : ''}`,
  };
}
