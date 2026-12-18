/**
 * Shared applicant / consultant address line 1–2–3 layout for preview & PDF.
 * DB fields stay three rows; preview redistributes words for even lines + CSS justify.
 *
 * LOCKED — see `.cursor/rules/address-line-preview-layout-locked.mdc` (do not change without explicit user request).
 * Gate: `node --import tsx scripts/test-address-flow.mjs`
 */

import { formatAddressLinesForLetterDisplay } from "@/app/utils/applicantRecordFields";
import {
  balanceTextAcrossLines,
  parseBoldAwareWordsFromLines,
} from "@/app/utils/balanceTextAcrossLines";
import { wrapApplicantAddressGroupsInTemplateHtml } from "@/app/utils/addressDisplayTemplateHtml";

export const OWNER_ADDRESS_SEED_KEYS = {
  line1: "__seed_owner_address_line1",
  line2: "__seed_owner_address_line2",
  line3: "__seed_owner_address_line3",
} as const;

const CONSULTANT_ADDRESS_SUFFIXES = [
  "Architect",
  "LS",
  "Structural_Engineer",
  "Fire_Safety",
  "ME_Consultant",
  "Plumber",
  "Parking_Consultant",
  "Landscape_Consultant",
  "Geotechnical_Consultant",
  "Environmental_Consultant",
  "Town_Planner",
  "PMC_Project_Manager",
  "Rainwater_Consultant",
  "Site_Supervisor",
  "Horticulturist",
] as const;

export type AddressTriplet = { line1: string; line2: string; line3: string };

/** Redistribute words across three letter lines (BP / Fire office lines: do not call). */
export function balanceApplicantAddressTripletForPreview(
  lines: AddressTriplet
): AddressTriplet {
  const [line1, line2, line3] = balanceTextAcrossLines(
    [lines.line1, lines.line2, lines.line3],
    3
  );
  return { line1, line2, line3 };
}

/** Before token substitution — merge separate paragraphs into `address-justify-block`. */
export function prepareTemplateHtmlForAddressLines(html: string): string {
  return wrapApplicantAddressGroupsInTemplateHtml(html);
}

/** After token substitution (field map is already balanced; avoid a second HTML pass). */
export function finalizeHtmlAddressLines(html: string): string {
  return html;
}

/** Mustache aliases for the client / owner applicant address (same three values). */
export function clientAddressMustacheAliases(
  line1: string,
  line2: string,
  line3: string
): Record<string, string> {
  return {
    "{{CLIENT_ADDRESS_LINE1}}": line1,
    "{{CLIENT_ADDRESS_LINE2}}": line2,
    "{{CLIENT_ADDRESS_LINE3}}": line3,
    "{{CLIENT_ADDRESS_LINE_1}}": line1,
    "{{CLIENT_ADDRESS_LINE_2}}": line2,
    "{{CLIENT_ADDRESS_LINE_3}}": line3,
    "{{OWNER_ADDRESS_LINE_1}}": line1,
    "{{OWNER_ADDRESS_LINE_2}}": line2,
    "{{OWNER_ADDRESS_LINE_3}}": line3,
  };
}

export function architectAddressMustacheAliases(
  line1: string,
  line2: string,
  line3: string
): Record<string, string> {
  return {
    "{{ARCHITECT_ADDRESS_LINE_1}}": line1,
    "{{ARCHITECT_ADDRESS_LINE_2}}": line2,
    "{{ARCHITECT_ADDRESS_LINE_3}}": line3,
  };
}

export function consultantAddressMustacheAliases(
  line1: string,
  line2: string,
  line3: string
): Record<string, string> {
  return {
    "{{CONSULTANT_ADDRESS_LINE1}}": line1,
    "{{CONSULTANT_ADDRESS_LINE2}}": line2,
    "{{CONSULTANT_ADDRESS_LINE3}}": line3,
  };
}

type FieldTripletKeys = {
  kind?: "client" | "consultant";
  line1: string[];
  line2: string[];
  line3: string[];
  writeAliases?: (l1: string, l2: string, l3: string) => Record<string, string>;
};

/** Owner/applicant row from preview source — authoritative before overrides are merged. */
export function injectOwnerAddressSeedsFromPreviewSource(
  map: Record<string, string | undefined>,
  source?: {
    clientAddressLine1?: string | null;
    clientAddressLine2?: string | null;
    clientAddressLine3?: string | null;
  }
): void {
  if (!source) return;
  map[OWNER_ADDRESS_SEED_KEYS.line1] = source.clientAddressLine1?.trim() ?? "";
  map[OWNER_ADDRESS_SEED_KEYS.line2] = source.clientAddressLine2?.trim() ?? "";
  map[OWNER_ADDRESS_SEED_KEYS.line3] = source.clientAddressLine3?.trim() ?? "";
}

function clearOwnerAddressSeeds(map: Record<string, string | undefined>): void {
  for (const key of Object.values(OWNER_ADDRESS_SEED_KEYS)) delete map[key];
}

function tripletWordCount(t: AddressTriplet): number {
  return parseBoldAwareWordsFromLines([t.line1, t.line2, t.line3]).length;
}

function readBundle(
  map: Record<string, string | undefined>,
  k1: string,
  k2: string,
  k3: string
): AddressTriplet {
  return {
    line1: map[k1] ?? "",
    line2: map[k2] ?? "",
    line3: map[k3] ?? "",
  };
}

const CLIENT_ADDRESS_BUNDLES: ReadonlyArray<[string, string, string]> = [
  [
    OWNER_ADDRESS_SEED_KEYS.line1,
    OWNER_ADDRESS_SEED_KEYS.line2,
    OWNER_ADDRESS_SEED_KEYS.line3,
  ],
  [
    "project_addressline1_Client",
    "project_addressline2_Client",
    "project_addressline3_Client",
  ],
  [
    "{{CLIENT_ADDRESS_LINE1}}",
    "{{CLIENT_ADDRESS_LINE2}}",
    "{{CLIENT_ADDRESS_LINE3}}",
  ],
  [
    "{{OWNER_ADDRESS_LINE_1}}",
    "{{OWNER_ADDRESS_LINE_2}}",
    "{{OWNER_ADDRESS_LINE_3}}",
  ],
];

function gatherClientTriplet(
  map: Record<string, string | undefined>
): AddressTriplet {
  let best: AddressTriplet = { line1: "", line2: "", line3: "" };
  let bestWords = -1;
  for (const [k1, k2, k3] of CLIENT_ADDRESS_BUNDLES) {
    const t = readBundle(map, k1, k2, k3);
    if (![t.line1, t.line2, t.line3].some((l) => l.trim())) continue;
    const words = tripletWordCount(t);
    if (words > bestWords) {
      bestWords = words;
      best = t;
    }
  }
  return best;
}

function gatherConsultantTriplet(
  map: Record<string, string | undefined>,
  spec: FieldTripletKeys
): AddressTriplet {
  const pick = (keys: string[]) =>
    keys.reduce((best, key) => {
      const v = (map[key] ?? "").trim();
      return v.length > best.length ? v : best;
    }, "");
  return {
    line1: pick(spec.line1),
    line2: pick(spec.line2),
    line3: pick(spec.line3),
  };
}

function assignClientTriplet(
  map: Record<string, string | undefined>,
  balanced: AddressTriplet
): void {
  map.project_addressline1_Client = balanced.line1 || undefined;
  map.project_addressline2_Client = balanced.line2 || undefined;
  map.project_addressline3_Client = balanced.line3 || undefined;
  Object.assign(
    map,
    clientAddressMustacheAliases(
      balanced.line1,
      balanced.line2,
      balanced.line3
    )
  );
}

function assignConsultantTriplet(
  map: Record<string, string | undefined>,
  spec: FieldTripletKeys,
  balanced: AddressTriplet
): void {
  for (const key of spec.line1) map[key] = balanced.line1 || undefined;
  for (const key of spec.line2) map[key] = balanced.line2 || undefined;
  for (const key of spec.line3) map[key] = balanced.line3 || undefined;
  if (spec.writeAliases) {
    Object.assign(
      map,
      spec.writeAliases(balanced.line1, balanced.line2, balanced.line3)
    );
  }
}

function applicantAddressTripletSpecs(): FieldTripletKeys[] {
  const clientOwner: FieldTripletKeys = {
    kind: "client",
    line1: [],
    line2: [],
    line3: [],
  };

  const specs: FieldTripletKeys[] = [
    clientOwner,
    {
      line1: ["{{ARCHITECT_ADDRESS_LINE_1}}", "project_Address_line1_Architect"],
      line2: ["{{ARCHITECT_ADDRESS_LINE_2}}", "project_Address_line2_Architect"],
      line3: ["{{ARCHITECT_ADDRESS_LINE_3}}", "project_Address_line3Architect"],
      writeAliases: architectAddressMustacheAliases,
    },
    {
      line1: ["{{CONSULTANT_ADDRESS_LINE1}}"],
      line2: ["{{CONSULTANT_ADDRESS_LINE2}}"],
      line3: ["{{CONSULTANT_ADDRESS_LINE3}}"],
      writeAliases: consultantAddressMustacheAliases,
    },
  ];

  for (const suffix of CONSULTANT_ADDRESS_SUFFIXES) {
    const line3Key =
      suffix === "Architect"
        ? "project_Address_line3Architect"
        : `project_Address_line3_${suffix}`;
    specs.push({
      line1: [`project_Address_line1_${suffix}`],
      line2: [`project_Address_line2_${suffix}`],
      line3: [line3Key],
    });
  }

  return specs;
}

/**
 * Format + balance every applicant/consultant address triplet in a preview field map.
 * Run after catalog `Object.assign` so raw `address_line1/2/3` rows are not left unbalanced.
 */
export type ReapplyApplicantAddressLayoutOpts = {
  ownerCity?: string | null;
  ownerPincode?: string | null;
};

export function reapplyApplicantAddressLayoutOnFieldMap(
  map: Record<string, string | undefined>,
  opts?: ReapplyApplicantAddressLayoutOpts
): void {
  for (const spec of applicantAddressTripletSpecs()) {
    const raw =
      spec.kind === "client"
        ? gatherClientTriplet(map)
        : gatherConsultantTriplet(map, spec);
    if (![raw.line1, raw.line2, raw.line3].some((l) => l.trim())) continue;

    const formatted = formatAddressLinesForLetterDisplay(
      raw.line1,
      raw.line2,
      raw.line3,
      spec.kind === "client" ? opts?.ownerCity : undefined,
      spec.kind === "client" ? opts?.ownerPincode : undefined
    );
    const balanced = balanceApplicantAddressTripletForPreview(formatted);
    if (spec.kind === "client") assignClientTriplet(map, balanced);
    else assignConsultantTriplet(map, spec, balanced);
  }
  clearOwnerAddressSeeds(map);
}