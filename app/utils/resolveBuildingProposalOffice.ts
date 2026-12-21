import { lookupPlotWardOffice } from "@/app/utils/plotDropdownMapping";
import { inferLocationFromWard } from "@/app/lib/projectDocumentAutofill/utils";

export type BuildingProposalAddressBlock = {
  /** Planning authority bucket the row belongs to (`ALL` = fallback for every authority). */
  authority: string;
  officerName: string;
  organisation: string;
  line1: string;
  line2: string;
  line3: string;
};

/** Office rows grouped by planning authority, then by office slug. */
export type CorrespondenceOfficesByAuthority = Record<
  string,
  Record<string, BuildingProposalAddressBlock>
>;

/** Bucket used when an authority has no offices of its own. */
export const CORRESPONDENCE_AUTHORITY_ALL = "ALL";

/** Office slug used by authorities that have one office for every region/ward. */
export const CORRESPONDENCE_OFFICE_DEFAULT = "default";

export type BuildingProposalOfficeKey =
  | "city"
  | "western_i"
  | "western_ii"
  | "eastern"
  | "special_cell";

/** "M/E Ward" → "M/E", "L" → "L" */
function normalizeWardCode(ward?: string): string {
  return (ward || "").trim().replace(/\s+ward\s*$/i, "").toUpperCase();
}

/** Planning authority value from Save Plot → offices bucket name. */
export function normalizeCorrespondenceAuthority(
  planningAuthority?: string | null
): string {
  const v = (planningAuthority || "").trim().toUpperCase();
  if (!v) return CORRESPONDENCE_AUTHORITY_ALL;
  if (v.includes("MCGM")) return "BMC";
  return v;
}

/**
 * Offices for one planning authority; authorities without their own rows fall
 * back to the shared `ALL` bucket.
 */
export function selectOfficesForAuthority(
  officesByAuthority?: CorrespondenceOfficesByAuthority | null,
  planningAuthority?: string | null
): Record<string, BuildingProposalAddressBlock> | undefined {
  if (!officesByAuthority) return undefined;
  const authority = normalizeCorrespondenceAuthority(planningAuthority);
  return (
    officesByAuthority[authority] ??
    officesByAuthority[CORRESPONDENCE_AUTHORITY_ALL]
  );
}

/** `Executive Engineer - {ward} Ward` → `Executive Engineer - L Ward`. */
export function applyWardToOfficerName(officerName: string, ward?: string): string {
  if (!officerName.includes("{ward}")) return officerName;
  const code = normalizeWardCode(ward);
  if (!code) return officerName.replace(/\s*-?\s*\{ward\}\s*ward/i, "").trim();
  return officerName.replace(/\{ward\}/g, code);
}

function resolveOfficeKey(
  region?: string,
  ward?: string
): BuildingProposalOfficeKey | undefined {
  const normalizedRegion = (region || "").trim().toLowerCase();
  if (normalizedRegion.includes("special")) return "special_cell";

  // The selected ward's row in plot_ward_offices decides the office, including
  // older projects whose stored region is "Western" or otherwise differs.
  const mappedOfficeId = lookupPlotWardOffice(ward)?.building_proposal_office_id;
  if (mappedOfficeId) {
    return mappedOfficeId as BuildingProposalOfficeKey;
  }

  // If the ward mapping table is unavailable, use the ward's known region.
  const wardRegion = regionFromWard(ward).toLowerCase();
  const officeRegion = wardRegion || normalizedRegion;
  if (officeRegion === "city") return "city";
  if (officeRegion === "eastern") return "eastern";
  if (officeRegion === "western suburb i") return "western_i";
  if (officeRegion === "western suburb ii") return "western_ii";

  // Older saved projects stored "Western" and have no recognized ward.
  if (normalizedRegion === "western") return "western_i";
  return undefined;
}

function regionFromWard(ward?: string): string {
  const trimmed = (ward || "").trim();
  if (!trimmed) return "";
  const withSuffix = /\bward\b/i.test(trimmed) ? trimmed : `${trimmed} Ward`;
  return inferLocationFromWard(trimmed).region || inferLocationFromWard(withSuffix).region || "";
}

/**
 * Region used for Building Proposal designation and suburb.
 * The selected ward's mapped region wins over a stored region that differs.
 */
export function resolveBuildingProposalRegion(
  region?: string,
  ward?: string
): string {
  const storedRegion = (region || "").trim();
  if (storedRegion.toLowerCase().includes("special")) return storedRegion;
  const mappedRegion = lookupPlotWardOffice(ward)?.region?.trim();
  if (mappedRegion) return mappedRegion;
  return regionFromWard(ward) || storedRegion;
}

/**
 * Resolve the Building Proposal office address from plot region/ward, falling
 * back to the authority's single `default` office when region routing is BMC-only.
 * Rows must come from `building_proposal_offices` where correspondence_type = building_proposal.
 */
export function resolveBuildingProposalOffice(
  region?: string,
  ward?: string,
  officesByKey?: Record<string, BuildingProposalAddressBlock>
): BuildingProposalAddressBlock | undefined {
  if (!officesByKey || Object.keys(officesByKey).length === 0) return undefined;
  const key = resolveOfficeKey(region, ward);
  return (
    (key ? officesByKey[key] : undefined) ??
    officesByKey[CORRESPONDENCE_OFFICE_DEFAULT]
  );
}
