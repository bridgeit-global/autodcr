/**
 * After token substitution, rebalance visible text inside `address-justify-block`
 * paragraphs so line lengths are even (preview/PDF still use CSS justify on the block).
 */

import {
  balanceTextAcrossLines,
} from "@/app/utils/balanceTextAcrossLines";

const ADDRESS_BLOCK_RE =
  /<p(\s[^>]*\bclass="[^"]*\baddress-justify-block\b[^"]*"[^>]*)>([\s\S]*?)<\/p>/gi;

function visibleText(innerHtml: string): string {
  return innerHtml
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasUnsubstitutedTokens(inner: string): boolean {
  return /\$project_[A-Za-z0-9_./-]+/.test(inner) || /\{\{[A-Z0-9_]+\}\}/.test(inner);
}

/** If every non-empty segment uses the same single-span wrapper, re-wrap balanced plain text. */
function wrapBalancedLineLikeOriginal(originalSegment: string, balancedPlain: string): string {
  const trimmed = originalSegment.trim();
  if (!balancedPlain) return "";
  const spanBold = trimmed.match(
    /^<span\s+class="value-bold">([\s\S]*)<\/span>$/i
  );
  if (spanBold) {
    return `<span class="value-bold">${balancedPlain}</span>`;
  }
  const anyBold = trimmed.match(/^<b>([\s\S]*)<\/b>$/i);
  if (anyBold) return `<b>${balancedPlain}</b>`;
  return balancedPlain;
}

function rebalanceOneBlock(inner: string): string {
  const segments = inner.split(/<br\s*\/?>/gi).map((s) => s.trim());
  const lineCount = segments.length;
  if (lineCount < 2) return inner;
  if (hasUnsubstitutedTokens(inner)) return inner;

  const plainLines = segments.map(visibleText);
  if (plainLines.every((l) => !l)) return inner;

  const balanced = balanceTextAcrossLines(plainLines, lineCount);
  const wrapperSample = segments.find((s) => visibleText(s)) ?? segments[0] ?? "";
  return balanced
    .map((line, i) =>
      wrapBalancedLineLikeOriginal(segments[i] ?? wrapperSample, line)
    )
    .join("<br>");
}

/** Run after `replaceTemplateTokens` so DB address values are present. */
export function rebalanceAddressJustifyBlocksInHtml(html: string): string {
  if (!html?.includes("address-justify-block")) return html;
  return html.replace(ADDRESS_BLOCK_RE, (full, attrs, inner) => {
    const next = rebalanceOneBlock(inner);
    return next === inner ? full : `<p${attrs}>${next}</p>`;
  });
}