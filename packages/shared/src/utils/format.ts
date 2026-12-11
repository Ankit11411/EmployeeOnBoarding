/**
 * Format an integer INR amount using Indian digit grouping (e.g. 1200000 -> "12,00,000").
 */
export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Mask PAN in UI as ABCDE****F.
 */
export function maskPAN(pan: string): string {
  if (!pan || pan.length !== 10) return '**********';
  return `${pan.slice(0, 5)}****${pan.slice(9)}`;
}

/**
 * Convert DD-MM-YYYY to ISO YYYY-MM-DD. Returns null if invalid.
 */
export function ddmmyyyyToIso(input: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(input.trim());
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Convert ISO YYYY-MM-DD to DD-MM-YYYY.
 */
export function isoToDdmmyyyy(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return iso;
  const [, yyyy, mm, dd] = match;
  return `${dd}-${mm}-${yyyy}`;
}
