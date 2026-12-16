/**
 * Per-user letterhead content area (page % insets).
 * Stored next to letterhead_url on Auth user_metadata.
 * Missing/invalid → null (legacy: keep injectPaginatedStyles hardcoded margins).
 */

export type LetterheadContentInset = {
  topPct: number;
  bottomPct: number;
  leftPct: number;
  rightPct: number;
};

/** Same visual as today’s fixed blue overlay before drag was added. */
export const DEFAULT_LETTERHEAD_CONTENT_INSET: LetterheadContentInset = {
  topPct: 14,
  bottomPct: 14,
  leftPct: 8,
  rightPct: 8,
};

export const A4_PAGE_WIDTH_PT = 595.28;
export const A4_PAGE_HEIGHT_PT = 841.89;

const BOX_WIDTH_PCT =
  100 -
  DEFAULT_LETTERHEAD_CONTENT_INSET.leftPct -
  DEFAULT_LETTERHEAD_CONTENT_INSET.rightPct;
const BOX_HEIGHT_PCT =
  100 -
  DEFAULT_LETTERHEAD_CONTENT_INSET.topPct -
  DEFAULT_LETTERHEAD_CONTENT_INSET.bottomPct;

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function roundPct(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Clamp a translated fixed-size box so it stays fully on the page. */
export function clampLetterheadContentInset(
  inset: LetterheadContentInset,
  boxWidthPct: number = BOX_WIDTH_PCT,
  boxHeightPct: number = BOX_HEIGHT_PCT
): LetterheadContentInset {
  const width = Math.min(100, Math.max(1, boxWidthPct));
  const height = Math.min(100, Math.max(1, boxHeightPct));
  let topPct = inset.topPct;
  let leftPct = inset.leftPct;
  topPct = Math.min(Math.max(0, topPct), 100 - height);
  leftPct = Math.min(Math.max(0, leftPct), 100 - width);
  return {
    topPct: roundPct(topPct),
    leftPct: roundPct(leftPct),
    bottomPct: roundPct(100 - height - topPct),
    rightPct: roundPct(100 - width - leftPct),
  };
}

/**
 * Parse saved metadata. Returns null when missing/invalid so callers
 * keep legacy system margins (do not invent a write on read).
 */
export function parseLetterheadContentInset(
  raw: unknown
): LetterheadContentInset | null {
  if (raw == null) return null;
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  } else if (typeof raw === "object" && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return null;

  const topPct = asFiniteNumber(obj.topPct ?? obj.top);
  const bottomPct = asFiniteNumber(obj.bottomPct ?? obj.bottom);
  const leftPct = asFiniteNumber(obj.leftPct ?? obj.left);
  const rightPct = asFiniteNumber(obj.rightPct ?? obj.right);
  if (
    topPct == null ||
    bottomPct == null ||
    leftPct == null ||
    rightPct == null
  ) {
    return null;
  }
  if (
    topPct < 0 ||
    bottomPct < 0 ||
    leftPct < 0 ||
    rightPct < 0 ||
    topPct + bottomPct >= 100 ||
    leftPct + rightPct >= 100
  ) {
    return null;
  }
  return clampLetterheadContentInset({
    topPct,
    bottomPct,
    leftPct,
    rightPct,
  });
}

/** Read inset from user_metadata / roster-like objects. */
export function letterheadContentInsetFromMeta(
  meta: Record<string, unknown> | null | undefined
): LetterheadContentInset | null {
  if (!meta) return null;
  return parseLetterheadContentInset(
    meta.letterhead_content_inset ?? meta.letterheadContentInset
  );
}

export type LetterheadPageMarginsPt = {
  topPt: number;
  bottomPt: number;
  leftPt: number;
  rightPt: number;
};

export function insetToPageMarginsPt(
  inset: LetterheadContentInset,
  pageWidthPt: number = A4_PAGE_WIDTH_PT,
  pageHeightPt: number = A4_PAGE_HEIGHT_PT
): LetterheadPageMarginsPt {
  return {
    topPt: (inset.topPct / 100) * pageHeightPt,
    bottomPt: (inset.bottomPct / 100) * pageHeightPt,
    leftPt: (inset.leftPct / 100) * pageWidthPt,
    rightPt: (inset.rightPct / 100) * pageWidthPt,
  };
}

export function formatPt(n: number): string {
  return `${roundPct(n)}pt`;
}

export function letterheadInsetsEqual(
  a: LetterheadContentInset,
  b: LetterheadContentInset
): boolean {
  return (
    a.topPct === b.topPct &&
    a.bottomPct === b.bottomPct &&
    a.leftPct === b.leftPct &&
    a.rightPct === b.rightPct
  );
}

/** Translate a fixed-size box by delta percentages (pointer drag). */
export function translateLetterheadContentInset(
  current: LetterheadContentInset,
  deltaTopPct: number,
  deltaLeftPct: number
): LetterheadContentInset {
  const width =
    100 - current.leftPct - current.rightPct || BOX_WIDTH_PCT;
  const height =
    100 - current.topPct - current.bottomPct || BOX_HEIGHT_PCT;
  return clampLetterheadContentInset(
    {
      topPct: current.topPct + deltaTopPct,
      leftPct: current.leftPct + deltaLeftPct,
      bottomPct: current.bottomPct,
      rightPct: current.rightPct,
    },
    width,
    height
  );
}
