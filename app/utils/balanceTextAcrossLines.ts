/**
 * Redistribute words across a fixed number of lines so per-line character
 * counts are as balanced as possible (minimize Σ(len - target)²).
 * Preserves word order, punctuation, and `**` bold regions from the source text.
 */

export type BalanceWord = {
  plain: string;
  bold: boolean;
  len: number;
  /** DB / template line before balancing (0-based). */
  sourceLine?: number;
};

/** Visible length of one word (punctuation kept). */
export function plainTokenLength(token: string): number {
  return token.length;
}

/**
 * Parse lines into words; `**` toggles bold until the next `**` (markers are not words).
 */
export function parseBoldAwareWords(lines: string[]): BalanceWord[] {
  const text = lines.join(" ");
  const words: BalanceWord[] = [];
  let i = 0;
  let bold = false;

  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i += 1;
    if (i >= text.length) break;

    if (text[i] === "*" && text[i + 1] === "*") {
      bold = !bold;
      i += 2;
      continue;
    }

    const start = i;
    while (i < text.length && !/\s/.test(text[i])) {
      if (text[i] === "*" && text[i + 1] === "*") break;
      i += 1;
    }

    const plain = text.slice(start, i);
    if (plain) {
      words.push({ plain, bold, len: plain.length });
    }

    if (text[i] === "*" && text[i + 1] === "*") {
      bold = !bold;
      i += 2;
    }
  }

  return words;
}

/** Same word order as {@link parseBoldAwareWords}, but tags each token with its source line. */
export function parseBoldAwareWordsFromLines(lines: string[]): BalanceWord[] {
  const out: BalanceWord[] = [];
  for (let sourceLine = 0; sourceLine < lines.length; sourceLine++) {
    const lineWords = parseBoldAwareWords([lines[sourceLine]]);
    for (const w of lineWords) out.push({ ...w, sourceLine });
  }
  return out;
}

/**
 * Penalty (positive = worse) for wrapping after `left` / before `right`.
 * Keeps abbreviations and paired place-name tokens together; prefers breaks after commas.
 */
export function lineBreakPenalty(left: BalanceWord, right: BalanceWord): number {
  const a = left.plain;
  const b = right.plain;
  let pen = 0;

  const dottedAbbr = /\./.test(a) && /\.$/.test(a) && a.length <= 10;
  if (dottedAbbr && /^[A-Za-z]/.test(b)) pen += 140;

  if (/^Telephone$/i.test(a) && /^Exchange/i.test(b)) pen += 140;
  if (/^Devidas$/i.test(a) && /^Lane$/i.test(b) && !/,/.test(a)) pen += 60;

  if (a.endsWith(",")) pen -= 42;

  if (/^(Road|Exchange|Lane)$/i.test(b) && b.length < 14) pen += 90;

  return pen;
}

/** @deprecated Use {@link parseBoldAwareWords}; kept for tests that pass pre-split tokens. */
export function tokenizeLineToWords(line: string): { raw: string; len: number }[] {
  return line
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => ({ raw, len: raw.replace(/\*\*/g, "").length }));
}

export function formatBalancedLine(words: BalanceWord[]): string {
  if (!words.length) return "";
  if (words.every((w) => w.bold)) {
    return `**${words.map((w) => w.plain).join(" ")}**`;
  }
  return words
    .map((w) => (w.bold ? `**${w.plain}**` : w.plain))
    .join(" ");
}

function linePlainLength(words: BalanceWord[], start: number, endInclusive: number): number {
  if (endInclusive < start) return 0;
  let sum = 0;
  for (let i = start; i <= endInclusive; i++) sum += words[i].len;
  sum += endInclusive - start;
  return sum;
}

/**
 * Partition words into exactly `numberOfLines` lines when possible.
 * If there are fewer words than lines, earlier lines get words and the rest stay empty.
 */
export function balanceWordsAcrossLines(
  words: BalanceWord[],
  numberOfLines: number
): string[] {
  const n = words.length;
  const k = Math.max(1, Math.floor(numberOfLines));
  if (n === 0) return Array.from({ length: k }, () => "");

  if (n === 1) {
    return [formatBalancedLine(words), ...Array.from({ length: k - 1 }, () => "")];
  }

  if (k === 1) return [formatBalancedLine(words)];

  const totalPlain =
    words.reduce((acc, w) => acc + w.len, 0) + Math.max(0, n - 1);
  const target = totalPlain / k;

  const INF = Number.POSITIVE_INFINITY;
  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array(k + 1).fill(INF)
  );
  const splitAt: number[][] = Array.from({ length: n + 1 }, () =>
    Array(k + 1).fill(-1)
  );
  dp[0][0] = 0;

  for (let lines = 1; lines <= k; lines++) {
    for (let i = 1; i <= n; i++) {
      const minPrev = lines - 1;
      for (let p = minPrev; p < i; p++) {
        if (dp[p][lines - 1] === INF) continue;
        const lineLen = linePlainLength(words, p, i - 1);
        let segmentCost = (lineLen - target) ** 2;
        if (i < n) segmentCost += lineBreakPenalty(words[i - 1], words[i]);
        const cost = dp[p][lines - 1] + segmentCost;
        if (cost < dp[i][lines] - 1e-9) {
          dp[i][lines] = cost;
          splitAt[i][lines] = p;
        }
      }
    }
  }

  let bestLines = k;
  if (dp[n][k] === INF) {
    for (let lines = 1; lines < k; lines++) {
      if (dp[n][lines] < dp[n][bestLines]) bestLines = lines;
    }
  }

  const segments: BalanceWord[][] = [];
  let wi = n;
  let remainingLines = bestLines;
  while (remainingLines > 0) {
    const p = splitAt[wi][remainingLines];
    if (p < 0) break;
    segments.push(words.slice(p, wi));
    wi = p;
    remainingLines -= 1;
  }
  segments.reverse();

  if (wi > 0) {
    const orphan = words.slice(0, wi);
    if (segments.length) segments[0] = orphan.concat(segments[0]);
    else segments.push(orphan);
  }

  const out = segments.map((seg) => formatBalancedLine(seg));
  while (out.length < k) out.push("");
  if (out.length > k) {
    const tail = out.slice(k - 1).join(" ");
    return [...out.slice(0, k - 1), tail];
  }

  const inWords = words.map((w) => w.plain).join(" ");
  const outWords = parseBoldAwareWords(out).map((w) => w.plain).join(" ");
  if (inWords.replace(/\s+/g, " ").trim() !== outWords.replace(/\s+/g, " ").trim()) {
    return linesFromWordsFallback(words, k);
  }
  return out;
}

function linesFromWordsFallback(words: BalanceWord[], k: number): string[] {
  const chunk = Math.ceil(words.length / k);
  const out: string[] = [];
  for (let line = 0; line < k; line++) {
    const slice = words.slice(line * chunk, (line + 1) * chunk);
    out.push(formatBalancedLine(slice));
  }
  return out;
}

/**
 * Balance one or more input lines (original line breaks are ignored for word order).
 * Returns exactly `numberOfLines` strings with `**` restored per line.
 */
export function balanceTextAcrossLines(
  lines: string[],
  numberOfLines: number
): string[] {
  const words =
    lines.length > 1
      ? parseBoldAwareWordsFromLines(lines)
      : parseBoldAwareWords(lines);
  return balanceWordsAcrossLines(words, numberOfLines);
}