/**
 * Wrap applicant address line 1/2/3 groups for preview/PDF layout.
 * Tokens stay unchanged — substitution happens after this step.
 *
 * Contract: one <p class="address-justify-block"> with line1<br>line2<br>line3.
 */

const ADDRESS_JUSTIFY_BLOCK_CLASS = "address-justify-block";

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

type AddressTripletDef = {
  line1: string[];
  line2: string[];
  line3: string[];
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function paragraphContaining(token: string): string {
  const t = escapeRegExp(token);
  return `<p[^>]*>[\\s\\S]*?${t}[\\s\\S]*?<\\/p>`;
}

/** True when `index` lies inside an open `address-justify-block` paragraph. */
function alreadyWrapped(html: string, index: number): boolean {
  const slice = html.slice(0, index);
  const opens = [...slice.matchAll(/<p[^>]*\baddress-justify-block\b[^>]*>/gi)];
  if (!opens.length) return false;
  const lastOpen = opens[opens.length - 1].index ?? -1;
  if (lastOpen < 0) return false;
  const closePos = slice.indexOf("</p>", lastOpen);
  if (closePos < 0) return true;
  return index <= closePos;
}

/** Never wrap Building Proposal or Fire office address triplets. */
function isExcludedOfficeAddressParagraph(pHtml: string): boolean {
  return /(?:BuildingProposal|BP_ADDRESS|FIRE_ADDRESS|bp-recipient-line)/i.test(pHtml);
}

function paragraphInnerHtml(pHtml: string): string {
  return pHtml.replace(/^<p[^>]*>/i, "").replace(/<\/p>\s*$/i, "").trim();
}

function mergeAddressJustifyBlock(innerParts: string[]): string {
  const inner = innerParts.filter(Boolean).join("<br>");
  return `<p class="${ADDRESS_JUSTIFY_BLOCK_CLASS}">${inner}</p>`;
}

function wrapParagraphTriplet(
  html: string,
  line1: string,
  line2: string,
  line3: string
): string {
  const re = new RegExp(
    `(${paragraphContaining(line1)})\\s*(${paragraphContaining(line2)})\\s*(${paragraphContaining(line3)})`,
    "gi"
  );
  return html.replace(re, (match, p1, p2, p3, offset) => {
    if (typeof offset === "number" && alreadyWrapped(html, offset)) return match;
    if ([p1, p2, p3].some(isExcludedOfficeAddressParagraph)) return match;
    return mergeAddressJustifyBlock([
      paragraphInnerHtml(p1),
      paragraphInnerHtml(p2),
      paragraphInnerHtml(p3),
    ]);
  });
}

function wrapBrTriplet(
  html: string,
  line1: string,
  line2: string,
  line3: string
): string {
  const span = (tok: string) =>
    `(?:<span[^>]*>\\s*)?${escapeRegExp(tok)}(?:\\s*<\\/span>)?`;
  const re = new RegExp(
    `(${span(line1)}\\s*<br\\s*\\/?>\\s*${span(line2)}\\s*<br\\s*\\/?>\\s*${span(line3)})`,
    "gi"
  );
  return html.replace(re, (match, _group, offset) => {
    const at = typeof offset === "number" ? offset : match.length;
    if (alreadyWrapped(html, at)) return match;
    if (isExcludedOfficeAddressParagraph(match)) return match;
    const parts = match
      .split(/<br\s*\/?>/gi)
      .map((part: string) => part.trim())
      .filter(Boolean);
    return mergeAddressJustifyBlock(parts);
  });
}

function line3ProjectToken(suffix: string): string {
  if (suffix === "Architect") return "$project_Address_line3Architect";
  return `$project_Address_line3_${suffix}`;
}

function consultantTriplets(): AddressTripletDef[] {
  return CONSULTANT_ADDRESS_SUFFIXES.map((suffix) => ({
    line1: [`$project_Address_line1_${suffix}`],
    line2: [`$project_Address_line2_${suffix}`],
    line3: [line3ProjectToken(suffix)],
  }));
}

const APPLICANT_TRIPLETS: AddressTripletDef[] = [
  {
    line1: [
      "$project_addressline1_Client",
      "{{CLIENT_ADDRESS_LINE1}}",
      "{{CLIENT_ADDRESS_LINE_1}}",
      "{{OWNER_ADDRESS_LINE_1}}",
    ],
    line2: [
      "$project_addressline2_Client",
      "{{CLIENT_ADDRESS_LINE2}}",
      "{{CLIENT_ADDRESS_LINE_2}}",
      "{{OWNER_ADDRESS_LINE_2}}",
    ],
    line3: [
      "$project_addressline3_Client",
      "{{CLIENT_ADDRESS_LINE3}}",
      "{{CLIENT_ADDRESS_LINE_3}}",
      "{{OWNER_ADDRESS_LINE_3}}",
    ],
  },
  {
    line1: ["{{ARCHITECT_ADDRESS_LINE_1}}", "$project_Address_line1_Architect"],
    line2: ["{{ARCHITECT_ADDRESS_LINE_2}}", "$project_Address_line2_Architect"],
    line3: ["{{ARCHITECT_ADDRESS_LINE_3}}", "$project_Address_line3Architect"],
  },
  {
    line1: ["{{CONSULTANT_ADDRESS_LINE1}}"],
    line2: ["{{CONSULTANT_ADDRESS_LINE2}}"],
    line3: ["{{CONSULTANT_ADDRESS_LINE3}}"],
  },
  ...consultantTriplets(),
];

function applyTriplet(html: string, def: AddressTripletDef): string {
  let out = html;
  for (const l1 of def.line1) {
    for (const l2 of def.line2) {
      for (const l3 of def.line3) {
        out = wrapParagraphTriplet(out, l1, l2, l3);
        out = wrapBrTriplet(out, l1, l2, l3);
      }
    }
  }
  return out;
}

/** Run before token substitution in application-preview-html. BP / Fire office lines are not wrapped. */
export function wrapApplicantAddressGroupsInTemplateHtml(html: string): string {
  if (!html?.trim()) return html;
  let out = html;
  for (const def of APPLICANT_TRIPLETS) {
    out = applyTriplet(out, def);
  }
  return out;
}