/**
 * Normalize a string for comparison: lowercase, trim, collapse whitespace, remove dots.
 */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compute Levenshtein distance between two strings.
 */
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

/**
 * Normalized similarity in [0, 1] combining Levenshtein ratio and token overlap.
 */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const maxLen = Math.max(na.length, nb.length);
  const levSim = 1 - levenshtein(na, nb) / maxLen;

  const tokensA = new Set(na.split(' ').filter(Boolean));
  const tokensB = new Set(nb.split(' ').filter(Boolean));
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  const tokenSim = (2 * overlap) / (tokensA.size + tokensB.size);

  return Math.max(levSim, tokenSim * 0.95);
}

/**
 * Fuzzy address similarity using normalized token Jaccard/Dice overlap.
 */
export function addressSimilarity(a: string, b: string): number {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  const ta = new Set(clean(a));
  const tb = new Set(clean(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const t of ta) {
    if (tb.has(t)) intersection++;
  }
  return (2 * intersection) / (ta.size + tb.size);
}

export function monthsBetween(startIso: string, endIso: string): number {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 0;
  return (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + (e.getUTCMonth() - s.getUTCMonth());
}

export function ageAtDate(dobIso: string, targetIso: string): number {
  const dob = new Date(dobIso);
  const target = new Date(targetIso);
  let age = target.getUTCFullYear() - dob.getUTCFullYear();
  const mDiff = target.getUTCMonth() - dob.getUTCMonth();
  if (mDiff < 0 || (mDiff === 0 && target.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}
