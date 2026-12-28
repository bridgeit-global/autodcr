/** Project-level access: owner vs appointed architect delegate. */

import { isNocasSurveyorType } from "@/app/utils/nocasSurveyorType";
import {
  formatCityPincode,
  personalIdentificationStorageFieldsFromRecord,
  pickEntityNameFromUserMeta,
  resolveAddressLinesWithCityPincode,
} from "@/app/utils/applicantRecordFields";

export type ProjectAccessRow = {
  user_id?: string | null;
  architect_user_id?: string | null;
};

export type UserMetadataLike = {
  role?: string;
  consultant_type?: string;
} | null;

function pickText(...values: Array<unknown>): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function normalizeId(id: string | null | undefined): string {
  return typeof id === "string" ? id.trim().toLowerCase() : "";
}

export function sameUserId(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const x = normalizeId(a);
  const y = normalizeId(b);
  return x.length > 0 && y.length > 0 && x === y;
}

export type PrincipalApplicantLabel = "Owner" | "Developer";

export function normalizePrincipalApplicantType(
  type: string | null | undefined
): PrincipalApplicantLabel | null {
  const t = (type || "").trim().toLowerCase();
  if (t === "owner" || t.includes("owner")) return "Owner";
  if (t === "developer") return "Developer";
  return null;
}

/** True for Owner or Developer project principal rows. */
export function isOwnerApplicantType(type: string): boolean {
  return normalizePrincipalApplicantType(type) !== null;
}

export function isDeveloperApplicantType(type: string): boolean {
  return normalizePrincipalApplicantType(type) === "Developer";
}

/** Resolve display label from roster; defaults to Owner when no principal is present. */
export function primaryApplicantLabelFromRoster(
  applicants: ApplicantLike[] | null | undefined
): PrincipalApplicantLabel {
  if (!applicants?.length) return "Owner";
  for (const a of applicants) {
    const label = normalizePrincipalApplicantType(
      a.applicantType || a.applicant_type || ""
    );
    if (label) return label;
  }
  return "Owner";
}

export function resolvePrincipalApplicantTypeFromRoster(
  applicants: ApplicantLike[] | null | undefined
): PrincipalApplicantLabel | null {
  if (!applicants?.length) return null;
  for (const a of applicants) {
    const label = normalizePrincipalApplicantType(
      a.applicantType || a.applicant_type || ""
    );
    if (label) return label;
  }
  return null;
}

export function isProjectOwner(
  project: ProjectAccessRow | null | undefined,
  userId: string | null | undefined
): boolean {
  if (!project || !userId) return false;
  return sameUserId(project.user_id, userId);
}

export function isAppointedArchitect(
  project: ProjectAccessRow | null | undefined,
  userId: string | null | undefined
): boolean {
  if (!project || !userId) return false;
  return sameUserId(project.architect_user_id, userId);
}

export function canManageProject(
  project: ProjectAccessRow | null | undefined,
  userId: string | null | undefined
): boolean {
  return isProjectOwner(project, userId) || isAppointedArchitect(project, userId);
}

/** Only the account on projects.user_id may perform In Process owner signing. */
export function canPerformOwnerInProcessSign(
  project: ProjectAccessRow | null | undefined,
  userId: string | null | undefined
): boolean {
  return isProjectOwner(project, userId);
}

export function isArchitectConsultantRole(meta: UserMetadataLike): boolean {
  if (!meta) return false;
  if (meta.role !== "Consultant") return false;
  const t = (meta.consultant_type ?? "").trim().toLowerCase();
  return t === "architect" || t.includes("architect");
}

export function isLicensedSurveyorConsultantRole(meta: UserMetadataLike): boolean {
  if (!meta) return false;
  if (meta.role !== "Consultant") return false;
  const t = (meta.consultant_type ?? "").trim().toLowerCase();
  if (isNocasSurveyorType(t)) return false;
  return (
    t === "licensed surveyor" ||
    t === "licence surveyor" ||
    t.includes("licensed surveyor") ||
    t.includes("licence surveyor")
  );
}

/** Owner/Developer accounts, or Architect / Licensed Surveyor consultants. */
export function canCreateApplicationsRole(meta: UserMetadataLike): boolean {
  if (!meta) return false;
  if (meta.role !== "Consultant") return true;
  return isArchitectConsultantRole(meta) || isLicensedSurveyorConsultantRole(meta);
}

/** Architect or Licensed Surveyor — lead professional who can create/manage a project. */
export function isLeadProjectConsultantRole(meta: UserMetadataLike): boolean {
  return isArchitectConsultantRole(meta) || isLicensedSurveyorConsultantRole(meta);
}

export function canCreateProjectAsArchitect(meta: UserMetadataLike): boolean {
  return isLeadProjectConsultantRole(meta);
}

export type ApplicantLike = {
  user_id?: string;
  userId?: string;
  applicantType?: string;
  applicant_type?: string;
};

/** Resolve designated owner auth id from applicant roster (required for architect-created projects). */
export function resolveOwnerUserIdFromApplicants(
  applicants: ApplicantLike[] | null | undefined
): string | null {
  if (!applicants?.length) return null;
  for (const a of applicants) {
    const type = (a.applicantType || a.applicant_type || "").trim();
    if (!isOwnerApplicantType(type)) continue;
    const uid = a.user_id || a.userId;
    if (typeof uid === "string" && uid.trim()) return uid.trim();
  }
  return null;
}

export type OwnerValidationResult =
  | { ok: true; ownerUserId: string }
  | { ok: false; message: string };

export type SessionUserMeta = UserMetadataLike & {
  salutation?: string;
  first_name?: string;
  middle_name?: string;
  last_name?: string;
  email?: string;
  mobile?: string;
  alternate_phone?: string;
  address?: string;
  address_line1?: string;
  address_line2?: string;
  address_line3?: string;
  city?: string;
  pincode?: string;
  coa_reg_no?: string;
  lbs_license_no?: string;
  lbs_expiry_date?: string;
  registration_date?: string;
  pan_no?: string;
  pan?: string;
  aadhaar_no?: string;
  date_of_birth?: string;
  occupation?: string;
  residential_address_line1?: string;
  residential_address_line2?: string;
  residential_address_line3?: string;
  entity_type?: string;
  entity_name?: string;
  entityName?: string;
  firm_name?: string;
  company_name?: string;
  companyName?: string;
};

/** Owner profile fields used when seeding the applicant roster from projects.user_id. */
export type OwnerApplicantMeta = SessionUserMeta & {
  entity_type?: string;
  entity_name?: string;
  proprietorship_registration_no?: string;
  proprietorship_registration_date?: string;
  cin?: string;
  roc_registration_date?: string;
  llpin?: string;
  llp_incorporation_date?: string;
  firm_registration_no?: string;
  partnership_registration_date?: string;
  trust_registration_no?: string;
  trust_registration_date?: string;
  govt_registration_no?: string;
  govt_registration_date?: string;
  letterhead_url?: string;
  letterheadUrl?: string;
  letterhead_content_inset?: {
    topPct: number;
    bottomPct: number;
    leftPct: number;
    rightPct: number;
  };
  letterheadContentInset?: {
    topPct: number;
    bottomPct: number;
    leftPct: number;
    rightPct: number;
  };
};

export function applicantRosterHasOwner(
  applicants: ApplicantLike[] | null | undefined
): boolean {
  return Boolean(resolveOwnerUserIdFromApplicants(applicants));
}

function ownerRegistrationFromMeta(meta?: OwnerApplicantMeta | null): {
  registrationNo: string;
  licenseIssueDate: string;
} {
  const entityType = (meta?.entity_type || "").trim().toLowerCase();
  let registrationNo = "";
  let licenseIssueDate = "-";
  switch (entityType) {
    case "proprietorship / individual":
      registrationNo = meta?.proprietorship_registration_no?.trim() || "";
      licenseIssueDate = meta?.proprietorship_registration_date?.trim() || "-";
      break;
    case "pvt. ltd. / ltd. company":
      registrationNo = meta?.cin?.trim() || "";
      licenseIssueDate = meta?.roc_registration_date?.trim() || "-";
      break;
    case "llp":
      registrationNo = meta?.llpin?.trim() || "";
      licenseIssueDate = meta?.llp_incorporation_date?.trim() || "-";
      break;
    case "partnership firm":
      registrationNo = meta?.firm_registration_no?.trim() || "";
      licenseIssueDate = meta?.partnership_registration_date?.trim() || "-";
      break;
    case "trust / society":
      registrationNo = meta?.trust_registration_no?.trim() || "";
      licenseIssueDate = meta?.trust_registration_date?.trim() || "-";
      break;
    case "govt. / psu / local body":
      registrationNo = meta?.govt_registration_no?.trim() || "";
      licenseIssueDate = meta?.govt_registration_date?.trim() || "-";
      break;
    default:
      break;
  }
  return { registrationNo, licenseIssueDate };
}

/** Build one Owner/Developer row for applicant_details.applicants[] (matches DB backfill shape). */
export function buildOwnerApplicantRow(
  ownerUserId: string,
  meta?: OwnerApplicantMeta | null,
  applicantType: PrincipalApplicantLabel = "Owner"
): ApplicantLike & Record<string, unknown> {
  const name =
    [meta?.first_name, meta?.middle_name, meta?.last_name].filter(Boolean).join(" ").trim() ||
    "-";
  const { registrationNo, licenseIssueDate } = ownerRegistrationFromMeta(meta);
  const addressLine1 = meta?.address_line1?.trim() || "";
  const addressLine2 = meta?.address_line2?.trim() || "";
  const addressLine3 = meta?.address_line3?.trim() || "";
  const city = meta?.city?.trim() || "";
  const pincode = meta?.pincode?.trim() || "";
  const resolved = resolveAddressLinesWithCityPincode(
    addressLine1,
    addressLine2,
    addressLine3,
    city,
    pincode
  );
  const residentialFromLines = [resolved.line1, resolved.line2, resolved.line3]
    .filter(Boolean)
    .join(", ");
  const addressFallback = meta?.address?.trim() || "";
  const cityPincode = formatCityPincode(city, pincode);
  const residentialWithCity =
    addressFallback && cityPincode && !addressFallback.includes(cityPincode)
      ? `${addressFallback.replace(/[,.\s]+$/, "")}, ${cityPincode}`
      : addressFallback;
  const residentialAddress = residentialFromLines || residentialWithCity || "-";
  const entityName = pickEntityNameFromUserMeta(
    meta as Record<string, unknown> | null | undefined
  );
  return {
    user_id: ownerUserId,
    applicantType,
    name,
    contactNumber: meta?.alternate_phone?.trim() || meta?.mobile?.trim() || "-",
    email: meta?.email?.trim() || "-",
    registrationNo: registrationNo || "-",
    licenseIssueDate,
    panNo: meta?.pan_no?.trim() || meta?.pan?.trim() || "-",
    residentialAddress,
    officeAddress: meta?.address?.trim() || "-",
    address_line1: addressLine1 || undefined,
    address_line2: addressLine2 || undefined,
    address_line3: addressLine3 || undefined,
    city: city || undefined,
    pincode: pincode || undefined,
    entity_type: meta?.entity_type?.trim() || undefined,
    ...(entityName ? { entity_name: entityName } : {}),
    ...(meta?.first_name?.trim() ? { first_name: meta.first_name.trim() } : {}),
    ...(meta?.middle_name?.trim() ? { middle_name: meta.middle_name.trim() } : {}),
    ...(meta?.last_name?.trim() ? { last_name: meta.last_name.trim() } : {}),
    ...personalIdentificationStorageFieldsFromRecord(
      meta as Record<string, unknown> | null | undefined
    ),
    letterhead_url: meta?.letterhead_url?.trim() || meta?.letterheadUrl?.trim() || undefined,
    letterheadUrl: meta?.letterhead_url?.trim() || meta?.letterheadUrl?.trim() || undefined,
    ...(() => {
      const inset =
        meta?.letterhead_content_inset || meta?.letterheadContentInset;
      return inset
        ? {
            letterhead_content_inset: inset,
            letterheadContentInset: inset,
          }
        : {};
    })(),
  };
}

/** Prepend the designated project owner when missing; backfill entity_type when absent. */
export function ensureOwnerInApplicantRoster(
  roster: { applicants?: unknown[] } | unknown[] | null | undefined,
  ownerUserId: string,
  meta?: OwnerApplicantMeta | null
): { applicants: unknown[] } {
  const applicants: ApplicantLike[] = Array.isArray(roster)
    ? (roster as ApplicantLike[])
    : Array.isArray(roster?.applicants)
      ? (roster.applicants as ApplicantLike[])
      : [];

  const ownerId = ownerUserId.trim();
  if (!ownerId) {
    return { applicants: [...applicants] };
  }

  const ownerIndex = applicants.findIndex((a) => {
    const uid = a.user_id || a.userId;
    if (!sameUserId(uid, ownerId)) return false;
    return isOwnerApplicantType(a.applicantType || a.applicant_type || "");
  });

  const entityTypeFromMeta = meta?.entity_type?.trim() || "";
  const entityNameFromMeta = pickEntityNameFromUserMeta(
    meta as Record<string, unknown> | null | undefined
  );

  if (ownerIndex >= 0) {
    const existing = applicants[ownerIndex] as ApplicantLike & Record<string, unknown>;
    const existingType = pickText(existing.entity_type, existing.entityType);
    const existingName = pickText(existing.entity_name, existing.entityName);
    const needsType = !existingType && entityTypeFromMeta;
    const needsName = !existingName && entityNameFromMeta;
    if (needsType || needsName) {
      const updated = applicants.map((row, idx) => {
        if (idx !== ownerIndex) return row;
        return {
          ...row,
          ...(needsType ? { entity_type: entityTypeFromMeta } : {}),
          ...(needsName ? { entity_name: entityNameFromMeta } : {}),
        };
      });
      return { applicants: updated };
    }
    return { applicants: [...applicants] };
  }

  if (applicantRosterHasOwner(applicants)) {
    return { applicants: [...applicants] };
  }

  return {
    applicants: [
      buildOwnerApplicantRow(
        ownerId,
        meta,
        meta?.role === "Developer" ? "Developer" : "Owner"
      ),
      ...applicants,
    ],
  };
}

function isLeadConsultantApplicantType(type: string): boolean {
  const t = type.trim().toLowerCase();
  if (isNocasSurveyorType(t)) return false;
  return (
    t.includes("architect") ||
    t.includes("licensed surveyor") ||
    t.includes("licence surveyor")
  );
}

function applicantRowHasLeadConsultantUser(
  applicants: ApplicantLike[],
  consultantUserId: string
): boolean {
  return applicants.some((a) => {
    const uid = a.user_id || a.userId;
    if (!sameUserId(uid, consultantUserId)) return false;
    return isLeadConsultantApplicantType(a.applicantType || a.applicant_type || "");
  });
}

/** Ensure the logged-in architect is on the roster before replace_applicants runs. */
export function ensureArchitectInApplicantRoster(
  roster: { applicants?: unknown[] } | unknown[] | null | undefined,
  architectUserId: string,
  meta?: SessionUserMeta | null
): { applicants: unknown[] } {
  const applicants: ApplicantLike[] = Array.isArray(roster)
    ? (roster as ApplicantLike[])
    : Array.isArray(roster?.applicants)
      ? (roster.applicants as ApplicantLike[])
      : [];

  const architectId = architectUserId.trim();
  if (!architectId) {
    return { applicants: [...applicants] };
  }

  const entityName = pickEntityNameFromUserMeta(
    meta as Record<string, unknown> | null | undefined
  );

  if (applicantRowHasLeadConsultantUser(applicants, architectId)) {
    if (!entityName) {
      return { applicants: [...applicants] };
    }
    const updated = applicants.map((row) => {
      const uid = row.user_id || row.userId;
      if (!sameUserId(uid, architectId)) return row;
      const t = row.applicantType || row.applicant_type || "";
      if (!isLeadConsultantApplicantType(t)) return row;
      const existingName = pickText(
        (row as ApplicantLike & Record<string, unknown>).entity_name,
        (row as ApplicantLike & Record<string, unknown>).entityName
      );
      if (existingName) return row;
      return { ...row, entity_name: entityName };
    });
    return { applicants: updated };
  }

  const consultantType = (meta?.consultant_type || "Architect").trim() || "Architect";
  const name =
    [meta?.first_name, meta?.middle_name, meta?.last_name].filter(Boolean).join(" ").trim() ||
    "-";

  const addressLine1 = meta?.address_line1?.trim() || "";
  const addressLine2 = meta?.address_line2?.trim() || "";
  const addressLine3 = meta?.address_line3?.trim() || "";
  const city = meta?.city?.trim() || "";
  const pincode = meta?.pincode?.trim() || "";
  const resolved = resolveAddressLinesWithCityPincode(
    addressLine1,
    addressLine2,
    addressLine3,
    city,
    pincode
  );
  const residentialFromLines = [resolved.line1, resolved.line2, resolved.line3]
    .filter(Boolean)
    .join(", ");
  const addressFallback = meta?.address?.trim() || "";
  const cityPincode = formatCityPincode(city, pincode);
  const residentialWithCity =
    addressFallback && cityPincode && !addressFallback.includes(cityPincode)
      ? `${addressFallback.replace(/[,.\s]+$/, "")}, ${cityPincode}`
      : addressFallback;

  return {
    applicants: [
      ...applicants,
      {
        user_id: architectId,
        applicantType: consultantType,
        name,
        contactNumber: meta?.alternate_phone || meta?.mobile || "-",
        email: meta?.email || "-",
        registrationNo: meta?.coa_reg_no || meta?.lbs_license_no || "",
        licenseIssueDate: meta?.registration_date || meta?.lbs_expiry_date || "-",
        panNo: meta?.pan_no || meta?.pan || "-",
        residentialAddress: residentialFromLines || residentialWithCity || "-",
        officeAddress: meta?.address || "-",
        address_line1: meta?.address_line1,
        address_line2: meta?.address_line2,
        address_line3: meta?.address_line3,
        city: city || undefined,
        pincode: pincode || undefined,
        ...(entityName ? { entity_name: entityName } : {}),
      },
    ],
  };
}

export function validateOwnerForArchitectProject(
  applicants: ApplicantLike[] | null | undefined,
  architectUserId: string | null | undefined
): OwnerValidationResult {
  const ownerUserId = resolveOwnerUserIdFromApplicants(applicants);
  if (!ownerUserId) {
    return {
      ok: false,
      message:
        "Add a project Owner or Developer from the directory before submitting. They will sign applications in In Process.",
    };
  }
  if (architectUserId && sameUserId(ownerUserId, architectUserId)) {
    return {
      ok: false,
      message:
        "The project Owner or Developer must be a different account than the architect or licensed surveyor.",
    };
  }
  return { ok: true, ownerUserId };
}

/**
 * Resolve the applicant roster for architect owner checks / submit.
 * Prefers the local draft when it already has a linked Owner; otherwise falls back to
 * saved project applicant_details and projects.user_id so Update Project does not
 * false-positive when the UI shows an Owner but the draft was empty/stale.
 */
export function resolveApplicantsForOwnerValidation(
  draftApplicants: ApplicantLike[] | null | undefined,
  projectData?: {
    user_id?: string | null;
    applicant_details?: { applicants?: unknown[] | null } | null;
  } | null
): ApplicantLike[] {
  const draft = Array.isArray(draftApplicants) ? draftApplicants : [];
  if (applicantRosterHasOwner(draft)) {
    return draft;
  }

  // Draft has other applicants but no Owner/Developer — treat as intentional
  // removal. Do not fall back to saved applicant_details or invent a principal
  // from stale projects.user_id (that previously let Update Project succeed).
  if (draft.length > 0) {
    return draft;
  }

  const fromProject = Array.isArray(projectData?.applicant_details?.applicants)
    ? (projectData.applicant_details.applicants as ApplicantLike[])
    : [];
  if (applicantRosterHasOwner(fromProject)) {
    return fromProject;
  }

  const projectOwnerId =
    typeof projectData?.user_id === "string" ? projectData.user_id.trim() : "";
  if (!projectOwnerId) {
    return fromProject;
  }

  const source = fromProject;
  const ownerIndex = source.findIndex((row) =>
    isOwnerApplicantType(String(row.applicantType || row.applicant_type || ""))
  );

  if (ownerIndex >= 0) {
    return source.map((row, index) => {
      if (index !== ownerIndex) return row;
      const existingId = (row.user_id || row.userId || "").toString().trim();
      if (existingId) return row;
      return { ...row, user_id: projectOwnerId };
    });
  }

  if (source.length) {
    return [{ applicantType: "Owner", user_id: projectOwnerId }, ...source];
  }

  return [{ applicantType: "Owner", user_id: projectOwnerId }];
}

export function readSessionUserMetaFromStorage(): SessionUserMeta {
  if (typeof window === "undefined") {
    return { role: "", consultant_type: "" };
  }
  try {
    const stored = localStorage.getItem("userMetadata");
    if (stored) {
      return JSON.parse(stored) as SessionUserMeta;
    }
  } catch {
    /* ignore */
  }
  return {
    role: "",
    consultant_type: localStorage.getItem("consultantType") ?? "",
  };
}
