/** NOCAS Site Elevation coordinate and elevation formatting. */

export const NOCAS_HIGHEST_ELEVATION_TOKEN = "{{NOCAS_HIGHEST_SITE_ELEVATION}}";

export type NocasCoordinateKind = "lat" | "long";

export type DmsParts = {
  hemisphere: string;
  degrees: string;
  minutes: string;
  seconds: string;
};

function bareToken(token: string): string {
  return token.replace(/^\$|^\{\{|\}\}$/g, "").trim().toUpperCase();
}

export function nocasCoordinateKind(token: string): NocasCoordinateKind | null {
  const bare = bareToken(token);
  if (/^NOCAS_LAT_\d+$/.test(bare)) return "lat";
  if (/^NOCAS_LONG_\d+$/.test(bare)) return "long";
  return null;
}

export function nocasElevationRow(token: string): number | null {
  const match = /^NOCAS_ELEV_(\d+)$/.exec(bareToken(token));
  return match ? Number(match[1]) : null;
}

export function isNocasHighestElevationToken(token: string): boolean {
  return bareToken(token) === "NOCAS_HIGHEST_SITE_ELEVATION";
}

export function dmsHemispheres(kind: NocasCoordinateKind): [string, string] {
  return kind === "lat" ? ["N", "S"] : ["E", "W"];
}

export function dmsMaxDegrees(kind: NocasCoordinateKind): number {
  return kind === "lat" ? 90 : 180;
}

export function parseDms(value: string, kind: NocasCoordinateKind): DmsParts {
  const options = dmsHemispheres(kind);
  const text = (value || "").trim();
  const hemi = text.toUpperCase().match(/[NSEW]/)?.[0] ?? "";
  const numbers = text.match(/\d+(?:\.\d*)?|\.\d+/g) ?? [];
  return {
    hemisphere: options.includes(hemi) ? hemi : "",
    degrees: numbers[0] ?? "",
    minutes: numbers[1] ?? "",
    seconds: numbers[2] ?? "",
  };
}

/** `N 19°3' 53.872"` */
export function formatDms(parts: DmsParts): string {
  const { hemisphere, degrees, minutes, seconds } = parts;
  if (!degrees && !minutes && !seconds) return "";
  const dms = `${degrees || "0"}°${minutes || "0"}' ${seconds || "0"}"`;
  return hemisphere ? `${hemisphere} ${dms}` : dms;
}

export function sanitizeDmsInteger(raw: string, max: number): string {
  const digits = raw.replace(/\D/g, "").slice(0, String(max).length);
  if (!digits) return "";
  return Number(digits) > max ? String(max) : digits;
}

export function sanitizeDecimal(raw: string, decimals: number, allowNegative = false): string {
  const negative = allowNegative && raw.trim().startsWith("-");
  const cleaned = raw.replace(/[^\d.]/g, "");
  const dot = cleaned.indexOf(".");
  let body = cleaned;
  if (dot >= 0) {
    const whole = cleaned.slice(0, dot);
    const fraction = cleaned.slice(dot + 1).replace(/\./g, "").slice(0, decimals);
    body = `${whole}.${fraction}`;
  }
  return negative ? `-${body}` : body;
}

export function sanitizeDmsSeconds(raw: string): string {
  const value = sanitizeDecimal(raw, 3);
  return value && Number(value) >= 60 ? "59.999" : value;
}

export function sanitizeElevationInput(raw: string): string {
  return sanitizeDecimal(raw, 2, true);
}

function elevationNumber(raw: string | null | undefined): number | null {
  const text = (raw ?? "").trim();
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

export function formatElevation(raw: string): string {
  const value = elevationNumber(raw);
  return value == null ? raw : value.toFixed(2);
}

/** Highest elevation among the given rows, e.g. `10.08 (AMSL)`. */
export function highestNocasElevation(
  values: Record<string, string | undefined> | null | undefined,
  rowCount: number
): string {
  if (!values) return "";
  let highest: number | null = null;
  for (let row = 1; row <= rowCount; row += 1) {
    const raw = values[`{{NOCAS_ELEV_${row}}}`] ?? values[`NOCAS_ELEV_${row}`];
    const value = elevationNumber(raw);
    if (value != null && (highest == null || value > highest)) highest = value;
  }
  return highest == null ? "" : `${highest.toFixed(2)} (AMSL)`;
}

/** Normalize elevation rows and derive the highest elevation for preview/PDF. */
export function applyNocasElevationFields(
  fields: Record<string, string | undefined>,
  html: string
): Record<string, string | undefined> {
  if (!html.includes(NOCAS_HIGHEST_ELEVATION_TOKEN)) return fields;
  const next = { ...fields };
  let rowCount = 0;
  for (const match of html.matchAll(/\{\{NOCAS_ELEV_(\d+)\}\}/g)) {
    const token = match[0];
    rowCount = Math.max(rowCount, Number(match[1]));
    const raw = next[token] ?? next[`NOCAS_ELEV_${match[1]}`];
    if (raw?.trim()) next[token] = formatElevation(raw);
  }
  const highest = highestNocasElevation(next, rowCount);
  next[NOCAS_HIGHEST_ELEVATION_TOKEN] = highest;
  if ("NOCAS_HIGHEST_SITE_ELEVATION" in next) next.NOCAS_HIGHEST_SITE_ELEVATION = highest;
  return next;
}

// Widened spaces keep copied text separated and mirror the gaps in the input.
const DMS_WORD_SPACING_EM = 0.35;
const DMS_DISPLAY_SPACING = `word-spacing:${DMS_WORD_SPACING_EM}em;white-space:nowrap;display:inline-block;text-align:justify;text-align-last:justify`;

// Bold Carlito/Calibri advance widths (em), the font forced on rendered documents.
const DMS_DIGIT_EM = 0.507;
const DMS_GLYPH_EM: Record<string, number> = {
  N: 0.66,
  S: 0.473,
  E: 0.489,
  W: 0.907,
  "°": 0.343,
  ".": 0.268,
  "'": 0.235,
  '"': 0.44,
  " ": 0.227 + DMS_WORD_SPACING_EM,
};

const DMS_HTML_RE =
  /(<span data-letter-token="NOCAS_(LAT|LONG)_\d+"[^>]*>)(?:([NSEW])\s+)?([\d.]+)°\s*([\d.]+)(?:&#39;|')\s*([\d.]+)(?:&quot;|")(<\/span>)/g;

function dmsDisplayText(hemi: string | undefined, deg: string, min: string, sec: string): string {
  return `${hemi ? `${hemi} ` : ""}${deg}° ${min}' ${sec}"`;
}

function dmsWidthEm(text: string): number {
  let width = 0;
  for (const char of text) width += DMS_GLYPH_EM[char] ?? DMS_DIGIT_EM;
  return width;
}

/**
 * Space out degrees, minutes and seconds in the rendered document. Every value
 * in a column gets the width of the longest one, justified and centered in its
 * cell, so the left and right edges line up across rows.
 */
export function spaceNocasCoordinatesInHtml(html: string): string {
  const columnWidth: Record<string, number> = {};
  for (const [, , kind, hemi, deg, min, sec] of html.matchAll(DMS_HTML_RE)) {
    const width = dmsWidthEm(dmsDisplayText(hemi, deg, min, sec));
    columnWidth[kind] = Math.max(columnWidth[kind] ?? 0, width);
  }
  return html.replace(DMS_HTML_RE, (_m, open, kind, hemi, deg, min, sec, close) => {
    const width = (Math.ceil(columnWidth[kind] * 100) / 100 + 0.05).toFixed(2);
    const text = dmsDisplayText(hemi, deg, min, sec)
      .replace("'", "&#39;")
      .replace('"', "&quot;");
    return `${open}<span style="${DMS_DISPLAY_SPACING};width:${width}em">${text}</span>${close}`;
  });
}

/** Highest elevation from the visible coordinate grid rows. */
export function highestNocasElevationFromRows(
  rows: ReadonlyArray<{ token: string; value: string }>
): string {
  const values: Record<string, string> = {};
  let rowCount = 0;
  for (const row of rows) {
    const index = nocasElevationRow(row.token);
    if (index == null) continue;
    values[`{{NOCAS_ELEV_${index}}}`] = row.value;
    rowCount = Math.max(rowCount, index);
  }
  return highestNocasElevation(values, rowCount);
}
