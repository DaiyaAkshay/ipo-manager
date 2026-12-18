import { changeChipText } from '../../fx/change';

export interface ChangeChipProps {
  /** Change in the figure; null or 0 renders nothing. */
  delta: number | null;
  /** Formats the size of the change (sign is shown by the arrow). */
  format: (n: number) => string;
  /** Default 'since yesterday'. */
  suffix?: string;
}

/**
 * "▲ ₹12,400 since yesterday" in green, or "▼ …" in red. The arrow and the
 * words carry the meaning too (never colour alone); screen readers get
 * "Up ₹12,400 since yesterday".
 */
export function ChangeChip({ delta, format, suffix = 'since yesterday' }: ChangeChipProps) {
  const text = changeChipText(delta, format, suffix);
  if (!text) return null;
  return (
    <span className={`fx-change-chip ${text.direction}`} role="img" aria-label={text.label} title={text.label}>
      <span className="fx-change-arrow" aria-hidden="true">{text.arrow}</span>
      <span className="fx-change-amount" aria-hidden="true">{text.amount}</span>
      {text.suffix && <span className="fx-change-suffix" aria-hidden="true">{text.suffix}</span>}
    </span>
  );
}
