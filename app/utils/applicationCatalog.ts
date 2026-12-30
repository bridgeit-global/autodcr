import { rememberCatalogDocumentSlug } from "@/app/utils/applicationPdfUrlKeys";
import type { TemplateType } from "@/app/templates/templateGenerators";
import { formatCoaExpiryDisplay } from "@/app/utils/coaMetadataDisplay";
import { findConsultantApplicantInList } from "@/app/utils/consultantTemplateTokens";
import { isNocasSurveyorType, NOCAS_SURVEYOR_TYPE } from "@/app/utils/nocasSurveyorType";
import {
  inferLocationFromWard,
  normalizeWard,
} from "@/app/lib/projectDocumentAutofill/utils";
import { primaryApplicantLabelFromRoster } from "@/app/utils/projectAccess";
import { lookupPlotWardOffice } from "@/app/utils/plotDropdownMapping";
import {
  clientHonorificFromApplicant,
  normalizeSalutation,
} from "@/app/utils/personSalutation";
import { getProjectBaseTitle } from "@/app/utils/projectTitleProposal";
import {
  applicantAgeFromDateOfBirth,
  officeAddressFromApplicantRecord,
  personNameFromApplicantRecord,
  personalIdentificationStorageFieldsFromRecord,
  pickCityPincodeFromRecord,
  resolveAddressLinesWithCityPincode,
  residentialAddressFromApplicantRecord,
} from "@/app/utils/applicantRecordFields";
import { formatPersonalIdentificationDateOfBirth } from "@/app/utils/personalIdentificationFields";

/**
 * Fact-sheet / concession "Name of Consultants" tokens — pick by role, not the
 * document's applicant_type (e.g. Architect on Concession).
 */
const CONSULTANT_NAME_PLACEHOLDER_TEMPLATE_TYPE: Record<string, TemplateType> = {
  structural_engineer: "Structural Engineer",
  site_supervisor: "Site Supervisor",
  licensed_plumber: "Plumber",
  me_consultant: "M&E Consultant",
  fire_safety_consultant: "Fire Safety Consultant",
  traffic_parking_consultant: "Parking Consultant",
  horticulturist: "Horticulturist",
};

const CONSULTANT_NAME_PLACEHOLDER_KEYWORDS: Record<string, string[]> = {
  road_construction_consultant: ["road"],
  // Do not reuse Plumber — only match an explicit PH / public health applicant type.
  ph_consultant: ["public health", "ph consultant", "p.h.", "p.h "],
};

/** Browser or server Supabase client — `from()` only. Avoids importing the browser client in Node APIs. */
export type CatalogDb = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
};

async function resolveClient(client?: CatalogDb): Promise<CatalogDb> {
  if (client) return client;
  const { supabase } = await import("@/app/utils/supabase");
  return supabase;
}

export type ApplicationCatalogCategory = "appointment_letter" | "department_permission";

export type ApplicationCatalogType = {
  id: string;
  /** Stable snake_case key. `id` is a uuid. */
  slug: string;
  department: string;
  application_title: string;
  description: string;
  category: ApplicationCatalogCategory;
  applicant_type: string | null;
  planning_authorities: string[];
  requires_roster_match: boolean;
  is_active: boolean;
  sort_order: number;
  icon_key: string;
};

export type ApplicationCatalogDocument = {
  id: string;
  /** Stable snake_case key used as the saved-PDF URL key. `id` is a uuid. */
  slug: string;
  application_type_id: string;
  category: string;
  sub_category: string | null;
  html: string | null;
  sign: string[];
  letter_variant: "appointment" | "acceptance" | null;
  /** Catalog flag: preview paints a letterhead image. */
  show_letterhead: boolean;
  /**
   * Whose letterhead image: owner | architect_or_ls | consultant
   * (same tokens as sign[]). Ignored when show_letterhead is false.
   * Null = legacy infer from letter_variant/sign.
   */
  letterhead_source: "owner" | "architect_or_ls" | "consultant" | null;
  /** Catalog flag: preview injects the saved-PDF QR. */
  show_qrcode: boolean;
  is_active: boolean;
  sort_order: number;
};

const DOCUMENT_COLUMNS =
  "id, slug, application_type_id, category, sub_category, html, sign, letter_variant, show_letterhead, letterhead_source, show_qrcode, is_active, sort_order";
const DOCUMENT_COLUMNS_LEGACY =
  "id, application_type_id, category, sub_category, html, sign, letter_variant, is_active, sort_order";
const DOCUMENT_COLUMNS_NO_LETTERHEAD_SOURCE =
  "id, slug, application_type_id, category, sub_category, html, sign, letter_variant, show_letterhead, show_qrcode, is_active, sort_order";

export type ApplicationCatalogPlaceholder = {
  id: string;
  token: string;
  legacy_token: string | null;
  label: string;
  source_table: string;
  source_column: string | null;
  ui_group: string;
  is_active: boolean;
  required?: boolean;
  sort_order?: number;
};

export type CatalogLinkedPlaceholder = ApplicationCatalogPlaceholder & {
  required: boolean;
  sort_order: number;
  /** Heading on this document only (`application_document_placeholders.section_label`). */
  sectionLabel?: string | null;
};

/** One row in Application Details “Letter fields” (catalog-driven). */
export type CatalogLetterFieldRow = {
  id: string;
  token: string;
  /** Legacy key without leading `$`, when present. */
  legacyToken: string | null;
  label: string;
  value: string;
  required: boolean;
  uiGroup: string;
  /** Document heading from `section_label`, when set in Supabase. */
  sectionLabel?: string | null;
  /** Value came from project/applicant data (or a resolved computed token). Not typed on this screen. */
  readOnly: boolean;
};

const LETTER_FIELD_SKIP_TOKENS = new Set([
  "{{SAVED_PDF_QR}}",
  "{{LETTERHEAD_URL}}",
  "$project_Saved_Pdf_QR",
  "project_Saved_Pdf_QR",
  "project_Letterhead_Image_Url",
]);

export function catalogPlaceholderLegacyKey(
  ph: Pick<ApplicationCatalogPlaceholder, "legacy_token">
): string | null {
  if (!ph.legacy_token?.trim()) return null;
  return ph.legacy_token.startsWith("$")
    ? ph.legacy_token.slice(1)
    : ph.legacy_token;
}

export function shouldSkipCatalogPlaceholderForLetterFields(
  ph: CatalogLinkedPlaceholder
): boolean {
  if (ph.ui_group === "letterhead") return true;
  if (LETTER_FIELD_SKIP_TOKENS.has(ph.token)) return true;
  const legacy = catalogPlaceholderLegacyKey(ph);
  if (legacy && LETTER_FIELD_SKIP_TOKENS.has(legacy)) return true;
  if (ph.legacy_token && LETTER_FIELD_SKIP_TOKENS.has(ph.legacy_token)) return true;
  if (/letterhead/i.test(ph.id) || /letterhead/i.test(ph.token)) return true;
  // Derived C.C. label (Owner vs Developer) — not a typed Letter field.
  if (ph.id === "owner_or_developer" || ph.token === "{{OWNER_OR_DEVELOPER}}") return true;
  // Derived Architect vs L.S. role / reg label from roster — not typed fields.
  if (
    ph.id === "architect_or_ls_role" ||
    ph.token === "{{ARCHITECT_OR_LS_ROLE}}" ||
    ph.id === "architect_or_ls_reg_label" ||
    ph.token === "{{ARCHITECT_OR_LS_REG_LABEL}}"
  ) {
    return true;
  }
  return false;
}

const SURVEY_NUMBER_PLACEHOLDER_IDS = new Set([
  "plot_no",
  "cs_no",
  "cts_no",
  "fp_no",
]);
const PLACE_VALUE_PLACEHOLDER_IDS = new Set([
  "division",
  "village",
  "tps_no",
]);

function surveyNumberPlaceholderIdForPlot(plotBelongs: unknown): string {
  switch (String(plotBelongs ?? "").trim()) {
    case "CS No.":
      return "cs_no";
    case "F.P.No":
      return "fp_no";
    case "CTS No.":
    default:
      return "cts_no";
  }
}

function placeValuePlaceholderIdForPlot(plotBelongs: unknown): string {
  switch (String(plotBelongs ?? "").trim()) {
    case "CS No.":
      return "division";
    case "F.P.No":
      return "tps_no";
    case "CTS No.":
    default:
      return "village";
  }
}

/**
 * Letter fields: show one survey row + one place row (plotBelongsTo-aware),
 * same as meta-table keys (C.T.S. No. / Village) — not all four slash tokens.
 */
export function collapsePlotBelongsPlaceholdersForLetterFields(
  placeholders: CatalogLinkedPlaceholder[],
  plotBelongs?: unknown
): CatalogLinkedPlaceholder[] {
  const ids = new Set(placeholders.map((ph) => ph.id));
  const hasSurveySlash = [...SURVEY_NUMBER_PLACEHOLDER_IDS].some((id) => ids.has(id));
  const hasPlaceSlash = [...PLACE_VALUE_PLACEHOLDER_IDS].some((id) => ids.has(id));
  const activeSurveyId = surveyNumberPlaceholderIdForPlot(plotBelongs);
  const activePlaceId = placeValuePlaceholderIdForPlot(plotBelongs);
  const surveyLabel = surveyKindLabelForPlot(plotBelongs);
  const placeLabel = placeKindLabelForPlot(plotBelongs);

  return placeholders
    .filter((ph) => {
      if (hasSurveySlash && SURVEY_NUMBER_PLACEHOLDER_IDS.has(ph.id) && ph.id !== activeSurveyId) {
        return false;
      }
      // Combined prose token duplicates the active number once slash tokens exist.
      if (hasSurveySlash && ph.id === "plot_cs_cts_no") return false;
      if (hasPlaceSlash && PLACE_VALUE_PLACEHOLDER_IDS.has(ph.id) && ph.id !== activePlaceId) {
        return false;
      }
      if (hasPlaceSlash && ph.id === "village_division") return false;
      return true;
    })
    .map((ph) => {
      if (ph.id === activeSurveyId || (!hasSurveySlash && ph.id === "plot_cs_cts_no")) {
        return { ...ph, label: surveyLabel };
      }
      if (ph.id === activePlaceId || (!hasPlaceSlash && ph.id === "village_division")) {
        return { ...ph, label: placeLabel };
      }
      return ph;
    });
}

/** Strip kind prefix from combined tokens so the field value is number/name only. */
function letterFieldDisplayValue(
  ph: CatalogLinkedPlaceholder,
  raw: string,
  plotBelongs?: unknown
): string {
  const cleaned = raw.trim();
  if (!cleaned) return "";
  if (ph.id === "plot_cs_cts_no") {
    // Keep the full "C.T.S. No. … of Village – …" text used on AAI Site Elevation.
    if (/ of (?:Village\/Division|Village|Division|TPS schema) – /.test(cleaned)) return cleaned;
    const kind = surveyKindLabelForPlot(plotBelongs);
    const stripped = cleaned.replace(
      new RegExp(`^${kind.replace(/\./g, "\\.")}\\s*`, "i"),
      ""
    );
    return stripped || cleaned;
  }
  if (ph.id === "village_division") {
    const bare =
      cleaned.replace(/^(?:Village|Division|TPS schema)\s+/i, "").trim() ||
      cleaned;
    return formatPlaceNameForPrint(bare);
  }
  if (ph.id === "village" || ph.id === "division") {
    return formatPlaceNameForPrint(cleaned);
  }
  return cleaned;
}

/** Address line 1/2/3 tokens — omit from Letter fields when the value is empty. */
function isOptionalAddressLinePlaceholder(
  ph: Pick<ApplicationCatalogPlaceholder, "id" | "token">
): boolean {
  if (/_address_line_[123]$/i.test(ph.id)) return true;
  if (/ADDRESS_LINE_[123]\}\}?$/i.test(ph.token)) return true;
  return false;
}

/**
 * Default accordion title when `section_label` is unset — from `placeholders.ui_group`.
 * Explicit document `section_label` always wins in `buildCatalogLetterFieldRows`.
 */
export function sectionTitleFromUiGroup(uiGroup: string | null | undefined): string | null {
  switch (String(uiGroup ?? "").trim().toLowerCase()) {
    case "subject":
      return "Subject";
    case "reference":
      return "Reference";
    case "consultant":
      return "Consultant";
    case "client":
      return "Client";
    case "office":
      return "Addressee";
    case "other":
      return "Other fields";
    case "letterhead":
      return null;
    default:
      return null;
  }
}

/** Prefilled Letter field values that stay editable; a user edit overrides them. */
const EDITABLE_LETTER_FIELD_DEFAULTS: Record<string, string> = {
  "{{NOCAS_LICENSE_SCOPE}}":
    "for those architects/surveyors/engineers who are given surveyors license by the Corporation under the provisions of the B.M.C. Act.",
  "{{NOCAS_LICENSE_AUTHORITY}}": "M.C.G.M",
};

function editableLetterFieldDefault(token: string | null | undefined): string {
  return EDITABLE_LETTER_FIELD_DEFAULTS[token ?? ""] ?? "";
}

/** Fill missing prefilled tokens on previews built without the catalog field map. */
export function applyEditableLetterFieldDefaults(
  fields: Record<string, string | undefined>,
  html: string
): void {
  for (const [token, value] of Object.entries(EDITABLE_LETTER_FIELD_DEFAULTS)) {
    if (fields[token] === undefined && html.includes(token)) fields[token] = value;
  }
}

/**
 * Build Letter fields panel rows from type ∪ document placeholders.
 * Includes empty values (unlike Create Application Key Variables), except
 * optional address lines 1/2/3 which are hidden when blank.
 */
export function buildCatalogLetterFieldRows(
  placeholders: CatalogLinkedPlaceholder[],
  mappedValues: Record<string, string>,
  overrides?: Record<string, string> | null,
  plotBelongs?: unknown
): CatalogLetterFieldRow[] {
  const rows: CatalogLetterFieldRow[] = [];
  const collapsed = collapsePlotBelongsPlaceholdersForLetterFields(
    placeholders,
    plotBelongs
  );
  for (const ph of collapsed) {
    if (shouldSkipCatalogPlaceholderForLetterFields(ph)) continue;
    const legacyToken = catalogPlaceholderLegacyKey(ph);
    const mapped =
      (mappedValues[ph.token] ?? "").trim() ||
      (legacyToken ? (mappedValues[legacyToken] ?? "").trim() : "");
    // A value already taken from the project, applicant, or a resolved token stays
    // locked. A blank field stays editable, including when a project column is empty.
    const readOnly = Boolean(mapped) && !editableLetterFieldDefault(ph.token);
    const overrideRaw =
      overrides?.[ph.token] ??
      (legacyToken ? overrides?.[legacyToken] : undefined) ??
      (ph.legacy_token ? overrides?.[ph.legacy_token] : undefined);
    const rawValue = !readOnly && overrideRaw !== undefined ? String(overrideRaw) : mapped;
    const value = letterFieldDisplayValue(ph, rawValue, plotBelongs);
    // Don't show Owner/Architect/BP address line 1–3 inputs when that line is empty.
    if (isOptionalAddressLinePlaceholder(ph) && !value.trim()) continue;
    rows.push({
      id: ph.id,
      token: ph.token,
      legacyToken,
      // Field column = template token so left pane matches preview `{{…}}` names.
      // Prefer mustache; if token is blank, derive `{{ID}}` so Place never shows empty.
      label:
        ph.token?.trim() ||
        (ph.id?.trim() ? `{{${ph.id.trim().toUpperCase()}}}` : "") ||
        ph.label?.trim() ||
        ph.id,
      value,
      required: ph.required,
      uiGroup: ph.ui_group,
      // Document section_label wins; otherwise group by ui_group (Subject / Reference / …).
      sectionLabel:
        ph.sectionLabel?.trim() || sectionTitleFromUiGroup(ph.ui_group) || null,
      readOnly,
    });
  }
  return rows;
}

/** Tokens referenced in a template (`{{FOO}}` and `$project_…`). */
export function extractTemplateTokensFromHtml(html: string): Set<string> {
  const found = new Set<string>();
  if (!html) return found;
  for (const match of html.matchAll(/\{\{[A-Za-z0-9_]+\}\}/g)) {
    found.add(match[0]);
  }
  for (const match of html.matchAll(/\$project_[A-Za-z0-9_./-]+/g)) {
    found.add(match[0]);
    found.add(match[0].slice(1)); // without `$`
  }
  return found;
}

/**
 * Keep placeholders that appear in the selected document HTML so Letter fields
 * are document-wise (not the full application-type union).
 */
export function filterCatalogPlaceholdersUsedInTemplate(
  placeholders: CatalogLinkedPlaceholder[],
  html: string | null | undefined
): CatalogLinkedPlaceholder[] {
  if (!html?.trim()) return placeholders;
  const used = extractTemplateTokensFromHtml(html);
  if (used.size === 0) return placeholders;
  const filtered = placeholders.filter((ph) => {
    if (used.has(ph.token)) return true;
    if (ph.legacy_token && used.has(ph.legacy_token)) return true;
    const legacy = catalogPlaceholderLegacyKey(ph);
    if (legacy && used.has(legacy)) return true;
    return false;
  });
  return filtered.length > 0 ? filtered : placeholders;
}

/** Multi-column token grid (e.g. NOCAS Corner/Lat/Long) for left-pane table input. */
export type CatalogLetterFieldGrid = {
  headers: string[];
  /** `cells[row][col]` maps to a letter field, or null when the HTML cell has no token. */
  cells: (CatalogLetterFieldRow | null)[][];
  /**
   * Extra tokens in the same HTML cell (stacked inputs). Parallel to `cells`.
   * When set, the left pane renders every field in the cell; `cells` keeps the first.
   */
  stackedCells?: (CatalogLetterFieldRow[] | null)[][];
  /**
   * Plain text from HTML cells with no `{{TOKEN}}` (e.g. S.No. `1`/`2`/`3`).
   * Parallel to `cells`; shown read-only when the matching cell has no field.
   */
  staticCells?: (string | null)[][];
  /** Layout id from `parseCatalogTokenGridLayouts` (e.g. `grid-0`). */
  gridId?: string;
  /** True when rows can be + / deleted (Partner orgs/status style). */
  repeatable?: boolean;
  /** Per-column mustache pattern with `#` for 1-based row index. */
  rowPatterns?: (string | null)[];
  /** Body rows baked into the HTML template. */
  templateRowCount?: number;
  /** Minimum visible rows (`data-repeatable-min-rows`; default 1). */
  minRows?: number;
};

export type CatalogLetterFieldSection = {
  title: string;
  rows: CatalogLetterFieldRow[];
  /** Parsed particulars Sr No when grouped from a form-grid table. */
  srNo?: number;
  /** When set, Letter fields render as a header-matching table (not Field|Value). */
  grid?: CatalogLetterFieldGrid;
};

/** Group letter fields by `section_label` from Supabase. */
export function groupCatalogLetterFieldRows(
  rows: CatalogLetterFieldRow[]
): CatalogLetterFieldSection[] {
  if (!rows.length) return [];
  if (!rows.some((row) => row.sectionLabel?.trim())) {
    return [{ title: "Details", rows }];
  }
  const sections: CatalogLetterFieldSection[] = [];
  for (const row of rows) {
    const title = row.sectionLabel?.trim() || "Other fields";
    const existing = sections.find((section) => section.title === title);
    if (existing) existing.rows.push(row);
    else sections.push({ title, rows: [row] });
  }
  return sections;
}

/** True when this letter field is a standalone remarks placeholder. */
export function isCatalogRemarksFieldRow(row: CatalogLetterFieldRow): boolean {
  return /_remarks$/i.test(row.id) || /_REMARKS\}\}?$/i.test(row.token);
}

/** Remarks token for a value field: `{{FOO}}` → `{{FOO_REMARKS}}`. */
export function catalogRemarksTokenForField(row: CatalogLetterFieldRow): string {
  const bare = row.token.replace(/^\{\{|\}\}$/g, "").replace(/_REMARKS$/i, "");
  return `{{${bare}_REMARKS}}`;
}

/** Pair fee-style `*_amount` / value rows with a sibling `*_remarks` row when present. */
export function findPairedRemarksRow(
  sectionRows: CatalogLetterFieldRow[],
  valueRow: CatalogLetterFieldRow
): CatalogLetterFieldRow | undefined {
  if (isCatalogRemarksFieldRow(valueRow)) return undefined;
  const candidates = new Set([`${valueRow.id}_remarks`]);
  // Fee rows are `*_amount` / `*_remarks`; only rewrite when the suffix is present.
  // A no-op replace would otherwise match the value row itself and echo fill into Remarks.
  if (/_amount$/i.test(valueRow.id)) {
    candidates.add(valueRow.id.replace(/_amount$/i, "_remarks"));
  }
  return sectionRows.find(
    (row) => row.id !== valueRow.id && candidates.has(row.id)
  );
}

export type CatalogMirrorFieldRow = {
  index: number;
  value: CatalogLetterFieldRow;
  /** Catalog remarks row when already seeded (e.g. fee letter). */
  remarks: CatalogLetterFieldRow | null;
  remarksToken: string;
};

/**
 * Design 2 mirror rows: value fields only; remarks paired or synthetic token.
 * Standalone remarks placeholders are folded into the Remarks column.
 */
export function buildCatalogMirrorFieldRows(
  sectionRows: CatalogLetterFieldRow[]
): CatalogMirrorFieldRow[] {
  const out: CatalogMirrorFieldRow[] = [];
  let index = 0;
  for (const row of sectionRows) {
    if (isCatalogRemarksFieldRow(row)) continue;
    const paired = findPairedRemarksRow(sectionRows, row) ?? null;
    index += 1;
    out.push({
      index,
      value: row,
      remarks: paired,
      remarksToken: paired?.token ?? catalogRemarksTokenForField(row),
    });
  }
  return out;
}

export type CatalogParticularsTableGroup = {
  srNo: number;
  /** Accordion title from the particulars cell (first line). */
  title: string;
  /** Non-remarks `{{TOKEN}}`s in document order for this Sr No. */
  valueTokens: string[];
};

export type CatalogParticularsTableLayout = {
  groups: CatalogParticularsTableGroup[];
  /** `{{TOKEN}}` → Sr No (value + remarks tokens). */
  tokenSrNo: Record<string, number>;
  /** `{{TOKEN}}` → particulars label from the HTML row that contains the token. */
  tokenParticulars: Record<string, string>;
  /** `{{TOKEN}}` → reference / clause text from the HTML row. */
  tokenReference: Record<string, string>;
  /** True when the template table has a Reference column. */
  hasReferenceColumn: boolean;
  /** False for Particulars|Details tables with no Remarks column. */
  hasRemarksColumn: boolean;
};

const MUSTACHE_TOKEN_RE = /\{\{[A-Za-z0-9_]+\}\}/g;

function extractMustacheTokens(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(MUSTACHE_TOKEN_RE)) {
    out.push(match[0]);
  }
  return out;
}

function collapseParticularsLabel(raw: string): string {
  const line =
    raw
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .split(/(?<=[.?!])\s+|:\s*/)[0] ?? raw;
  const cleaned = line.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 72) return cleaned || "Details";
  return `${cleaned.slice(0, 69).trim()}…`;
}

function normalizeCellText(raw: string): string {
  return raw.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function directCellElements(tr: Element): Element[] {
  return Array.from(tr.children).filter(
    (el) => el.tagName === "TD" || el.tagName === "TH"
  );
}

type ParticularsColumnMap = {
  sr: number | null;
  particulars: number | null;
  reference: number | null;
  value: number | null;
  remarks: number | null;
};

function mapParticularsTableColumns(table: Element): ParticularsColumnMap {
  const headRow =
    table.querySelector("thead tr") ?? table.querySelector("tr");
  const heads = headRow ? directCellElements(headRow) : [];
  const map: ParticularsColumnMap = {
    sr: null,
    particulars: null,
    reference: null,
    value: null,
    remarks: null,
  };
  let sawRemarksHeader = false;
  heads.forEach((cell, index) => {
    const t = normalizeCellText(cell.textContent ?? "").toLowerCase();
    if (map.sr == null && (t.includes("sr") || t === "no" || t.includes("sr no"))) {
      map.sr = index;
      return;
    }
    if (map.particulars == null && t.includes("particular")) {
      map.particulars = index;
      return;
    }
    if (map.reference == null && t.includes("reference")) {
      map.reference = index;
      return;
    }
    if (
      map.value == null &&
      (t.includes("to be filled") ||
        t.includes("filled by") ||
        (t.includes("architect") && t.includes("fill")) ||
        // MahaRERA finance: Particulars | Details
        t === "details" ||
        t.includes("details to be") ||
        t.startsWith("detail") ||
        // Quarterly Form 2/3: Particulars | Amount / Estimated Cost
        t.includes("estimated cost") ||
        t.includes("actual cost") ||
        (t.includes("amount") && !t.includes("remark")))
    ) {
      map.value = index;
      return;
    }
    if (map.remarks == null && t.includes("remark")) {
      sawRemarksHeader = true;
      map.remarks = index;
    }
  });
  // Fallbacks for CFO-like 5-col tables when headers are sparse.
  if (map.particulars == null && heads.length >= 2) map.particulars = 1;
  if (map.reference == null && heads.length >= 5) map.reference = 2;
  if (map.value == null && heads.length >= 4) {
    map.value = map.remarks != null ? map.remarks - 1 : heads.length - 2;
  }
  // Only invent a Remarks column when the header actually names one (or CFO 4+/5-col).
  if (map.remarks == null && sawRemarksHeader) {
    map.remarks = heads.length - 1;
  } else if (map.remarks == null && heads.length >= 4 && map.value != null) {
    // Classic CFO: last col is Remarks when a fill column was already identified.
    const last = heads.length - 1;
    if (last !== map.value && last !== map.particulars && last !== map.sr) {
      map.remarks = last;
    }
  }
  // 3-col Particulars | Details: if value still unset, use last non-particulars cell.
  if (map.value == null && map.particulars != null && heads.length >= 3) {
    for (let i = heads.length - 1; i >= 0; i -= 1) {
      if (i === map.sr || i === map.particulars || i === map.reference) continue;
      map.value = i;
      break;
    }
  }
  return map;
}

function cellAt(cells: Element[], index: number | null): Element | null {
  if (index == null || index < 0 || index >= cells.length) return null;
  return cells[index] ?? null;
}

/**
 * True for architect fill-in forms (CFO-style), not fee/rate schedules.
 * Fee letters often have Sr + Particulars + Remarks + Rate/Amount — those must not
 * trigger the Particulars | Input | Remarks letter-field UI.
 */
function isParticularsFormTable(table: Element): boolean {
  if (table.classList.contains("fee-table")) return false;
  const head = (
    table.querySelector("thead")?.textContent ??
    table.querySelector("tr")?.textContent ??
    ""
  ).toLowerCase();
  // Calculation / tariff tables (fee letters, etc.)
  if (
    (head.includes("rate") || head.includes("₹") || head.includes("rs.")) &&
    (head.includes("amount") || head.includes("area"))
  ) {
    return false;
  }
  const hasParticulars = head.includes("particular");
  const hasRemarks = head.includes("remark");
  const hasFillByArchitect =
    head.includes("to be filled") || head.includes("filled by architect");
  const hasDetailsFill =
    /\bdetails\b/.test(head) && !head.includes("particulars details");
  const hasReference = /\breference\b/.test(head);
  const hasSrMarkedCells = Boolean(table.querySelector("td.sr, th.sr"));
  // CFO form: Particulars + Remarks + (fill column | reference | td.sr markers)
  if (
    hasParticulars &&
    hasRemarks &&
    (hasFillByArchitect || hasReference || hasSrMarkedCells)
  ) {
    return true;
  }
  // MahaRERA finance: Particulars + Details / To be filled (no Remarks).
  // Do not use td.sr / Amount alone — Quarterly Form 2/3 cost tables must stay
  // token grids (same left-pane TABLE UI as Form 1).
  if (
    hasParticulars &&
    !hasRemarks &&
    (hasFillByArchitect || hasDetailsFill)
  ) {
    return true;
  }
  return false;
}

function parseSrNoFromCell(cell: Element | null | undefined): number | null {
  if (!cell) return null;
  const dataIdx = cell.getAttribute("data-sr-index");
  if (dataIdx && /^\d{1,4}$/.test(dataIdx)) {
    const n = Number(dataIdx);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const text = (cell.textContent ?? "").replace(/\s+/g, " ").trim();
  if (/^\d{1,3}$/.test(text)) {
    const n = Number(text);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

function findSrCell(tr: Element, cells: Element[]): Element | null {
  const marked = tr.querySelector(":scope > td.sr, :scope > th.sr");
  if (marked) return marked;
  if (!cells.length) return null;
  const first = cells[0];
  return parseSrNoFromCell(first) != null ? first : null;
}

/**
 * Detect a Particulars / Sr / Remarks table in catalog HTML and build Sr-no groups
 * from row structure + `{{TOKEN}}`s. Returns null when no such table exists.
 */
export function parseCatalogParticularsTableLayout(
  html: string | null | undefined
): CatalogParticularsTableLayout | null {
  if (!html?.trim() || typeof DOMParser === "undefined") return null;
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(html, "text/html");
  } catch {
    return null;
  }
  const table = Array.from(doc.querySelectorAll("table")).find(isParticularsFormTable);
  if (!table) return null;
  const columns = mapParticularsTableColumns(table);
  const bodyRows = Array.from(
    (table.querySelector("tbody") ?? table).querySelectorAll(":scope > tr")
  ).filter((tr) => !tr.closest("thead") && tr.querySelector("td, th"));

  type Draft = {
    srNo: number;
    title: string;
    valueTokens: string[];
    tokenParticulars: Record<string, string>;
    tokenReference: Record<string, string>;
  };
  const drafts: Draft[] = [];
  let current: Draft | null = null;

  const flush = () => {
    if (!current) return;
    if (current.valueTokens.length > 0 || Object.keys(current.tokenParticulars).length > 0) {
      drafts.push(current);
    }
    current = null;
  };

  for (const tr of bodyRows) {
    const cells = directCellElements(tr);
    if (!cells.length) continue;
    const srCell = findSrCell(tr, cells);
    const srNo = parseSrNoFromCell(srCell);
    // Continuation rows omit the Sr cell when rowspan is used — remap column indices.
    // Empty Sr cells on flattened continuation rows still occupy column 0.
    const colShift =
      srNo == null &&
      srCell == null &&
      columns.sr != null &&
      columns.particulars === 1
        ? 1
        : 0;
    const idx = (absolute: number | null): number | null => {
      if (absolute == null) return null;
      if (colShift === 0) return absolute;
      if (columns.sr != null && absolute === columns.sr) return null;
      return Math.max(0, absolute - colShift);
    };

    if (srNo != null) {
      flush();
      const particularsCell =
        cellAt(cells, columns.particulars) ??
        cellAt(cells, (columns.sr ?? 0) + 1) ??
        cells[1] ??
        cells[0];
      current = {
        srNo,
        title: collapseParticularsLabel(particularsCell?.textContent ?? `Item ${srNo}`),
        valueTokens: [],
        tokenParticulars: {},
        tokenReference: {},
      };
    }
    if (!current) continue;

    const particularsCell =
      cellAt(cells, idx(columns.particulars)) ??
      (srNo != null ? cellAt(cells, (columns.sr ?? 0) + 1) : cells[0]);
    const referenceCell = cellAt(cells, idx(columns.reference));
    const valueCell = cellAt(cells, idx(columns.value));
    const remarksCell = cellAt(cells, idx(columns.remarks));
    const rowParticulars = collapseParticularsLabel(
      particularsCell?.textContent ?? current.title
    );
    const rowReference = normalizeCellText(referenceCell?.textContent ?? "");

    const tokenSources: Element[] = [];
    for (const cell of [valueCell, remarksCell, ...cells]) {
      if (!cell) continue;
      if (srCell && cell === srCell) continue;
      if (particularsCell && cell === particularsCell) continue;
      if (referenceCell && cell === referenceCell) continue;
      if ((cell.innerHTML || "").includes("{{") && !tokenSources.includes(cell)) {
        tokenSources.push(cell);
      }
    }
    const orderedTokens: string[] = [];
    const seen = new Set<string>();
    for (const cell of tokenSources) {
      const isRemarksCol = remarksCell != null && cell === remarksCell;
      for (const token of extractMustacheTokens(cell.innerHTML || "")) {
        if (seen.has(token)) continue;
        seen.add(token);
        current.tokenParticulars[token] = rowParticulars;
        if (rowReference) current.tokenReference[token] = rowReference;
        if (!isRemarksCol && !/_REMARKS\}\}?$/i.test(token)) {
          orderedTokens.push(token);
        }
      }
    }
    if (!orderedTokens.length) {
      for (const token of extractMustacheTokens(valueCell?.innerHTML || tr.innerHTML || "")) {
        if (seen.has(token)) continue;
        seen.add(token);
        current.tokenParticulars[token] = rowParticulars;
        if (rowReference) current.tokenReference[token] = rowReference;
        if (!/_REMARKS\}\}?$/i.test(token)) orderedTokens.push(token);
      }
    }
    for (const token of orderedTokens) {
      if (!current.valueTokens.includes(token)) current.valueTokens.push(token);
    }
  }
  flush();

  if (!drafts.length) return null;

  const tokenSrNo: Record<string, number> = {};
  const tokenParticulars: Record<string, string> = {};
  const tokenReference: Record<string, string> = {};
  const groups: CatalogParticularsTableGroup[] = drafts.map((d) => {
    for (const [token, label] of Object.entries(d.tokenParticulars)) {
      tokenSrNo[token] = d.srNo;
      if (!tokenParticulars[token]) tokenParticulars[token] = label;
    }
    for (const [token, ref] of Object.entries(d.tokenReference)) {
      if (!tokenReference[token]) tokenReference[token] = ref;
    }
    for (const token of d.valueTokens) {
      tokenSrNo[token] = d.srNo;
    }
    return {
      srNo: d.srNo,
      title: d.title,
      valueTokens: d.valueTokens,
    };
  });

  return {
    groups,
    tokenSrNo,
    tokenParticulars,
    tokenReference,
    hasReferenceColumn: columns.reference != null,
    hasRemarksColumn: columns.remarks != null,
  };
}

/** True when template HTML contains a Particulars/Sr table layout. */
export function catalogDocumentUsesMirrorTableLetterFields(
  layout: CatalogParticularsTableLayout | null | undefined
): boolean {
  return Boolean(layout?.groups.length);
}

export type CatalogTokenGridLayout = {
  id: string;
  headers: string[];
  /** Body rows: one token (or null) per column. Extra cell tokens live in `rowCellTokens`. */
  rowTokens: (string | null)[][];
  /** All `{{TOKEN}}`s in each body cell (Remarks with Name/License/Mobile, …). */
  rowCellTokens?: string[][][];
  /** Plain text for non-token body cells (S.No., fixed labels, …). */
  rowStaticText: (string | null)[][];
  /** `{{TOKEN}}` → cell coordinates. */
  tokenCell: Record<string, { row: number; col: number }>;
  /** Optional title from a preceding `.section-head`. */
  titleHint: string | null;
  /**
   * True when every non-serial cell is a token and tokens share a numeric
   * row index (Partner ORG/STATUS tables). Form 1 task grids stay false.
   */
  repeatable: boolean;
  /** Per-column mustache with `#` = 1-based row index; null for serial/static cols. */
  rowPatterns: (string | null)[];
  /** Minimum visible rows from `data-repeatable-min-rows` (default 1). */
  minRows: number;
};

/** Draft / override key storing `Record<gridId, visibleRowCount>` as JSON. */
export const TOKEN_GRID_ROW_COUNTS_DRAFT_KEY = "__token_grid_row_counts__";

export function parseTokenGridRowCountsDraft(
  fieldValues: Record<string, string> | null | undefined
): Record<string, number> {
  const raw = fieldValues?.[TOKEN_GRID_ROW_COUNTS_DRAFT_KEY];
  if (!raw?.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const n = typeof value === "number" ? value : Number(value);
      if (Number.isFinite(n) && n >= 1) out[key] = Math.floor(n);
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeTokenGridRowCountsDraft(
  counts: Record<string, number>
): string {
  return JSON.stringify(counts);
}

/** Compact repeatable-grid meta for preview expand/trim when DOMParser is unavailable. */
export const TOKEN_GRID_REPEATABLE_META_DRAFT_KEY = "__token_grid_repeatable_meta__";

export type TokenGridRepeatableMeta = {
  id: string;
  rowPatterns: (string | null)[];
  templateRowCount: number;
  minRows: number;
};

/** Floor for repeatable grids; HTML `data-repeatable-min-rows` when set. */
export function repeatableGridMinRows(
  layout?: { minRows?: number | null } | null
): number {
  const n = Math.floor(Number(layout?.minRows ?? 1));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** Visible row count for a repeatable grid, never below its HTML/layout minimum. */
export function visibleRepeatableGridRowCount(
  layout: { id: string; minRows?: number | null },
  counts?: Record<string, number> | null
): number {
  const minRows = repeatableGridMinRows(layout);
  const raw = counts?.[layout.id];
  const n = typeof raw === "number" && Number.isFinite(raw) ? Math.floor(raw) : minRows;
  return Math.max(minRows, n);
}

function parseRepeatableMinRowsValue(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

function parseRepeatableMinRowsFromTableHtml(tableHtml: string): number {
  const match = tableHtml.match(
    /\bdata-repeatable-min-rows\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i
  );
  return parseRepeatableMinRowsValue(match?.[1] || match?.[2] || match?.[3]);
}

export function serializeTokenGridRepeatableMeta(
  layouts: CatalogTokenGridLayout[]
): string {
  const meta: TokenGridRepeatableMeta[] = layouts
    .filter((layout) => layout.repeatable)
    .map((layout) => ({
      id: layout.id,
      rowPatterns: layout.rowPatterns,
      templateRowCount: layout.rowTokens.length,
      minRows: repeatableGridMinRows(layout),
    }));
  return JSON.stringify(meta);
}

export function parseTokenGridRepeatableMeta(
  fieldValues: Record<string, string> | null | undefined
): TokenGridRepeatableMeta[] {
  const raw = fieldValues?.[TOKEN_GRID_REPEATABLE_META_DRAFT_KEY];
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const row = item as Record<string, unknown>;
        const id = typeof row.id === "string" ? row.id : "";
        if (!id) return null;
        const rowPatterns = Array.isArray(row.rowPatterns)
          ? row.rowPatterns.map((p) => (typeof p === "string" ? p : null))
          : [];
        const templateRowCount = Math.max(
          1,
          Math.floor(Number(row.templateRowCount) || 1)
        );
        const minRows = parseRepeatableMinRowsValue(row.minRows);
        return { id, rowPatterns, templateRowCount, minRows };
      })
      .filter((item): item is TokenGridRepeatableMeta => item != null);
  } catch {
    return [];
  }
}

const TOKEN_GRID_INTERNAL_DRAFT_KEYS = new Set([
  TOKEN_GRID_ROW_COUNTS_DRAFT_KEY,
  TOKEN_GRID_REPEATABLE_META_DRAFT_KEY,
]);

/** Strip internal draft keys before applying overrides to preview field maps. */
export function omitTokenGridRowCountsDraftKey(
  overrides: Record<string, string> | null | undefined
): Record<string, string> {
  if (!overrides) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(overrides)) {
    if (TOKEN_GRID_INTERNAL_DRAFT_KEYS.has(key)) continue;
    out[key] = value;
  }
  return out;
}

/** True when key is session-only metadata, not a letter token. */
export function isTokenGridInternalDraftKey(key: string): boolean {
  return TOKEN_GRID_INTERNAL_DRAFT_KEYS.has(key);
}

export function tokenForRepeatableRow(
  pattern: string | null | undefined,
  rowIndex1Based: number
): string | null {
  if (!pattern || rowIndex1Based < 1) return null;
  return pattern.replace(/#/g, String(rowIndex1Based));
}

function isSerialStaticText(text: string | null | undefined): boolean {
  if (!text?.trim()) return true;
  return /^\d{1,4}$/.test(text.trim());
}

/**
 * Build `{{FOO_#_BAR}}` from two tokens that differ only by row index.
 */
function deriveTokenRowPattern(
  tokenRow0: string,
  tokenRow1: string,
  index0: number,
  index1: number
): string | null {
  const bare0 = tokenRow0.replace(/^\{\{|\}\}$/g, "");
  const bare1 = tokenRow1.replace(/^\{\{|\}\}$/g, "");
  if (!bare0 || !bare1) return null;
  // Try each numeric occurrence of index0 separately so PARTNER_1_ORG1 vs
  // PARTNER_1_ORG2 becomes PARTNER_1_ORG# (not PARTNER_#_ORG#).
  const indexStr = String(index0);
  const re = new RegExp(`(^|\\D)(${indexStr})(?!\\d)`, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(bare0)) !== null) {
    const digitStart = match.index + match[1].length;
    const patterned =
      bare0.slice(0, digitStart) + "#" + bare0.slice(digitStart + indexStr.length);
    if (patterned.replace(/#/g, String(index1)) === bare1) {
      return `{{${patterned}}}`;
    }
  }
  return null;
}

function analyzeRepeatableTokenGrid(
  rowTokens: (string | null)[][],
  rowStaticText: (string | null)[][]
): { repeatable: boolean; rowPatterns: (string | null)[] } {
  const colCount = rowTokens[0]?.length ?? 0;
  const empty = { repeatable: false, rowPatterns: Array.from({ length: colCount }, () => null) };
  if (rowTokens.length < 2 || colCount < 2) return empty;

  for (let r = 0; r < rowTokens.length; r += 1) {
    for (let c = 0; c < colCount; c += 1) {
      const token = rowTokens[r]?.[c] ?? null;
      const staticText = rowStaticText[r]?.[c] ?? null;
      if (token) continue;
      if (!isSerialStaticText(staticText)) return empty;
    }
  }

  const rowPatterns: (string | null)[] = [];
  for (let c = 0; c < colCount; c += 1) {
    const t0 = rowTokens[0]?.[c] ?? null;
    const t1 = rowTokens[1]?.[c] ?? null;
    if (!t0 || !t1) {
      rowPatterns.push(null);
      continue;
    }
    const pattern = deriveTokenRowPattern(t0, t1, 1, 2);
    if (!pattern) return empty;
    for (let r = 2; r < rowTokens.length; r += 1) {
      const expected = tokenForRepeatableRow(pattern, r + 1);
      if ((rowTokens[r]?.[c] ?? null) !== expected) return empty;
    }
    rowPatterns.push(pattern);
  }

  if (!rowPatterns.some(Boolean)) return empty;
  return { repeatable: true, rowPatterns };
}

export function inferVisibleRepeatableRowCount(
  layout: CatalogTokenGridLayout,
  values: Record<string, string> | null | undefined
): number {
  if (!layout.repeatable) return layout.rowTokens.length;
  const bag = values ?? {};
  let max = 0;
  const probeMax = Math.max(layout.rowTokens.length, 64);
  for (let i = 1; i <= probeMax; i += 1) {
    let any = false;
    for (const pattern of layout.rowPatterns) {
      const token = tokenForRepeatableRow(pattern, i);
      if (!token) continue;
      const bare = token.replace(/^\{\{|\}\}$/g, "");
      const raw = (bag[token] ?? bag[bare] ?? "").trim();
      if (raw) {
        any = true;
        break;
      }
    }
    if (any) max = i;
  }
  return Math.max(repeatableGridMinRows(layout), max);
}

function collapseHeaderLabel(raw: string): string {
  return raw.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Data grids with a real thead + multi-token body rows (NOCAS coordinates, poles, …).
 * Excludes meta/label-value tables and CFO Particulars/Remarks sheets.
 */
function isTokenGridTable(table: Element): boolean {
  if (table.classList.contains("fee-table")) return false;
  if (
    table.classList.contains("meta-table") ||
    table.classList.contains("label-value-table") ||
    table.classList.contains("subject-reference-table") ||
    table.classList.contains("subject-table") ||
    table.classList.contains("signature-table")
  ) {
    return false;
  }
  if (isParticularsFormTable(table)) return false;
  const headRow = table.querySelector("thead tr");
  if (!headRow) return false;
  const headers = directCellElements(headRow);
  if (headers.length < 2) return false;
  const bodyRows = Array.from(
    (table.querySelector("tbody") ?? table).querySelectorAll(":scope > tr")
  ).filter((tr) => !tr.closest("thead") && tr.querySelector("td"));
  // 3+ column sheets (Form 1 Table A) often have Sr + label + one token.
  // 2-column sheets still require 2+ tokens so label|value pairs stay Field|Value.
  const minTokensPerRow = headers.length >= 3 ? 1 : 2;
  let tokenRows = 0;
  for (const tr of bodyRows) {
    const cells = directCellElements(tr);
    const tokenCells = cells.filter(
      (cell) => extractMustacheTokens(cell.innerHTML || "").length > 0
    ).length;
    if (tokenCells >= minTokensPerRow) tokenRows += 1;
  }
  return tokenRows >= 1;
}

function titleHintBeforeTable(table: Element): string | null {
  let el: Element | null = table.previousElementSibling;
  while (el) {
    if (
      el.classList.contains("section-head") ||
      el.classList.contains("form-subtitle") ||
      el.tagName === "H2" ||
      el.tagName === "H3"
    ) {
      const text = collapseHeaderLabel(el.textContent ?? "");
      return text || null;
    }
    if (el.tagName === "TABLE" || el.tagName === "P" || el.tagName === "OL") break;
    el = el.previousElementSibling;
  }
  return null;
}

/**
 * Parse every multi-column token data table in catalog HTML.
 * Used so Letter fields mirror the document table (same headers, same cells).
 */
export function parseCatalogTokenGridLayouts(
  html: string | null | undefined
): CatalogTokenGridLayout[] {
  if (!html?.trim() || typeof DOMParser === "undefined") return [];
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(html, "text/html");
  } catch {
    return [];
  }
  const tables = Array.from(doc.querySelectorAll("table")).filter(isTokenGridTable);
  const layouts: CatalogTokenGridLayout[] = [];
  tables.forEach((table, tableIndex) => {
    const headRow = table.querySelector("thead tr");
    if (!headRow) return;
    const headerCells = directCellElements(headRow);
    const headers = headerCells.map((cell) =>
      collapseHeaderLabel(cell.textContent ?? `Column ${headerCells.indexOf(cell) + 1}`)
    );
    const colCount = headers.length;
    if (colCount < 2) return;
    const bodyRows = Array.from(
      (table.querySelector("tbody") ?? table).querySelectorAll(":scope > tr")
    ).filter((tr) => !tr.closest("thead") && tr.querySelector("td"));
    const rowTokens: (string | null)[][] = [];
    const rowCellTokens: string[][][] = [];
    const rowStaticText: (string | null)[][] = [];
    const tokenCell: Record<string, { row: number; col: number }> = {};
    bodyRows.forEach((tr) => {
      const cells = directCellElements(tr);
      const row: (string | null)[] = [];
      const cellTokenRow: string[][] = [];
      const staticRow: (string | null)[] = [];
      for (let col = 0; col < colCount; col += 1) {
        const cell = cells[col];
        const tokens = cell ? extractMustacheTokens(cell.innerHTML || "") : [];
        const token = tokens[0] ?? null;
        row.push(token);
        cellTokenRow.push(tokens);
        const plain = cell ? collapseHeaderLabel(cell.textContent ?? "") : "";
        staticRow.push(token ? null : plain || null);
        for (const cellToken of tokens) {
          if (tokenCell[cellToken] == null) {
            tokenCell[cellToken] = { row: rowTokens.length, col };
          }
        }
      }
      if (row.some(Boolean)) {
        rowTokens.push(row);
        rowCellTokens.push(cellTokenRow);
        rowStaticText.push(staticRow);
      }
    });
    if (!rowTokens.length || Object.keys(tokenCell).length < 2) return;
    const { repeatable, rowPatterns } = analyzeRepeatableTokenGrid(
      rowTokens,
      rowStaticText
    );
    layouts.push({
      id: `grid-${tableIndex}`,
      headers,
      rowTokens,
      rowCellTokens,
      rowStaticText,
      tokenCell,
      titleHint: titleHintBeforeTable(table),
      repeatable,
      rowPatterns,
      minRows: parseRepeatableMinRowsValue(
        table.getAttribute("data-repeatable-min-rows")
      ),
    });
  });
  return layouts;
}

export type CatalogStrikeOption = {
  id: string;
  label: string;
  fields: string[];
  dependsOnGroup?: string;
  dependsOnOption?: string;
};

export type CatalogStrikeGroup = {
  id: string;
  token: string | null;
  source: "choice" | "roster";
  options: CatalogStrikeOption[];
};

function htmlAttr(attrs: string, name: string): string {
  const match = attrs.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i"));
  return match?.[1]?.trim() ?? "";
}

function mustacheToken(bareOrToken: string): string {
  const bare = bareOrToken.replace(/^\{\{|\}\}$/g, "").trim();
  return bare ? `{{${bare}}}` : "";
}

/**
 * Strike-out groups from catalog HTML (`data-strike-group` / `data-strike-option`).
 * Choice groups store the kept option on a token; roster groups resolve from applicants.
 */
export function parseCatalogStrikeLayouts(
  html: string | null | undefined
): CatalogStrikeGroup[] {
  if (!html?.trim()) return [];
  const groups = new Map<string, CatalogStrikeGroup>();
  const tagRe = /<([a-zA-Z][\w:-]*)(\s[^>]*\bdata-strike-group\s*=\s*"[^"]+"[^>]*)>/g;
  for (const match of html.matchAll(tagRe)) {
    const attrs = match[2] ?? "";
    const groupId = htmlAttr(attrs, "data-strike-group");
    const optionId = htmlAttr(attrs, "data-strike-option");
    if (!groupId || !optionId) continue;
    const sourceRaw = htmlAttr(attrs, "data-strike-source").toLowerCase();
    const source: CatalogStrikeGroup["source"] =
      sourceRaw === "roster" ? "roster" : "choice";
    const tokenBare = htmlAttr(attrs, "data-strike-token");
    const depends = htmlAttr(attrs, "data-strike-depends");
    const [dependsOnGroup, dependsOnOption] = depends.includes(":")
      ? depends.split(":", 2)
      : ["", ""];
    const fields = htmlAttr(attrs, "data-strike-fields")
      .split(",")
      .map((part) => mustacheToken(part))
      .filter(Boolean);
    const label = htmlAttr(attrs, "data-strike-label") || optionId;
    let group = groups.get(groupId);
    if (!group) {
      group = {
        id: groupId,
        token: tokenBare ? mustacheToken(tokenBare) : null,
        source,
        options: [],
      };
      groups.set(groupId, group);
    }
    if (group.options.some((option) => option.id === optionId)) continue;
    group.options.push({
      id: optionId,
      label,
      fields,
      dependsOnGroup: dependsOnGroup || undefined,
      dependsOnOption: dependsOnOption || undefined,
    });
  }
  return [...groups.values()];
}

export function catalogStrikeChoiceTokenSet(
  layouts: CatalogStrikeGroup[]
): Set<string> {
  const tokens = new Set<string>();
  for (const group of layouts) {
    if (group.source !== "choice" || !group.token) continue;
    tokens.add(group.token);
    tokens.add(group.token.replace(/^\{\{|\}\}$/g, ""));
  }
  return tokens;
}

function strikeFieldValue(
  fields: Record<string, string | undefined> | null | undefined,
  token: string | null
): string {
  if (!token || !fields) return "";
  const bare = token.replace(/^\{\{|\}\}$/g, "");
  return String(fields[token] ?? fields[bare] ?? "").trim();
}

/** Tokens that belong to strike options the user did not keep. */
export function hiddenCatalogStrikeTokens(
  layouts: CatalogStrikeGroup[],
  fields: Record<string, string | undefined> | null | undefined
): Set<string> {
  const hidden = new Set<string>();
  const selectedByGroup = new Map<string, string>();
  for (const group of layouts) {
    if (group.source !== "choice") continue;
    selectedByGroup.set(group.id, strikeFieldValue(fields, group.token));
  }
  for (const group of layouts) {
    if (group.source !== "choice") continue;
    const selected = selectedByGroup.get(group.id) ?? "";
    const depends = group.options[0];
    const parentGroup = depends?.dependsOnGroup;
    const parentOption = depends?.dependsOnOption;
    const parentSelected = parentGroup
      ? selectedByGroup.get(parentGroup) ?? ""
      : "";
    const groupInactive =
      Boolean(parentGroup && parentOption) && parentSelected !== parentOption;
    if (groupInactive && group.token) {
      hidden.add(group.token);
      hidden.add(group.token.replace(/^\{\{|\}\}$/g, ""));
    }
    for (const option of group.options) {
      const keep = !groupInactive && selected !== "" && option.id === selected;
      if (keep) continue;
      if (!selected && !groupInactive) {
        // No choice yet: hide fill-ins until the user picks an option.
      }
      for (const token of option.fields) {
        hidden.add(token);
        hidden.add(token.replace(/^\{\{|\}\}$/g, ""));
      }
    }
  }
  return hidden;
}

function addClassToOpeningTag(openTag: string, className: string): string {
  if (new RegExp(`\\bclass\\s*=\\s*"[^"]*\\b${className}\\b`, "i").test(openTag)) {
    return openTag;
  }
  if (/\bclass\s*=\s*"/i.test(openTag)) {
    return openTag.replace(/\bclass\s*=\s*"/i, `class="${className} `);
  }
  return openTag.replace(/<([a-zA-Z][\w:-]*)/, `<$1 class="${className}"`);
}

/**
 * Strike unused `data-strike-option` nodes. Choice comes from field tokens;
 * roster groups keep Owner or Legally Authorized from the principal applicant.
 */
export function applyCatalogStrikeGroupsToHtml(
  html: string,
  fields: Record<string, string | undefined> | null | undefined,
  rosterRole: "Owner" | "Developer" | null | undefined
): string {
  const layouts = parseCatalogStrikeLayouts(html);
  if (!layouts.length) return html;
  const selectedByGroup = new Map<string, string>();
  for (const group of layouts) {
    if (group.source === "roster") {
      selectedByGroup.set(
        group.id,
        rosterRole === "Developer" ? "authorized" : "owner"
      );
      continue;
    }
    selectedByGroup.set(group.id, strikeFieldValue(fields, group.token));
  }
  return html.replace(
    /<([a-zA-Z][\w:-]*)(\s[^>]*\bdata-strike-group\s*=\s*"[^"]+"[^>]*)>/g,
    (openTag, _tag: string, attrs: string) => {
      const groupId = htmlAttr(attrs, "data-strike-group");
      const optionId = htmlAttr(attrs, "data-strike-option");
      const selected = selectedByGroup.get(groupId) ?? "";
      if (!selected || optionId === selected) return openTag;
      const group = layouts.find((item) => item.id === groupId);
      const option = group?.options.find((item) => item.id === optionId);
      if (
        option?.dependsOnGroup &&
        option.dependsOnOption &&
        (selectedByGroup.get(option.dependsOnGroup) ?? "") !== option.dependsOnOption
      ) {
        return addClassToOpeningTag(openTag, "struck");
      }
      return addClassToOpeningTag(openTag, "struck");
    }
  );
}

const UNUSED_STRIKE_FIELD_BLANK = "__";

function stripLetterTokenAttrs(attrs: string): string {
  return attrs
    .replace(/\s*data-letter-token\s*=\s*"[^"]*"/gi, "")
    .replace(/\s*class\s*=\s*"([^"]*)"/gi, (_full, cls: string) => {
      const next = cls
        .replace(/\bletter-token-hit\b/g, "")
        .replace(/\s+/g, " ")
        .trim();
      return next ? ` class="${next}"` : "";
    });
}

/**
 * Previous NOC fill-ins stay `__` until that option is kept.
 * Unused clauses keep `__` even if an old value was typed earlier.
 */
export function blankUnusedCatalogStrikeFieldsInHtml(
  html: string,
  fields: Record<string, string | undefined> | null | undefined
): string {
  const layouts = parseCatalogStrikeLayouts(html);
  if (!layouts.length) return html;
  const hidden = hiddenCatalogStrikeTokens(layouts, fields);
  const fillInBares = new Set<string>();
  for (const group of layouts) {
    if (group.source !== "choice") continue;
    for (const option of group.options) {
      for (const token of option.fields) {
        const bare = token.replace(/^\{\{|\}\}$/g, "").trim();
        if (bare) fillInBares.add(bare);
      }
    }
  }
  if (!fillInBares.size) return html;

  let out = html;
  for (const bare of fillInBares) {
    if (!hidden.has(bare) && !hidden.has(`{{${bare}}}`)) continue;
    const spanRe = new RegExp(
      `<span([^>]*\\bdata-letter-token\\s*=\\s*"${bare}"[^>]*)>[\\s\\S]*?<\\/span>`,
      "gi"
    );
    out = out.replace(spanRe, (_full, attrs: string) => {
      return `<span${stripLetterTokenAttrs(attrs)}>${UNUSED_STRIKE_FIELD_BLANK}</span>`;
    });
    out = out.split(`{{${bare}}}`).join(UNUSED_STRIKE_FIELD_BLANK);
  }
  return out;
}

function syntheticLetterFieldRow(
  token: string,
  value: string,
  sectionLabel: string | null
): CatalogLetterFieldRow {
  return {
    id: `synthetic:${token}`,
    token,
    legacyToken: null,
    label: token,
    value,
    required: false,
    uiGroup: "",
    sectionLabel,
    readOnly: false,
  };
}

function overrideValueForToken(
  overrides: Record<string, string> | null | undefined,
  token: string
): string {
  if (!overrides) return "";
  const bare = token.replace(/^\{\{|\}\}$/g, "");
  return overrides[token] ?? overrides[bare] ?? "";
}

function findLetterFieldRowByToken(
  rows: CatalogLetterFieldRow[],
  token: string | null
): CatalogLetterFieldRow | null {
  if (!token) return null;
  const bare = token.replace(/^\{\{|\}\}$/g, "");
  return (
    rows.find(
      (row) =>
        row.token === token ||
        row.token === `{{${bare}}}` ||
        row.token.replace(/^\{\{|\}\}$/g, "") === bare ||
        (row.legacyToken != null &&
          (row.legacyToken === bare || `{{${row.legacyToken}}}` === token))
    ) ?? null
  );
}

export type GroupCatalogTokenGridOptions = {
  rowCounts?: Record<string, number> | null;
  overrides?: Record<string, string> | null;
};

/**
 * Promote HTML token grids into table Letter-field sections; leftover rows stay Field|Value.
 * Repeatable grids honour `rowCounts` (default 1) and synthesize rows past the template.
 */
export function groupCatalogTokenGridFieldRows(
  rows: CatalogLetterFieldRow[],
  layouts: CatalogTokenGridLayout[],
  opts?: GroupCatalogTokenGridOptions
): CatalogLetterFieldSection[] {
  if (!rows.length && !layouts.some((l) => l.repeatable)) {
    return [];
  }
  if (!layouts.length) return groupCatalogLetterFieldRows(rows);

  const usedIds = new Set<string>();
  const sections: CatalogLetterFieldSection[] = [];
  const overrides = opts?.overrides ?? null;
  const rowCounts = opts?.rowCounts ?? null;

  for (const layout of layouts) {
    const titleHint = layout.titleHint || "Table";
    const templateCount = layout.rowTokens.length;
    const visibleCount = layout.repeatable
      ? visibleRepeatableGridRowCount(layout, rowCounts)
      : templateCount;

    const cells: (CatalogLetterFieldRow | null)[][] = [];
    const stackedCells: (CatalogLetterFieldRow[] | null)[][] = [];
    const staticCells: (string | null)[][] = [];
    const sectionLabelFallback =
      rows.find((row) => row.sectionLabel?.trim())?.sectionLabel?.trim() ||
      titleHint;

    const resolveGridField = (token: string): CatalogLetterFieldRow | null => {
      let field = findLetterFieldRowByToken(rows, token);
      if (!field && layout.repeatable) {
        field = syntheticLetterFieldRow(
          token,
          overrideValueForToken(overrides, token),
          sectionLabelFallback
        );
      } else if (field && overrides) {
        const ov = overrideValueForToken(overrides, token);
        if (ov !== "" || Object.prototype.hasOwnProperty.call(overrides, token)) {
          field = { ...field, value: overrideValueForToken(overrides, token) };
        }
      }
      if (field) usedIds.add(field.id);
      return field;
    };

    for (let r = 0; r < visibleCount; r += 1) {
      const rowIndex1 = r + 1;
      const cellRow: (CatalogLetterFieldRow | null)[] = [];
      const stackedRow: (CatalogLetterFieldRow[] | null)[] = [];
      const staticRow: (string | null)[] = [];
      for (let c = 0; c < layout.headers.length; c += 1) {
        let tokens: string[] = [];
        if (r < templateCount) {
          tokens = layout.rowCellTokens?.[r]?.[c] ?? [];
          if (!tokens.length) {
            const first = layout.rowTokens[r]?.[c] ?? null;
            if (first) tokens = [first];
          }
        } else if (layout.repeatable) {
          const token = tokenForRepeatableRow(layout.rowPatterns[c], rowIndex1);
          if (token) tokens = [token];
        }

        if (tokens.length) {
          const fields = tokens
            .map((token) => resolveGridField(token))
            .filter((field): field is CatalogLetterFieldRow => field != null);
          cellRow.push(fields[0] ?? null);
          stackedRow.push(fields.length ? fields : null);
          staticRow.push(null);
        } else {
          cellRow.push(null);
          stackedRow.push(null);
          // Serial column: always show 1..N for repeatable visible rows.
          const templateStatic = layout.rowStaticText[r]?.[c] ?? null;
          if (layout.repeatable && isSerialStaticText(templateStatic ?? "1")) {
            staticRow.push(String(rowIndex1));
          } else {
            staticRow.push(templateStatic);
          }
        }
      }
      cells.push(cellRow);
      stackedCells.push(stackedRow);
      staticCells.push(staticRow);
    }

    const flatRows = stackedCells
      .flat()
      .flatMap((fields) => fields ?? [])
      .filter((row): row is CatalogLetterFieldRow => row != null);
    // Repeatable grids still render with 1 empty row even when catalog rows missing.
    if (!flatRows.length && !layout.repeatable) continue;
    for (const row of flatRows) usedIds.add(row.id);
    const title =
      flatRows.find((row) => row.sectionLabel?.trim())?.sectionLabel?.trim() ||
      titleHint;
    // Hide template tokens for rows past visibleCount from leftover Field|Value lists.
    if (layout.repeatable) {
      for (let r = visibleCount; r < templateCount; r += 1) {
        const extra = layout.rowCellTokens?.[r]?.flat() ?? [];
        const tokens = [
          ...(layout.rowTokens[r] ?? []),
          ...extra,
        ];
        for (const token of tokens) {
          if (!token) continue;
          const field = findLetterFieldRowByToken(rows, token);
          if (field) usedIds.add(field.id);
        }
      }
    }
    sections.push({
      title,
      rows: flatRows,
      grid: {
        headers: layout.headers,
        cells,
        stackedCells,
        staticCells,
        gridId: layout.id,
        repeatable: layout.repeatable,
        rowPatterns: layout.rowPatterns,
        templateRowCount: templateCount,
        minRows: repeatableGridMinRows(layout),
      },
    });
  }

  const remaining = rows.filter((row) => !usedIds.has(row.id));
  if (remaining.length) {
    sections.push(...groupCatalogLetterFieldRows(remaining));
  }
  return sections;
}

/**
 * Shift override values after deleting repeatable row `deletedIndex1` (1-based).
 * Returns a patch of token → value (including cleared last-row tokens).
 */
export function shiftRepeatableGridOverridesAfterDelete(
  layout: CatalogTokenGridLayout,
  deletedIndex1: number,
  visibleCount: number,
  overrides: Record<string, string>
): Record<string, string> {
  const patch: Record<string, string> = {};
  if (!layout.repeatable || deletedIndex1 < 1 || deletedIndex1 > visibleCount) {
    return patch;
  }
  for (let i = deletedIndex1; i < visibleCount; i += 1) {
    for (const pattern of layout.rowPatterns) {
      const dest = tokenForRepeatableRow(pattern, i);
      const src = tokenForRepeatableRow(pattern, i + 1);
      if (!dest || !src) continue;
      const bareDest = dest.replace(/^\{\{|\}\}$/g, "");
      const bareSrc = src.replace(/^\{\{|\}\}$/g, "");
      const value = overrides[src] ?? overrides[bareSrc] ?? "";
      patch[dest] = value;
      patch[bareDest] = value;
    }
  }
  for (const pattern of layout.rowPatterns) {
    const last = tokenForRepeatableRow(pattern, visibleCount);
    if (!last) continue;
    const bare = last.replace(/^\{\{|\}\}$/g, "");
    patch[last] = "";
    patch[bare] = "";
  }
  return patch;
}

function rewriteRepeatableRowHtml(
  rowHtml: string,
  rowPatterns: (string | null)[],
  fromIndex: number,
  toIndex: number
): string {
  let next = rowHtml;
  rowPatterns.forEach((pattern) => {
    const fromToken = tokenForRepeatableRow(pattern, fromIndex);
    const toToken = tokenForRepeatableRow(pattern, toIndex);
    if (!fromToken || !toToken || fromToken === toToken) return;
    next = next.split(fromToken).join(toToken);
  });
  // Serial / Sr cells: replace lone digit text nodes carefully inside first cells.
  next = next.replace(
    /(<(?:td|th)\b[^>]*>)(\s*)(\d{1,4})(\s*)(<\/(?:td|th)>)/i,
    (_m, open: string, pre: string, digits: string, post: string, close: string) => {
      if (!isSerialStaticText(digits)) return `${open}${pre}${digits}${post}${close}`;
      return `${open}${pre}${toIndex}${post}${close}`;
    }
  );
  return next;
}

function isTokenGridTableHtml(tableHtml: string): boolean {
  if (/\bfee-table\b|\bmeta-table\b|\blabel-value-table\b|\bsubject-reference-table\b|\bsubject-table\b|\bsignature-table\b/i.test(
    tableHtml.slice(0, 400)
  )) {
    return false;
  }
  if (!/<thead\b/i.test(tableHtml)) return false;
  const headMatch = tableHtml.match(/<thead\b[^>]*>[\s\S]*?<\/thead>/i);
  if (!headMatch) return false;
  // Mirror isParticularsFormTable — finance Particulars|Details / Remarks sheets
  // are not token grids. Amount/Estimated Cost tables (Quarterly Form 2/3) stay grids.
  const headText = collapseHeaderLabel(
    headMatch[0].replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ")
  ).toLowerCase();
  if (
    headText.includes("particular") &&
    (/\bdetails\b/.test(headText) ||
      headText.includes("remark") ||
      headText.includes("to be filled"))
  ) {
    return false;
  }
  const headerCells = (headMatch[0].match(/<(?:th|td)\b/gi) || []).length;
  if (headerCells < 2) return false;
  const withoutThead = tableHtml.replace(/<thead\b[^>]*>[\s\S]*?<\/thead>/gi, "");
  const bodyRows = withoutThead.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  const dataRows = bodyRows.filter((row) => /<td\b/i.test(row));
  const minTokensPerRow = headerCells >= 3 ? 1 : 2;
  let tokenRows = 0;
  for (const row of dataRows) {
    const tokenCount = extractMustacheTokens(row).length;
    if (tokenCount >= minTokensPerRow) tokenRows += 1;
  }
  return tokenRows >= 1;
}

function extractTableBodyDataRows(tableHtml: string): {
  rows: string[];
  before: string;
  after: string;
  tbodyOpen: string | null;
} {
  const theadMatch = tableHtml.match(/<thead\b[^>]*>[\s\S]*?<\/thead>/i);
  const theadEnd = theadMatch
    ? (theadMatch.index ?? 0) + theadMatch[0].length
    : 0;
  const afterThead = tableHtml.slice(theadEnd);
  const tbodyOpenMatch = afterThead.match(/<tbody\b[^>]*>/i);
  let work = afterThead;
  let tbodyOpen: string | null = null;
  let prefix = tableHtml.slice(0, theadEnd);
  if (tbodyOpenMatch && tbodyOpenMatch.index != null) {
    tbodyOpen = tbodyOpenMatch[0];
    prefix += afterThead.slice(0, tbodyOpenMatch.index + tbodyOpen.length);
    work = afterThead.slice(tbodyOpenMatch.index + tbodyOpen.length);
  } else {
    prefix = tableHtml.slice(0, theadEnd);
    work = afterThead;
  }
  const rows: string[] = [];
  const rowRe = /<tr\b[^>]*>[\s\S]*?<\/tr>/gi;
  let match: RegExpExecArray | null;
  const consumed: { start: number; end: number; html: string }[] = [];
  while ((match = rowRe.exec(work)) !== null) {
    if (!/<td\b/i.test(match[0])) continue;
    consumed.push({
      start: match.index,
      end: match.index + match[0].length,
      html: match[0],
    });
    rows.push(match[0]);
  }
  if (!rows.length) {
    return { rows: [], before: tableHtml, after: "", tbodyOpen };
  }
  const first = consumed[0];
  const last = consumed[consumed.length - 1];
  const before = prefix + work.slice(0, first.start);
  const after = work.slice(last.end);
  return { rows, before, after, tbodyOpen };
}

function applyRepeatableCountsToTableHtml(
  tableHtml: string,
  layout: { rowPatterns: (string | null)[]; id: string },
  visibleCount: number
): string {
  const extracted = extractTableBodyDataRows(tableHtml);
  if (!extracted.rows.length) return tableHtml;
  const rows = [...extracted.rows];
  while (rows.length < visibleCount) {
    const fromIndex = rows.length;
    const toIndex = rows.length + 1;
    const clone = rewriteRepeatableRowHtml(
      rows[rows.length - 1],
      layout.rowPatterns,
      fromIndex,
      toIndex
    );
    rows.push(clone);
  }
  const kept = rows.slice(0, visibleCount).map((row, idx) =>
    rewriteRepeatableRowHtml(row, layout.rowPatterns, idx + 1, idx + 1).replace(
      /(<(?:td|th)\b[^>]*>)(\s*)(\d{1,4})(\s*)(<\/(?:td|th)>)/i,
      (_m, open: string, pre: string, digits: string, post: string, close: string) => {
        if (!isSerialStaticText(digits)) return `${open}${pre}${digits}${post}${close}`;
        // Only renumber when this column has no token pattern (serial col).
        return `${open}${pre}${idx + 1}${post}${close}`;
      }
    )
  );
  // Prefer rewriting serial only on columns without patterns — rewriteRepeatableRowHtml
  // already handles token swaps; force Sr on first numeric cell for kept rows:
  const renumbered = kept.map((row, idx) => {
    let done = false;
    return row.replace(
      /(<(?:td|th)\b[^>]*>)(\s*)(\d{1,4})(\s*)(<\/(?:td|th)>)/i,
      (full, open: string, pre: string, digits: string, post: string, close: string) => {
        if (done || !isSerialStaticText(digits)) return full;
        // Skip if this cell also contains a mustache token.
        if (/\{\{[A-Z0-9_]+\}\}/.test(full)) return full;
        done = true;
        return `${open}${pre}${idx + 1}${post}${close}`;
      }
    );
  });
  return `${extracted.before}${renumbered.join("")}${extracted.after}`;
}

/**
 * Expand / trim repeatable token-grid tables in catalog HTML to match visible counts.
 * Call before mustache replacement. Works in browser (DOMParser) and Node (string).
 * Layouts must be from the same HTML parse order (`grid-0`, `grid-1`, …).
 */
export function applyRepeatableTokenGridRowCountsToHtml(
  html: string,
  layouts: Array<
    Pick<CatalogTokenGridLayout, "id" | "repeatable" | "rowPatterns"> & {
      rowTokens?: (string | null)[][];
      minRows?: number;
    }
  >,
  counts: Record<string, number> | null | undefined
): string {
  if (!html?.trim()) return html;
  const repeatable = layouts.filter((l) => l.repeatable);
  if (!repeatable.length) return html;

  if (typeof DOMParser !== "undefined") {
    let doc: Document;
    try {
      doc = new DOMParser().parseFromString(html, "text/html");
    } catch {
      return applyRepeatableTokenGridRowCountsToHtmlString(html, layouts, counts);
    }
    const tables = Array.from(doc.querySelectorAll("table")).filter(isTokenGridTable);
    tables.forEach((table, tableIndex) => {
      const layout = layouts.find((l) => l.id === `grid-${tableIndex}`);
      if (!layout?.repeatable) return;
      const minRows = Math.max(
        repeatableGridMinRows(layout),
        parseRepeatableMinRowsValue(table.getAttribute("data-repeatable-min-rows"))
      );
      const visibleCount = visibleRepeatableGridRowCount(
        { id: layout.id, minRows },
        counts
      );
      const tbody = table.querySelector("tbody") ?? table;
      const bodyRows = Array.from(tbody.querySelectorAll(":scope > tr")).filter(
        (tr) => !tr.closest("thead") && tr.querySelector("td")
      );
      if (!bodyRows.length) return;

      while (bodyRows.length < visibleCount) {
        const templateRow = bodyRows[bodyRows.length - 1];
        const nextIndex = bodyRows.length + 1;
        const clone = templateRow.cloneNode(true) as Element;
        const cells = directCellElements(clone);
        cells.forEach((cell, col) => {
          const pattern = layout.rowPatterns[col];
          const nextToken = tokenForRepeatableRow(pattern, nextIndex);
          if (nextToken) {
            const htmlCell = cell.innerHTML || "";
            const prevToken =
              extractMustacheTokens(htmlCell)[0] ||
              tokenForRepeatableRow(pattern, nextIndex - 1) ||
              "";
            if (prevToken) {
              cell.innerHTML = htmlCell.split(prevToken).join(nextToken);
            } else {
              cell.innerHTML = `<span class="value-bold">${nextToken}</span>`;
            }
          } else if (isSerialStaticText(collapseHeaderLabel(cell.textContent ?? ""))) {
            cell.textContent = String(nextIndex);
            if (cell instanceof HTMLElement) {
              cell.setAttribute("data-sr-index", String(nextIndex));
            }
          }
        });
        tbody.appendChild(clone);
        bodyRows.push(clone);
      }

      for (let i = bodyRows.length - 1; i >= visibleCount; i -= 1) {
        bodyRows[i]?.remove();
      }
      const kept = Array.from(tbody.querySelectorAll(":scope > tr")).filter(
        (tr) => !tr.closest("thead") && tr.querySelector("td")
      );
      kept.forEach((tr, idx) => {
        const cells = directCellElements(tr);
        cells.forEach((cell, col) => {
          if (layout.rowPatterns[col]) return;
          if (isSerialStaticText(collapseHeaderLabel(cell.textContent ?? ""))) {
            cell.textContent = String(idx + 1);
          }
        });
      });
    });

    const root = doc.documentElement;
    if (root?.outerHTML) {
      const hasDoctype = /^\s*<!doctype/i.test(html);
      return `${hasDoctype ? "<!DOCTYPE html>\n" : ""}${root.outerHTML}`;
    }
    return doc.body?.innerHTML ?? html;
  }

  return applyRepeatableTokenGridRowCountsToHtmlString(html, layouts, counts);
}

function applyRepeatableTokenGridRowCountsToHtmlString(
  html: string,
  layouts: Array<
    Pick<CatalogTokenGridLayout, "id" | "repeatable" | "rowPatterns"> & {
      minRows?: number;
    }
  >,
  counts: Record<string, number> | null | undefined
): string {
  const tableRe = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  let gridIndex = -1;
  return html.replace(tableRe, (tableHtml) => {
    if (!isTokenGridTableHtml(tableHtml)) return tableHtml;
    gridIndex += 1;
    const layout = layouts.find((l) => l.id === `grid-${gridIndex}`);
    if (!layout?.repeatable) return tableHtml;
    const minRows = Math.max(
      repeatableGridMinRows(layout),
      parseRepeatableMinRowsFromTableHtml(tableHtml)
    );
    const visibleCount = visibleRepeatableGridRowCount(
      { id: layout.id, minRows },
      counts
    );
    return applyRepeatableCountsToTableHtml(tableHtml, layout, visibleCount);
  });
}

/**
 * Node-safe: detect repeatable grids + rowPatterns from HTML when the client
 * has not yet sent `__token_grid_repeatable_meta__` (first preview race).
 */
export function parseRepeatableTokenGridMetaFromHtml(
  html: string
): TokenGridRepeatableMeta[] {
  if (!html?.trim()) return [];
  const tableRe = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  const meta: TokenGridRepeatableMeta[] = [];
  let gridIndex = -1;
  let match: RegExpExecArray | null;
  while ((match = tableRe.exec(html)) !== null) {
    const tableHtml = match[0];
    if (!isTokenGridTableHtml(tableHtml)) continue;
    gridIndex += 1;
    const headMatch = tableHtml.match(/<thead\b[^>]*>[\s\S]*?<\/thead>/i);
    if (!headMatch) continue;
    const headerCells = (headMatch[0].match(/<(?:th|td)\b/gi) || []).length;
    if (headerCells < 2) continue;
    const withoutThead = tableHtml.replace(/<thead\b[^>]*>[\s\S]*?<\/thead>/gi, "");
    const bodyRows = (withoutThead.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || []).filter(
      (row) => /<td\b/i.test(row)
    );
    const rowTokens: (string | null)[][] = [];
    const rowStaticText: (string | null)[][] = [];
    for (const rowHtml of bodyRows) {
      const cellHtmls = rowHtml.match(/<(?:td|th)\b[^>]*>[\s\S]*?<\/(?:td|th)>/gi) || [];
      const tokens: (string | null)[] = [];
      const statics: (string | null)[] = [];
      for (let c = 0; c < headerCells; c += 1) {
        const cell = cellHtmls[c] || "";
        const found = extractMustacheTokens(cell)[0] ?? null;
        tokens.push(found);
        if (found) {
          statics.push(null);
        } else {
          const plain = collapseHeaderLabel(
            cell.replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ")
          );
          statics.push(plain || null);
        }
      }
      if (tokens.some(Boolean)) {
        rowTokens.push(tokens);
        rowStaticText.push(statics);
      }
    }
    if (rowTokens.length < 2) continue;
    const { repeatable, rowPatterns } = analyzeRepeatableTokenGrid(
      rowTokens,
      rowStaticText
    );
    if (!repeatable) continue;
    meta.push({
      id: `grid-${gridIndex}`,
      rowPatterns,
      templateRowCount: rowTokens.length,
      minRows: parseRepeatableMinRowsFromTableHtml(tableHtml),
    });
  }
  return meta;
}

/**
 * Apply counts using meta embedded in preview fields (Node-safe path).
 * Falls back to parsing the HTML when the client preview raced ahead of
 * letter-field grid setup (no meta yet) so unused template rows still trim.
 */
export function applyRepeatableTokenGridRowCountsFromPreviewFields(
  html: string,
  fields: Record<string, string | undefined> | null | undefined
): string {
  const counts = parseTokenGridRowCountsDraft(
    fields as Record<string, string> | null | undefined
  );
  let meta = parseTokenGridRepeatableMeta(
    fields as Record<string, string> | null | undefined
  );
  if (!meta.length) {
    meta = parseRepeatableTokenGridMetaFromHtml(html);
  }
  if (!meta.length) return html;
  const htmlMeta = parseRepeatableTokenGridMetaFromHtml(html);
  const layouts = meta.map((item) => {
    const fromHtml = htmlMeta.find((row) => row.id === item.id);
    return {
      id: item.id,
      repeatable: true as const,
      rowPatterns: item.rowPatterns,
      minRows: Math.max(
        repeatableGridMinRows(item),
        repeatableGridMinRows(fromHtml)
      ),
    };
  });
  // Missing count → layout minRows (1 unless HTML sets data-repeatable-min-rows).
  return applyRepeatableTokenGridRowCountsToHtml(html, layouts, counts);
}

function mirrorSrNoForLetterFieldRow(
  row: CatalogLetterFieldRow,
  layout: CatalogParticularsTableLayout
): number | null {
  if (layout.tokenSrNo[row.token] != null) return layout.tokenSrNo[row.token];
  if (row.legacyToken && layout.tokenSrNo[`{{${row.legacyToken}}}`] != null) {
    return layout.tokenSrNo[`{{${row.legacyToken}}}`];
  }
  const bare = row.token.replace(/^\{\{|\}\}$/g, "");
  if (layout.tokenSrNo[`{{${bare}}}`] != null) return layout.tokenSrNo[`{{${bare}}}`];
  return null;
}

/**
 * Group letter fields into one accordion per parsed document Sr No.
 * Unmapped tokens fall back to `section_label` grouping.
 */
export function groupCatalogMirrorTableFieldRows(
  rows: CatalogLetterFieldRow[],
  layout: CatalogParticularsTableLayout
): CatalogLetterFieldSection[] {
  if (!rows.length) return [];
  const titleBySr = new Map(layout.groups.map((g) => [g.srNo, g.title]));
  const orderBySr = new Map(
    layout.groups.map((g) => [g.srNo, new Map(g.valueTokens.map((t, i) => [t, i]))])
  );
  const buckets = new Map<number, CatalogLetterFieldRow[]>();
  const unmapped: CatalogLetterFieldRow[] = [];
  for (const row of rows) {
    const sr = mirrorSrNoForLetterFieldRow(row, layout);
    if (sr == null) {
      unmapped.push(row);
      continue;
    }
    const list = buckets.get(sr) ?? [];
    list.push(row);
    buckets.set(sr, list);
  }
  const sections: CatalogLetterFieldSection[] = [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([sr, sectionRows]) => {
      const order = orderBySr.get(sr);
      const sorted = [...sectionRows].sort((a, b) => {
        const ai = order?.get(a.token) ?? Number.MAX_SAFE_INTEGER;
        const bi = order?.get(b.token) ?? Number.MAX_SAFE_INTEGER;
        return ai - bi;
      });
      return {
        title: `${sr}. ${titleBySr.get(sr) ?? "Details"}`,
        rows: sorted,
        srNo: sr,
      };
    });
  if (unmapped.length) {
    sections.push(...groupCatalogLetterFieldRows(unmapped));
  }
  return sections;
}

/**
 * Prefer document particulars text when this token is the only value in that
 * HTML row. When several tokens share one particulars cell (e.g. firm + address
 * lines), keep catalog field labels so the left pane does not repeat the same
 * title on every line.
 */
export function particularsLabelForLetterFieldRow(
  row: CatalogLetterFieldRow,
  layout: CatalogParticularsTableLayout | null | undefined
): string {
  if (!layout) return row.label;
  const byToken = layout.tokenParticulars ?? {};
  const docLabel =
    byToken[row.token] ||
    byToken[`{{${row.token.replace(/^\{\{|\}\}$/g, "")}}}`] ||
    "";
  if (!docLabel) return row.label;
  const sharedCount = Object.values(byToken).filter((label) => label === docLabel).length;
  if (sharedCount > 1) return row.label;
  return docLabel;
}

/** Reference / clause text from the parsed particulars table row. */
export function referenceLabelForLetterFieldRow(
  row: CatalogLetterFieldRow,
  layout: CatalogParticularsTableLayout | null | undefined
): string {
  if (!layout) return "";
  const byToken = layout.tokenReference ?? {};
  return (
    byToken[row.token] ||
    byToken[`{{${row.token.replace(/^\{\{|\}\}$/g, "")}}}`] ||
    ""
  );
}

const templateHtmlByFile = new Map<string, Promise<string | null>>();

/** Load catalog template HTML from repo via API (for token scanning). */
export async function fetchCatalogTemplateHtmlForFields(
  htmlFileName: string | null | undefined
): Promise<string | null> {
  const file = htmlFileName?.trim() || "";
  if (!file) return null;
  const cached = templateHtmlByFile.get(file);
  if (cached) return cached;
  const pending = (async () => {
    try {
      const res = await fetch(
        `/api/application-template-html?file=${encodeURIComponent(file)}`
      );
      if (!res.ok) return null;
      return await res.text();
    } catch {
      return null;
    }
  })();
  templateHtmlByFile.set(file, pending);
  const html = await pending;
  if (html == null) templateHtmlByFile.delete(file);
  return html;
}

/**
 * Apply session overrides onto a preview field map.
 * Writes both `{{TOKEN}}` and legacy keys when the placeholder set is provided.
 */
export function applyCatalogFieldOverrides(
  formValues: Record<string, string | undefined>,
  overrides: Record<string, string> | null | undefined,
  placeholders?: CatalogLinkedPlaceholder[] | null
): void {
  if (!overrides) return;
  for (const [key, raw] of Object.entries(overrides)) {
    if (isTokenGridInternalDraftKey(key)) continue;
    formValues[key] = raw;
  }
  if (!placeholders?.length) return;
  for (const ph of placeholders) {
    const legacy = catalogPlaceholderLegacyKey(ph);
    const fromToken = overrides[ph.token];
    const fromLegacy = legacy ? overrides[legacy] : undefined;
    const fromLegacyDollar = ph.legacy_token ? overrides[ph.legacy_token] : undefined;
    const value = fromToken ?? fromLegacy ?? fromLegacyDollar;
    if (value === undefined) continue;
    formValues[ph.token] = value;
    if (legacy) formValues[legacy] = value;
    if (ph.legacy_token) formValues[ph.legacy_token] = value;
  }
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function mapTypeRow(row: Record<string, unknown>): ApplicationCatalogType {
  const id = String(row.id ?? "");
  const slug =
    typeof row.slug === "string" && row.slug.trim()
      ? row.slug.trim()
      : id;
  return {
    id,
    slug,
    department: String(row.department ?? ""),
    application_title: String(row.application_title ?? ""),
    description: String(row.description ?? ""),
    category:
      row.category === "appointment_letter" ? "appointment_letter" : "department_permission",
    applicant_type: typeof row.applicant_type === "string" ? row.applicant_type : null,
    planning_authorities: asStringArray(row.planning_authorities),
    requires_roster_match: Boolean(row.requires_roster_match),
    is_active: row.is_active !== false,
    sort_order: typeof row.sort_order === "number" ? row.sort_order : 100,
    icon_key: typeof row.icon_key === "string" && row.icon_key ? row.icon_key : "document",
  };
}

function mapDocumentRow(row: Record<string, unknown>): ApplicationCatalogDocument {
  const variant = row.letter_variant;
  const id = String(row.id ?? "");
  const slug =
    typeof row.slug === "string" && row.slug.trim()
      ? row.slug.trim()
      : id;
  rememberCatalogDocumentSlug(id, slug);
  const letterheadRaw =
    typeof row.letterhead_source === "string"
      ? row.letterhead_source.trim().toLowerCase()
      : "";
  const letterhead_source =
    letterheadRaw === "owner" ||
    letterheadRaw === "architect_or_ls" ||
    letterheadRaw === "consultant"
      ? letterheadRaw
      : null;
  return {
    id,
    slug,
    application_type_id: String(row.application_type_id ?? ""),
    category: String(row.category ?? ""),
    sub_category: typeof row.sub_category === "string" ? row.sub_category : null,
    html: typeof row.html === "string" && row.html.trim() ? row.html.trim() : null,
    sign: asStringArray(row.sign),
    letter_variant: variant === "acceptance" || variant === "appointment" ? variant : null,
    // Missing columns (pre-migration) keep current always-on preview behavior.
    show_letterhead: row.show_letterhead === undefined ? true : Boolean(row.show_letterhead),
    letterhead_source,
    show_qrcode: row.show_qrcode === undefined ? true : Boolean(row.show_qrcode),
    is_active: row.is_active !== false,
    sort_order: typeof row.sort_order === "number" ? row.sort_order : 100,
  };
}

/** Legacy templates with no catalog row keep letterhead on. */
export function catalogDocumentShowsLetterhead(
  doc?: ApplicationCatalogDocument | null
): boolean {
  return doc ? doc.show_letterhead : true;
}

/** Legacy templates with no catalog row keep saved-PDF QR on. */
export function catalogDocumentShowsQrcode(
  doc?: ApplicationCatalogDocument | null
): boolean {
  return doc ? doc.show_qrcode : true;
}

export type CatalogLetterheadSource = "owner" | "architect_or_ls" | "consultant";

/**
 * Whose letterhead image to use for this catalog document.
 * Prefers explicit `letterhead_source` from Supabase; falls back to sign[] when unset.
 */
/**
 * Roster role used to resolve consultant tokens (firm, name, reg. no.).
 * AAI Site Elevation is signed by the appointed Licensed Surveyor - NOCAS even though
 * the AAI NOC type has no applicant_type.
 */
export function catalogApplicantTypeForDocument(
  doc?: Pick<ApplicationCatalogDocument, "slug" | "html" | "category"> | null,
  fallback?: string | null
): string | null {
  const haystack = [doc?.slug, doc?.html, doc?.category].filter(Boolean).join(" ");
  if (/site_elevation_coordinates|site-elevation-coordinates/i.test(haystack)) {
    return NOCAS_SURVEYOR_TYPE;
  }
  const trimmed = fallback?.trim();
  return trimmed ? trimmed : null;
}

export function catalogDocumentLetterheadSource(
  doc?: ApplicationCatalogDocument | null
): CatalogLetterheadSource {
  if (!doc) return "owner";
  if (doc.letterhead_source === "owner") return "owner";
  if (doc.letterhead_source === "architect_or_ls") return "architect_or_ls";
  if (doc.letterhead_source === "consultant") return "consultant";

  // Legacy: infer from sign only (no letter_variant). Order matches migration backfill.
  const roles = doc.sign.map((item) => item.trim().toLowerCase());
  if (
    roles.some(
      (role) =>
        role === "architect_or_ls" ||
        role === "architect" ||
        role === "licensed surveyor" ||
        role === "ls"
    )
  ) {
    return "architect_or_ls";
  }
  if (roles.some((role) => role === "owner")) return "owner";
  if (roles.some((role) => role === "consultant")) return "consultant";
  return "owner";
}

/**
 * True when the document should use architect/consultant letterhead
 * (not the project owner's). Driven by letterhead_source when set.
 */
export function catalogDocumentPrefersConsultantLetterhead(
  doc?: ApplicationCatalogDocument | null
): boolean {
  const source = catalogDocumentLetterheadSource(doc);
  return source === "architect_or_ls" || source === "consultant";
}

function mapPlaceholderRow(row: Record<string, unknown>): ApplicationCatalogPlaceholder {
  return {
    id: String(row.id ?? ""),
    token: String(row.token ?? ""),
    legacy_token: typeof row.legacy_token === "string" ? row.legacy_token : null,
    label: String(row.label ?? ""),
    source_table: String(row.source_table ?? ""),
    source_column: typeof row.source_column === "string" ? row.source_column : null,
    ui_group: String(row.ui_group ?? "other"),
    is_active: row.is_active !== false,
  };
}

const TYPE_COLUMNS =
  "id, slug, department, application_title, description, category, applicant_type, planning_authorities, requires_roster_match, is_active, sort_order, icon_key";
const TYPE_COLUMNS_LEGACY =
  "id, department, application_title, description, category, applicant_type, planning_authorities, requires_roster_match, is_active, sort_order, icon_key";

const catalogTypesCache = new Map<string, Promise<ApplicationCatalogType[]>>();

export async function fetchApplicationCatalogTypes(
  client?: CatalogDb
): Promise<ApplicationCatalogType[]> {
  if (client) return loadApplicationCatalogTypes(client);
  const cached = catalogTypesCache.get("default");
  if (cached) return cached;
  const pending = loadApplicationCatalogTypes()
    .then((types) => {
      if (types.length === 0) catalogTypesCache.delete("default");
      return types;
    })
    .catch((err) => {
      catalogTypesCache.delete("default");
      throw err;
    });
  catalogTypesCache.set("default", pending);
  return pending;
}

async function loadApplicationCatalogTypes(
  client?: CatalogDb
): Promise<ApplicationCatalogType[]> {
  const db = await resolveClient(client);
  let { data, error } = await db
    .from("application_types")
    .select(TYPE_COLUMNS)
    .eq("is_active", true)
    .order("department")
    .order("sort_order");
  if (error) {
    const retry = await db
      .from("application_types")
      .select(TYPE_COLUMNS_LEGACY)
      .eq("is_active", true)
      .order("department")
      .order("sort_order");
    data = retry.data;
    error = retry.error;
  }

  if (error || !Array.isArray(data)) {
    console.warn("fetchApplicationCatalogTypes failed:", error?.message);
    return [];
  }
  return data.map((row) => mapTypeRow(row as Record<string, unknown>));
}

const catalogTypeByTitle = new Map<string, Promise<ApplicationCatalogType | null>>();
const catalogDocsByType = new Map<string, Promise<ApplicationCatalogDocument[]>>();
const placeholdersByType = new Map<string, Promise<CatalogLinkedPlaceholder[]>>();
const placeholdersByDocument = new Map<string, Promise<CatalogLinkedPlaceholder[]>>();

export async function fetchApplicationCatalogTypeByTitle(
  applicationTitle: string,
  client?: CatalogDb
): Promise<ApplicationCatalogType | null> {
  const title = applicationTitle.trim();
  if (!title) return null;
  const cacheKey = title.toLowerCase();
  const cached = catalogTypeByTitle.get(cacheKey);
  if (cached) return cached;
  const pending = loadApplicationCatalogTypeByTitle(title, client).then((type) => {
    if (!type) catalogTypeByTitle.delete(cacheKey);
    return type;
  });
  catalogTypeByTitle.set(cacheKey, pending);
  return pending;
}

async function loadApplicationCatalogTypeByTitle(
  title: string,
  client?: CatalogDb
): Promise<ApplicationCatalogType | null> {
  const db = await resolveClient(client);
  let { data, error } = await db
    .from("application_types")
    .select(TYPE_COLUMNS)
    .eq("is_active", true)
    .ilike("application_title", title)
    .maybeSingle();
  if (error) {
    const retry = await db
      .from("application_types")
      .select(TYPE_COLUMNS_LEGACY)
      .eq("is_active", true)
      .ilike("application_title", title)
      .maybeSingle();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) return null;
  return mapTypeRow(data as Record<string, unknown>);
}

async function selectDocumentsForType(
  db: CatalogDb,
  applicationTypeId: string,
  columns: string
) {
  return db
    .from("application_documents")
    .select(columns)
    .eq("application_type_id", applicationTypeId)
    .eq("is_active", true)
    .order("sort_order");
}

export async function fetchDocumentsForApplicationType(
  applicationTypeId: string,
  client?: CatalogDb
): Promise<ApplicationCatalogDocument[]> {
  const cached = catalogDocsByType.get(applicationTypeId);
  if (cached) return cached;
  const pending = loadDocumentsForApplicationType(applicationTypeId, client).then((docs) => {
    // An empty list is often "not migrated yet" or a request that could not see rows.
    // Do not pin that result for the life of the dev server.
    if (docs.length === 0) catalogDocsByType.delete(applicationTypeId);
    return docs;
  });
  catalogDocsByType.set(applicationTypeId, pending);
  return pending;
}

async function loadCatalogDocumentByIdOrSlug(
  documentId: string,
  client?: CatalogDb
): Promise<ApplicationCatalogDocument | null> {
  const db = await resolveClient(client);
  const id = documentId.trim();
  if (!id) return null;

  const selectOne = async (column: "id" | "slug", columns: string) =>
    db.from("application_documents").select(columns).eq(column, id).eq("is_active", true).maybeSingle();

  let { data, error } = await selectOne("id", DOCUMENT_COLUMNS);
  if (error || !data) {
    const bySlug = await selectOne("slug", DOCUMENT_COLUMNS);
    if (!bySlug.error && bySlug.data) {
      data = bySlug.data;
      error = null;
    } else if (error) {
      const legacy = await selectOne("id", DOCUMENT_COLUMNS_NO_LETTERHEAD_SOURCE);
      const legacySlug = legacy.error || !legacy.data
        ? await selectOne("slug", DOCUMENT_COLUMNS_NO_LETTERHEAD_SOURCE)
        : legacy;
      if (!legacySlug.error && legacySlug.data) {
        data = legacySlug.data;
        error = null;
      }
    }
  }
  if (error || !data) return null;
  return mapDocumentRow(data as Record<string, unknown>);
}

async function loadDocumentsForApplicationType(
  applicationTypeId: string,
  client?: CatalogDb
): Promise<ApplicationCatalogDocument[]> {
  const db = await resolveClient(client);
  let { data, error } = await selectDocumentsForType(db, applicationTypeId, DOCUMENT_COLUMNS);
  if (error) {
    // Column letterhead_source not migrated yet — keep show_letterhead/qrcode.
    const mid = await selectDocumentsForType(
      db,
      applicationTypeId,
      DOCUMENT_COLUMNS_NO_LETTERHEAD_SOURCE
    );
    if (!mid.error && Array.isArray(mid.data)) {
      data = mid.data;
      error = null;
    } else {
      const retry = await selectDocumentsForType(db, applicationTypeId, DOCUMENT_COLUMNS_LEGACY);
      data = retry.data;
      error = retry.error;
    }
  }
  if (error || !Array.isArray(data)) return [];
  return data.map((row) => mapDocumentRow(row as Record<string, unknown>));
}

function mapLinkedPlaceholderRows(data: unknown[]): CatalogLinkedPlaceholder[] {
  const rows: CatalogLinkedPlaceholder[] = [];
  for (const raw of data) {
    const rec = raw as Record<string, unknown>;
    const nested = rec.placeholders as Record<string, unknown> | Record<string, unknown>[] | null;
    const ph = Array.isArray(nested) ? nested[0] : nested;
    if (!ph || ph.is_active === false) continue;
    rows.push({
      ...mapPlaceholderRow(ph),
      required: rec.required !== false,
      sort_order: typeof rec.sort_order === "number" ? rec.sort_order : 100,
      sectionLabel: typeof rec.section_label === "string" ? rec.section_label.trim() || null : null,
    });
  }
  return rows;
}

export async function fetchPlaceholdersForApplicationType(
  applicationTypeId: string,
  client?: CatalogDb
): Promise<CatalogLinkedPlaceholder[]> {
  const cached = placeholdersByType.get(applicationTypeId);
  if (cached) return cached;
  const pending = loadPlaceholdersForApplicationType(applicationTypeId, client);
  placeholdersByType.set(applicationTypeId, pending);
  return pending;
}

async function loadPlaceholdersForApplicationType(
  applicationTypeId: string,
  client?: CatalogDb
): Promise<CatalogLinkedPlaceholder[]> {
  const db = await resolveClient(client);
  const { data, error } = await db
    .from("application_type_placeholders")
    .select(
      "required, sort_order, placeholders ( id, token, legacy_token, label, source_table, source_column, ui_group, is_active )"
    )
    .eq("application_type_id", applicationTypeId)
    .order("sort_order");

  if (error || !Array.isArray(data)) {
    console.warn("fetchPlaceholdersForApplicationType failed:", error?.message);
    return [];
  }
  return mapLinkedPlaceholderRows(data);
}

export async function fetchPlaceholdersForDocument(
  documentId: string,
  client?: CatalogDb
): Promise<CatalogLinkedPlaceholder[]> {
  const cached = placeholdersByDocument.get(documentId);
  if (cached) return cached;
  const pending = loadPlaceholdersForDocument(documentId, client);
  placeholdersByDocument.set(documentId, pending);
  return pending;
}

async function loadPlaceholdersForDocument(
  documentId: string,
  client?: CatalogDb
): Promise<CatalogLinkedPlaceholder[]> {
  const db = await resolveClient(client);
  const withSection = await db
    .from("application_document_placeholders")
    .select(
      "required, sort_order, section_label, placeholders ( id, token, legacy_token, label, source_table, source_column, ui_group, is_active )"
    )
    .eq("document_id", documentId)
    .order("sort_order");

  const missingSectionColumn = /section_label/i.test(withSection.error?.message ?? "");
  const { data, error } = missingSectionColumn
    ? await db
        .from("application_document_placeholders")
        .select(
          "required, sort_order, placeholders ( id, token, legacy_token, label, source_table, source_column, ui_group, is_active )"
        )
        .eq("document_id", documentId)
        .order("sort_order")
    : withSection;

  if (error || !Array.isArray(data)) return [];
  return mapLinkedPlaceholderRows(data);
}

/** Type-level placeholders UNION document-only links (same master row is not duplicated). */
export async function fetchResolvedPlaceholdersForApplication(
  applicationTypeId: string,
  documentId?: string | null,
  client?: CatalogDb
): Promise<CatalogLinkedPlaceholder[]> {
  const [typeRows, docRows] = await Promise.all([
    fetchPlaceholdersForApplicationType(applicationTypeId, client),
    documentId
      ? fetchPlaceholdersForDocument(documentId, client)
      : Promise.resolve([] as CatalogLinkedPlaceholder[]),
  ]);
  const byId = new Map<string, CatalogLinkedPlaceholder>();
  for (const row of typeRows) byId.set(row.id, row);
  if (documentId) {
    for (const row of docRows) {
      const existing = byId.get(row.id);
      if (existing) {
        byId.set(row.id, {
          ...existing,
          required: existing.required || row.required,
          sort_order: Math.min(existing.sort_order, row.sort_order),
          sectionLabel: row.sectionLabel?.trim() || existing.sectionLabel || null,
        });
      } else {
        byId.set(row.id, row);
      }
    }
  }
  return [...byId.values()].sort(
    (a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label)
  );
}

export function catalogTypeVisibleForAuthority(
  type: ApplicationCatalogType,
  authorityId: string
): boolean {
  if (!type.planning_authorities.length) return true;
  return type.planning_authorities.includes(authorityId.trim().toLowerCase());
}

export function departmentsFromCatalog(
  types: ApplicationCatalogType[],
  authorityId: string
): string[] {
  const seen = new Set<string>();
  const departments: string[] = [];
  for (const type of types) {
    if (!catalogTypeVisibleForAuthority(type, authorityId)) continue;
    if (seen.has(type.department)) continue;
    seen.add(type.department);
    departments.push(type.department);
  }
  return departments.sort((a, b) => a.localeCompare(b));
}

export function typesForDepartment(
  types: ApplicationCatalogType[],
  department: string,
  authorityId: string
): ApplicationCatalogType[] {
  return types
    .filter(
      (type) =>
        type.department === department && catalogTypeVisibleForAuthority(type, authorityId)
    )
    .sort((a, b) => a.sort_order - b.sort_order || a.application_title.localeCompare(b.application_title));
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as JsonRecord;
}

function jsonPathValue(root: unknown, path: string): unknown {
  if (!path.trim()) return undefined;
  if (!path.includes("->>")) {
    const rec = asRecord(root);
    return rec ? rec[path] : undefined;
  }
  const [column, ...rest] = path.split("->>");
  const rec = asRecord(root);
  if (!rec) return undefined;
  let current: unknown = rec[column.trim()];
  for (const key of rest) {
    const nested = asRecord(current);
    if (!nested) return undefined;
    current = nested[key.trim()];
  }
  return current;
}

function stringifyCatalogValue(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) {
    return value
      .map((item) => (item == null ? "" : String(item).trim()))
      .filter(Boolean)
      .join(", ");
  }
  if (typeof value === "object") return "";
  return String(value).trim();
}

/** CFO form item 2: terrace height under 32 m is Low-Rise; 32 m and above is High-Rise. */
export function fireBuildingRiseFromHeight(heightRaw: unknown): string {
  const text = stringifyCatalogValue(heightRaw).replace(/,/g, "");
  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return "";
  const height = Number.parseFloat(match[0]);
  if (!Number.isFinite(height)) return "";
  return height < 32 ? "Low-Rise" : "High-Rise";
}

/** CFO form item 5: Building Details → Type, written as the NBC occupancy group. */
export function fireOccupancyGroupFromBuildingType(typeRaw: unknown): string {
  const text = stringifyCatalogValue(typeRaw);
  if (!text) return "";
  if (/^group\s+[a-z]\b/i.test(text)) return text;
  const key = text.toLowerCase().replace(/\s+/g, " ").trim();
  if (key === "residential") return "Group A Residential";
  if (key === "educational") return "Group B Educational";
  if (key === "institutional") return "Group C Institutional";
  if (key === "assembly") return "Group D Assembly";
  if (key === "business") return "Group E Business";
  if (key === "mercantile") return "Group F Mercantile";
  if (key === "industrial") return "Group G Industrial";
  if (key === "storage") return "Group H Storage";
  if (key === "hazardous") return "Group J Hazardous";
  if (key === "commercial") return "Group E Business / Group F Mercantile";
  if (key === "residential + commercial" || key === "mixed use") {
    return "Group A Residential / Group E Business / Group F Mercantile";
  }
  return text;
}

/** Fire documents: Gross Built-up Area comes from Building Details → Gross Construction Area. */
export function fireGrossConstructionAreaSqm(
  buildingDetails: { grossConstructionArea?: unknown } | null | undefined
): string {
  return stringifyCatalogValue(buildingDetails?.grossConstructionArea);
}

/** Indian grouping without ₹, with `/-` (e.g. `1,74,900/-`) for Fire fee table amounts. */
function formatFireFeeAmountInr(amount: number): string {
  if (!Number.isFinite(amount)) return "";
  const rounded = Math.round(amount);
  const s = String(Math.abs(rounded));
  let withCommas = s;
  if (s.length > 3) {
    const lastThree = s.slice(-3);
    const rest = s.slice(0, -3);
    withCommas = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + lastThree;
  }
  return `${rounded < 0 ? "-" : ""}${withCommas}/-`;
}

/** Fire fee amount for a gross construction area and a ₹/sq.m. rate. */
export function fireFeeAmountFromGrossArea(areaRaw: unknown, rate: number): string {
  const area = Number.parseFloat(stringifyCatalogValue(areaRaw).replace(/,/g, ""));
  if (!Number.isFinite(area) || area <= 0 || !Number.isFinite(rate)) return "";
  return formatFireFeeAmountInr(area * rate);
}

export type CatalogProjectSource = {
  title?: string | null;
  project_info?: JsonRecord | null;
  save_plot_details?: JsonRecord | null;
  building_details?: JsonRecord | null;
  applicant_details?: { applicants?: JsonRecord[] } | null;
  /** Session / auth COA expiry (ISO) when applicant rows omit it — fills `{{VALIDITY}}`. */
  consultant_coa_expiry?: string | null;
  /** Session / auth LBS expiry when applicant rows omit it. */
  consultant_lbs_expiry?: string | null;
  /** Architect / L.S. email (roster or auth) — Fire CFO form contact. */
  architect_email?: string | null;
  /** Architect / L.S. phone / alternate_phone (roster or auth) — Fire CFO form contact. */
  architect_mobile?: string | null;
  /**
   * Application `created_at` (ISO) → `{{APPOINTMENT_DATE}}` on consultant /
   * supervision memos (date the application was created).
   */
  application_created_at?: string | null;
  /** Profile metadata of the appointed Licensed Surveyor - NOCAS. */
  nocas_surveyor_meta?: JsonRecord | null;
  /** Profile metadata of the appointed Architect for this project. */
  nocas_architect_meta?: JsonRecord | null;
};

/** Format ISO / Date-parseable value as DD/MM/YYYY for catalog letter dates. */
export function formatCatalogDateDmy(value?: string | null): string {
  if (!value?.trim()) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    const m = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return m ? value.trim() : "";
  }
  const day = String(parsed.getDate()).padStart(2, "0");
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
}

/** Prefer Architect on the roster; else Licensed Surveyor. */
function findArchitectOrLsApplicant(
  applicants: JsonRecord[] | undefined
): JsonRecord | undefined {
  return (
    (findConsultantApplicantInList(applicants, "Architect") as JsonRecord | undefined) ||
    (findConsultantApplicantInList(applicants, "Licensed Surveyor") as
      | JsonRecord
      | undefined)
  );
}

/** Role title from project roster — never the combined "Architect/ Licensed Surveyor". */
export function resolveArchitectOrLsRoleLabel(
  applicants: JsonRecord[] | undefined
): string {
  if (findConsultantApplicantInList(applicants, "Architect")) return "Architect";
  if (findConsultantApplicantInList(applicants, "Licensed Surveyor")) {
    return "Licensed Surveyor";
  }
  return "";
}

function resolveArchitectOrLsRegLabel(applicants: JsonRecord[] | undefined): string {
  const role = resolveArchitectOrLsRoleLabel(applicants);
  if (role === "Licensed Surveyor") return "Reg. No.";
  if (role === "Architect") return "COA Reg. No.";
  return "";
}

function pickApplicant(
  applicants: JsonRecord[] | undefined,
  applicantType: string | null,
  owner: boolean
): JsonRecord | undefined {
  if (!applicants?.length) return undefined;
  if (owner) {
    return applicants.find((row) => {
      const t = String(row.applicantType ?? row.applicant_type ?? "").toLowerCase();
      return t.includes("owner") || t.includes("developer");
    });
  }
  if (!applicantType) return undefined;
  const needle = applicantType.trim().toLowerCase();
  return applicants.find((row) => {
    const t = String(row.applicantType ?? row.applicant_type ?? "").toLowerCase();
    if (isNocasSurveyorType(t) || isNocasSurveyorType(needle)) {
      return isNocasSurveyorType(t) && isNocasSurveyorType(needle);
    }
    return t === needle || t.includes(needle);
  });
}

function resolveConsultantNameByPlaceholderId(
  placeholderId: string,
  applicants: JsonRecord[] | undefined
): string | null {
  const roleType = CONSULTANT_NAME_PLACEHOLDER_TEMPLATE_TYPE[placeholderId];
  const roleKeywords = CONSULTANT_NAME_PLACEHOLDER_KEYWORDS[placeholderId];
  let row: JsonRecord | undefined;
  if (roleType) {
    row = findConsultantApplicantInList(applicants, roleType) as JsonRecord | undefined;
  } else if (roleKeywords?.length) {
    row = applicants?.find((a) => {
      const t = String(a.applicantType ?? a.applicant_type ?? "").toLowerCase();
      return roleKeywords.some((kw) => t.includes(kw));
    });
  } else {
    return null;
  }
  return row ? stringifyCatalogValue(row.name) : "";
}

/** NOCAS Site Elevation surveyor tokens filled from the appointed Licensed Surveyor - NOCAS. */
export const NOCAS_SURVEYOR_TOKENS = [
  "{{NOCAS_SURVEYOR}}",
  "{{NOCAS_SURVEYOR_ADDRESS}}",
  "{{NOCAS_SURVEYOR_EMAIL}}",
  "{{NOCAS_SURVEYOR_MOBILE}}",
  "{{NOCAS_LICENSE_NO}}",
  "{{NOCAS_LICENSE_VALIDITY}}",
] as const;

type NocasSurveyorToken = (typeof NOCAS_SURVEYOR_TOKENS)[number];

export function isNocasSurveyorToken(token: string | null | undefined): token is NocasSurveyorToken {
  return (NOCAS_SURVEYOR_TOKENS as readonly string[]).includes(token ?? "");
}

/** First non-empty value; roster rows store "-" for missing data. */
function pickRosterText(...values: unknown[]): string {
  for (const value of values) {
    const text = stringifyCatalogValue(value);
    if (text && text !== "-") return text;
  }
  return "";
}

export function findNocasSurveyorApplicant(applicants: unknown): JsonRecord | null {
  return (findConsultantApplicantInList(applicants, NOCAS_SURVEYOR_TYPE) as JsonRecord | undefined) ?? null;
}

/** Appointed Architect on the project roster. */
export function findNocasArchitectApplicant(applicants: unknown): JsonRecord | null {
  return (findConsultantApplicantInList(applicants, "Architect") as JsonRecord | undefined) ?? null;
}

export const NOCAS_A1_AUTH_TOKENS = [
  "{{NOCAS_A1_AUTH_SALUTATION}}",
  "{{NOCAS_A1_AUTH_NAME}}",
  "{{NOCAS_A1_AUTH_ADDRESS}}",
  "{{NOCAS_A1_AUTH_MOBILE}}",
  "{{NOCAS_A1_AUTH_EMAIL}}",
] as const;

export type NocasA1AuthToken = (typeof NOCAS_A1_AUTH_TOKENS)[number];

export function isNocasA1AuthToken(
  token: string | null | undefined
): token is NocasA1AuthToken {
  return (NOCAS_A1_AUTH_TOKENS as readonly string[]).includes(token ?? "");
}

/** Undertaking 1A Witness 1 / Witness 2 — typed by hand, including line breaks. */
export function isNocasA1WitnessToken(token: string | null | undefined): boolean {
  const bare = String(token ?? "")
    .replace(/^\$|^\{\{|\}\}$/g, "")
    .trim()
    .toUpperCase();
  return bare === "NOCAS_A1_W1" || bare === "NOCAS_A1_W2";
}

/** Undertaking 1A authorised person: appointed Architect, profile filling roster gaps. */
export function nocasA1AuthFieldsFromArchitect(
  row: JsonRecord | null | undefined,
  meta?: JsonRecord | null
): Record<NocasA1AuthToken, string> {
  const empty = Object.fromEntries(NOCAS_A1_AUTH_TOKENS.map((token) => [token, ""])) as Record<
    NocasA1AuthToken,
    string
  >;
  if (!row && !meta) return empty;
  const profile = meta ?? {};
  const roster = row ?? {};
  return {
    "{{NOCAS_A1_AUTH_SALUTATION}}":
      normalizeSalutation(roster.salutation ?? roster.Salutation) ||
      normalizeSalutation(profile.salutation ?? profile.Salutation),
    "{{NOCAS_A1_AUTH_NAME}}": nocasSurveyorName(roster, profile),
    "{{NOCAS_A1_AUTH_ADDRESS}}":
      nocasSurveyorAddressLine(roster, profile) || nocasSurveyorAddressLine(profile),
    "{{NOCAS_A1_AUTH_MOBILE}}": pickRosterText(
      roster.contactNumber,
      roster.contact_number,
      roster.alternate_phone,
      roster.mobile,
      profile.alternate_phone,
      profile.mobile,
      profile.phone
    ),
    "{{NOCAS_A1_AUTH_EMAIL}}": pickRosterText(
      roster.email,
      roster.emailAddress,
      roster.email_address,
      profile.email
    ),
  };
}

export function nocasSurveyorUserId(row: JsonRecord | null | undefined): string {
  return row ? pickRosterText(row.user_id, row.userId) : "";
}

function nocasSurveyorAddressLine(
  rec: JsonRecord | null | undefined,
  fallback?: JsonRecord | null
): string {
  if (!rec) return "";
  let lines = [
    pickRosterText(rec.address_line1, rec.addressLine1),
    pickRosterText(rec.address_line2, rec.addressLine2),
    pickRosterText(rec.address_line3, rec.addressLine3),
  ];
  if (!lines.some(Boolean)) {
    const combined = pickRosterText(
      rec.address,
      rec.officeAddress,
      rec.office_address,
      rec.residentialAddress,
      rec.residential_address
    );
    lines = combined ? [combined.replace(/\s*\r?\n\s*/g, ", ")] : [];
  }
  if (!lines.some(Boolean)) return "";
  const { city, pincode } = pickCityPincodeFromRecord(rec);
  const spare = pickCityPincodeFromRecord(fallback);
  const safeCity = pickRosterText(city, spare.city);
  const safePin = pickRosterText(pincode, spare.pincode);
  const joined = lines.filter(Boolean).join(", ");
  const pinDigits = safePin.replace(/\D/g, "");
  const hasPin = Boolean(pinDigits) && joined.replace(/\s+/g, "").includes(pinDigits);
  const hasCity = Boolean(safeCity) && joined.toLowerCase().includes(safeCity.toLowerCase());
  const alreadyLocated = hasPin || (!pinDigits && hasCity);
  const resolved = resolveAddressLinesWithCityPincode(
    lines[0] ?? "",
    lines[1] ?? "",
    lines[2] ?? "",
    alreadyLocated ? "" : safeCity,
    alreadyLocated ? "" : safePin
  );
  return [resolved.line1, resolved.line2, resolved.line3]
    .map((line) => line.replace(/\s*\r?\n\s*/g, ", ").replace(/^-+|-+$/g, "").trim())
    .filter(Boolean)
    .join(", ");
}

/** City for Undertaking 1A Place, taken from the owner/developer address. */
function nocasA1PlaceFromOwner(
  applicants: JsonRecord[] | undefined,
  project: CatalogProjectSource | null | undefined
): string {
  const row = pickApplicant(applicants, null, true);
  const ownerCity = pickRosterText(pickCityPincodeFromRecord(row).city);
  if (ownerCity) return matchPlaceCityFromHaystack(ownerCity) || ownerCity;
  const fromOwnerAddress = matchPlaceCityFromHaystack(nocasSurveyorAddressLine(row));
  if (fromOwnerAddress) return fromOwnerAddress;
  return resolvePlaceFromProject(project);
}

/** Live profile name first; the roster `name` is a snapshot from when they were added. */
function nocasSurveyorName(row: JsonRecord, profile: JsonRecord): string {
  return pickRosterText(
    personNameFromApplicantRecord(profile),
    row.name,
    personNameFromApplicantRecord(row)
  );
}

function nocasSurveyorEntityName(row: JsonRecord, profile: JsonRecord): string {
  return pickRosterText(
    ...[profile, row].flatMap((rec) => [
      rec.entity_name,
      rec.entityName,
      rec.firm_name,
      rec.firmName,
      rec.company_name,
      rec.companyName,
    ])
  );
}

/** Closing "For {{CONSULTANT_FIRM}}," — firm name, or the surveyor's name when there is none. */
export function nocasSurveyorFirmFromApplicant(
  row: JsonRecord | null | undefined,
  meta?: JsonRecord | null
): string {
  if (!row) return "";
  const profile = meta ?? {};
  return nocasSurveyorEntityName(row, profile) || nocasSurveyorName(row, profile);
}

/** Put the surveyor's firm (entity_name) ahead of address lines 1–3. */
function nocasSurveyorAddressWithEntity(row: JsonRecord, profile: JsonRecord): string {
  const address = nocasSurveyorAddressLine(row, profile) || nocasSurveyorAddressLine(profile);
  if (!address) return "";
  const entityName = nocasSurveyorEntityName(row, profile).replace(/[,\s]+$/, "");
  if (!entityName) return address;
  const lowerAddress = address.toLowerCase();
  const lowerEntity = entityName.toLowerCase();
  if (lowerAddress === lowerEntity || lowerAddress.startsWith(`${lowerEntity},`)) return address;
  return `${entityName}, ${address}`;
}

/**
 * NOCAS surveyor values from the project's Licensed Surveyor - NOCAS roster row,
 * with that person's profile metadata filling any gaps.
 */
export function nocasSurveyorFieldsFromApplicant(
  row: JsonRecord | null | undefined,
  meta?: JsonRecord | null
): Record<NocasSurveyorToken, string> {
  if (!row) {
    return Object.fromEntries(NOCAS_SURVEYOR_TOKENS.map((token) => [token, ""])) as Record<
      NocasSurveyorToken,
      string
    >;
  }
  const profile = meta ?? {};
  const validity = pickRosterText(
    row.nocas_surveyor_license_validity,
    row.nocasSurveyorLicenseValidity,
    profile.nocas_surveyor_license_validity,
    profile.nocasSurveyorLicenseValidity
  );
  return {
    "{{NOCAS_SURVEYOR}}": nocasSurveyorName(row, profile),
    "{{NOCAS_SURVEYOR_ADDRESS}}": nocasSurveyorAddressWithEntity(row, profile),
    "{{NOCAS_SURVEYOR_EMAIL}}": pickRosterText(
      row.email,
      row.emailAddress,
      row.email_address,
      profile.email
    ),
    "{{NOCAS_SURVEYOR_MOBILE}}": pickRosterText(
      row.contactNumber,
      row.contact_number,
      row.alternate_phone,
      row.mobile,
      profile.alternate_phone,
      profile.mobile,
      profile.phone
    ),
    "{{NOCAS_LICENSE_NO}}": pickRosterText(
      row.registrationNumber,
      row.registrationNo,
      row.registration_number,
      row.nocas_surveyor_license_no,
      profile.nocas_surveyor_license_no
    ),
    "{{NOCAS_LICENSE_VALIDITY}}": /^\d{2}\/\d{2}\/\d{4}$/.test(validity)
      ? validity
      : formatCoaExpiryDisplay(validity),
  };
}

/**
 * Signature / affidavit “Place:” city from project address / planning authority.
 * Prefers an explicit city named in property address or title (e.g. Mumbai).
 */
/** Longer / more specific names first so “Navi Mumbai” wins over “Mumbai”. */
const PLACE_CITY_NAMES = [
  "Navi Mumbai",
  "Greater Mumbai",
  "Mumbai Suburban",
  "Mumbai",
  "Thane",
  "Pune",
  "Nagpur",
  "Nashik",
  "Aurangabad",
  "Kalyan",
  "Vasai",
  "Virar",
  "Panvel",
] as const;

function matchPlaceCityFromHaystack(haystack: string): string {
  const text = haystack.trim();
  if (!text) return "";
  for (const city of PLACE_CITY_NAMES) {
    if (new RegExp(`\\b${city.replace(/\s+/g, "\\s+")}\\b`, "i").test(text)) {
      return city === "Mumbai Suburban" || city === "Greater Mumbai" ? "Mumbai" : city;
    }
  }
  return "";
}

export function resolvePlaceFromProject(
  project: CatalogProjectSource | null | undefined
): string {
  const info = project?.project_info ?? {};
  const plot = project?.save_plot_details ?? {};
  const haystack = [
    info.propertyAddress,
    info.title,
    project?.title,
    info.addressOfApplicant,
    info.landmark,
    plot.villageName,
    plot.planningAuthority,
  ]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean)
    .join("\n");

  const fromHaystack = matchPlaceCityFromHaystack(haystack);
  if (fromHaystack) return fromHaystack;

  const authority = String(plot.planningAuthority ?? "").trim().toUpperCase();
  if (
    authority === "BMC" ||
    authority === "MCGM" ||
    authority.includes("BRIHANMUMBAI") ||
    authority.includes("MUNICIPAL CORPORATION OF GREATER")
  ) {
    return "Mumbai";
  }
  if (authority === "CIDCO") return "Navi Mumbai";
  if (authority === "TMC" || authority.includes("THANE")) return "Thane";
  if (authority === "PCMC" || authority.includes("PUNE")) return "Pune";

  return "";
}

/** BMC To-block suburb/region label (City | Western | Eastern) from plot region or ward. */
export function resolveSuburbFromPlotDetails(
  savePlotDetails: Record<string, unknown> | null | undefined
): string {
  const regionRaw = String(savePlotDetails?.region ?? "").trim();
  const wardRaw = String(savePlotDetails?.ward ?? "").trim();
  const normalizedWard = normalizeWard(wardRaw) || wardRaw;
  // The selected ward's mapped region wins over a stored region that differs.
  const mappedRegion =
    lookupPlotWardOffice(wardRaw)?.region?.trim() ||
    lookupPlotWardOffice(normalizedWard)?.region?.trim() ||
    "";
  const wardRegion =
    mappedRegion || inferLocationFromWard(normalizedWard).region || "";
  const region = wardRegion || regionRaw || "";
  // Print region only (City / Western / Eastern) — no "Suburb" suffix.
  if (region === "Western Suburb I" || region === "Western Suburb II") {
    return "Western";
  }
  if (region === "City" || region === "Western" || region === "Eastern") {
    return region;
  }
  return "";
}

/** English words for plot area (e.g. 1453 → "One Thousand Four Hundred Fifty Three"). */
export function numberToEnglishWords(raw: string | number | null | undefined): string {
  const cleaned = String(raw ?? "")
    .replace(/,/g, "")
    .trim();
  if (!cleaned) return "";
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return "";

  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];

  const underThousand = (n: number): string => {
    if (n === 0) return "";
    if (n < 20) return ones[n];
    if (n < 100) {
      const t = Math.floor(n / 10);
      const o = n % 10;
      return o ? `${tens[t]} ${ones[o]}` : tens[t];
    }
    const h = Math.floor(n / 100);
    const rest = n % 100;
    return rest
      ? `${ones[h]} Hundred ${underThousand(rest)}`
      : `${ones[h]} Hundred`;
  };

  const underMillion = (n: number): string => {
    if (n === 0) return "Zero";
    if (n < 1000) return underThousand(n);
    if (n < 1_000_000) {
      const th = Math.floor(n / 1000);
      const rest = n % 1000;
      const head = `${underThousand(th)} Thousand`;
      return rest ? `${head} ${underThousand(rest)}` : head;
    }
    const mil = Math.floor(n / 1_000_000);
    const rest = n % 1_000_000;
    const head = `${underThousand(mil)} Million`;
    return rest ? `${head} ${underMillion(rest)}` : head;
  };

  const [intPart, fracPart] = cleaned.split(".");
  const whole = underMillion(Math.floor(Math.abs(Number(intPart) || 0)));
  if (!fracPart || /^0+$/.test(fracPart)) return whole;
  const decimals = fracPart
    .split("")
    .map((d) => ones[Number(d)] || "Zero")
    .join(" ");
  return `${whole} Point ${decimals}`;
}

/** Digit-by-digit English words for plot area (e.g. 432.82 → "Four Three Two Point Eight Two"). */
export function numberToDigitWords(raw: string | number | null | undefined): string {
  const cleaned = String(raw ?? "")
    .replace(/,/g, "")
    .trim();
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return "";
  const digits = [
    "Zero",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
  ];
  const [intPart, fracPart] = cleaned.split(".");
  const whole = intPart
    .split("")
    .map((digit) => digits[Number(digit)])
    .join(" ");
  if (fracPart === undefined) return whole;
  const decimals = fracPart
    .split("")
    .map((digit) => digits[Number(digit)])
    .join(" ");
  return `${whole} Point ${decimals}`;
}

function ordinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function currentAffidavitDateParts(): { day: string; month: string; year: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).formatToParts(new Date());
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const day = Number(value("day"));
  return {
    day: Number.isFinite(day) && day > 0 ? ordinalDay(day) : "",
    month: value("month"),
    year: value("year"),
  };
}

export function resolveCatalogPlaceholderValue(
  placeholder: ApplicationCatalogPlaceholder,
  project: CatalogProjectSource | null | undefined,
  opts?: { applicantType?: string | null; sectionLabel?: string | null }
): string {
  const applicants = project?.applicant_details?.applicants;
  // Role-specific consultant names (fact sheet) — even if catalog row is still "computed".
  const consultantName = resolveConsultantNameByPlaceholderId(placeholder.id, applicants);
  if (consultantName !== null) return consultantName;

  const editableDefault = editableLetterFieldDefault(placeholder.token);
  if (editableDefault) return editableDefault;

  if (isNocasSurveyorToken(placeholder.token)) {
    const surveyor = findNocasSurveyorApplicant(applicants);
    return nocasSurveyorFieldsFromApplicant(surveyor, project?.nocas_surveyor_meta)[
      placeholder.token
    ];
  }
  // Undertaking 1A correspondence line: owner/developer registered office, else residence.
  if (
    placeholder.id === "nocas_a1_address" ||
    placeholder.token === "{{NOCAS_A1_ADDRESS}}"
  ) {
    return nocasSurveyorAddressLine(pickApplicant(applicants, null, true));
  }
  // Undertaking 1A Place: city from the same owner/developer office/residence line.
  if (
    placeholder.id === "nocas_a1_place" ||
    placeholder.token === "{{NOCAS_A1_PLACE}}"
  ) {
    return nocasA1PlaceFromOwner(applicants, project);
  }
  if (isNocasA1AuthToken(placeholder.token)) {
    const architect = findNocasArchitectApplicant(applicants);
    return nocasA1AuthFieldsFromArchitect(architect, project?.nocas_architect_meta)[
      placeholder.token
    ];
  }
  if (placeholder.token === "{{CONSULTANT_FIRM}}" && isNocasSurveyorType(opts?.applicantType)) {
    return nocasSurveyorFirmFromApplicant(
      findNocasSurveyorApplicant(applicants),
      project?.nocas_surveyor_meta
    );
  }

  if (placeholder.id === "applicant_age" || placeholder.token === "{{APPLICANT_AGE}}") {
    const row = pickApplicant(applicants, null, true);
    if (!row) return "";
    const identity = personalIdentificationStorageFieldsFromRecord(row);
    return applicantAgeFromDateOfBirth(identity.date_of_birth || "");
  }

  if (
    placeholder.id === "aadhar" ||
    placeholder.id === "date_of_birth" ||
    placeholder.id === "occupation" ||
    placeholder.id === "residential_address" ||
    placeholder.token === "{{AADHAR}}" ||
    placeholder.token === "{{DATE_OF_BIRTH}}" ||
    placeholder.token === "{{OCCUPATION}}" ||
    placeholder.token === "{{RESIDENTIAL_ADDRESS}}"
  ) {
    const row = pickApplicant(applicants, null, true);
    if (!row) return "";
    const identity = personalIdentificationStorageFieldsFromRecord(row);
    if (placeholder.id === "aadhar" || placeholder.token === "{{AADHAR}}") {
      return identity.aadhaar_no || "";
    }
    if (placeholder.id === "date_of_birth" || placeholder.token === "{{DATE_OF_BIRTH}}") {
      return formatPersonalIdentificationDateOfBirth(identity.date_of_birth || "");
    }
    if (placeholder.id === "occupation" || placeholder.token === "{{OCCUPATION}}") {
      return identity.occupation || "";
    }
    return residentialAddressFromApplicantRecord(row);
  }

  if (placeholder.source_table === "computed") {
    if (
      placeholder.source_column === "current_date" ||
      placeholder.source_column === "current_day" ||
      placeholder.source_column === "current_month_year"
    ) {
      const now = new Date();
      if (placeholder.source_column === "current_day") {
        return String(now.getDate()).padStart(2, "0");
      }
      if (placeholder.source_column === "current_month_year") {
        return now.toLocaleString("en-GB", { month: "long", year: "numeric" });
      }
      const day = String(now.getDate()).padStart(2, "0");
      const month = String(now.getMonth() + 1).padStart(2, "0");
      return `${day}/${month}/${now.getFullYear()}`;
    }
    if (placeholder.source_column === "applicant_role") {
      return opts?.applicantType?.trim() || "";
    }
    // BMC annexure To-block organisation — Word source always prints this literal.
    if (placeholder.id === "bp_organisation" || placeholder.token === "{{BP_ORGANISATION}}") {
      return "Brihanmumbai Municipal Corporation";
    }
    // Fire Brigade To-block organisation fallback (office row may leave organisation blank).
    if (placeholder.id === "fire_organisation" || placeholder.token === "{{FIRE_ORGANISATION}}") {
      return "Brihanmumbai Municipal Corporation";
    }
    // Fire CFO form — Architect email / telephone.
    if (placeholder.id === "fire_arch_email" || placeholder.token === "{{FIRE_ARCH_EMAIL}}") {
      const arch = findArchitectOrLsApplicant(applicants);
      return (
        stringifyCatalogValue(arch?.email ?? arch?.Email) ||
        stringifyCatalogValue(project?.architect_email)
      );
    }
    if (placeholder.id === "fire_arch_tel_no" || placeholder.token === "{{FIRE_ARCH_TEL_NO}}") {
      const arch = findArchitectOrLsApplicant(applicants);
      return (
        stringifyCatalogValue(
          arch?.alternate_phone ??
            arch?.alternatePhone ??
            arch?.mobile ??
            arch?.phone ??
            arch?.telephone ??
            arch?.tel
        ) || stringifyCatalogValue(project?.architect_mobile)
      );
    }
    if (placeholder.id === "fire_arch_fax_no" || placeholder.token === "{{FIRE_ARCH_FAX_NO}}") {
      const arch = findArchitectOrLsApplicant(applicants);
      return (
        stringifyCatalogValue(arch?.fax ?? arch?.fax_no ?? arch?.faxNo) || "-"
      );
    }
    if (
      placeholder.id === "fire_building_rise" ||
      placeholder.token === "{{FIRE_BUILDING_RISE}}"
    ) {
      return fireBuildingRiseFromHeight(project?.building_details?.height);
    }
    if (
      placeholder.id === "fire_occupancy_group" ||
      placeholder.token === "{{FIRE_OCCUPANCY_GROUP}}"
    ) {
      return fireOccupancyGroupFromBuildingType(project?.building_details?.buildingType);
    }
    // Provisional Fire NOC fee letter — Amount = fixed rate × Gross Construction Area.
    if (
      placeholder.id === "scrutiny_fee_amount" ||
      placeholder.token === "{{SCRUTINY_FEE_AMOUNT}}" ||
      placeholder.id === "fire_service_fee_amount" ||
      placeholder.token === "{{FIRE_SERVICE_FEE_AMOUNT}}"
    ) {
      const areaRaw = fireGrossConstructionAreaSqm(project?.building_details);
      const area = Number.parseFloat(areaRaw.replace(/,/g, ""));
      if (!Number.isFinite(area) || area <= 0) return "";
      const rate =
        placeholder.id === "fire_service_fee_amount" ||
        placeholder.token === "{{FIRE_SERVICE_FEE_AMOUNT}}"
          ? 159
          : 15.9;
      return formatFireFeeAmountInr(area * rate);
    }
    // Suburb/region from plot (City | Western | Eastern) — no "Suburb" suffix.
    if (placeholder.id === "suburb" || placeholder.token === "{{SUBURB}}") {
      return resolveSuburbFromPlotDetails(project?.save_plot_details);
    }
    // Affidavit / declaration Place: (city) from project address or authority.
    if (
      placeholder.id === "place" ||
      placeholder.token === "{{PLACE}}" ||
      placeholder.id === "city" ||
      placeholder.token === "{{CITY}}"
    ) {
      return resolvePlaceFromProject(project);
    }
    // Owner plot-area affidavit — words from numeric {{PLOT_AREA}} / grossPlotArea.
    if (placeholder.id === "plot_area_words" || placeholder.token === "{{PLOT_AREA_WORDS}}") {
      const area = stringifyCatalogValue(
        project?.save_plot_details?.grossPlotArea ??
          project?.save_plot_details?.gross_plot_area ??
          project?.save_plot_details?.plotArea ??
          project?.save_plot_details?.plot_area
      );
      return numberToDigitWords(area);
    }
    // Area Certificate “Say …” — digit words of Building Details Gross Construction Area.
    if (
      placeholder.id === "gross_built_up_area_say_sqm" ||
      placeholder.token === "{{GROSS_BUILT_UP_AREA_SAY_SQM}}"
    ) {
      const area = fireGrossConstructionAreaSqm(project?.building_details);
      const numeric = area.replace(/,/g, "").match(/\d+(?:\.\d+)?/)?.[0] ?? "";
      return numberToDigitWords(numeric);
    }
    // Owner plot-area affidavit date line uses the current date.
    if (
      placeholder.id === "affidavit_day" ||
      placeholder.token === "{{AFFIDAVIT_DAY}}" ||
      placeholder.id === "affidavit_month" ||
      placeholder.token === "{{AFFIDAVIT_MONTH}}" ||
      placeholder.id === "affidavit_year" ||
      placeholder.token === "{{AFFIDAVIT_YEAR}}"
    ) {
      const current = currentAffidavitDateParts();
      if (placeholder.id === "affidavit_day" || placeholder.token === "{{AFFIDAVIT_DAY}}") {
        return current.day;
      }
      if (placeholder.id === "affidavit_month" || placeholder.token === "{{AFFIDAVIT_MONTH}}") {
        return current.month;
      }
      return current.year;
    }
    // C.C. / prose: print Owner or Developer only — never "Owner/Developer".
    if (
      placeholder.id === "owner_or_developer" ||
      placeholder.token === "{{OWNER_OR_DEVELOPER}}"
    ) {
      return primaryApplicantLabelFromRoster(applicants);
    }
    if (
      placeholder.id === "client_honorific" ||
      placeholder.token === "{{CLIENT_HONORIFIC}}"
    ) {
      const ownerRow = pickApplicant(applicants, null, true);
      return clientHonorificFromApplicant(ownerRow as JsonRecord | undefined);
    }
    // {{SALUTATION}} is loaded from the project user's raw_user_meta_data
    // by the letter-field loader and the preview HTML route.
    if (placeholder.id === "salutation" || placeholder.token === "{{SALUTATION}}") {
      return "";
    }
    if (placeholder.source_column === "consultant_validity") {
      const arch =
        findConsultantApplicantInList(applicants, "Architect") ||
        findConsultantApplicantInList(applicants, "Licensed Surveyor");
      const fromApplicant = arch
        ? stringifyCatalogValue(
            (arch as JsonRecord).validity ??
              (arch as JsonRecord).registrationValidity ??
              (arch as JsonRecord).registration_validity ??
              (arch as JsonRecord).coa_expiry_date ??
              (arch as JsonRecord).coaExpiryDate ??
              (arch as JsonRecord).lbs_expiry_date ??
              (arch as JsonRecord).lbsExpiryDate
          )
        : "";
      // Applicant roster rarely stores COA expiry — fall back to session metadata.
      const raw =
        fromApplicant ||
        stringifyCatalogValue(project?.consultant_coa_expiry) ||
        stringifyCatalogValue(project?.consultant_lbs_expiry);
      return formatCoaExpiryDisplay(raw) || raw;
    }
    // DigiSatbara primary PR card footer → Plot Area Certificate {{DATE_OF_PRC}}.
    if (placeholder.id === "date_of_prc" || placeholder.token === "{{DATE_OF_PRC}}") {
      return stringifyCatalogValue(
        project?.save_plot_details?.prcDownloadDate ??
          project?.save_plot_details?.prc_download_date
      );
    }
    // Notice / plinth / DCC — Building No. prints Project Details proposalNo.
    if (placeholder.id === "building_no" || placeholder.token === "{{BUILDING_NO}}") {
      return stringifyCatalogValue(
        project?.project_info?.proposalNo ?? project?.project_info?.proposal_no
      );
    }
    // Consultant / supervision memos — appointment letter date = application created_at.
    if (
      placeholder.id === "appointment_date" ||
      placeholder.token === "{{APPOINTMENT_DATE}}"
    ) {
      return (
        formatCatalogDateDmy(project?.application_created_at) ||
        // Fallback: today when the application row has no created_at yet.
        formatCatalogDateDmy(new Date().toISOString())
      );
    }
    // Architect / L.S. firm (C.C. on Structural / Plumber / Site Supervisor memos).
    if (
      placeholder.id === "architect_ls_office" ||
      placeholder.token === "{{ARCHITECT_LS_OFFICE}}"
    ) {
      const arch = findArchitectOrLsApplicant(applicants);
      if (!arch) return "";
      return stringifyCatalogValue(
        arch.entity_name ??
          arch.entityName ??
          arch.firm_name ??
          arch.firmName ??
          arch.company_name ??
          arch.companyName
      );
    }
    // Single role from project — Architect OR Licensed Surveyor (not both).
    if (
      placeholder.id === "architect_or_ls_role" ||
      placeholder.token === "{{ARCHITECT_OR_LS_ROLE}}"
    ) {
      return resolveArchitectOrLsRoleLabel(applicants);
    }
    if (
      placeholder.id === "architect_or_ls_reg_label" ||
      placeholder.token === "{{ARCHITECT_OR_LS_REG_LABEL}}"
    ) {
      return resolveArchitectOrLsRegLabel(applicants);
    }
    // Architect / L.S. registration no. (C.C. block / Form 1 License No.).
    if (
      placeholder.id === "architect_ls_reg_no" ||
      placeholder.token === "{{ARCHITECT_LS_REG_NO}}" ||
      placeholder.id === "f1_license_no" ||
      placeholder.token === "{{F1_LICENSE_NO}}"
    ) {
      const arch = findArchitectOrLsApplicant(applicants);
      if (!arch) return "";
      return stringifyCatalogValue(
        arch.registrationNumber ??
          arch.registrationNo ??
          arch.registration_number ??
          arch.coa_reg_no ??
          arch.coaRegNo ??
          arch.lbs_license_no ??
          arch.lbsLicenseNo
      );
    }
    // Architect / L.S. validity for C.C. labeled blocks.
    if (
      placeholder.id === "architect_ls_validity" ||
      placeholder.token === "{{ARCHITECT_LS_VALIDITY}}"
    ) {
      const arch = findArchitectOrLsApplicant(applicants);
      const fromApplicant = arch
        ? stringifyCatalogValue(
            arch.validity ??
              arch.registrationValidity ??
              arch.registration_validity ??
              arch.coa_expiry_date ??
              arch.coaExpiryDate ??
              arch.lbs_expiry_date ??
              arch.lbsExpiryDate
          )
        : "";
      const raw =
        fromApplicant ||
        stringifyCatalogValue(project?.consultant_coa_expiry) ||
        stringifyCatalogValue(project?.consultant_lbs_expiry);
      return formatCoaExpiryDisplay(raw) || raw;
    }
    return "";
  }
  if (placeholder.source_table === "owner_applicant") {
    const row = pickApplicant(applicants, null, true);
    if (!row) return "";
    const key = placeholder.source_column || "";
    if (key === "address_lines") {
      return officeAddressFromApplicantRecord(row);
    }
    if (key === "name") {
      const first = stringifyCatalogValue(row.first_name ?? row.firstName);
      const middle = stringifyCatalogValue(row.middle_name ?? row.middleName);
      const last = stringifyCatalogValue(row.last_name ?? row.lastName);
      const person = [first, middle, last].filter(Boolean).join(" ").trim();
      return person || stringifyCatalogValue(row.name);
    }
    const alt =
      key === "entity_name"
        ? row.entity_name ?? row.entityName
        : row[key] ?? row[key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())];
    return stringifyCatalogValue(alt);
  }
  if (placeholder.source_table === "applicants") {
    let row = pickApplicant(applicants, opts?.applicantType ?? null, false);
    const wantsArchitectOrLs =
      placeholder.id === "architect_ls_name" ||
      placeholder.id === "architects_name" ||
      placeholder.id === "architect_ls_office" ||
      placeholder.id === "architect_address_line_1" ||
      placeholder.id === "architect_address_line_2" ||
      placeholder.id === "architect_address_line_3" ||
      placeholder.id === "architect_ls_reg_no" ||
      placeholder.token === "{{ARCHITECT_LS_NAME}}" ||
      placeholder.token === "{{ARCHITECTS_NAME}}" ||
      placeholder.token === "{{ARCHITECT_LS_OFFICE}}" ||
      placeholder.token === "{{ARCHITECT_ADDRESS_LINE_1}}" ||
      placeholder.token === "{{ARCHITECT_ADDRESS_LINE_2}}" ||
      placeholder.token === "{{ARCHITECT_ADDRESS_LINE_3}}" ||
      placeholder.token === "{{ARCHITECT_LS_REG_NO}}";
    // Always prefer Architect / L.S. for architect_* tokens (Supervision C.C., etc.) —
    // Document Checklist has no applicant_type; other docs may resolve the signer role first.
    if (wantsArchitectOrLs) {
      row =
        (findConsultantApplicantInList(applicants, "Architect") as JsonRecord | undefined) ||
        (findConsultantApplicantInList(applicants, "Licensed Surveyor") as
          | JsonRecord
          | undefined) ||
        row;
    } else if (
      !row &&
      !isNocasSurveyorType(opts?.applicantType) &&
      (placeholder.id === "consultant_firm" ||
        placeholder.id === "consultant_name" ||
        placeholder.id === "reg_no")
    ) {
      row =
        (findConsultantApplicantInList(applicants, "Architect") as JsonRecord | undefined) ||
        (findConsultantApplicantInList(applicants, "Licensed Surveyor") as
          | JsonRecord
          | undefined);
    }
    if (!row) return "";
    const key = placeholder.source_column || "name";
    const camelKey = key.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
    const alt =
      key === "entity_name"
        ? row.entity_name ?? row.entityName
        : key === "registrationNumber"
          ? row.registrationNumber ?? row.registrationNo
          : row[key] ?? row[camelKey];
    const value = stringifyCatalogValue(alt);
    // Individual consultants often have no firm; print the roster name on "For …,".
    if (!value && key === "entity_name") {
      return stringifyCatalogValue(row.name);
    }
    return value;
  }
  if (
    placeholder.id === "site_address" ||
    placeholder.token === "{{SITE_ADDRESS}}" ||
    placeholder.id === "property_address" ||
    placeholder.token === "{{PROPERTY_ADDRESS}}"
  ) {
    return stringifyCatalogValue(project?.project_info?.propertyAddress);
  }
  if (placeholder.source_table === "projects") {
    const path = placeholder.source_column || "";
    if (path === "title") {
      const proposalNo =
        stringifyCatalogValue(project?.project_info?.proposalNo) ||
        stringifyCatalogValue(project?.project_info?.proposal_no);
      const infoTitle = stringifyCatalogValue(project?.project_info?.title);
      const base = getProjectBaseTitle(
        stringifyCatalogValue(project?.title),
        proposalNo,
        infoTitle
      );
      return base;
    }
    // Fire documents — Gross Built-up Area is Building Details Gross Construction Area,
    // not Area Details Least Area / gross plot area.
    if (
      placeholder.id === "gross_built_up_area_sqm" ||
      placeholder.token === "{{GROSS_BUILT_UP_AREA_SQM}}"
    ) {
      return fireGrossConstructionAreaSqm(project?.building_details);
    }
    // Building Details → Height (prefer direct read; avoids blank when bag path is stale).
    if (
      placeholder.id === "height_of_building" ||
      placeholder.id === "building_height" ||
      placeholder.token === "{{HEIGHT_OF_BUILDING}}" ||
      placeholder.token === "{{BUILDING_HEIGHT}}" ||
      path === "building_details->>height"
    ) {
      const fromBd = stringifyCatalogValue(project?.building_details?.height);
      if (fromBd) return fromBd;
    }
    const bag = {
      project_info: project?.project_info ?? {},
      save_plot_details: project?.save_plot_details ?? {},
      building_details: project?.building_details ?? {},
      title: project?.title,
    };
    return stringifyCatalogValue(jsonPathValue(bag, path));
  }
  return "";
}

/** Templates use `(Zone - {{ZONE}})`; stored plot zone is often already `Zone V`. */
function formatZoneTokenForTemplate(value: string): string {
  return value.replace(/^Zone\s+/i, "").trim();
}

/** Same idea as appointment `$project_CS/CTSNos.` — label from Project Details `plotBelongsTo`. */
function surveyKindLabelForPlot(plotBelongs: unknown): string {
  switch (String(plotBelongs ?? "").trim()) {
    case "CS No.":
      return "C.S. No.";
    case "F.P.No":
      return "F.P. No.";
    case "CTS No.":
    default:
      return "C.T.S. No.";
  }
}

/** Road / Street Name. Keep a single "Road" when the saved name already includes it. */
function formatRoadNameToken(roadName: string): string {
  const cleaned = roadName.trim();
  if (!cleaned) return "";
  if (/\broad\b/i.test(cleaned)) return cleaned;
  return `${cleaned} Road`;
}

/**
 * Ward token = code only (e.g. `L`). Templates add the word “Ward” in prose when needed
 * (`{{WARD}} Ward`). Strips a trailing “Ward” if the stored value already includes it.
 */
function formatWardToken(ward: string): string {
  const cleaned = ward.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  return cleaned.replace(/\s*\bward\b\.?\s*$/i, "").trim();
}

/** Short place-type label for meta tables (not the value prefix). */
function placeKindLabelForPlot(plotBelongs: unknown): string {
  switch (String(plotBelongs ?? "").trim()) {
    case "CS No.":
      return "Division";
    case "F.P.No":
      return "T.P. Scheme No.";
    case "CTS No.":
    default:
      return "Village";
  }
}

/** Single survey-number mustache for the active plotBelongsTo. */
function surveyNumberTokenForPlot(plotBelongs: unknown): string {
  switch (String(plotBelongs ?? "").trim()) {
    case "CS No.":
      return "{{CS_NO}}";
    case "F.P.No":
      return "{{FP_NO}}";
    case "CTS No.":
    default:
      return "{{CTS_NO}}";
  }
}

/** Single place mustache for the active plotBelongsTo (bare name; label supplies type). */
function placeValueTokenForPlot(plotBelongs: unknown): string {
  switch (String(plotBelongs ?? "").trim()) {
    case "CS No.":
      return "{{DIVISION}}";
    case "F.P.No":
      // Prefer {{VILLAGE}} (villageName / TPS schema) so formatTpsNoToken’s long phrase
      // is not doubled next to a “T.P. Scheme No.” meta label.
      return "{{VILLAGE}}";
    case "CTS No.":
    default:
      return "{{VILLAGE}}";
  }
}

/** Optional plotBelongsTo passed via preview field map (not substituted into HTML). */
export const PLOT_BELONGS_TO_FIELD_KEY = "__plotBelongsTo";

export function plotBelongsToFromPreviewFields(
  fields: Record<string, string | undefined> | null | undefined
): string {
  if (!fields) return "";
  const raw =
    fields[PLOT_BELONGS_TO_FIELD_KEY] ??
    fields.plotBelongsTo ??
    fields["{{PLOT_BELONGS_TO}}"] ??
    "";
  return String(raw).trim();
}

function formatPlotCsCtsToken(
  numbers: string,
  plotBelongs: unknown
): string {
  const cleaned = numbers.trim();
  if (!cleaned) return "";
  if (/^(?:C\.T\.S\.|C\.S\.|F\.P\.)\s*No/i.test(cleaned)) return cleaned;
  return `${surveyKindLabelForPlot(plotBelongs)} ${cleaned}`;
}

/**
 * AAI Site Elevation "Site / plot No.": `C.T.S. No. 1298 of Village – Kandivali`.
 * Place labels match `labelForVillageDivisionField` on Project Details.
 */
function withNocasPlotVillage(plot: string, savePlot: JsonRecord | null | undefined): string {
  const value = formatPlaceNameForPrint(stringifyCatalogValue(savePlot?.villageName));
  if (!value) return plot;
  const labels: Record<string, string> = {
    "CS No.": "Division",
    "CTS No.": "Village",
    "F.P.No": "TPS schema",
  };
  const label = labels[String(savePlot?.plotBelongsTo ?? "").trim()] ?? "Village/Division";
  return `${plot} of ${label} – ${value}`;
}

/**
 * Print place / village / division / TPS schema names in Title Case.
 * Stored keys stay UPPERCASE (e.g. `KURLA - 4`); print as `Kurla - 4`.
 * Words split on spaces, hyphens, and slashes; pure numbers stay as-is.
 */
export function formatPlaceNameForPrint(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  return cleaned
    .split(/(\s+|[-/])/)
    .map((part) => {
      if (!part || /^[\s\-/]+$/.test(part)) return part;
      if (/^\d+[A-Za-z]?$/i.test(part)) {
        const m = part.match(/^(\d+)([A-Za-z]*)$/i);
        if (!m) return part;
        return m[1] + (m[2] ? m[2].toUpperCase() : "");
      }
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join("");
}

/** Same plotBelongsTo rule as Project Details: Village / Division / TPS schema. */
export function formatVillageDivisionForPlot(
  villageOrDivision: string,
  plotBelongs: unknown
): string {
  const raw = villageOrDivision.trim().replace(/\s+/g, " ");
  if (!raw) return "";
  const stripped =
    raw.replace(/^(?:Village|Division|TPS schema)\s+/i, "").trim() || raw;
  const place = formatPlaceNameForPrint(stripped);
  if (!place) return "";
  switch (String(plotBelongs ?? "").trim()) {
    case "CS No.":
      return `Division ${place}`;
    case "F.P.No":
      return `TPS schema ${place}`;
    case "CTS No.":
    default:
      return `Village ${place}`;
  }
}

/**
 * When templates hardcode "Village /Division" (or "of Village") before the token,
 * strip that label so the plotBelongsTo-aware value can supply the correct one.
 * Also collapses Plot/CS/CTS/FP and Division/Village/TPS slash-lists using plotBelongsTo
 * so old Storage HTML does not need per-file edits.
 */
export function normalizePlotTypeLabelsInTemplateHtml(
  html: string,
  plotBelongs?: unknown
): string {
  if (!html) return html;
  let out = html;
  out = out.replace(
    /Village\s*\/\s*Division(?:&nbsp;|\u00a0|\s)*(?=(?:<[^>]+>\s*)*\{\{VILLAGE_DIVISION\}\})/gi,
    ""
  );
  out = out.replace(
    /\bof\s+[Vv]illage(?=\s*(?:<[^>]+>\s*)*\{\{VILLAGE\}\})/g,
    "of "
  );
  out = out.replace(
    /(?:^|[>\s])Village(?=\s*(?:<[^>]+>\s*)*\{\{VILLAGE\}\})/g,
    (match) => match.replace(/Village/i, "")
  );
  out = out.replace(
    /\bof\s+Village-?\s*(?=(?:<[^>]+>\s*)*\$project_Division\/Village)/gi,
    "of "
  );

  const belongs = String(plotBelongs ?? "").trim();
  const isPlotAreaCertificate =
    /\bpac-reference\b/i.test(html) || /\bPLOT AREA CERTIFICATE\b/i.test(html);
  if (belongs) {
    const surveyLabel = surveyKindLabelForPlot(belongs);
    const placeLabel = placeKindLabelForPlot(belongs);
    const placeLabelForTable = isPlotAreaCertificate
      ? `Of ${placeLabel}`
      : placeLabel;
    const surveyToken = surveyNumberTokenForPlot(belongs);
    const placeToken = placeValueTokenForPlot(belongs);

    // Label: "Plot No./ C.S. No./ C.T.S. No. / F.P No." (flexible punctuation)
    out = out.replace(
      /Plot\s*No\.?\s*\/\s*C\.?\s*S\.?\s*No\.?\s*\/\s*C\.?\s*T\.?\s*S\.?\s*No\.?\s*\/\s*F\.?\s*P\.?\s*No\.?/gi,
      isPlotAreaCertificate ? `On plot bearing ${surveyLabel}` : surveyLabel
    );
    // Inline prose variant without spaces around slashes
    out = out.replace(
      /Plot\s*No\.\s*\/C\.S\.\s*No\.\/C\.T\.S\.\s*No\.\/\s*F\.P\s*No\.?/gi,
      isPlotAreaCertificate ? `On plot bearing ${surveyLabel}` : surveyLabel
    );

    // Value slash of four plot tokens (optional <span class="value-bold"> wrappers)
    const tok = (name: string) =>
      `(?:<span[^>]*>\\s*)?\\{\\{${name}\\}\\}(?:\\s*<\\/span>)?`;
    out = out.replace(
      new RegExp(
        `${tok("PLOT_NO")}\\s*\\/\\s*${tok("CS_NO")}\\s*\\/\\s*${tok("CTS_NO")}\\s*\\/\\s*${tok("FP_NO")}`,
        "gi"
      ),
      `<span class="value-bold">${surveyToken}</span>`
    );

    // Label: "Division/ Village/ T.P. Scheme No." (+ "of " / "Town Planning Scheme")
    out = out.replace(
      /(?:of\s+)?Division\s*\/\s*Village\s*\/\s*(?:T\.?\s*P\.?\s*Scheme|Town\s+Planning\s+Scheme)\s*No\.?/gi,
      placeLabelForTable
    );
    out = out.replace(
      /Division\s*\/\s*Village\s*\/\s*Town\s+Planning\s+Scheme\s*No\.?/gi,
      placeLabelForTable
    );

    // Value slash Division/Village/TPS (bare place token — "Of" is on the label for PAC)
    const placeValueHtml = `<span class="value-bold">${placeToken}</span>`;
    out = out.replace(
      new RegExp(
        `(?:Of\\s+)?${tok("DIVISION")}\\s*\\/\\s*${tok("VILLAGE")}\\s*\\/\\s*${tok("TPS_NO")}`,
        "gi"
      ),
      placeValueHtml
    );

    // PAC: collapsed Storage rows may label the cell "Village" only — prefix the key.
    if (isPlotAreaCertificate) {
      const escapedPlaceLabel = placeLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(
        new RegExp(
          `(<td class="lbl">\\s*)(?!Of\\s)(${escapedPlaceLabel})(\\s*</td>)`,
          "gi"
        ),
        "$1Of $2$3"
      );
      out = out.replace(
        new RegExp(
          `(<td class="lbl">\\s*Of\\s+${escapedPlaceLabel}\\s*</td>\\s*<td class="meta-colon">\\s*:\\s*</td>\\s*<td>)\\s*Of\\s+`,
          "gi"
        ),
        "$1"
      );
    }
  }

  return out;
}

function formatVillageDivisionToken(
  villageOrDivision: string,
  plotBelongs: unknown
): string {
  return formatVillageDivisionForPlot(villageOrDivision, plotBelongs);
}

/**
 * Work Start Notice: only for F.P./TPS plots. CS/CTS → empty (phrase omitted).
 * Value is villageName / TPS schema from save_plot_details.
 */
function formatTpsNoToken(villageOrTps: string, plotBelongs: unknown): string {
  if (String(plotBelongs ?? "").trim() !== "F.P.No") return "";
  const cleaned = villageOrTps.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  if (/Town Planning Scheme No/i.test(cleaned)) {
    const withoutPhrase = cleaned
      .replace(/^\s*Town Planning Scheme No\.?\s*/i, "")
      .trim();
    const place = formatPlaceNameForPrint(withoutPhrase || cleaned);
    return place ? ` Town Planning Scheme No. ${place}` : "";
  }
  const place = formatPlaceNameForPrint(cleaned);
  return place ? ` Town Planning Scheme No. ${place}` : "";
}

function assignCatalogField(
  out: Record<string, string>,
  ph: CatalogLinkedPlaceholder,
  value: string
): void {
  if (ph.token) out[ph.token] = value;
  if (ph.legacy_token) {
    const legacy = ph.legacy_token.startsWith("$")
      ? ph.legacy_token.slice(1)
      : ph.legacy_token;
    out[legacy] = value;
  }
}

/** Field map for new {{TOKEN}} HTML plus legacy $project_* aliases from catalog. */
export function catalogPlaceholderFieldMap(
  placeholders: CatalogLinkedPlaceholder[],
  project: CatalogProjectSource | null | undefined,
  applicantType?: string | null
): Record<string, string> {
  const out: Record<string, string> = {};
  const plotBelongs = project?.save_plot_details?.plotBelongsTo;
  if (plotBelongs != null && String(plotBelongs).trim()) {
    out[PLOT_BELONGS_TO_FIELD_KEY] = String(plotBelongs).trim();
  }
  for (const ph of placeholders) {
    let value = resolveCatalogPlaceholderValue(ph, project, { applicantType });
    if (ph.token === "{{ZONE}}" || ph.id === "zone") {
      if (!value) continue;
      value = formatZoneTokenForTemplate(value);
      if (!value) continue;
      assignCatalogField(out, ph, value);
      continue;
    }
    if (
      ph.token === "{{WARD_NO}}" ||
      ph.id === "ward_no" ||
      ph.token === "{{WARD}}" ||
      ph.id === "ward"
    ) {
      if (!value) continue;
      value = formatWardToken(value);
      if (!value) continue;
      assignCatalogField(out, ph, value);
      continue;
    }
    if (ph.token === "{{ROAD_NAME}}" || ph.id === "road_name") {
      if (!value) continue;
      value = formatRoadNameToken(value);
      if (!value) continue;
      assignCatalogField(out, ph, value);
      continue;
    }
    if (ph.token === "{{PLOT_CS_CTS_NO}}" || ph.id === "plot_cs_cts_no") {
      if (!value) continue;
      value = formatPlotCsCtsToken(value, plotBelongs);
      if (!value) continue;
      if (isNocasSurveyorType(applicantType)) {
        value = withNocasPlotVillage(value, project?.save_plot_details);
      }
      assignCatalogField(out, ph, value);
      continue;
    }
    if (ph.token === "{{TPS_NO}}" || ph.id === "tps_no") {
      // Always assign (even "") so CS/CTS clears {{TPS_NO}} and hides the phrase.
      // For slash-collapse value slots use the bare name; formatTpsNoToken keeps
      // the “Town Planning Scheme No.” phrase for inline {{TPS_NO}} prose.
      assignCatalogField(out, ph, formatTpsNoToken(value, plotBelongs));
      continue;
    }
    if (ph.token === "{{VILLAGE_DIVISION}}" || ph.id === "village_division") {
      if (!value) continue;
      value = formatVillageDivisionToken(value, plotBelongs);
      if (!value) continue;
      assignCatalogField(out, ph, value);
      continue;
    }
    // {{VILLAGE}} / {{DIVISION}} stay as bare Title Case place names (meta labels supply the type).
    if (
      ph.token === "{{VILLAGE}}" ||
      ph.id === "village" ||
      ph.token === "{{DIVISION}}" ||
      ph.id === "division"
    ) {
      if (!value) continue;
      const stripped =
        value.replace(/^(?:Village|Division|TPS schema)\s+/i, "").trim() ||
        value;
      value = formatPlaceNameForPrint(stripped);
      if (!value) continue;
      assignCatalogField(out, ph, value);
      continue;
    }
    if (!value) continue;
    assignCatalogField(out, ph, value);
  }
  return out;
}

export function catalogDocumentOptionLabel(doc: ApplicationCatalogDocument): string {
  const category = doc.category.trim() || doc.slug || doc.id;
  const sub = doc.sub_category?.trim();
  if (sub && sub.toLowerCase() !== category.toLowerCase()) {
    return `${category} — ${sub}`;
  }
  return category;
}

export function pickCatalogDocument(
  docs: ApplicationCatalogDocument[],
  opts?: { documentId?: string | null; letterVariant?: "appointment" | "acceptance" }
): ApplicationCatalogDocument | undefined {
  if (opts?.documentId) {
    const byId = docs.find((d) => d.id === opts.documentId || d.slug === opts.documentId);
    if (byId) return byId;
  }
  const variant = opts?.letterVariant ?? "appointment";
  return docs.find((d) => d.letter_variant === variant && d.html) || docs.find((d) => d.html);
}

export async function resolveCatalogDocumentForPreview(opts: {
  applicationTitle?: string | null;
  letterVariant?: "appointment" | "acceptance";
  documentId?: string | null;
  client?: CatalogDb;
}): Promise<ApplicationCatalogDocument | null> {
  const documentId = opts.documentId?.trim();
  if (documentId) {
    const byId = await loadCatalogDocumentByIdOrSlug(documentId, opts.client);
    if (byId?.html) return byId;
  }
  const title = opts.applicationTitle?.trim();
  if (!title) return null;
  const type = await fetchApplicationCatalogTypeByTitle(title, opts.client);
  if (!type) return null;
  const docs = await fetchDocumentsForApplicationType(type.id, opts.client);
  return (
    pickCatalogDocument(docs, {
      documentId: opts.documentId,
      letterVariant: opts.letterVariant,
    }) ?? null
  );
}

export async function resolveHtmlPathForApplication(opts: {
  applicationTitle?: string | null;
  letterVariant?: "appointment" | "acceptance";
  documentId?: string | null;
  client?: CatalogDb;
}): Promise<string | null> {
  const doc = await resolveCatalogDocumentForPreview(opts);
  return doc?.html ?? null;
}

export type CatalogSigningInfo = {
  applicationTitle: string;
  applicantType: string | null;
  appointmentSign: string[];
  acceptanceSign: string[];
  hasAcceptanceHtml: boolean;
};

function signIncludes(sign: string[], role: string): boolean {
  return sign.some((item) => item.trim().toLowerCase() === role);
}

export function catalogConsultantSignsAppointment(info: CatalogSigningInfo | undefined): boolean {
  if (!info) return false;
  return signIncludes(info.appointmentSign, "consultant");
}

export async function fetchCatalogSigningByTitle(
  client?: CatalogDb
): Promise<Map<string, CatalogSigningInfo>> {
  const types = await fetchApplicationCatalogTypes(client);
  const db = await resolveClient(client);
  const { data, error } = await db
    .from("application_documents")
    .select("application_type_id, html, sign, letter_variant, is_active")
    .eq("is_active", true);

  const docsByType = new Map<string, ApplicationCatalogDocument[]>();
  if (!error && Array.isArray(data)) {
    for (const row of data) {
      const mapped = mapDocumentRow(row as Record<string, unknown>);
      const list = docsByType.get(mapped.application_type_id) ?? [];
      list.push(mapped);
      docsByType.set(mapped.application_type_id, list);
    }
  }

  const out = new Map<string, CatalogSigningInfo>();
  for (const type of types) {
    const docs = docsByType.get(type.id) ?? [];
    const appointment = docs.find((d) => d.letter_variant === "appointment");
    const acceptance = docs.find((d) => d.letter_variant === "acceptance");
    const titleKey = type.application_title.trim().toLowerCase();
    if (!titleKey) continue;
    out.set(titleKey, {
      applicationTitle: type.application_title,
      applicantType: type.applicant_type,
      appointmentSign: appointment?.sign ?? [],
      acceptanceSign: acceptance?.sign ?? [],
      hasAcceptanceHtml: Boolean(acceptance?.html),
    });
  }
  return out;
}

export async function fetchAcceptanceApplicationTitles(
  client?: CatalogDb
): Promise<Set<string>> {
  const signing = await fetchCatalogSigningByTitle(client);
  const titles = new Set<string>();
  for (const [key, info] of signing) {
    if (info.hasAcceptanceHtml) titles.add(key);
  }
  return titles;
}

export function appointmentTypeIdsMatchingRoster(
  types: ApplicationCatalogType[],
  applicantDetails: unknown
): Set<string> {
  const details = (applicantDetails ?? {}) as { applicants?: { applicantType?: string; applicant_type?: string }[] };
  const roster = new Set(
    (details.applicants ?? [])
      .map((row) => (row.applicantType || row.applicant_type || "").trim().toLowerCase())
      .filter(Boolean)
  );
  const ids = new Set<string>();
  for (const type of types) {
    if (!type.requires_roster_match) continue;
    const applicant = (type.applicant_type || "").trim().toLowerCase();
    if (!applicant) continue;
    for (const rosterType of roster) {
      if (rosterType === applicant || rosterType.includes(applicant) || applicant.includes(rosterType)) {
        ids.add(type.id);
        break;
      }
    }
  }
  return ids;
}
