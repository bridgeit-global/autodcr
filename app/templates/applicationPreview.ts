"use client";

import { formatWardDisplayValue } from "@/app/lib/documentValidation/fieldLabels";
import { formatCoaExpiryDisplay } from "@/app/utils/coaMetadataDisplay";
import {
  addressLinesFromApplicantRecord,
  entityTypeToSignatoryDesignation,
  formatAddressLinesForLetterDisplay,
  personNameFromApplicantRecord,
  pickCityPincodeFromRecord,
  stripTrailingAddressPunctuation,
} from "@/app/utils/applicantRecordFields";
import {
  architectAddressMustacheAliases,
  clientAddressMustacheAliases,
  consultantAddressMustacheAliases,
  injectOwnerAddressSeedsFromPreviewSource,
  reapplyApplicantAddressLayoutOnFieldMap,
} from "@/app/utils/addressLinePreviewLayout";
import { buildBuildingProposalToHeaderLines } from "@/app/utils/cleanAppointmentLetterTypes";
import {
  formatPlaceNameForPrint,
  formatVillageDivisionForPlot,
} from "@/app/utils/applicationCatalog";
import {
  applicantTypeMatchesConsultant,
  templateConsultantApplicantKeywords,
  templateTypeToPdfTokenSuffix,
  type ConsultantLookupType,
} from "@/app/utils/consultantTemplateTokens";
import { NOCAS_SURVEYOR_TYPE } from "@/app/utils/nocasSurveyorType";
import {
  applyWardToOfficerName,
  CORRESPONDENCE_AUTHORITY_ALL,
  resolveBuildingProposalOffice,
  resolveBuildingProposalRegion,
  selectOfficesForAuthority,
  type BuildingProposalAddressBlock,
  type CorrespondenceOfficesByAuthority,
} from "@/app/utils/resolveBuildingProposalOffice";
import { resolveFireBrigadeOffice } from "@/app/utils/resolveFireBrigadeOffice";
import {
  APPLICATION_LETTER_LINE_HEIGHT_CSS,
  applicationLetterTypographyRootCss,
} from "@/app/utils/applicationLetterTypography";
import { getProjectBaseTitle } from "@/app/utils/projectTitleProposal";
import {
  clientHonorificFromApplicant,
  normalizeSalutation,
} from "@/app/utils/personSalutation";
import {
  formatPt,
  insetToPageMarginsPt,
  parseLetterheadContentInset,
  type LetterheadContentInset,
} from "@/app/utils/letterheadContentInset";
import { supabase } from "@/app/utils/supabase";
import {
  applyCatalogFieldOverrides,
  catalogApplicantTypeForDocument,
  catalogDocumentLetterheadSource,
  catalogDocumentShowsLetterhead,
  catalogPlaceholderFieldMap,
  fetchApplicationCatalogTypeByTitle,
  fetchDocumentsForApplicationType,
  fetchResolvedPlaceholdersForApplication,
  isTokenGridInternalDraftKey,
  pickCatalogDocument,
  formatCatalogDateDmy,
  fireBuildingRiseFromHeight,
  fireOccupancyGroupFromBuildingType,
  fireGrossConstructionAreaSqm,
  fireFeeAmountFromGrossArea,
  numberToDigitWords,
  resolveArchitectOrLsRoleLabel,
  resolveCatalogDocumentForPreview,
  type ApplicationCatalogDocument,
  type CatalogLetterheadSource,
} from "@/app/utils/applicationCatalog";
import { findConsultantApplicantInList } from "@/app/utils/consultantTemplateTokens";
import {
  isOwnerApplicantType,
  type PrincipalApplicantLabel,
} from "@/app/utils/projectAccess";
import { type TemplateFields, type TemplateType } from "./templateGenerators";

export type {
  BuildingProposalAddressBlock,
  CorrespondenceOfficesByAuthority,
} from "@/app/utils/resolveBuildingProposalOffice";

export { templateConsultantApplicantKeywords, templateTypeToPdfTokenSuffix } from "@/app/utils/consultantTemplateTokens";

export type ApplicationPreviewSource = {
  projectId?: string | null;
  selectedApplication?: string | null;
  applicationNo?: string | null;
  applicationCreatedAt?: string | null;
  /** COA registration no. from `auth.users` → `raw_user_meta_data` / session `user_metadata.coa_reg_no`. */
  coaRegNo?: string | null;
  /** COA expiry as stored (e.g. ISO `YYYY-MM-DD` in `coa_expiry_date`). */
  coaExpiryDate?: string | null;
  /** LBS license no. from `user_metadata.lbs_license_no` — used for Licensed Surveyor appointment preview Reg. No. */
  lbsLicenseNo?: string | null;
  /** LBS expiry (e.g. ISO) from `user_metadata.lbs_expiry_date` — used for Licensed Surveyor “Valid upto”. */
  lbsExpiryDate?: string | null;
  consultantName?: string | null;
  consultantCompanyName?: string | null;
  clientCompanyName?: string | null;
  clientName?: string | null;
  /** Owner `user_metadata.salutation` (Mr./Mrs.) when roster row omits it. */
  clientSalutation?: string | null;
  clientCompanyDesignation?: string | null;
  /** Resolved print label under owner DSC (from `entity_signer` or entity-type fallback). */
  clientSignatoryDesignation?: string | null;
  clientAddressLine1?: string | null;
  clientAddressLine2?: string | null;
  clientAddressLine3?: string | null;
  clientCity?: string | null;
  clientPincode?: string | null;
  ownerLetterheadUrl?: string | null;
  /** Appointed consultant's letterhead — used instead of the owner's on acceptance letters. */
  consultantLetterheadUrl?: string | null;
  /** Saved content-area inset for the owner letterhead (page %). Missing = legacy defaults. */
  ownerLetterheadInset?: LetterheadContentInset | null;
  /** Saved content-area inset for the appointed consultant letterhead (page %). */
  consultantLetterheadInset?: LetterheadContentInset | null;
  ownerDebug?: unknown;
  consultantAddressLine1?: string | null;
  consultantAddressLine2?: string | null;
  consultantAddressLine3?: string | null;
  consultantCity?: string | null;
  consultantPincode?: string | null;
  consultantMobile?: string | null;
  consultantEmail?: string | null;
  /** Applicant directory ids (`user_id` on the row) for COA lookup when JWT is not the consultant. */
  consultantLookupUserIds?: string[];
  /** Building Proposal offices from `public.building_proposal_offices` (by authority, then slug). */
  buildingProposalOfficesByKey?: CorrespondenceOfficesByAuthority;
  /** Fire Brigade RCC offices (`correspondence_type = fire_consultant`). */
  fireConsultantOfficesByKey?: CorrespondenceOfficesByAuthority;
  /**
   * For all types that have an acceptance letter: `appointment` → default template,
   * `acceptance` → `{type}_acceptance.html` in Application_Templates.
   * Replaces the old `architectHtmlVariant` (kept for backward compatibility).
   */
  letterVariant?: "appointment" | "acceptance";
  /** @deprecated Use `letterVariant` instead. Kept for backward compatibility. */
  architectHtmlVariant?: "appointment" | "acceptance";
  /** Catalog `application_documents.id` — picks HTML/placeholders when letter_variant is not unique. */
  catalogDocumentId?: string | null;
  /** Already loaded on the page — skips another catalog type/document round trip. */
  resolvedCatalogDocument?: ApplicationCatalogDocument | null;
  /** Placeholders already resolved for this document. */
  resolvedPlaceholders?: import("@/app/utils/applicationCatalog").CatalogLinkedPlaceholder[] | null;
  /** Catalog applicant_type used with resolvedPlaceholders. */
  resolvedApplicantType?: string | null;
  /**
   * `projects.application_urls` key encoded in the saved-PDF QR.
   * For multi-doc department permissions this is `catalogDocumentId`; for dual-letter
   * consultants it is `templateType` or the acceptance key.
   */
  applicationUrlsKey?: string | null;
  /** When set, HTML preview embeds a QR for this URL (skips DB lookup). */
  savedPdfUrlForQr?: string | null;
  /**
   * Session overrides from Application Details Letter fields.
   * Keys are catalog `{{TOKEN}}` and/or legacy `$project_*` keys (with or without `$`).
   * Applied after catalogPlaceholderFieldMap so typed values win in preview/PDF.
   * May also include `__token_grid_row_counts__` / `__token_grid_repeatable_meta__`
   * for expand/trim of Partner-style repeatable tables before token replace.
   */
  fieldOverrides?: Record<string, string> | null;
  projectData?: {
    title?: string;
    /** The architect's Supabase auth UUID stored at the project level (projects.architect_user_id). Used as a fallback to fetch architect metadata when the applicant row lacks a user_id. */
    architect_user_id?: string | null;
    project_info?: {
      proposalNo?: string;
      proposal_no?: string;
      title?: string;
      fullNameOfApplicant?: string;
      propertyAddress?: string;
      /** Project Details → Pincode (EEBP acceptance letter “Mumbai - …”). */
      pincode?: string;
    } | null;
    save_plot_details?: {
      planningAuthority?: string;
      region?: string;
      ward?: string;
      zone?: string;
      /** Matches Project Details → "This plot belongs to" (CS vs CTS vs F.P.). */
      plotBelongsTo?: "" | "CTS No." | "CS No." | "F.P.No";
      /** Survey numbers (CS or CTS) from project / area form — same as "CTS No." selection. */
      proposedCtsNumber?: string[] | string;
      villageName?: string;
      roadName?: string;
      majorUseOfPlot?: string;
      grossPlotArea?: string | number;
      /** DigiSatbara primary PR download date → Plot Area Certificate {{DATE_OF_PRC}}. */
      prcDownloadDate?: string;
      prc_download_date?: string;
    } | null;
    /** Building Details page — height, FSI, etc. */
    building_details?: {
      height?: string | number;
      buildingType?: string;
      fsiBuiltUpArea?: string | number;
      grossConstructionArea?: string | number;
      grossPlotAreaResidential?: string | number;
      grossPlotAreaCommercial?: string | number;
      [key: string]: unknown;
    } | null;
    applicant_details?: {
      applicants?: Array<{
        user_id?: string;
        applicantType?: string;
        applicant_type?: string;
        name?: string;
        entity_name?: string;
        entityName?: string;
        address_line1?: string;
        address_line2?: string;
        address_line3?: string;
        addressLine1?: string;
        addressLine2?: string;
        addressLine3?: string;
        city?: string;
        pincode?: string;
        pin_code?: string;
        zip?: string;
        registrationNumber?: string;
        registrationNo?: string;
        residentialAddress?: string;
      }>;
    } | null;
  } | null;
};

/**
 * Letterhead follows `application_documents.letterhead_source` only.
 * owner → ownerLetterheadUrl; architect_or_ls / consultant → consultantLetterheadUrl.
 * Never fall back across parties or to the viewer. Missing URL → "".
 */
function resolveLetterheadUrlForVariant(
  source?: ApplicationPreviewSource,
  opts?: {
    preferConsultant?: boolean;
    letterheadSource?: CatalogLetterheadSource | null;
    catalogDocument?: ApplicationCatalogDocument | null;
  }
): string {
  const ownerLetterheadUrl = source?.ownerLetterheadUrl?.trim() || "";
  const consultantLetterheadUrl = source?.consultantLetterheadUrl?.trim() || "";
  const isAcceptanceLetter =
    (source?.letterVariant ?? source?.architectHtmlVariant) === "acceptance";
  const letterheadSource: CatalogLetterheadSource =
    opts?.letterheadSource ??
    (opts?.catalogDocument
      ? catalogDocumentLetterheadSource(opts.catalogDocument)
      : source?.resolvedCatalogDocument
        ? catalogDocumentLetterheadSource(source.resolvedCatalogDocument)
        : opts?.preferConsultant || isAcceptanceLetter
          ? "consultant"
          : "owner");
  if (letterheadSource === "owner") return ownerLetterheadUrl;
  return consultantLetterheadUrl;
}

/**
 * Content-area inset follows the same assigned-party rules as the letterhead URL.
 * Missing/invalid → null (injectPaginatedStyles keeps hardcoded margins).
 */
function resolveLetterheadInsetForVariant(
  source?: ApplicationPreviewSource,
  opts?: {
    preferConsultant?: boolean;
    letterheadSource?: CatalogLetterheadSource | null;
    catalogDocument?: ApplicationCatalogDocument | null;
  }
): LetterheadContentInset | null {
  const isAcceptanceLetter =
    (source?.letterVariant ?? source?.architectHtmlVariant) === "acceptance";
  const letterheadSource: CatalogLetterheadSource =
    opts?.letterheadSource ??
    (opts?.catalogDocument
      ? catalogDocumentLetterheadSource(opts.catalogDocument)
      : source?.resolvedCatalogDocument
        ? catalogDocumentLetterheadSource(source.resolvedCatalogDocument)
        : opts?.preferConsultant || isAcceptanceLetter
          ? "consultant"
          : "owner");
  const raw =
    letterheadSource === "owner"
      ? source?.ownerLetterheadInset
      : source?.consultantLetterheadInset;
  return parseLetterheadContentInset(raw);
}

/** Pincode for EEBP acceptance “Mumbai - …” line (project info or BP address line 3). */
function resolveAcceptanceEebpPincode(
  projectPincode?: string,
  buildingProposalLine3?: string
): string {
  const fromProject = (projectPincode || "").trim();
  if (fromProject) return fromProject;
  const line3 = (buildingProposalLine3 || "").trim();
  const match = line3.match(/Mumbai\s*-\s*([\d][\d\s]{4,})/i);
  return match ? match[1].replace(/\s+/g, " ").trim() : "";
}

export function mapSelectedApplicationToTemplate(
  selectedApplication?: string | null
): TemplateType {
  const value = (selectedApplication || "").toLowerCase();
  if (value.includes("fire")) return "Fire Safety Consultant";
  if (
    value.includes("mep") ||
    value.includes("m&e") ||
    value.includes("mechanical") ||
    value.includes("electrical")
  )
    return "M&E Consultant";
  if (value.includes("structural")) return "Structural Engineer";
  if (value.includes("parking")) return "Parking Consultant";
  if (value.includes("rain")) return "Rainwater Consultant";
  if (value.includes("site supervisor") || value.includes("site_supervisor")) {
    return "Site Supervisor";
  }
  if (value.includes("horticulturist")) return "Horticulturist";
  if (value.includes("landscape")) return "Landscape Consultant";
  if (value.includes("geotechnical")) return "Geotechnical Consultant";
  if (value.includes("environment")) return "Environmental Consultant";
  if (value.includes("town planner") || value.includes("townplanner")) return "Town Planner";
  if (value.includes("pmc") || value.includes("project manager")) return "PMC / Project Manager";
  if (value.includes("plumber")) return "Plumber";
  if (value.includes("licensed surveyor")) return "Licensed Surveyor";
  if (value.includes("architect")) return "Architect";
  return "Architect";
}

/**
 * Which roster role to load letterhead for, from `application_documents.letterhead_source`.
 * Multi-doc types (Document Checklist) must use the selected document — not the app title.
 */
export function templateTypeForLetterheadSource(
  letterheadSource: CatalogLetterheadSource,
  doc?: Pick<ApplicationCatalogDocument, "slug" | "category" | "html"> | null,
  fallbackTemplateType?: TemplateType
): ConsultantLookupType {
  if (letterheadSource === "architect_or_ls") return "Architect";
  if (letterheadSource === "owner") return fallbackTemplateType ?? "Architect";
  const haystack = [doc?.category, doc?.slug, doc?.html, fallbackTemplateType]
    .filter(Boolean)
    .join(" ");
  // AAI Site Elevation is signed on the NOCAS surveyor letterhead, not Architect.
  if (
    /site_elevation_coordinates|site-elevation-coordinates/i.test(haystack)
  ) {
    return NOCAS_SURVEYOR_TYPE;
  }
  return mapSelectedApplicationToTemplate(haystack);
}

export function pickConsultantLookupUserIdsFromProject(
  templateType: ConsultantLookupType,
  projectData: ApplicationPreviewSource["projectData"]
): string[] {
  const applicants = projectData?.applicant_details?.applicants || [];
  const row = applicants.find((a) =>
    applicantTypeMatchesConsultant(a.applicantType || a.applicant_type || "", templateType)
  );
  const uid =
    row && typeof row.user_id === "string" ? row.user_id.trim() : "";
  if (uid) return [uid];

  // Architect appointment: always resolve the appointed architect's auth id.
  if (templateType === "Architect") {
    const architectProjectUid =
      typeof projectData?.architect_user_id === "string"
        ? projectData.architect_user_id.trim()
        : "";
    if (architectProjectUid) return [architectProjectUid];
    const architectRow = applicants.find((a) =>
      (a.applicantType || a.applicant_type || "").toLowerCase().includes("architect")
    );
    const architectRowUid =
      architectRow && typeof architectRow.user_id === "string"
        ? architectRow.user_id.trim()
        : "";
    if (architectRowUid) return [architectRowUid];
  }

  return [];
}

function getCurrentDate(): string {
  const date = new Date();
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatApplicationDate(value?: string | null): string {
  if (!value) return getCurrentDate();
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return getCurrentDate();
  const day = String(parsed.getDate()).padStart(2, "0");
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
}

function joinProposedCsOrCtsNos(source?: ApplicationPreviewSource): string {
  const raw = source?.projectData?.save_plot_details?.proposedCtsNumber;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (Array.isArray(raw)) return raw.filter(Boolean).join(", ");
  return "";
}

/**
 * Subject line survey numbers: two items → `338 & 340`; three or more → `2, 3, 4 & 6`.
 */
function formatSurveyNumbersListForSubject(joinedList: string): string {
  const cleaned = joinedList.replace(/^\(|\)$/g, "").trim();
  if (!cleaned) return "";
  const parts = cleaned
    .split(/[,，]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} & ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")} & ${parts[parts.length - 1]}`;
}

/** Subject-line survey label (`C.T.S. No(s).`) chosen by Project Details `plotBelongsTo`. */
function surveyLabelForSubjectLine(plotBelongs?: string): string {
  switch (plotBelongs) {
    case "CS No.":
      return "C.S. No(s).";
    case "F.P.No":
      return "F.P. No(s).";
    default:
      return "C.T.S. No(s).";
  }
}

/** Matches the survey label baked into the subject token value, e.g. `C.T.S. No(s). 338 & 340`. */
const SURVEY_SUBJECT_LABEL_PREFIX = /^((?:C\.T\.S\.|C\.S\.|F\.P\.)\s*No\(s\)\.)\s*/i;

/**
 * Splits `C.T.S. No(s). 338 & 340` so the Application Details row can show the
 * survey kind as the field label and only the numbers as the value.
 */
function splitSurveySubjectValue(value: string): { label?: string; numbers: string } {
  const match = value.match(SURVEY_SUBJECT_LABEL_PREFIX);
  if (!match) return { numbers: value.trim() };
  return { label: match[1].trim(), numbers: value.slice(match[0].length).trim() };
}

/** Village / division / TPS wording matching the Project Details dropdown label. */
function villageDivisionFieldLabel(plotBelongs?: string): string {
  switch (plotBelongs) {
    case "CS No.":
      return "Division";
    case "CTS No.":
      return "Village";
    case "F.P.No":
      return "TPS schema";
    default:
      return "Village / division";
  }
}

/** Label before bracketed survey numbers — includes “No.” like Project Details (`plotBelongsTo`). */
function surveyNumbersKindLabel(plotBelongs?: string): string | undefined {
  switch (plotBelongs) {
    case "CTS No.":
      return "CTS No.";
    case "CS No.":
      return "CS No.";
    case "F.P.No":
      return "F.P. No";
    default:
      return undefined;
  }
}

/** Renders `(338, 340)` from stored numbers (comma-separated list inside parentheses). */
function bracketSurveyNumberList(joinedList: string): string {
  const trimmed = joinedList.trim();
  if (!trimmed) return "";
  if (/^\(.*\)$/.test(trimmed)) return trimmed;
  return `(${trimmed})`;
}

/**
 * DOCX placeholders like `project_CS/CTSNos`: kind label outside brackets, values inside —
 * e.g. `CTS No. (338, 340)` or `CS No. (338, 340)`. If plot type is unknown, brackets only.
 */
function formatCsCtsSurveyToken(source?: ApplicationPreviewSource): string {
  const joined = joinProposedCsOrCtsNos(source).trim();
  if (!joined) return "";
  const bracketed = bracketSurveyNumberList(joined);
  const kind = surveyNumbersKindLabel(source?.projectData?.save_plot_details?.plotBelongsTo);
  return kind ? `${kind} ${bracketed}` : bracketed;
}

export function mapApplicationPreviewFields(
  source: ApplicationPreviewSource,
  templateType?: TemplateType
): TemplateFields {
  const projectInfo = source.projectData?.project_info || {};
  const savePlot = source.projectData?.save_plot_details || {};
  const joined = joinProposedCsOrCtsNos(source).trim();
  const ctsNo = joined ? bracketSurveyNumberList(joined) : source.applicationNo || "-";
  const isLicensedSurveyorLetter = templateType === "Licensed Surveyor";
  const isFireConsultantLetter = templateType === "Fire Safety Consultant";
  const fireBrigadeAddress = isFireConsultantLetter
    ? resolveFireBrigadeOffice(
      savePlot.ward,
      selectOfficesForAuthority(
        source.fireConsultantOfficesByKey,
        savePlot.planningAuthority
      )
    )
    : undefined;

  return {
    CurrentDate: formatApplicationDate(source.applicationCreatedAt),
    WardName: savePlot.ward || "-",
    ZoneName: savePlot.zone || "-",
    OfficeAddress: projectInfo.propertyAddress || "-",
    CTSNo: ctsNo || source.applicationNo || "-",
    VillageName: savePlot.villageName
      ? formatPlaceNameForPrint(savePlot.villageName)
      : "-",
    TalukaName: "-",
    DistrictName: "Mumbai",
    RoadWidth: "-",
    RoadName: savePlot.roadName || "-",
    MainRoadWidth: "-",
    MainRoadName: savePlot.roadName || "-",
    ApplicantName: projectInfo.fullNameOfApplicant || source.projectData?.title || "-",
    FirmName: source.projectData?.title || "-",
    ConsultantName: "-",
    ConsultantType: source.selectedApplication || "-",
    CouncilRegNo: isLicensedSurveyorLetter
      ? source.lbsLicenseNo?.trim() || "-"
      : source.coaRegNo?.trim() || "-",
    RegValidityDate: isLicensedSurveyorLetter
      ? formatCoaExpiryDisplay(source.lbsExpiryDate) || "-"
      : formatCoaExpiryDisplay(source.coaExpiryDate) || "-",
    ...(fireBrigadeAddress
      ? {
        CorrespondenceOfficerName: fireBrigadeAddress.officerName,
        CorrespondenceLine1: fireBrigadeAddress.line1,
        CorrespondenceLine2: fireBrigadeAddress.line2,
        CorrespondenceLine3: fireBrigadeAddress.line3,
      }
      : {}),
    // TODO: Map final backend fields once mapping contract is finalized:
    // - project_Proposal_Number
    // - consultant registration and validity
    // - office/taluka/district authoritative values
  };
}

export function mapToPdfFieldValues(
  fields: TemplateFields,
  source?: ApplicationPreviewSource,
  templateType?: TemplateType
): Record<string, string | undefined> {
  const pickText = (...values: Array<unknown>): string => {
    for (const value of values) {
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
  };
  const sanitizeAddressLine = stripTrailingAddressPunctuation;

  const applicants = source?.projectData?.applicant_details?.applicants || [];
  const ownerApplicant = applicants.find((applicant) =>
    isOwnerApplicantType(applicant.applicantType || applicant.applicant_type || "")
  );
  const isLicensedSurveyorLetter = templateType === "Licensed Surveyor";
  const primaryConsultantApplicant = applicants.find((applicant) =>
    applicantTypeMatchesConsultant(
      applicant.applicantType || applicant.applicant_type || "",
      templateType || "Architect"
    )
  );
  const architectApplicant = applicants.find((applicant) =>
    (applicant.applicantType || applicant.applicant_type || "").toLowerCase().includes("architect")
  );
  const consultantRoleLabel =
    templateType === "Licensed Surveyor"
      ? "Licensed Surveyor"
      : templateType || "Architect";
  const consultantName =
    primaryConsultantApplicant?.name?.trim() || source?.consultantName?.trim() || "";
  const consultantFromApplicant = addressLinesFromApplicantRecord(
    primaryConsultantApplicant as Record<string, unknown> | undefined
  );
  // Address resolution priority (per consultant):
  //   1. The applicant row in applicant_details (address_line1/2/3 or residentialAddress).
  //   2. source.consultantAddressLine* (auth.users user_metadata).
  const consultantRawAddressLine1 = sanitizeAddressLine(
    pickText(
      primaryConsultantApplicant?.address_line1,
      (primaryConsultantApplicant as { addressLine1?: string })?.addressLine1,
      consultantFromApplicant.line1,
      source?.consultantAddressLine1
    )
  );
  const consultantRawAddressLine2 = sanitizeAddressLine(
    pickText(
      primaryConsultantApplicant?.address_line2,
      (primaryConsultantApplicant as { addressLine2?: string })?.addressLine2,
      consultantFromApplicant.line2,
      source?.consultantAddressLine2
    )
  );
  const consultantRawAddressLine3 = sanitizeAddressLine(
    pickText(
      primaryConsultantApplicant?.address_line3,
      (primaryConsultantApplicant as { addressLine3?: string })?.addressLine3,
      consultantFromApplicant.line3,
      source?.consultantAddressLine3
    )
  );
  const consultantCityPincode = pickCityPincodeFromRecord(
    primaryConsultantApplicant as Record<string, unknown> | undefined
  );
  const consultantAddressFormatted = formatAddressLinesForLetterDisplay(
    consultantRawAddressLine1,
    consultantRawAddressLine2,
    consultantRawAddressLine3,
    consultantCityPincode.city,
    consultantCityPincode.pincode
  );
  const consultantAddressLine1 = consultantAddressFormatted.line1;
  const consultantAddressLine2 = consultantAddressFormatted.line2;
  const consultantAddressLine3 = consultantAddressFormatted.line3;
  const architectName =
    architectApplicant?.name?.trim() || (templateType === "Architect" ? consultantName : "");
  // For the architect block (used by every template either as primary or CC),
  // the architect's applicant row in `applicant_details` wins. When the
  // architect is also the logged-in consultant (Architect template), the
  // applicant row will typically be the *same* row picked as the primary, so
  // they resolve identically. We fall back to consultantAddressLine* only when
  // the applicant row has no address_line1/2/3 set.
  const isArchitectAlsoLoggedInConsultant =
    Boolean(architectApplicant) &&
    architectApplicant === primaryConsultantApplicant;
  const architectFallbackLine1 = isArchitectAlsoLoggedInConsultant
    ? consultantRawAddressLine1
    : "";
  const architectFallbackLine2 = isArchitectAlsoLoggedInConsultant
    ? consultantRawAddressLine2
    : "";
  const architectFallbackLine3 = isArchitectAlsoLoggedInConsultant
    ? consultantRawAddressLine3
    : "";
  const isArchitectAppointmentLetter = templateType === "Architect";
  const proposalNumber = source?.projectData?.project_info?.proposalNo?.trim();
  const planningAuthority =
    source?.projectData?.save_plot_details?.planningAuthority?.trim() || "BMC";
  const street = source?.projectData?.save_plot_details?.roadName?.trim();
  const divisionVillage = source?.projectData?.save_plot_details?.villageName?.trim();
  const wardForProjectToken = source?.projectData?.save_plot_details?.ward?.trim();
  const regionForProjectToken = source?.projectData?.save_plot_details?.region?.trim();
  const rawSurveyList = joinProposedCsOrCtsNos(source).trim();
  const plotBelongs = source?.projectData?.save_plot_details?.plotBelongsTo;
  const surveyLabelForSubject = surveyLabelForSubjectLine(plotBelongs);
  const csCtsNosSubjectDisplay = rawSurveyList
    ? `${surveyLabelForSubject} ${formatSurveyNumbersListForSubject(rawSurveyList)}`
    : "";
  const divisionVillageForSubject = divisionVillage
    ? formatVillageDivisionForPlot(divisionVillage, plotBelongs)
    : undefined;
  const consultantApplicantRegNo =
    primaryConsultantApplicant?.registrationNumber?.trim() ||
    primaryConsultantApplicant?.registrationNo?.trim() ||
    "";
  const consultantMobile = pickText(
    source?.consultantMobile,
    (primaryConsultantApplicant as any)?.alternate_phone,
    (primaryConsultantApplicant as any)?.alternatePhone,
    (primaryConsultantApplicant as any)?.mobile,
    (primaryConsultantApplicant as any)?.phone
  );
  const consultantEmail = pickText(
    source?.consultantEmail,
    (primaryConsultantApplicant as any)?.email,
    (primaryConsultantApplicant as any)?.Email
  );
  const consultantCompanyName = pickText(
    primaryConsultantApplicant?.entity_name,
    primaryConsultantApplicant?.entityName,
    consultantFromApplicant.company,
    source?.consultantCompanyName
  );
  const consultantRegNo = isLicensedSurveyorLetter
    ? (source?.lbsLicenseNo?.trim() ?? "")
    : consultantApplicantRegNo || (source?.coaRegNo?.trim() ?? "");
  const consultantValidityDisplay = isLicensedSurveyorLetter
    ? (formatCoaExpiryDisplay(source?.lbsExpiryDate) ?? "")
    : (formatCoaExpiryDisplay(source?.coaExpiryDate) ?? "");
  const clientCompanyNameEarly = source?.clientCompanyName?.trim() || "";
  const personFromOwnerRow = personNameFromApplicantRecord(
    ownerApplicant as Record<string, unknown> | undefined
  );
  const sourceClientName = source?.clientName?.trim() || "";
  const sourceClientIsCompany =
    Boolean(sourceClientName) &&
    Boolean(clientCompanyNameEarly) &&
    sourceClientName.toLowerCase() === clientCompanyNameEarly.toLowerCase();
  // Signatory line is the designated partner / director person, never the firm `name`.
  const clientName =
    personFromOwnerRow ||
    (!sourceClientIsCompany ? sourceClientName : "") ||
    "-";
  const clientAddressFormatted = formatAddressLinesForLetterDisplay(
    sanitizeAddressLine(
      pickText(
        ownerApplicant?.address_line1,
        ownerApplicant?.addressLine1,
        source?.clientAddressLine1
      )
    ),
    sanitizeAddressLine(
      pickText(
        ownerApplicant?.address_line2,
        ownerApplicant?.addressLine2,
        source?.clientAddressLine2
      )
    ),
    sanitizeAddressLine(
      pickText(
        ownerApplicant?.address_line3,
        ownerApplicant?.addressLine3,
        source?.clientAddressLine3
      )
    ),
    pickText(ownerApplicant?.city, (ownerApplicant as { City?: string } | undefined)?.City),
    pickText(
      ownerApplicant?.pincode,
      ownerApplicant?.pin_code,
      (ownerApplicant as { zip?: string } | undefined)?.zip
    )
  );
  const clientAddressLine1 = clientAddressFormatted.line1;
  const clientAddressLine2 = clientAddressFormatted.line2;
  const clientAddressLine3 = clientAddressFormatted.line3;
  // Owner LLP / company name: applicant_details.entity_name via previewSource, else auth metadata.
  const clientCompanyName = source?.clientCompanyName?.trim() || "";

  const architectFromApplicant = addressLinesFromApplicantRecord(
    architectApplicant as Record<string, unknown> | undefined
  );
  const architectCityPincode = pickCityPincodeFromRecord(
    architectApplicant as Record<string, unknown> | undefined
  );
  const architectAddressFormatted = formatAddressLinesForLetterDisplay(
    sanitizeAddressLine(
      pickText(
        architectApplicant?.address_line1,
        (architectApplicant as { addressLine1?: string })?.addressLine1,
        architectFromApplicant.line1,
        architectFallbackLine1,
        isArchitectAppointmentLetter ? consultantRawAddressLine1 : "",
        isArchitectAppointmentLetter ? source?.consultantAddressLine1 : ""
      )
    ),
    sanitizeAddressLine(
      pickText(
        architectApplicant?.address_line2,
        (architectApplicant as { addressLine2?: string })?.addressLine2,
        architectFromApplicant.line2,
        architectFallbackLine2,
        isArchitectAppointmentLetter ? consultantRawAddressLine2 : "",
        isArchitectAppointmentLetter ? source?.consultantAddressLine2 : ""
      )
    ),
    sanitizeAddressLine(
      pickText(
        architectApplicant?.address_line3,
        (architectApplicant as { addressLine3?: string })?.addressLine3,
        architectFromApplicant.line3,
        architectFallbackLine3,
        isArchitectAppointmentLetter ? consultantRawAddressLine3 : "",
        isArchitectAppointmentLetter ? source?.consultantAddressLine3 : ""
      )
    ),
    architectCityPincode.city,
    architectCityPincode.pincode
  );
  const architectAddressLine1 = architectAddressFormatted.line1;
  const architectAddressLine2 = architectAddressFormatted.line2;
  const architectAddressLine3 = architectAddressFormatted.line3;
  // Architect "To," company = architect firm (entity_name); do not fall back to owner firm.
  const architectCompanyForLetter = pickText(
    architectApplicant?.entity_name,
    architectApplicant?.entityName,
    architectFromApplicant.company,
    isArchitectAppointmentLetter ? source?.consultantCompanyName : ""
  );

  const clientCompanyDesignation = source?.clientCompanyDesignation?.trim() || "";
  const clientSignatoryFromSource = source?.clientSignatoryDesignation?.trim() || "";
  const letterheadImageUrl = resolveLetterheadUrlForVariant(source, {
    catalogDocument: source?.resolvedCatalogDocument,
  });
  const displayClientCompanyDesignation =
    clientSignatoryFromSource ||
    (clientCompanyDesignation
      ? entityTypeToSignatoryDesignation(clientCompanyDesignation)
      : "");
  // Individual: title sits under the name (not above like Proprietor / Director).
  const displayClientDesignationBelow =
    clientCompanyDesignation.trim().toLowerCase() === "individual" ? "Owner" : "";
  const isFireConsultantLetter = templateType === "Fire Safety Consultant";
  const buildingProposalAddressRaw = resolveBuildingProposalOffice(
    regionForProjectToken,
    wardForProjectToken,
    selectOfficesForAuthority(source?.buildingProposalOfficesByKey, planningAuthority)
  );
  const buildingProposalAddressFormatted = buildingProposalAddressRaw
    ? formatAddressLinesForLetterDisplay(
      buildingProposalAddressRaw.line1,
      buildingProposalAddressRaw.line2,
      buildingProposalAddressRaw.line3
    )
    : null;
  let buildingProposalAddress = buildingProposalAddressFormatted
    ? {
      officerName: buildingProposalAddressRaw!.officerName,
      organisation: buildingProposalAddressRaw!.organisation,
      line1: buildingProposalAddressFormatted.line1,
      line2: buildingProposalAddressFormatted.line2,
      line3: buildingProposalAddressFormatted.line3,
    }
    : undefined;
  const regionForBuildingProposalDesignation = resolveBuildingProposalRegion(
    regionForProjectToken,
    wardForProjectToken
  )
    .trim()
    .toLowerCase();
  let officerDesignationDisplay = "O/o The Dy. Ch. Eng. (B.P.)";
  let officerZoneSuffix =
    regionForBuildingProposalDesignation === "eastern"
      ? "E. S.,"
      : ["western", "western suburb i", "western suburb ii"].includes(
        regionForBuildingProposalDesignation
      )
        ? "W. S.,"
        : "";
  let buildingProposalBaseDesignation =
    ["western", "western suburb i", "western suburb ii"].includes(
      regionForBuildingProposalDesignation
    )
      ? "The Executive Engineer (W.S.) - I"
      : "The Executive Engineer (E.S.) - I";
  let buildingProposalOfficerLine = [officerDesignationDisplay, officerZoneSuffix]
    .filter((part) => part.trim().length > 0)
    .join(" ");
  let buildingProposalToHeader = buildBuildingProposalToHeaderLines(
    buildingProposalBaseDesignation,
    buildingProposalOfficerLine
  );

  // Authorities with their own office rows (e.g. SRA) address the officer straight
  // from `officer_name` — no "O/o The Dy. Ch. Eng. (B.P.)" / zone suffix line.
  const authorityOfficerName =
    buildingProposalAddressRaw &&
      buildingProposalAddressRaw.authority !== CORRESPONDENCE_AUTHORITY_ALL
      ? applyWardToOfficerName(
        buildingProposalAddressRaw.officerName,
        wardForProjectToken
      ).trim()
      : "";
  if (authorityOfficerName) {
    buildingProposalBaseDesignation = authorityOfficerName;
    officerDesignationDisplay = "";
    officerZoneSuffix = "";
    buildingProposalOfficerLine = "";
    buildingProposalToHeader = buildBuildingProposalToHeaderLines(
      buildingProposalBaseDesignation,
      ""
    );
  }

  // Ward → Mumbai Fire Brigade RCC office (Fire Consultant letters + Fire department forms).
  const fireBrigadeAddressRaw = resolveFireBrigadeOffice(
    wardForProjectToken,
    selectOfficesForAuthority(source?.fireConsultantOfficesByKey, planningAuthority)
  );
  const fireBrigadeAddressFormatted = fireBrigadeAddressRaw
    ? formatAddressLinesForLetterDisplay(
      fireBrigadeAddressRaw.line1,
      fireBrigadeAddressRaw.line2,
      fireBrigadeAddressRaw.line3
    )
    : null;

  if (isFireConsultantLetter && fireBrigadeAddressRaw) {
    // Legacy Fire Consultant appointment/acceptance still remaps BP To-block tokens.
    const fireAddressFormatted = formatAddressLinesForLetterDisplay(
      fireBrigadeAddressRaw.line2,
      fireBrigadeAddressRaw.line3,
      ""
    );
    buildingProposalAddress = {
      officerName: fireBrigadeAddressRaw.officerName,
      organisation: fireBrigadeAddressRaw.organisation,
      line1: fireAddressFormatted.line1,
      line2: fireAddressFormatted.line2,
      line3: fireAddressFormatted.line3,
    };
    buildingProposalBaseDesignation = "";
    officerDesignationDisplay = "";
    officerZoneSuffix = "";
    buildingProposalOfficerLine = "";
    const fireLine2 = fireBrigadeAddressRaw.line1.trim();
    buildingProposalToHeader = {
      line1: fireBrigadeAddressRaw.officerName.trim(),
      line2: fireLine2.endsWith(",") ? fireLine2 : `${fireLine2},`,
    };
  }
  const suffix = templateTypeToPdfTokenSuffix(templateType);
  const genericConsultantTemplateTokens: Record<string, string> = {
    [`project_Consultant_${suffix}`]: consultantRoleLabel,
    [`project_Consultant_${suffix}.`]: consultantRoleLabel,
    [`project_Consultant_${suffix}._Type`]: consultantRoleLabel,
    [`project_Name_${suffix}`]: consultantName,
    [`project_Name_${suffix}.`]: consultantName,
    [`project_Company_Name_${suffix}`]: consultantCompanyName,
    [`project_Company_Name_${suffix}.`]: consultantCompanyName,
    [`project_${suffix}_Approved_For`]: consultantCompanyName
      ? `For ${consultantCompanyName},`
      : "",
    [`project_Address_line1_${suffix}`]: consultantAddressLine1,
    [`project_Address_line2_${suffix}`]: consultantAddressLine2,
    [`project_Address_line3_${suffix}`]: consultantAddressLine3,
    [`project_RegNo_${suffix}`]: consultantRegNo,
    [`project_RegNo_${suffix}.`]: consultantRegNo,
    [`project_Validity_${suffix}`]: consultantValidityDisplay,
    [`project_Validity_${suffix}.`]: consultantValidityDisplay,
    [`project_Mobile_${suffix}`]: consultantMobile,
    [`project_Email_${suffix}`]: consultantEmail,
  };

  if (
    process.env.NODE_ENV === "development" &&
    templateType === "Fire Safety Consultant"
  ) {
    console.log("[fire-preview-debug]", {
      templateType,
      consultantKeywords: templateConsultantApplicantKeywords(templateType),
      primaryConsultantApplicant,
      consultantAddressLine1,
      consultantAddressLine2,
      consultantAddressLine3,
      sourceConsultantAddressLine1: source?.consultantAddressLine1 || "",
      sourceConsultantAddressLine2: source?.consultantAddressLine2 || "",
      sourceConsultantAddressLine3: source?.consultantAddressLine3 || "",
    });
  }

  return {
    // Keep only tokens that are used by current HTML templates:
    // `architect.html` and `licensed-surveyor.html`.
    project_date_generation: fields.CurrentDate,
    // Common subject + re line fields
    project_Letter_Appointment_Role: consultantRoleLabel,
    "project_CS/CTSNos.": csCtsNosSubjectDisplay,
    "project_Division/Village": divisionVillageForSubject,
    project_Street: street || undefined,
    "project_Ward.": wardForProjectToken || undefined,
    project_Planning_Authority: planningAuthority,
    project_Proposal_Number: proposalNumber || undefined,
    project_Project_Title: (() => {
      const proposalNo = pickText(
        source?.projectData?.project_info?.proposalNo,
        source?.projectData?.project_info?.proposal_no
      );
      const infoTitle = pickText(source?.projectData?.project_info?.title);
      const base = getProjectBaseTitle(
        pickText(source?.projectData?.title),
        proposalNo,
        infoTitle
      );
      return base || fields.FirmName?.trim() || undefined;
    })(),
    project_Type_of_Development:
      source?.projectData?.save_plot_details?.majorUseOfPlot?.trim() || undefined,

    // Client signature block (common)
    project_Client_Company_Name: clientCompanyName,
    project_Owner_For_Label: clientCompanyName ? "For " : "",
    project_Owner_For_Comma: clientCompanyName ? "," : "",
    project_Owner_Approved_For: clientCompanyName
      ? `For ${clientCompanyName},`
      : "",
    project_Client_Company_Designation: displayClientCompanyDesignation,
    project_Client_Designation_Below: displayClientDesignationBelow,
    project_Client_Name: clientName,
    project_addressline1_Client: clientAddressLine1,
    project_addressline2_Client: clientAddressLine2,
    project_addressline3_Client: clientAddressLine3,
    project_Letterhead_Image_Url: letterheadImageUrl || undefined,

    // Building proposal CC block (common)
    project_BuildingProposal_BaseDesignation: buildingProposalBaseDesignation,
    project_BuildingProposal_OfficerDesignation: officerDesignationDisplay,
    project_BuildingProposal_ZoneSuffix: officerZoneSuffix,
    project_BuildingProposal_OfficerLine: buildingProposalOfficerLine,
    project_BuildingProposal_ToHeaderLine1: buildingProposalToHeader.line1,
    project_BuildingProposal_ToHeaderLine2: buildingProposalToHeader.line2,
    project_BuildingProposal_ToHeaderLine: [
      buildingProposalToHeader.line1,
      buildingProposalToHeader.line2.replace(/,\s*$/, ""),
    ]
      .filter(Boolean)
      .join(", ")
      .concat(","),
    project_Organisation_BuildingProposal:
      buildingProposalAddress?.organisation || "",
    project_addressline1_BuildingProposal: buildingProposalAddress?.line1 || "",
    project_addressline2_BuildingProposal: buildingProposalAddress?.line2 || "",
    project_addressline3_BuildingProposal: buildingProposalAddress?.line3 || "",
    "project_ addressline1_BuildingProposal": buildingProposalAddress?.line1 || "",
    "project_ addressline2_BuildingProposal": buildingProposalAddress?.line2 || "",
    "project_ addressline3_BuildingProposal": buildingProposalAddress?.line3 || "",
    // Catalog mustache aliases — same Building Proposal office lines as appointment letters.
    "{{BP_ORGANISATION}}":
      buildingProposalAddress?.organisation || "Brihanmumbai Municipal Corporation",
    "{{BP_ADDRESS_LINE_1}}": buildingProposalAddress?.line1 || "",
    "{{BP_ADDRESS_LINE_2}}": buildingProposalAddress?.line2 || "",
    "{{BP_ADDRESS_LINE_3}}": buildingProposalAddress?.line3 || "",
    "{{BP_OFFICER_NAME}}": buildingProposalAddress?.officerName
      ? applyWardToOfficerName(
        buildingProposalAddress.officerName,
        wardForProjectToken
      )
      : "",
    // Fire Brigade To-block (Provisional Fire NOC and other Fire department HTML).
    "{{FIRE_OFFICER_NAME}}": fireBrigadeAddressRaw?.officerName?.trim() || "",
    "{{FIRE_ORGANISATION}}":
      fireBrigadeAddressRaw?.organisation?.trim() ||
      "Brihanmumbai Municipal Corporation",
    "{{FIRE_ADDRESS_LINE_1}}": fireBrigadeAddressFormatted?.line1 || "",
    "{{FIRE_ADDRESS_LINE_2}}": fireBrigadeAddressFormatted?.line2 || "",
    "{{FIRE_ADDRESS_LINE_3}}": fireBrigadeAddressFormatted?.line3 || "",
    project_Acceptance_EEBP_Pincode:
      resolveAcceptanceEebpPincode(
        source?.projectData?.project_info?.pincode,
        buildingProposalAddress?.line3
      ) || undefined,

    // Generic consultant tokens for all application types.
    // Keep this before template-specific blocks so specific mappings can override.
    ...genericConsultantTemplateTokens,

    // Architect template tokens
    project_Consultant_Architect: consultantRoleLabel,
    "project_Consultant_Architect._Type": consultantRoleLabel,
    "project_Consultant_Architect.": consultantRoleLabel,
    project_Name_Architect: architectName?.trim()
      ? `${architectName.trim()},`
      : undefined,
    "project_Name_Architect.": architectName || undefined,
    // Firm lines stay empty when architect has no entity_name (no "For ," leftover).
    project_Company_Name_Architect: architectCompanyForLetter
      ? `${architectCompanyForLetter},`
      : "",
    project_Architect_Firm_Name: architectCompanyForLetter || "",
    project_Architect_For_Label: architectCompanyForLetter ? "For " : "",
    project_Architect_For_Comma: architectCompanyForLetter ? "," : "",
    project_Architect_Approved_For: architectCompanyForLetter
      ? `For ${architectCompanyForLetter},`
      : "",
    project_RegNo_Architect: consultantRegNo,
    /** Label for value from `coa_reg_no` (Council of Architecture registration). */
    project_Architect_COA_Reg_No_Label: "COA Reg. No.",
    "project_Address_line1_Architect": architectAddressLine1 || undefined,
    "project_Address_line2_Architect": architectAddressLine2 || undefined,
    "project_Address_line3Architect": architectAddressLine3 || undefined,
    project_Validity_Architect: consultantValidityDisplay,
    "project_RegNo_Architect.": consultantRegNo,
    "project_Validity_Architect.": consultantValidityDisplay,

    // Licensed Surveyor template tokens
    project_Consultant_LS: consultantRoleLabel,
    "project_Consultant_LS.": consultantRoleLabel,
    "project_Consultant_LS._Type": consultantRoleLabel,
    "project_Name_LS.": consultantName || undefined,
    project_Company_Name_LS: consultantCompanyName || undefined,
    project_Address_line1_LS: consultantAddressLine1,
    project_Address_line2_LS: consultantAddressLine2,
    project_Address_line3_LS: consultantAddressLine3,
    "project_RegNo_LS.": consultantRegNo,
    "project_Validity_LS.": consultantValidityDisplay,

    // Fire safety consultant template tokens
    "project_Name_Fire_Safety.": consultantName || undefined,
    project_Address_line1_Fire_Safety: consultantAddressLine1,
    project_Address_line2_Fire_Safety: consultantAddressLine2,
    project_Address_line3_Fire_Safety: consultantAddressLine3,
    "project_RegNo_Fire_Safety.": consultantRegNo,

    ...clientAddressMustacheAliases(
      clientAddressLine1,
      clientAddressLine2,
      clientAddressLine3
    ),
    ...architectAddressMustacheAliases(
      architectAddressLine1,
      architectAddressLine2,
      architectAddressLine3
    ),
    ...consultantAddressMustacheAliases(
      consultantAddressLine1,
      consultantAddressLine2,
      consultantAddressLine3
    ),
  };
}

const PDF_FIELD_LABELS: Record<string, string> = {
  project_date_generation: "Letter date",
  project_Letter_Appointment_Role: "Consultant role",
  project_Project_Title: "Project title",
  "project_CS/CTSNos.": "Survey numbers (e.g. C.T.S. No(s). …)",
  "project_Division/Village": "Division / village",
  project_Street: "Street / road",
  "project_Ward.": "Ward",
  project_Planning_Authority: "Planning authority",
  project_Proposal_Number: "Proposal number",
  project_Acceptance_EEBP_Pincode: "Pincode (project info — EEBP acceptance)",
  project_Client_Company_Name: "Client company name",
  project_Owner_For_Label: "Static 'For ' before owner firm — empty when no firm",
  project_Owner_For_Comma: "Trailing comma after owner firm — empty when no firm",
  project_Owner_Approved_For:
    "Owner approved-for line (For entity_name,) — legacy combined line",
  project_Client_Company_Designation: "Client designation",
  project_Client_Designation_Below:
    "Client designation under name (Individual → Owner; empty otherwise)",
  project_Client_Name: "Client name",
  project_addressline1_Client: "Client — address line 1",
  project_addressline2_Client: "Client — address line 2",
  project_addressline3_Client: "Client — address line 3",
  project_Letterhead_Image_Url: "Letterhead URL",
  project_BuildingProposal_BaseDesignation: "Building proposal — base designation",
  project_BuildingProposal_OfficerDesignation: "Building proposal — officer designation",
  project_BuildingProposal_ZoneSuffix: "Building proposal — zone suffix",
  project_BuildingProposal_OfficerLine: "Building proposal — officer line",
  project_BuildingProposal_ToHeaderLine1:
    "Building proposal — To header line 1 (Executive Engineer)",
  project_BuildingProposal_ToHeaderLine2:
    "Building proposal — To header line 2 (O/o Dy. Ch. Eng.)",
  project_BuildingProposal_ToHeaderLine:
    "Building proposal — To header (combined, legacy)",
  project_Organisation_BuildingProposal:
    "Building proposal — organisation (e.g. Brihanmumbai Municipal Corporation)",
  project_addressline1_BuildingProposal: "Building proposal — address line 1",
  project_addressline2_BuildingProposal: "Building proposal — address line 2",
  project_addressline3_BuildingProposal: "Building proposal — address line 3",
  project_Architect_COA_Reg_No_Label: "Architect COA registration label",
  project_Consultant_Architect: "Consultant (architect letter)",
  project_Name_Architect: "Name of architect (comma form)",
  "project_Name_Architect.": "Name of architect",
  project_Company_Name_Architect: "Architect firm name (with trailing comma; empty when none)",
  project_Architect_Firm_Name: "Architect firm name (plain; empty when none)",
  project_Architect_For_Label: "Static 'For ' before firm — empty when no firm",
  project_Architect_For_Comma: "Trailing comma after firm — empty when no firm",
  project_Architect_Approved_For:
    "Architect approved-for line (For entity_name,) — empty when no firm",
  project_LS_Approved_For:
    "Licensed surveyor approved-for line (For entity_name,) — empty when no firm",
  project_Structural_Engineer_Approved_For:
    "Structural engineer approved-for line (For entity_name,) — empty when no firm",
  project_Fire_Safety_Approved_For:
    "Fire safety consultant approved-for line (For entity_name,) — empty when no firm",
  project_ME_Consultant_Approved_For:
    "M&E consultant approved-for line (For entity_name,) — empty when no firm",
  project_Plumber_Approved_For:
    "Plumber approved-for line (For entity_name,) — empty when no firm",
  project_Landscape_Consultant_Approved_For:
    "Landscape consultant approved-for line (For entity_name,) — empty when no firm",
  project_Geotechnical_Consultant_Approved_For:
    "Geotechnical consultant approved-for line (For entity_name,) — empty when no firm",
  project_Environmental_Consultant_Approved_For:
    "Environmental consultant approved-for line (For entity_name,) — empty when no firm",
  project_Town_Planner_Approved_For:
    "Town planner approved-for line (For entity_name,) — empty when no firm",
  project_PMC_Project_Manager_Approved_For:
    "PMC / project manager approved-for line (For entity_name,) — empty when no firm",
  project_RegNo_Architect: "Architect registration number",
  "project_RegNo_Architect.": "Architect registration number",
  project_Validity_Architect: "Architect registration validity",
  "project_Validity_Architect.": "Architect registration validity",
  "project_Address_line1_Architect": "Architect address line 1",
  "project_Address_line2_Architect": "Architect address line 2",
  "project_Address_line3Architect": "Architect address line 3",
  project_Consultant_LS: "Consultant (licensed surveyor letter)",
  "project_Name_LS.": "Name of licensed surveyor",
  project_Company_Name_LS: "Licensed surveyor firm name",
  project_Address_line1_LS: "Licensed surveyor address line 1",
  project_Address_line2_LS: "Licensed surveyor address line 2",
  project_Address_line3_LS: "Licensed surveyor address line 3",
  "project_RegNo_LS.": "Licensed surveyor registration number",
  "project_Validity_LS.": "Licensed surveyor registration validity",
  "project_Name_Fire_Safety.": "Name of fire safety consultant",
  project_Address_line1_Fire_Safety: "Fire safety consultant address line 1",
  project_Address_line2_Fire_Safety: "Fire safety consultant address line 2",
  project_Address_line3_Fire_Safety: "Fire safety consultant address line 3",
  "project_RegNo_Fire_Safety.": "Fire safety consultant registration number",
};

function humanizePdfSuffixSegment(suffix: string): string {
  const cleaned = suffix.replace(/\.$/, "").trim();
  if (!cleaned) return "";
  return cleaned
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function labelForConsultantTokenSuffix(suffixRaw: string, kind: string): string {
  const h = humanizePdfSuffixSegment(suffixRaw);
  return h ? `${kind} (${h})` : kind;
}

/**
 * Skip redundant Word-style token keys so the Application Details list stays readable.
 */
export function shouldSkipFieldKeyForDetailsUi(
  key: string,
  mapping: Record<string, string | undefined>
): boolean {
  if (/^project_Consultant_.+\._Type$/.test(key)) return true;
  if (/^project_Consultant_.+\.$/.test(key)) return true;
  if (/^project_ addressline/.test(key)) return true;

  if (/^project_Name_Architect$/.test(key) && mapping["project_Name_Architect."]?.trim()) {
    return true;
  }

  const dupDotted = key.match(/^project_(Name|Company_Name|RegNo|Validity)_(.+)$/);
  if (dupDotted && !key.endsWith(".")) {
    const dottedKey = `${key}.`;
    if (mapping[dottedKey]?.trim()) return true;
  }

  return false;
}

/**
 * Human-readable label for a PDF template token key (Application Details column).
 */
export function labelForPdfFieldKey(key: string, templateType: TemplateType): string {
  const staticLabel = PDF_FIELD_LABELS[key];
  if (staticLabel) return staticLabel;

  const primarySuffix = templateTypeToPdfTokenSuffix(templateType);

  const nameMatch = key.match(/^project_Name_(.+)$/);
  if (nameMatch) {
    const seg = nameMatch[1].replace(/\.$/, "");
    if (seg === "Architect") return key.endsWith(".") ? "Name of architect" : "Name of architect (comma form)";
    if (seg === "LS") return "Name of licensed surveyor";
    if (seg === "Fire_Safety") return "Name of fire safety consultant";
    return labelForConsultantTokenSuffix(seg, "Name");
  }

  const companyMatch = key.match(/^project_Company_Name_(.+)$/);
  if (companyMatch) {
    const seg = companyMatch[1].replace(/\.$/, "");
    if (seg === "Architect") return "Architect firm name";
    if (seg === "LS") return "Licensed surveyor firm name";
    return labelForConsultantTokenSuffix(seg, "Firm name");
  }

  const addr = key.match(/^project_Address_line(\d)_(.+)$/);
  if (addr) {
    const lineNo = addr[1];
    const seg = addr[2];
    if (seg === primarySuffix || seg === "Architect" || seg === "LS" || seg === "Fire_Safety") {
      if (templateType === "Architect" && seg === "Architect")
        return `Architect address line ${lineNo}`;
      if (templateType === "Licensed Surveyor" && seg === "LS")
        return `Licensed surveyor address line ${lineNo}`;
      if (templateType === "Fire Safety Consultant" && seg === "Fire_Safety")
        return `Fire safety consultant address line ${lineNo}`;
    }
    return labelForConsultantTokenSuffix(seg, `Address line ${lineNo}`);
  }

  const line3Arch = key === "project_Address_line3Architect";
  if (line3Arch) return "Architect address line 3";

  const mobile = key.match(/^project_Mobile_(.+)$/);
  if (mobile) return labelForConsultantTokenSuffix(mobile[1], "Mobile");

  const email = key.match(/^project_Email_(.+)$/);
  if (email) return labelForConsultantTokenSuffix(email[1], "Email");

  const reg = key.match(/^project_RegNo_(.+)$/);
  if (reg) {
    const seg = reg[1].replace(/\.$/, "");
    if (seg === "Architect") return "Architect registration number";
    if (seg === "LS") return "Licensed surveyor registration number";
    if (seg === "Fire_Safety") return "Fire safety consultant registration number";
    return labelForConsultantTokenSuffix(seg, "Registration number");
  }

  const val = key.match(/^project_Validity_(.+)$/);
  if (val) {
    const seg = val[1].replace(/\.$/, "");
    if (seg === "Architect") return "Architect registration validity";
    if (seg === "LS") return "Licensed surveyor registration validity";
    return labelForConsultantTokenSuffix(seg, "Registration validity");
  }

  const consultant = key.match(/^project_Consultant_(.+)$/);
  if (consultant && !key.includes("._Type") && !key.endsWith(".")) {
    return labelForConsultantTokenSuffix(consultant[1], "Consultant role");
  }

  const tail = key.startsWith("project_") ? key.slice("project_".length) : key;
  return tail
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
}

/** Keys that fill the letter “Sub:” line (see e.g. `html/General/consultants/architect/appointment.html`). */
export const APPLICATION_LETTER_SUBJECT_FIELD_KEYS = [
  "project_Letter_Appointment_Role",
  "project_Project_Title",
] as const;

/** Keys that fill the letter “Re:” line. */
export const APPLICATION_LETTER_REFERENCE_FIELD_KEYS = [
  "project_Planning_Authority",
  "project_Proposal_Number",
] as const;

export type PdfDetailsFieldRow = {
  key: string;
  label: string;
  value: string;
};

/**
 * Subject and reference line placeholders only — same tokens as the appointment
 * HTML template, in letter order (non-empty values only).
 */
export function buildDetailsFieldRowsForUi(
  fieldMapping: Record<string, string | undefined>,
  templateType: TemplateType,
  source?: ApplicationPreviewSource
): PdfDetailsFieldRow[] {
  const rows: PdfDetailsFieldRow[] = [];
  const plotBelongs = source?.projectData?.save_plot_details?.plotBelongsTo;

  const pushKey = (key: string) => {
    if (shouldSkipFieldKeyForDetailsUi(key, fieldMapping)) return;
    const raw = fieldMapping[key];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) return;

    let label = labelForPdfFieldKey(key, templateType);
    let displayValue = value;

    if (key === "project_CS/CTSNos.") {
      const split = splitSurveySubjectValue(value);
      label = split.label || surveyLabelForSubjectLine(plotBelongs);
      displayValue = split.numbers;
    } else if (key === "project_Division/Village") {
      label = villageDivisionFieldLabel(plotBelongs);
    } else if (key === "project_Ward.") {
      displayValue = formatWardDisplayValue(value);
    }

    if (!displayValue) return;
    rows.push({ key, label, value: displayValue });
  };

  for (const key of APPLICATION_LETTER_SUBJECT_FIELD_KEYS) {
    pushKey(key);
  }
  for (const key of APPLICATION_LETTER_REFERENCE_FIELD_KEYS) {
    pushKey(key);
  }

  if (templateType === "Architect") {
    pushKey("project_Acceptance_EEBP_Pincode");
  }

  return rows;
}

// A4 page size in points (jsPDF unit).
const A4_PAGE_WIDTH_PT = 595.28;
const A4_PAGE_HEIGHT_PT = 841.89;

// Page margins in points. Tighter than the original Word `@page` rule (which
// used 113.4pt / 56.7pt) so the appointment letter fits in 2 pages even when
// the user's browser renders fonts wider than the original Chromium output.
const PDF_MARGIN_TOP_PT = 48;
const PDF_MARGIN_BOTTOM_PT = 36;
const PDF_MARGIN_SIDE_PT = 36;

const PDF_CONTENT_WIDTH_PT = A4_PAGE_WIDTH_PT - PDF_MARGIN_SIDE_PT * 2;
const PDF_CONTENT_HEIGHT_PT = A4_PAGE_HEIGHT_PT - PDF_MARGIN_TOP_PT - PDF_MARGIN_BOTTOM_PT;

// Safety cap for appointment-style letters: if browser rendering still produces
// more than this many pages, the image is proportionally shrunk to fit.
// Multi-page form grids (e.g. CFO Building Details) must not use this cap.
const MAX_PAGES = 2;

function htmlWantsA3Page(html: string): boolean {
  return /\bpage-a3\b/i.test(html) || /@page\b[^}]*\bsize\s*:\s*A3\b/i.test(html);
}

function htmlWantsLandscapePage(html: string): boolean {
  return (
    /\bpage-landscape\b/i.test(html) ||
    /@page\b[^}]*\blandscape\b/i.test(html)
  );
}

function htmlIsMultiPageFormSheet(html: string): boolean {
  return /\bform-grid\b/i.test(html) || htmlWantsLandscapePage(html);
}

// Render host at full A4 width so template backgrounds sized as `210mm 297mm`
// align to one physical page. Content margins are still applied during
// PDF composition (`xOffsetPt` / `marginTopPt` / `marginBottomPt`).
const HOST_WIDTH_PX = Math.round(A4_PAGE_WIDTH_PT * (96 / 72));
const HOST_WIDTH_LANDSCAPE_PX = Math.round(A4_PAGE_HEIGHT_PT * (96 / 72));

/**
 * Mounts a hidden host in the main document with the parsed Word HTML's
 * `<style>` blocks plus its body content. Same-document mounting is required
 * because html2canvas can't reliably traverse cross-document trees (iframes).
 *
 * The host has NO padding — page margins are applied later in `addImage`
 * positioning so they stay consistent across every PDF page.
 */
function mountHtmlIntoHiddenHost(html: string): HTMLDivElement {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const a3Host = htmlWantsA3Page(html);
  const landscapeHost = !a3Host && htmlWantsLandscapePage(html);
  // A3 / A4-landscape width 297mm ≈ 841.89pt; A4 portrait width 210mm ≈ 595.28pt.
  const hostWidthPx =
    a3Host || landscapeHost ? HOST_WIDTH_LANDSCAPE_PX : HOST_WIDTH_PX;

  const host = document.createElement("div");
  host.className = "pdf-host-root";
  host.setAttribute("aria-hidden", "true");
  host.style.position = "absolute";
  host.style.left = "-10000px";
  host.style.top = "0";
  host.style.width = `${hostWidthPx}px`;
  host.style.boxSizing = "border-box";
  host.style.padding = "0";
  // Do not set `background` here: templates put the letterhead on `body` which
  // we rewrite to `.pdf-host-root`. An inline background would win the cascade
  // and strip the letterhead in html2canvas captures (Print uses the iframe and
  // keeps the full `background: #fff url(...)` rule).
  host.style.color = "#000000";
  host.style.pointerEvents = "none";

  parsed.head.querySelectorAll("style").forEach((styleNode) => {
    const styleEl = document.createElement("style");
    const rawCss = styleNode.textContent || "";
    // The PDF host is a detached <div>, not the real document <body>.
    // Rewrite body/html selectors so letterhead/background rules still apply
    // when templates define them on `body`.
    const rewrittenCss = rawCss
      .replace(/\bhtml\s*,\s*body\b/gi, ".pdf-host-root, .pdf-host-root")
      .replace(/\bbody\s*,\s*html\b/gi, ".pdf-host-root, .pdf-host-root")
      .replace(/\bbody\b/gi, ".pdf-host-root")
      .replace(/\bhtml\b/gi, ".pdf-host-root");
    styleEl.textContent = rewrittenCss;
    host.appendChild(styleEl);
  });

  // Re-parent body children so all Word styles still apply via class selectors.
  const bodyChildren = Array.from(parsed.body.childNodes);
  bodyChildren.forEach((node) => host.appendChild(node.cloneNode(true)));

  document.body.appendChild(host);
  return host;
}

// Cache the dynamic imports so the second preview pays zero module-load cost.
let cachedPdfDeps:
  | Promise<{
    html2canvas: typeof import("html2canvas").default;
    JsPdfCtor: typeof import("jspdf").jsPDF;
  }>
  | null = null;

function loadPdfDeps() {
  if (!cachedPdfDeps) {
    cachedPdfDeps = Promise.all([import("html2canvas"), import("jspdf")]).then(
      ([h2c, jsp]) => ({ html2canvas: h2c.default, JsPdfCtor: jsp.jsPDF })
    );
  }
  return cachedPdfDeps;
}

/**
 * Pre-warms the html2canvas + jsPDF chunks so the first Preview click after
 * page load doesn't pay the dynamic-import cost. Safe to call multiple times.
 * Schedule via `requestIdleCallback` from a top-level component if desired.
 */
export function prewarmPreviewPdfRuntime(): void {
  if (typeof window === "undefined") return;
  void loadPdfDeps();
  void fetch("/api/application-preview-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ warmup: true }),
  }).catch(() => undefined);
}

type RasterizeDomOptions = {
  /** Forces html2canvas layout width (hidden host path uses {@link HOST_WIDTH_PX}). */
  windowWidthPx?: number;
  /**
   * Sharper, heavier capture (used for Supabase uploads from the preview iframe).
   * Higher canvas scale + higher JPEG quality + slower PDF image compression.
   */
  highFidelity?: boolean;
  /** A4 landscape pages (Building Details Form / Word CFO). */
  landscape?: boolean;
  /** Skip the appointment-letter 2-page shrink cap (multi-page form sheets). */
  allowNaturalPageCount?: boolean;
};

type RasterPdfMetrics = {
  captureScale: number;
  jpegQuality: number;
  imageCompression: "MEDIUM" | "FAST";
  windowWidthPx: number;
};

function computeRasterPdfMetrics(
  captureRoot: HTMLElement,
  templateType: TemplateType | undefined,
  highFidelity: boolean
): RasterPdfMetrics {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const captureScale = highFidelity
    ? Math.min(4, Math.max(3.25, dpr * 2))
    : dpr >= 2
      ? 2.5
      : 3;
  const jpegQuality = highFidelity ? 0.98 : 0.95;
  const imageCompression: "MEDIUM" | "FAST" = highFidelity ? "MEDIUM" : "FAST";
  const windowWidthPx = Math.max(
    1,
    Math.ceil(Math.max(captureRoot.scrollWidth, captureRoot.getBoundingClientRect().width))
  );
  return { captureScale, jpegQuality, imageCompression, windowWidthPx };
}

async function composePdfFromRasterCanvas(
  canvas: HTMLCanvasElement,
  templateType: TemplateType | undefined,
  metrics: RasterPdfMetrics,
  composeOpts?: { landscape?: boolean; allowNaturalPageCount?: boolean }
): Promise<Blob> {
  const { JsPdfCtor } = await loadPdfDeps();
  const jpegQuality = metrics.jpegQuality;
  const imageCompression = metrics.imageCompression;
  const landscape = Boolean(composeOpts?.landscape);
  const pageWidthPt = landscape ? A4_PAGE_HEIGHT_PT : A4_PAGE_WIDTH_PT;
  const pageHeightPt = landscape ? A4_PAGE_WIDTH_PT : A4_PAGE_HEIGHT_PT;
  const pdf = new JsPdfCtor({
    unit: "pt",
    format: "a4",
    orientation: landscape ? "landscape" : "portrait",
  });
  const marginTopPt = PDF_MARGIN_TOP_PT;
  const marginBottomPt = PDF_MARGIN_BOTTOM_PT;
  const contentWidthPt = pageWidthPt - PDF_MARGIN_SIDE_PT * 2;
  const contentHeightPt = pageHeightPt - marginTopPt - marginBottomPt;

  const naturalPxPerPt = canvas.width / contentWidthPt;
  const naturalContentHeightPt = canvas.height / naturalPxPerPt;
  const naturalPages = Math.ceil(naturalContentHeightPt / contentHeightPt);

  const fitScale =
    !composeOpts?.allowNaturalPageCount && naturalPages > MAX_PAGES
      ? (MAX_PAGES * contentHeightPt) / naturalContentHeightPt
      : 1;

  const effectiveContentWidthPt = contentWidthPt * fitScale;
  const effectivePxPerPt = canvas.width / effectiveContentWidthPt;
  const pageContentCanvasHeightPx = Math.floor(contentHeightPt * effectivePxPerPt);
  const xOffsetPt =
    PDF_MARGIN_SIDE_PT + (contentWidthPt - effectiveContentWidthPt) / 2;

  let consumed = 0;
  let pageIndex = 0;
  while (consumed < canvas.height) {
    const sliceHeightPx = Math.min(pageContentCanvasHeightPx, canvas.height - consumed);
    const sliceCanvas = document.createElement("canvas");
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = sliceHeightPx;
    const ctx = sliceCanvas.getContext("2d");
    if (!ctx) break;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
    ctx.drawImage(canvas, 0, consumed, canvas.width, sliceHeightPx, 0, 0, canvas.width, sliceHeightPx);
    const dataUrl = sliceCanvas.toDataURL("image/jpeg", jpegQuality);
    const sliceHeightPt = sliceHeightPx / effectivePxPerPt;
    if (pageIndex > 0) pdf.addPage();
    pdf.addImage(
      dataUrl,
      "JPEG",
      xOffsetPt,
      marginTopPt,
      effectiveContentWidthPt,
      sliceHeightPt,
      undefined,
      imageCompression
    );
    consumed += sliceHeightPx;
    pageIndex += 1;
  }

  const totalPages = pdf.getNumberOfPages();
  const footerY = pageHeightPt - 26;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(80, 80, 80);
  const footerX = pageWidthPt / 2;
  if (totalPages > 1) {
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      pdf.text(`Page ${i} of ${totalPages}`, footerX, footerY, {
        align: "center",
      });
    }
  }

  return pdf.output("blob");
}

/**
 * Rasterizes an in-document DOM subtree (same pixels as Print when `captureRoot`
 * is the preview iframe `body` after Paged.js layout).
 */
async function rasterizeDomRootToPdfBlob(
  captureRoot: HTMLElement,
  templateType?: TemplateType,
  options?: RasterizeDomOptions
): Promise<Blob> {
  await new Promise((r) => requestAnimationFrame(() => r(null)));

  await Promise.all(
    Array.from(captureRoot.querySelectorAll("img")).map(
      (img) =>
        img.complete && img.naturalWidth > 0
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
            const done = () => resolve();
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
          })
    )
  );

  const highFidelity = Boolean(options?.highFidelity);
  const baseMetrics = computeRasterPdfMetrics(captureRoot, templateType, highFidelity);
  const windowWidthPx = options?.windowWidthPx ?? baseMetrics.windowWidthPx;
  const metrics: RasterPdfMetrics = { ...baseMetrics, windowWidthPx };

  const { html2canvas } = await loadPdfDeps();

  const canvas = await html2canvas(captureRoot, {
    scale: metrics.captureScale,
    backgroundColor: "#ffffff",
    useCORS: true,
    windowWidth: windowWidthPx,
    letterRendering: false,
    ...(highFidelity
      ? {
        onclone: (clonedDoc: Document) => {
          const b = clonedDoc.body;
          if (!b) return;
          b.style.setProperty("-webkit-font-smoothing", "antialiased");
          b.style.setProperty("-moz-osx-font-smoothing", "grayscale");
        },
      }
      : {}),
  } as Parameters<typeof html2canvas>[1]);

  return composePdfFromRasterCanvas(canvas, templateType, metrics, {
    landscape: Boolean(options?.landscape),
    allowNaturalPageCount: Boolean(options?.allowNaturalPageCount),
  });
}

/**
 * Rasterizes a full HTML document string in a hidden host on the **main** `document`
 * (always has `defaultView`) — reliable for **Save to project** / QR uploads.
 * Preview iframe capture was removed due to browser `defaultView` / timing issues.
 */
export async function applicationPreviewPdfFromFullHtml(
  html: string,
  templateType: TemplateType,
  options?: { highFidelity?: boolean }
): Promise<Blob> {
  return convertHtmlToPdfBlobInBrowser(html, templateType, options);
}

async function convertHtmlToPdfBlobInBrowser(
  html: string,
  templateType?: TemplateType,
  opts?: { highFidelity?: boolean }
): Promise<Blob> {
  if (typeof window === "undefined") {
    throw new Error("HTML→PDF conversion can only run in the browser.");
  }

  const host = mountHtmlIntoHiddenHost(html);
  const landscape = htmlWantsLandscapePage(html) || htmlWantsA3Page(html);
  const allowNaturalPageCount = htmlIsMultiPageFormSheet(html);
  const windowWidthPx =
    landscape || htmlWantsA3Page(html) ? HOST_WIDTH_LANDSCAPE_PX : HOST_WIDTH_PX;

  try {
    return await rasterizeDomRootToPdfBlob(host, templateType, {
      windowWidthPx,
      highFidelity: Boolean(opts?.highFidelity),
      landscape: htmlWantsLandscapePage(html),
      allowNaturalPageCount,
    });
  } finally {
    host.remove();
  }
}

/**
 * Saved-PDF QR sizing:
 * - Lock stylesheet is appended immediately before `</body>` so it follows Word `<style>` blocks.
 * - Word often uses `div, img { width:100% !important }` and column flex where `flex: 0 0 112px`
 *   only fixes the main axis (height), leaving width stretched — use `flex: none`, explicit
 *   width/height, `align-self: flex-start`, and re-apply after Paged.js (`PagedConfig.after`).
 */
const SAVED_PDF_QR_LOCK_FN = `function __lockAppSavedPdfQr(){
  document.querySelectorAll('[id="app-saved-pdf-qr"]').forEach(function(el){
    el.style.setProperty("width","112px","important");
    el.style.setProperty("height","112px","important");
    el.style.setProperty("max-width","112px","important");
    el.style.setProperty("max-height","112px","important");
    el.style.setProperty("min-width","112px","important");
    el.style.setProperty("min-height","112px","important");
    el.style.setProperty("flex","none","important");
    el.style.setProperty("flex-grow","0","important");
    el.style.setProperty("flex-shrink","0","important");
    el.style.setProperty("align-self","flex-start","important");
    el.style.setProperty("box-sizing","border-box","important");
    el.style.setProperty("display","inline-block","important");
    el.style.setProperty("overflow","hidden","important");
    el.style.setProperty("background-size","contain","important");
    el.style.setProperty("background-repeat","no-repeat","important");
    el.style.setProperty("background-position","center","important");
  });
}`;

/** Hide “Page 1 of 1”; show “Page X of Y” only when Y > 1 (all paged application previews). */
const CONDITIONAL_APPLICATION_PAGE_NUMBERS_FN = `function __applyConditionalApplicationPageNumbers(){
  var pages = document.querySelectorAll(".pagedjs_page");
  var total = pages.length;
  document.documentElement.setAttribute("data-app-page-total", String(total));
  var formGrid = Boolean(document.querySelector(".form-grid"));
  var hide = total <= 1 && !formGrid;
  document.querySelectorAll(".pagedjs_margin-bottom-center, .pagedjs_margin-bottom-right").forEach(function (box) {
    if (hide) {
      box.style.setProperty("display", "none", "important");
    } else {
      box.style.removeProperty("display");
    }
  });
}`;

/** Paged.js auto-runs on `interactive`, before styles/fonts settle in blob iframes — content stays in a hidden <template>. */
function buildPagedPreviewStartScript(
  letterheadCssUrl: string,
  bottomCenterPadding = "6pt",
  letterheadBgSize = "calc(100% + 24px) calc(100% - 18pt)"
): string {
  const lh = letterheadCssUrl.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const pageNumPad = bottomCenterPadding.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const bgSize = letterheadBgSize.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `<script>
(function(){
  var LETTERHEAD_URL = '${lh}';
  var PAGE_NUM_PAD = '${pageNumPad}';
  var LETTERHEAD_BG_SIZE = '${bgSize}';
  /* Left-pane Sr accordion asks this iframe to scroll to that row. */
  if (!window.__appSrScrollBound) {
    window.__appSrScrollBound = true;
    window.addEventListener("message", function (event) {
      if (!event.data || event.data.type !== "app-scroll-to-sr") return;
      var srNo = Number(event.data.srNo);
      if (!srNo) return;
      var root = document.querySelector(".pagedjs_pages") || document;
      var el = root.querySelector('[data-sr-no="' + srNo + '"]');
      if (!el) {
        var cells = root.querySelectorAll("td.sr");
        for (var i = 0; i < cells.length; i++) {
          var n = parseInt(String(cells[i].textContent || "").replace(/\\s+/g, ""), 10);
          if (n === srNo) { el = cells[i]; break; }
        }
      }
      if (!el) return;
      try {
        el.scrollIntoView({ behavior: "smooth", block: "start", inline: "nearest" });
      } catch (err) {
        var page = el.closest ? el.closest(".pagedjs_page") : null;
        var y = page ? page.offsetTop : el.offsetTop;
        window.scrollTo(0, Math.max(0, y - 12));
      }
    });
  }
  /* Click a stamped token / filled value → tell parent to focus Letter field. */
  if (!window.__appLetterTokenClickBound) {
    window.__appLetterTokenClickBound = true;
    function __notifyLetterTokenClick(event) {
      var target = event.target;
      if (!target || !target.closest) return;
      var hit = target.closest("[data-letter-token]");
      if (!hit) return;
      var bare = String(hit.getAttribute("data-letter-token") || "").trim();
      if (!bare) return;
      event.preventDefault();
      event.stopPropagation();
      var lb = String.fromCharCode(123, 123);
      var rb = String.fromCharCode(125, 125);
      var token = bare.indexOf(lb) === 0 ? bare : lb + bare + rb;
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(
            { type: "app-letter-token-click", token: token },
            "*"
          );
        }
      } catch (err) {
        /* ignore */
      }
    }
    document.addEventListener("click", __notifyLetterTokenClick, true);
    document.addEventListener("pointerdown", __notifyLetterTokenClick, true);
  }
  function injectLetterheadFooterFixCss() {
    // Paged.js replaces/strips our head styles after layout — re-apply footer rules here.
    var style = document.getElementById("app-letterhead-footer-fix");
    if (!style) {
      style = document.createElement("style");
      style.id = "app-letterhead-footer-fix";
      document.head.appendChild(style);
    }
    var lhRules = LETTERHEAD_URL
      ? (
          ".pagedjs_page.pagedjs_first_page," +
          ".pagedjs_pages > .pagedjs_page:first-of-type{" +
          "background-image:none!important;}" +
          ".pagedjs_page.pagedjs_first_page .pagedjs_pagebox," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_pagebox{" +
          "background-image:url('" + LETTERHEAD_URL + "')!important;" +
          "background-repeat:no-repeat!important;" +
          "background-size:" + LETTERHEAD_BG_SIZE + "!important;" +
          "background-position:-12px 0!important;" +
          "background-color:#ffffff!important;" +
          "-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}" +
          ".pagedjs_page.pagedjs_first_page .pagedjs_sheet," +
          ".pagedjs_page.pagedjs_first_page .pagedjs_area," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_sheet," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_area{" +
          "background:transparent!important;background-image:none!important;}" +
          ".pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom," +
          ".pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-left," +
          ".pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-center," +
          ".pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-right," +
          ".pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-left-corner," +
          ".pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-right-corner," +
          ".pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-left-corner-holder," +
          ".pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-right-corner-holder," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-left," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-center," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-right," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-left-corner," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-right-corner," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-left-corner-holder," +
          ".pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-right-corner-holder{" +
          "background:transparent!important;background-color:transparent!important;}" +
          /* Page # in fixed clear strip under letterhead (independent of content inset). */
          ".pagedjs_margin-bottom-center{vertical-align:bottom!important;" +
          "padding-bottom:" + PAGE_NUM_PAD + "!important;padding-top:0!important;}"
        )
      : "";
    style.textContent =
      lhRules +
      /* Screen: undo Paged.js height:100% so letterhead footer is not clipped. */
      "html,body{height:auto!important;max-height:none!important;min-height:0!important;" +
      "overflow-x:hidden!important;overflow-y:auto!important;}" +
      ".pagedjs_pages{height:auto!important;max-height:none!important;min-height:0!important;}" +
      /* Print must clip to A4 — overflow:visible + preview padding created blank pages.
         Keep bottom margin boxes visible so Page X of Y is not clipped from PDF. */
      "@media print{" +
      "html,body{margin:0!important;padding:0!important;height:auto!important;max-height:none!important;" +
      "overflow:hidden!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}" +
      ".pagedjs_pages{display:block!important;padding:0!important;gap:0!important;margin:0!important;" +
      "width:auto!important;background:transparent!important;}" +
      ".pagedjs_page{margin:0!important;border:none!important;border-radius:0!important;" +
      "box-shadow:none!important;overflow:hidden!important;" +
      "width:var(--pagedjs-width)!important;height:var(--pagedjs-height)!important;}" +
      ".pagedjs_sheet,.pagedjs_pagebox,.pagedjs_area{overflow:hidden!important;}" +
      ".pagedjs_margin-bottom,.pagedjs_margin-bottom-left,.pagedjs_margin-bottom-center," +
      ".pagedjs_margin-bottom-right,.pagedjs_margin-bottom-left-corner," +
      ".pagedjs_margin-bottom-right-corner,.pagedjs_margin-bottom-left-corner-holder," +
      ".pagedjs_margin-bottom-right-corner-holder{overflow:visible!important;}" +
      ".pagedjs_pagebox{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}" +
      "}";
  }
  /** Inline !important preview chrome beats @media print — clear it before PDF/print. */
  function stripPreviewChromeForPrint() {
    var pagesWrap = document.querySelector(".pagedjs_pages");
    if (pagesWrap) {
      pagesWrap.style.setProperty("display", "block", "important");
      pagesWrap.style.setProperty("flex-direction", "column", "important");
      pagesWrap.style.setProperty("align-items", "stretch", "important");
      pagesWrap.style.setProperty("gap", "0", "important");
      pagesWrap.style.setProperty("padding", "0", "important");
      pagesWrap.style.setProperty("margin", "0", "important");
      pagesWrap.style.setProperty("background-color", "transparent", "important");
      // Preview zoom shrinks landscape sheets onto a portrait print page.
      pagesWrap.style.setProperty("zoom", "1", "important");
    }
    document.querySelectorAll(".pagedjs_page").forEach(function (page) {
      page.style.setProperty("margin", "0", "important");
      page.style.setProperty("border", "none", "important");
      page.style.setProperty("border-radius", "0", "important");
      page.style.setProperty("box-shadow", "none", "important");
      page.style.setProperty("overflow", "hidden", "important");
      page.style.setProperty("outline", "none", "important");
    });
    document.querySelectorAll(".pagedjs_sheet, .pagedjs_pagebox, .pagedjs_area").forEach(function (el) {
      el.style.setProperty("overflow", "hidden", "important");
    });
    document.querySelectorAll(
      ".pagedjs_margin-bottom, .pagedjs_margin-bottom-left, .pagedjs_margin-bottom-center, " +
      ".pagedjs_margin-bottom-right, .pagedjs_margin-bottom-left-corner, " +
      ".pagedjs_margin-bottom-right-corner, .pagedjs_margin-bottom-left-corner-holder, " +
      ".pagedjs_margin-bottom-right-corner-holder"
    ).forEach(function (el) {
      el.style.setProperty("overflow", "visible", "important");
    });
  }
  window.__stripAppPreviewChromeForPrint = stripPreviewChromeForPrint;
  /** CSS background-image is not in document.images — preload/decode before ready flag. */
  function waitLetterheadImageDecoded(url, timeoutMs) {
    if (!url) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var settled = false;
      function done(ok) {
        if (settled) return;
        settled = true;
        resolve(ok);
      }
      var img = new Image();
      var timer = window.setTimeout(function () {
        console.warn("[application-preview] letterhead decode timed out");
        done(false);
      }, timeoutMs || 10000);
      function finishOk() {
        window.clearTimeout(timer);
        if (img.naturalWidth > 0) {
          done(true);
          return;
        }
        done(false);
      }
      img.onload = function () {
        if (typeof img.decode === "function") {
          img.decode().then(finishOk).catch(finishOk);
        } else {
          finishOk();
        }
      };
      img.onerror = function () {
        window.clearTimeout(timer);
        console.warn("[application-preview] letterhead image failed to load");
        done(false);
      };
      img.src = url;
      if (img.complete && img.naturalWidth > 0) {
        if (typeof img.decode === "function") {
          img.decode().then(finishOk).catch(finishOk);
        } else {
          finishOk();
        }
      }
    });
  }
  async function startPagedPreview(){
    if (document.documentElement.getAttribute("data-letterhead-ready") === "1") return;
    function signalPagedPreviewReady() {
      document.documentElement.setAttribute("data-letterhead-ready", "1");
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: "paged-preview-ready" }, "*");
        }
      } catch (e) { /* ignore */ }
    }
    if (!window.Paged || !window.Paged.Previewer) {
      signalPagedPreviewReady();
      return;
    }
    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      if (!document.querySelector(".pagedjs_page")) {
        var previewer = new window.Paged.Previewer();
        await previewer.preview();
      }
      // Paged.js overwrites stylesheet page chrome; force paper-sheet preview chrome inline.
      var pagesWrap = document.querySelector(".pagedjs_pages");
      if (pagesWrap) {
        pagesWrap.style.setProperty("display", "flex", "important");
        pagesWrap.style.setProperty("flex-direction", "column", "important");
        pagesWrap.style.setProperty("align-items", "center", "important");
        pagesWrap.style.setProperty("gap", "32px", "important");
        pagesWrap.style.setProperty("padding", "28px 16px 36px", "important");
        pagesWrap.style.setProperty("background-color", "transparent", "important");
        pagesWrap.style.setProperty("box-sizing", "border-box", "important");
      }
      document.documentElement.style.setProperty("background-color", "#ffffff", "important");
      if (document.body) {
        document.body.style.setProperty("background-color", "#ffffff", "important");
      }
      document.querySelectorAll(".pagedjs_page").forEach(function (page, index) {
        var isFirst = index === 0 || page.classList.contains("pagedjs_first_page");
        page.style.setProperty("display", "block", "important");
        page.style.setProperty("margin", "0 auto", "important");
        page.style.setProperty("border", "1px solid #e5e7eb", "important");
        // Screen preview keeps rounded paper sheets; print strip zeros radius.
        page.style.setProperty("border-radius", "12px", "important");
        page.style.setProperty("outline", "none", "important");
        page.style.setProperty("box-shadow", "none", "important");
        page.style.setProperty("filter", "none", "important");
        // Keep overflow hidden so print/PDF never spills footer/page# onto a blank page.
        page.style.setProperty("overflow", "hidden", "important");
        page.style.setProperty("background-color", "#ffffff", "important");
        // Outer page never carries letterhead — a second paint here doubles the left brand bar.
        page.style.setProperty("background-image", "none", "important");
        page.querySelectorAll(".pagedjs_sheet, .pagedjs_pagebox, .pagedjs_area").forEach(function (el) {
          el.style.setProperty("box-shadow", "none", "important");
          el.style.setProperty("filter", "none", "important");
          el.style.setProperty("background-image", "none", "important");
          el.style.setProperty("background-color", "transparent", "important");
          el.style.setProperty("overflow", "hidden", "important");
        });
        // Undo Paged.js height:100% clip so letterhead footer is scrollable in preview.
        document.documentElement.style.setProperty("height", "auto", "important");
        document.documentElement.style.setProperty("max-height", "none", "important");
        document.body.style.setProperty("height", "auto", "important");
        document.body.style.setProperty("max-height", "none", "important");
        var pagesWrapFix = document.querySelector(".pagedjs_pages");
        if (pagesWrapFix) {
          pagesWrapFix.style.setProperty("height", "auto", "important");
          pagesWrapFix.style.setProperty("max-height", "none", "important");
        }
        if (isFirst && LETTERHEAD_URL) {
          // Single paint on pagebox. Horizontal overscale crops left-edge dirt;
          // height stops short so letterhead does not paint over the page-# band.
          var target =
            page.querySelector(".pagedjs_pagebox") ||
            page.querySelector(".pagedjs_sheet") ||
            page;
          target.style.setProperty("background-image", "url('" + LETTERHEAD_URL + "')", "important");
          target.style.setProperty("background-repeat", "no-repeat", "important");
          target.style.setProperty("background-size", LETTERHEAD_BG_SIZE, "important");
          target.style.setProperty("background-position", "-12px 0", "important");
          target.style.setProperty("background-color", "#ffffff", "important");
          target.style.setProperty("-webkit-print-color-adjust", "exact", "important");
          target.style.setProperty("print-color-adjust", "exact", "important");
          page.querySelectorAll(
            ".pagedjs_margin-bottom, .pagedjs_margin-bottom-left, .pagedjs_margin-bottom-center, .pagedjs_margin-bottom-right, .pagedjs_margin-bottom-left-corner, .pagedjs_margin-bottom-right-corner, .pagedjs_margin-bottom-left-corner-holder, .pagedjs_margin-bottom-right-corner-holder"
          ).forEach(function (el) {
            el.style.setProperty("background", "transparent", "important");
            el.style.setProperty("background-color", "transparent", "important");
          });
        }
      });
      if (typeof __applyConditionalApplicationPageNumbers === "function") {
        __applyConditionalApplicationPageNumbers();
      }
      injectLetterheadFooterFixCss();
      var printSizeStyle = document.getElementById("app-print-page-size");
      if (!printSizeStyle) {
        printSizeStyle = document.createElement("style");
        printSizeStyle.id = "app-print-page-size";
        document.head.appendChild(printSizeStyle);
      }
      printSizeStyle.textContent =
        "@page{size:" +
        (document.querySelector(".page-landscape, .form-grid") ? "A4 landscape" : "A4") +
        ";margin:0;}" +
        "@media print{@page{size:" +
        (document.querySelector(".page-landscape, .form-grid") ? "A4 landscape" : "A4") +
        ";margin:0;}}";
      window.addEventListener("beforeprint", stripPreviewChromeForPrint);
      window.addEventListener("afterprint", function () {
        var pagesWrap = document.querySelector(".pagedjs_pages");
        if (pagesWrap) pagesWrap.style.removeProperty("zoom");
        window.parent.postMessage({ type: "paged-preview-ready" }, "*");
      });
      if (typeof __lockAppSavedPdfQr === "function") __lockAppSavedPdfQr();
      // Do not flip ready until letterhead pixels are decoded (or wait gives up).
      await waitLetterheadImageDecoded(LETTERHEAD_URL, 10000);
      signalPagedPreviewReady();
    } catch (e) {
      console.warn("[application-preview] Paged.js layout failed", e);
      signalPagedPreviewReady();
    }
  }
  if (document.readyState === "complete") {
    void startPagedPreview();
  } else {
    window.addEventListener("load", function(){ void startPagedPreview(); }, { once: true });
  }
})();
</script>`;
}

const SAVED_PDF_QR_LOCK_SCRIPT_PAGED = `<script>
${SAVED_PDF_QR_LOCK_FN}
${CONDITIONAL_APPLICATION_PAGE_NUMBERS_FN}
(function(){
  var prev = window.PagedConfig || {};
  var pa = prev.after;
  window.PagedConfig = Object.assign({}, prev, {
    auto: false,
    after: async function(done){
      __lockAppSavedPdfQr();
      if (typeof pa === "function") await pa(done);
      __applyConditionalApplicationPageNumbers();
      __lockAppSavedPdfQr();
    }
  });
})();
(function(){
  __lockAppSavedPdfQr();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", __lockAppSavedPdfQr);
  }
  window.addEventListener("load", function(){
    __lockAppSavedPdfQr();
    setTimeout(__lockAppSavedPdfQr, 50);
    setTimeout(__lockAppSavedPdfQr, 300);
  });
})();
</script>`;

const SAVED_PDF_QR_LOCK_SCRIPT_INLINE = `<script>
${SAVED_PDF_QR_LOCK_FN}
(function(){
  __lockAppSavedPdfQr();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", __lockAppSavedPdfQr);
  }
  window.addEventListener("load", function(){
    __lockAppSavedPdfQr();
    setTimeout(__lockAppSavedPdfQr, 50);
    setTimeout(__lockAppSavedPdfQr, 300);
  });
})();
</script>`;

const SAVED_PDF_QR_LOCK_STYLE = `<style id="app-saved-pdf-qr-lock" type="text/css">
html body div#app-saved-pdf-qr.application-saved-pdf-qr-pixel {
  width: 112px !important;
  height: 112px !important;
  max-width: 112px !important;
  max-height: 112px !important;
  min-width: 112px !important;
  min-height: 112px !important;
  flex: none !important;
  flex-grow: 0 !important;
  flex-shrink: 0 !important;
  align-self: flex-start !important;
  box-sizing: border-box !important;
  display: inline-block !important;
  overflow: hidden !important;
  line-height: 0 !important;
  vertical-align: top !important;
  background-size: contain !important;
  background-repeat: no-repeat !important;
  background-position: center center !important;
  transform: none !important;
}
html body .application-saved-pdf-qr-fallback {
  width: 132px !important;
  max-width: 132px !important;
  flex-grow: 0 !important;
  align-self: flex-end !important;
}
/* Fallback only — template .qr-cell slots need no extra top offset. */
html body .application-saved-pdf-qr-firstpage-wrap {
  margin: 12px 0 10px 0 !important;
}
</style>`;

/**
 * Remove injected saved-PDF QR markup before scanning HTML for letterhead URLs.
 * The QR is a PNG data URI; `injectPaginatedStyles` picks the first `data:image`
 * for `.pagedjs_page` letterhead. When the real letterhead is JPEG/WebP or only
 * appears after the QR in the string, the QR PNG was wrongly stretched to full A4.
 */
function htmlWithoutSavedPdfQrInjection(html: string): string {
  return html
    .replace(/<div[^>]*\bid\s*=\s*["']app-saved-pdf-qr["'][^>]*>\s*<\/div>/gi, "")
    .replace(
      /<div[^>]*class\s*=\s*["'][^"']*application-saved-pdf-qr-fallback[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
      ""
    );
}

/** Primary wrapper for Word-export letters (all application templates). */
function letterRootFromParsed(parsed: Document): Element | null {
  return (
    parsed.querySelector("div.WordSection1") ||
    parsed.querySelector("main.page") ||
    parsed.querySelector("div.page") ||
    null
  );
}

/**
 * Saved-PDF QR appended before `</body>` sits after the letter wrapper. Paged.js
 * then flows it after all letter pages (often last page). Hoist into the letter
 * root as the first child so it appears on page 1 (all non–special-case previews).
 */
function prependFloatingSavedPdfQrIntoLetterRoot(html: string): string {
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return html;
  }
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const root = letterRootFromParsed(parsed) ?? parsed.body;
  const qrFallback = parsed.body?.querySelector(".application-saved-pdf-qr-fallback");
  const qrStandalone = parsed.body?.querySelector("#app-saved-pdf-qr");

  /** Leave QR in template slots (letter-header .qr-cell / .saved-pdf-qr-stack). */
  const inTemplateSlot = (el: Element | null | undefined) =>
    Boolean(
      el?.closest(".qr-cell, .saved-pdf-qr-stack, .letter-header, .app-saved-pdf-qr-row")
    );
  if (inTemplateSlot(qrFallback) || inTemplateSlot(qrStandalone)) {
    return html;
  }

  let node: Element | null = null;
  if (root && qrFallback && !root.contains(qrFallback)) node = qrFallback;
  else if (root && qrStandalone && !root.contains(qrStandalone)) node = qrStandalone;
  else if (root && qrFallback && root === parsed.body && qrFallback !== root.firstElementChild) {
    node = qrFallback;
  }

  if (!root || !node) return html;
  if (node.parentElement === root && node === root.firstElementChild) return html;
  if (
    node.parentElement?.classList.contains("application-saved-pdf-qr-firstpage-wrap") &&
    node.parentElement.parentElement === root &&
    node.parentElement === root.firstElementChild
  ) {
    return html;
  }

  const wrap = parsed.createElement("div");
  wrap.className = "application-saved-pdf-qr-firstpage-wrap";
  wrap.setAttribute(
    "style",
    "display:flex!important;justify-content:flex-end!important;width:100%!important;margin:12px 0 10px 0!important;clear:both!important;"
  );
  node.parentNode?.removeChild(node);
  wrap.appendChild(node);
  root.insertBefore(wrap, root.firstChild);
  return parsed.documentElement.outerHTML;
}

/** Read QR markup that lives outside the letter root (used by Plumber sheet rebuild). */
function getSavedPdfQrMarkupOutsideLetterRoot(html: string): string {
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return "";
  }
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const root = letterRootFromParsed(parsed);
  const qrFallback = parsed.body.querySelector(".application-saved-pdf-qr-fallback");
  const qrStandalone = parsed.body.querySelector("#app-saved-pdf-qr");
  if (!root) return "";
  if (qrFallback && !root.contains(qrFallback)) return qrFallback.outerHTML;
  if (qrStandalone && !root.contains(qrStandalone)) return qrStandalone.outerHTML;
  return "";
}

/** App origin for preview iframe (blob URLs cannot resolve root-relative `/pagedjs/…`). */
function resolvePreviewAppOrigin(): string {
  if (typeof window !== "undefined") {
    const origin = window.location?.origin?.trim();
    if (origin && origin !== "null") return origin;
  }
  const env = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (env) return env.replace(/\/$/, "");
  return "http://127.0.0.1:3000";
}

function escapeCssUrlValue(url: string): string {
  return url.replace(/\\/g, "%5C").replace(/'/g, "%27");
}

function isUsableLetterheadUrl(url: string): boolean {
  const u = url.trim();
  if (!u) return false;
  if (u.includes("$project_Letterhead") || u.includes("{{LETTERHEAD")) return false;
  if (/^cid:/i.test(u)) return false;
  if (u === "none" || u === "''" || u === '""') return false;
  return /^(https?:|data:image)/i.test(u);
}

function resolveLetterheadUrlFromHtml(
  _html: string,
  assignedLetterheadUrl?: string | null
): string {
  // Assigned URL only — do not scrape body/CSS for a default letterhead image.
  const passed = assignedLetterheadUrl?.trim() || "";
  return isUsableLetterheadUrl(passed) ? passed : "";
}

/**
 * Wraps the populated HTML with a `@page` margin override + Paged.js
 * (served from the running app at `/pagedjs/paged.polyfill.js`).
 *
 * Paged.js is a CSS Paged Media polyfill: it interprets `@page` rules and
 * splits the document into actual A4 page boxes (`.pagedjs_page`), which we
 * then style as white sheets with drop shadow so the preview looks like the
 * reference `architect appointment letter.pdf` (multiple pages, not one
 * scrolling document). Native browser text rendering = razor-sharp at any
 * zoom; Print/Save as PDF uses the same `@page` rules → vector PDF output
 * matches the on-screen pagination exactly.
 */
function htmlLooksLikeAppointmentLetter(html: string): boolean {
  // Do NOT key off subject-reference-table — Supervision / PAC / Notice forms
  // use it too and would be misclassified as letters (densify skipped, C.C.
  // break-inside:avoid → orphan page).
  const markup = htmlMarkupForLayoutDetection(html);
  return (
    markup.includes("letter-header") ||
    markup.includes("eeb-tab-line") ||
    markup.includes("acceptance-letter-body")
  );
}

/**
 * Shared `application-templates.css` ships `@page { margin-top: 2.5cm; … }`.
 * Paged.js often keeps the first `@page` it sees, so our later `@page :first`
 * never wins and To/QR stay far under the letterhead. Strip those rules before
 * we inject the real page chrome.
 */
function neutralizeSharedAtPageRules(html: string): string {
  return html.replace(/@page\b[^{]*\{[\s\S]*?\}/gi, "/* shared @page neutralized */");
}

/**
 * Layout detection must ignore `<style>` text. Shared CSS documents selectors like
 * `.eeb-tab-line` / `.acceptance-letter-body`, which falsely marked every
 * appointment letter as acceptance (96pt top + 48pt pad + 120pt bottom).
 */
function htmlMarkupForLayoutDetection(html: string): string {
  return htmlWithoutSavedPdfQrInjection(html)
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}

/** Height of `.stamp-paper-top` from the template (front reserved band). */
function stampPaperReservedTopHeight(html: string): string {
  const block = html.match(/\.stamp-paper-top\s*\{([^}]*)\}/i);
  const decl = block?.[1] ?? "";
  const height = decl.match(/(?:^|;)\s*(?:min-)?height\s*:\s*([^;]+)/i);
  const raw = height?.[1]?.trim() ?? "";
  if (/^[\d.]+(?:mm|cm|pt|px|in)$/i.test(raw)) return raw;
  return "131.5mm";
}

/** Paged.js `@page` margins need a single length — `calc()` is dropped. */
function addCssLengths(a: string, b: string): string {
  const toMm = (value: string): number | null => {
    const match = value.trim().match(/^([\d.]+)(mm|cm|pt|px|in)$/i);
    if (!match) return null;
    const n = Number(match[1]);
    if (!Number.isFinite(n)) return null;
    const unit = match[2].toLowerCase();
    if (unit === "mm") return n;
    if (unit === "cm") return n * 10;
    if (unit === "pt") return (n * 25.4) / 72;
    if (unit === "px") return (n * 25.4) / 96;
    if (unit === "in") return n * 25.4;
    return null;
  };
  const left = toMm(a);
  const right = toMm(b);
  if (left == null || right == null) return a;
  return `${(left + right).toFixed(2)}mm`;
}

function injectPaginatedStyles(
  html: string,
  templateType?: TemplateType,
  ownerLetterheadUrl?: string | null,
  opts?: {
    showLetterhead?: boolean;
    letterLayout?: boolean;
    letterheadContentInset?: LetterheadContentInset | null;
  }
): string {
  const showLetterhead = opts?.showLetterhead !== false;
  html = prependFloatingSavedPdfQrIntoLetterRoot(html);
  /** Capture page size before shared `@page` rules are stripped. */
  const wantsA3Page = htmlWantsA3Page(html);
  const wantsLandscapePage = htmlWantsLandscapePage(html);
  const isFormGridSheet = /\bform-grid\b/i.test(html);
  html = neutralizeSharedAtPageRules(html);
  const metaHtml = htmlMarkupForLayoutDetection(html);
  const isStampPaperSheet = /\bstamp-paper-top\b/i.test(metaHtml);
  const letterheadUrl = showLetterhead
    ? resolveLetterheadUrlFromHtml(html, ownerLetterheadUrl)
    : "";
  const letterheadCssUrl = letterheadUrl ? escapeCssUrlValue(letterheadUrl) : "";
  /** Paint background-image only when the assigned party has a URL. */
  const hasLetterheadPaint = Boolean(letterheadCssUrl);
  const pageSizeCss = wantsA3Page
    ? "A3"
    : wantsLandscapePage
      ? "A4 landscape"
      : "A4";
  /**
   * Catalog `show_letterhead` → always reserve logo/footer clearance (blank band
   * when URL missing). Never fall back to another party’s image.
   */
  const reserveLetterheadChrome = showLetterhead;
  const previewOrigin = resolvePreviewAppOrigin();
  const isAcceptanceLetter =
    metaHtml.includes("eeb-tab-line") || metaHtml.includes("acceptance-letter-body");
  /** True acceptance closing (not appointment letters that only share eeb-tab-line). */
  const hasAcceptanceClosing =
    metaHtml.includes("acceptance-closing") ||
    metaHtml.includes("acceptance-cc-box") ||
    metaHtml.includes("acceptance-letter-body");
  const hasLetterHeader = metaHtml.includes("letter-header");
  /* Owner → BP appointment (consultant-details + owner-signature), not consultant
     dual-signature letters (signature-table). The old sniff also matched architect
     appointment and forced left-aligned Sub/Project/Ref. */
  const isAuthorityAppointmentLetter =
    hasLetterHeader &&
    metaHtml.includes("subject-reference-table") &&
    !isAcceptanceLetter &&
    (metaHtml.includes("owner-signature") ||
      metaHtml.includes("consultant-details"));
  // Concession and other building-permission HTML maps to templateType Architect
  // but is not an appointment letter — Architect margins/CSS hide those forms.
  const letterLayout =
    opts?.letterLayout ??
    (htmlLooksLikeAppointmentLetter(metaHtml) ||
      isAcceptanceLetter ||
      isAuthorityAppointmentLetter);
  const isArchitectTemplate = letterLayout && templateType === "Architect";
  const useArchitectLayout =
    isArchitectTemplate || isAcceptanceLetter || isAuthorityAppointmentLetter;
  /*
   * Same first-page top for every letter-header template (authority appointment,
   * acceptance, Architect appointment) whenever catalog wants letterhead chrome —
   * including a blank band when the assigned URL is missing.
   */
  const useTightLetterheadFirstPageTop = hasLetterHeader && reserveLetterheadChrome;
  /* Annexure/checklist/supervision forms with letterhead chrome (not appointment/acceptance). */
  const isLetterheadedForm =
    reserveLetterheadChrome && !letterLayout && !useArchitectLayout;
  /* First content line (ANNEXURE / title / To,) clears the scanned logo the same way
     as appointment + acceptance: 115pt @page :first and 0 content top pad.
     Do not invent per-HTML padding-top on .annexure / .form-title. */
  const useLetterheadFirstPageClearance =
    useTightLetterheadFirstPageTop || isLetterheadedForm;
  /* First-page top must clear scanned letterhead logos (brand mark + firm name).
     Too little → content sits on the logo; too much → empty band. Tuned once for
     appointment/acceptance/letterheaded forms — not per-application.
     show_letterhead with no URL still reserves this band (blank). */
  /* CFO Building Details: A4 landscape, compact BMC form margins. */
  const formGridMarginTop = "10mm";
  const formGridMarginBottom = "14mm";
  const formGridMarginLeft = "10mm";
  const formGridMarginRight = "12mm";
  const pageMarginTopFirst = !reserveLetterheadChrome
    ? isFormGridSheet
      ? formGridMarginTop
      : "18pt"
    : useArchitectLayout
      ? "96pt"
      : letterLayout
        ? "100pt"
        : "96pt";
  const pageMarginTop = useArchitectLayout
    ? "36pt"
    : letterLayout
      ? "48pt"
      : isFormGridSheet
        ? formGridMarginTop
        : "18pt";
  /* Bottom margin must clear letterhead footer (page # uses fixed strip under image).
     Acceptance / owner letterheads often have a tall gold+address+contact band —
     never shrink below that clearance (overlapping the footer is worse than page 2).
     Authority appointments stay short (one-line footer).
     show_letterhead with no URL still reserves footer clearance. */
  const pageMarginBottom = !reserveLetterheadChrome
    ? isFormGridSheet
      ? formGridMarginBottom
      : "24pt"
    : isAuthorityAppointmentLetter
      ? "40pt"
      : isAcceptanceLetter
        ? // Clear gold footer; custom inset is capped separately for acceptance.
        "28pt"
        : useArchitectLayout
          ? "56pt"
          : letterLayout
            ? "64pt"
            : isLetterheadedForm
              ? // Clear letterhead footer; do not over-reserve (orphans Valid/Date on page 2).
              "58pt"
              : "56pt";
  /* Clear strip under shortened letterhead — page # lives here (not tied to bottomPct). */
  const letterheadPageNumStrip =
    isAuthorityAppointmentLetter || useLetterheadFirstPageClearance ? "16pt" : "18pt";
  /* Pin “Page X of Y” to physical page bottom inside that strip. */
  const bottomCenterPadding = reserveLetterheadChrome
    ? isAuthorityAppointmentLetter || useLetterheadFirstPageClearance
      ? "5pt"
      : "6pt"
    : isFormGridSheet
      ? "6pt"
      : "20pt";
  const letterheadBgSize = hasLetterheadPaint
    ? `calc(100% + 24px) calc(100% - ${letterheadPageNumStrip})`
    : "";
  /* Letterhead clearance owns top inset — no second content pad (would double the gap). */
  const contentPaddingTop = useLetterheadFirstPageClearance
    ? "0pt"
    : isFormGridSheet && !reserveLetterheadChrome
      ? "0"
      : !reserveLetterheadChrome
        ? "12pt"
        : useArchitectLayout
          ? "48pt"
          : letterLayout
            ? "48pt"
            : "12pt";
  /* Bottom inset is @page margin only — no extra content padding on any application. */
  const contentPaddingBottom =
    isFormGridSheet && !reserveLetterheadChrome ? "0" : "0pt";
  /*
   * Clear scanned letterhead logo + firm name above first content.
   * Letterhead JPEG is stretched to the page, so the brand mark often occupies the
   * top ~110–120pt. Appointment/acceptance letter-header and letterheaded annexures
   * all use 115pt first-page margin and 0 content pad whenever show_letterhead
   * (blank band if the assigned URL is missing).
   */
  const effectivePageMarginTopFirst = useLetterheadFirstPageClearance
    ? "115pt"
    : pageMarginTopFirst;
  /* Stamp-paper sheets (no letterhead): symmetric left/right margins.
     Height / .stamp-paper-top stays untouched. */
  const stampPaperMarginLeft = "35mm";
  const stampPaperMarginRight = "35mm";
  const useStampPaperMargins = isStampPaperSheet && !reserveLetterheadChrome;
  let pageMarginLeft = useStampPaperMargins
    ? stampPaperMarginLeft
    : isFormGridSheet && !reserveLetterheadChrome
      ? formGridMarginLeft
      : useArchitectLayout
        ? "36pt"
        : letterLayout
          ? "56pt"
          : "18pt";
  let pageMarginRight = useStampPaperMargins
    ? stampPaperMarginRight
    : isFormGridSheet && !reserveLetterheadChrome
      ? formGridMarginRight
      : useArchitectLayout
        ? "30pt"
        : letterLayout
          ? "42pt"
          : "18pt";
  let contentPaddingLeft =
    useStampPaperMargins || (isFormGridSheet && !reserveLetterheadChrome)
      ? "0"
      : useArchitectLayout
        ? "36pt"
        : letterLayout
          ? "56pt"
          : "18pt";
  let contentPaddingRight =
    useStampPaperMargins || (isFormGridSheet && !reserveLetterheadChrome)
      ? "0"
      : useArchitectLayout
        ? "30pt"
        : letterLayout
          ? "42pt"
          : "18pt";
  /* Stamp paper is a two-page sheet: page 1 uses the HTML spacer; page 2
     (the back) gets the same top reserve via @page :nth(2). Page 3+ is
     overflow after the stamp sheet and keeps the normal top margin. */
  const resolvedPageMarginTop = pageMarginTop;
  const stampPaperBackMarginTop = useStampPaperMargins
    ? addCssLengths(pageMarginTop, stampPaperReservedTopHeight(html))
    : pageMarginTop;

  /*
   * User-placed content area (letterhead_content_inset). Legacy profiles with no
   * inset keep the hardcoded margins above. Custom inset drives @page margins so
   * content sits inside the dragged blue box; content padding stays 0 to avoid
   * double inset.
   */
  const customInset =
    reserveLetterheadChrome && opts?.letterheadContentInset
      ? parseLetterheadContentInset(opts.letterheadContentInset)
      : null;
  let resolvedPageMarginTopFirst = effectivePageMarginTopFirst;
  let resolvedPageMarginBottom = pageMarginBottom;
  let resolvedContentPaddingTop = contentPaddingTop;
  let resolvedContentPaddingBottom = contentPaddingBottom;
  if (customInset) {
    const pageWidthPt = wantsA3Page
      ? A4_PAGE_HEIGHT_PT
      : wantsLandscapePage
        ? A4_PAGE_HEIGHT_PT
        : A4_PAGE_WIDTH_PT;
    const pageHeightPt = wantsA3Page
      ? 1190.55
      : wantsLandscapePage
        ? A4_PAGE_WIDTH_PT
        : A4_PAGE_HEIGHT_PT;
    const margins = insetToPageMarginsPt(
      customInset,
      pageWidthPt,
      pageHeightPt
    );
    /*
     * Acceptance: custom inset often reserves the gold footer + the empty scan
     * band under the yellow bar (~14% ≈ 118pt). That band is not usable for
     * body text, but over-reserve orphans the C.C. note alone on page 2 while
     * page 1 still looks "empty" under the bar. Cap like annexures; keep enough
     * to clear address/contact/gold (not the page-# white strip).
     */
    if (hasAcceptanceClosing) {
      const acceptanceFooterCapPt = 48;
      if (margins.bottomPt > acceptanceFooterCapPt) {
        margins.bottomPt = acceptanceFooterCapPt;
      }
    }
    resolvedPageMarginTopFirst = formatPt(margins.topPt);
    resolvedPageMarginBottom = formatPt(margins.bottomPt);
    pageMarginLeft = formatPt(margins.leftPt);
    pageMarginRight = formatPt(margins.rightPt);
    contentPaddingLeft = "0";
    contentPaddingRight = "0";
    resolvedContentPaddingTop = "0pt";
    resolvedContentPaddingBottom = "0pt";
  }

  const acceptanceLetterBodyPagedCss =
    metaHtml.includes("eeb-tab-line") || metaHtml.includes("acceptance-letter-body")
      ? `
  /* Acceptance / appointment: body + Thanking you share the same first-line tab. */
  .pagedjs_page_content .WordSection1 > p,
  .pagedjs_page_content .acceptance-letter-body .eeb-tab-line,
  .pagedjs_page_content .acceptance-closing .eeb-tab-line {
    margin: 0 0 4px 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .eeb-tab-line {
    display: block !important;
    padding-left: 0 !important;
    margin: 0 0 4px 0 !important;
    box-sizing: border-box !important;
    width: 100% !important;
    max-width: 100% !important;
    text-align: justify !important;
    text-justify: inter-word !important;
    text-align-last: left !important;
    hyphens: none !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .eeb-tab-line.opening,
  .pagedjs_page_content .eeb-tab-line.acceptance-body,
  .pagedjs_page_content .eeb-tab-line.closing-line,
  .pagedjs_page_content .acceptance-closing .eeb-tab-line.closing-line {
    text-indent: 0.5in !important;
  }
  .pagedjs_page_content .acceptance-letter-body {
    padding-left: 0 !important;
    box-sizing: border-box !important;
  }
  .pagedjs_page_content .struck,
  .pagedjs_page_content .struck * {
    text-decoration: line-through !important;
  }
  .pagedjs_page_content p.or,
  .pagedjs_page_content .page > p.or,
  .pagedjs_page_content main.page > p.or {
    text-align: center !important;
    text-align-last: center !important;
    text-justify: auto !important;
    font-weight: normal !important;
    text-decoration: none !important;
  }
  .pagedjs_page_content .strike-choice-store {
    display: none !important;
  }
  /* Appointment narrative body — same first-line tab as supervision/forms. */
  .pagedjs_page_content p.opening,
  .pagedjs_page_content p.closing-line,
  .pagedjs_page_content .signature-intro.closing-line {
    text-indent: 0.5in !important;
  }
  .pagedjs_page_content .acceptance-sign-block,
  .pagedjs_page_content .acceptance-sign-block .signature-intro,
  .pagedjs_page_content .acceptance-sign-block .signature-company,
  .pagedjs_page_content .acceptance-sign-block .signature-line,
  .pagedjs_page_content .acceptance-sign-block .architect-block,
  .pagedjs_page_content .acceptance-sign-block .dsc-stamp-slot,
  .pagedjs_page_content .acceptance-cc-box {
    margin-left: 0 !important;
    padding-left: 0 !important;
    text-indent: 0 !important;
  }
  .pagedjs_page_content .acceptance-sign-block .signature-intro,
  .pagedjs_page_content .acceptance-sign-block .signature-company,
  .pagedjs_page_content .acceptance-sign-block .signature-line,
  .pagedjs_page_content .acceptance-sign-block .architect-block,
  .pagedjs_page_content .acceptance-cc-box > p:not(.address-justify-block),
  .pagedjs_page_content .acceptance-cc-box .cc-label,
  .pagedjs_page_content .acceptance-cc-box .cc-content,
  .pagedjs_page_content .acceptance-cc-box .cc-content p,
  .pagedjs_page_content .acceptance-cc-box p.cc-note {
    text-align: left !important;
  }
  .pagedjs_page_content .acceptance-cc-box .cc-table {
    width: 100% !important;
    margin: 0 !important;
    border-collapse: collapse !important;
    table-layout: auto !important;
  }
  .pagedjs_page_content .acceptance-cc-box .cc-label {
    width: 1% !important;
    white-space: nowrap !important;
    vertical-align: top !important;
    font-weight: normal !important;
    padding: 0 8px 0 0 !important;
  }
  .pagedjs_page_content .acceptance-cc-box .cc-content p {
    margin: 0 !important;
    font-weight: bold !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .acceptance-cc-box p.address-justify-block,
  .pagedjs_page_content .to-content p.address-justify-block,
  .pagedjs_page_content .cc-content p.address-justify-block,
  .pagedjs_page_content p.address-justify-block {
    width: 100% !important;
    max-width: 100% !important;
    display: block !important;
    box-sizing: border-box !important;
    white-space: normal !important;
    overflow-wrap: break-word !important;
    text-align: justify !important;
    text-justify: inter-word !important;
    text-align-last: left !important;
    hyphens: none !important;
    margin: 0 !important;
  }
  .pagedjs_page_content p.address-justify-block .value-bold {
    display: inline !important;
    font-weight: bold !important;
  }
  .pagedjs_page_content p.address-justify-block br {
    display: block !important;
    margin: 0 !important;
    padding: 0 !important;
    line-height: inherit !important;
  }
  .pagedjs_page_content .acceptance-closing {
    page-break-inside: auto !important;
    break-inside: auto !important;
    padding-bottom: 0 !important;
    margin-bottom: 0 !important;
  }
  .pagedjs_page_content .acceptance-sign-block {
    width: 100% !important;
    max-width: 100% !important;
    margin-top: 0 !important;
    page-break-inside: auto !important;
    break-inside: auto !important;
  }
  .pagedjs_page_content .acceptance-sign-block .signature-intro,
  .pagedjs_page_content .acceptance-sign-block .signature-company {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  /* Pocket = stamp + minimal air (For … and Architect both clear); keep C.C. note on p1. */
  .pagedjs_page_content .acceptance-sign-block .dsc-stamp-slot {
    height: 48px !important;
    margin-top: 0 !important;
    margin-bottom: 0 !important;
  }
  .pagedjs_page_content .acceptance-sign-block .signature-line {
    margin-top: 0 !important;
    margin-bottom: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .acceptance-sign-block .architect-block .meta-line {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .acceptance-cc-box,
  .pagedjs_page_content .cc-box.acceptance-cc-box {
    margin-top: 10pt !important;
    margin-bottom: 0 !important;
    padding-bottom: 0 !important;
    page-break-inside: auto !important;
    break-inside: auto !important;
  }
  /* Template <style> still sets .acceptance-closing { padding-bottom: 40pt } until Storage sync. */
  .pagedjs_page_content .acceptance-closing,
  .pagedjs_page_content div.acceptance-closing {
    padding-bottom: 0 !important;
    margin-bottom: 0 !important;
  }
  .pagedjs_page_content .acceptance-cc-box > p,
  .pagedjs_page_content .acceptance-cc-box .cc-content p,
  .pagedjs_page_content .acceptance-cc-box .cc-note {
    margin-top: 0 !important;
    margin-bottom: 0 !important;
    /* Do not force break-before:avoid — that orphaned the note alone on page 2. */
    page-break-before: auto !important;
    break-before: auto !important;
  }
  .pagedjs_page_content .acceptance-cc-box .cc-note {
    margin-top: 2pt !important;
  }
  .pagedjs_page_content .acceptance-bottom-space {
    display: none !important;
  }`
      : "";

  const authorityAppointmentPagedCss = isAuthorityAppointmentLetter
    ? `
  .pagedjs_page_content .subject-reference-table .sr-value {
    font-weight: 400 !important;
    text-align: left !important;
    text-indent: 0 !important;
    padding-left: 0 !important;
  }
  .pagedjs_page_content .subject-reference-table .sr-value .value-bold {
    font-weight: 700 !important;
  }
  .pagedjs_page_content .subject-reference-table .sr-label {
    font-weight: 400 !important;
  }
  .pagedjs_page_content .label-value-table .field-label,
  .pagedjs_page_content .label-value-table .field-colon {
    font-weight: 400 !important;
  }
  .pagedjs_page_content .label-value-table .field-value .value-bold {
    font-weight: 700 !important;
  }
  .pagedjs_page_content .to-content p,
  .pagedjs_page_content .cc-content {
    font-weight: 700 !important;
  }
  /* Keep original To | QR | Date header; only tighten body so C.C. can stay on page 1. */
  .pagedjs_page_content .letter-header {
    margin: 0 0 2pt 0 !important;
  }
  .pagedjs_page_content .letter-header .address-qr-date-row > td {
    vertical-align: top !important;
  }
  .pagedjs_page_content .letter-header .date-cell,
  .pagedjs_page_content .letter-header .date-cell.right {
    text-align: right !important;
    white-space: nowrap !important;
    vertical-align: top !important;
  }
  .pagedjs_page_content .letter-header .to-content p,
  .pagedjs_page_content .letter-header .bp-recipient-line {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .subject-reference-table {
    margin-top: 4pt !important;
    margin-bottom: 4pt !important;
  }
  .pagedjs_page_content .subject-reference-table td {
    padding-top: 1pt !important;
    padding-bottom: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .WordSection1 > p,
  .pagedjs_page_content .WordSection1 > p.opening {
    margin-top: 4pt !important;
    margin-bottom: 4pt !important;
  }
  .pagedjs_page_content .label-value-table.consultant-details {
    margin-top: 4pt !important;
    margin-bottom: 4pt !important;
  }
  .pagedjs_page_content .label-value-table.consultant-details td {
    padding-top: 0 !important;
    padding-bottom: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .label-value-table.consultant-details td.field-label {
    text-align: left !important;
    text-align-last: left !important;
  }
  /* Full-width wrapper so nested C.C. can flush left; signature bits stay right. */
  .pagedjs_page_content .owner-signature {
    margin-top: 12pt !important;
    margin-bottom: 0 !important;
    margin-left: 0 !important;
    margin-right: 0 !important;
    width: 100% !important;
    max-width: 100% !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: flex-end !important;
    text-align: right !important;
  }
  /*
   * Keep the DSC pocket even when empty (draft / unsigned). Collapsing :empty
   * removed the stamp band so designation sat flush under "For …" and C.C.
   * looked cramped — match acceptance-style reserved air for the stamp.
   */
  .pagedjs_page_content .owner-signature .dsc-stamp-slot,
  .pagedjs_page_content .owner-signature .dsc-stamp-slot--owner,
  .pagedjs_page_content .owner-signature .dsc-stamp-slot:empty,
  .pagedjs_page_content .owner-signature .dsc-stamp-slot--owner:empty {
    display: block !important;
    width: 240px !important;
    height: 60px !important;
    min-height: 60px !important;
    margin-top: 10px !important;
    margin-bottom: 10px !important;
    padding: 0 !important;
    box-sizing: border-box !important;
    align-self: flex-end !important;
  }
  .pagedjs_page_content .owner-signature .signature-company,
  .pagedjs_page_content .owner-signature .owner-signature-details {
    margin: 0 !important;
    width: 240px !important;
    box-sizing: border-box !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
    align-self: flex-end !important;
  }
  .pagedjs_page_content .owner-signature .signature-designation,
  .pagedjs_page_content .owner-signature .signature-name,
  .pagedjs_page_content .owner-signature .signature-designation-below {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
  }
  /* C.C. flush left under the letter (not under the right-aligned sign-off). */
  .pagedjs_page_content .owner-signature .cc-box {
    align-self: stretch !important;
    width: 100% !important;
    max-width: 100% !important;
    margin-top: 14pt !important;
    margin-left: 0 !important;
    margin-right: 0 !important;
    margin-bottom: 0 !important;
    padding: 0 !important;
    text-align: left !important;
    page-break-before: avoid !important;
    break-before: avoid !important;
  }
  .pagedjs_page_content .owner-signature .cc-box .cc-row {
    display: table !important;
    width: 100% !important;
    text-align: left !important;
  }
  .pagedjs_page_content .owner-signature .cc-box .cc-label {
    display: table-cell !important;
    vertical-align: top !important;
    white-space: nowrap !important;
    padding-right: 8px !important;
    width: 1% !important;
    text-align: left !important;
  }
  .pagedjs_page_content .owner-signature .cc-box .cc-content {
    display: table-cell !important;
    vertical-align: top !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
  }
  .pagedjs_page_content .owner-signature .cc-box .cc-note {
    margin-top: 3pt !important;
    margin-bottom: 0 !important;
    font-weight: 400 !important;
    text-align: left !important;
  }`
    : "";

  const head = `
<base href="${previewOrigin}/">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Carlito:wght@400;700&display=swap" rel="stylesheet">
<style>
${applicationLetterTypographyRootCss()}
  /*
   * Shared application-templates.css sets .page { padding-top: 90px }. That must
   * be zero BEFORE Paged.js measures the document. Scoping only under
   * .pagedjs_page_content is too late (wrapper does not exist yet), so pagination
   * still reserves 90px and pushes C.C. onto page 2 with empty space left on page 1.
   */
  div.page,
  div.WordSection1,
  div.page.WordSection1,
  main.page {
    padding-top: 0 !important;
    padding-bottom: 0 !important;
    margin-top: 0 !important;
    min-height: 0 !important;
  }
  ${hasAcceptanceClosing
      ? `
  /*
   * Acceptance: MUST run before Paged.js measures. Rules under
   * .pagedjs_page_content are too late — shared p/table { break-inside:avoid-page }
   * plus stale template padding-bottom orphan the C.C. note on page 2 while page 1
   * still shows empty space under the letterhead gold bar (that band is not body).
   */
  div.WordSection1.page .acceptance-closing,
  div.WordSection1 .acceptance-closing,
  div.page .acceptance-closing {
    padding-bottom: 0 !important;
    margin-bottom: 0 !important;
    page-break-inside: auto !important;
    break-inside: auto !important;
  }
  div.WordSection1.page p,
  div.WordSection1.page table,
  div.WordSection1.page tr,
  div.WordSection1.page td,
  div.WordSection1 .acceptance-sign-block,
  div.WordSection1 .acceptance-cc-box,
  div.WordSection1 .architect-block,
  div.WordSection1 .dsc-stamp-slot,
  div.WordSection1 .label-value-table,
  div.WordSection1 .label-value-table tr,
  div.WordSection1 .label-value-table td {
    break-inside: auto !important;
    page-break-inside: auto !important;
    break-before: auto !important;
    page-break-before: auto !important;
  }
  div.WordSection1 .acceptance-cc-box,
  div.WordSection1 .cc-box.acceptance-cc-box {
    margin-top: 10pt !important;
    margin-bottom: 0 !important;
    padding-bottom: 0 !important;
  }
  div.WordSection1 .acceptance-cc-box > p,
  div.WordSection1 .acceptance-cc-box .cc-note {
    margin-top: 0 !important;
    margin-bottom: 0 !important;
    page-break-before: auto !important;
    break-before: auto !important;
  }
  div.WordSection1 .acceptance-sign-block .dsc-stamp-slot,
  div.WordSection1 .dsc-stamp-slot--consultant {
    height: 48px !important;
    margin-top: 0 !important;
    margin-bottom: 0 !important;
  }
  div.WordSection1 .letter-header {
    margin-bottom: 4px !important;
  }
  div.WordSection1 .eeb-tab-line,
  div.WordSection1 .acceptance-letter-body .eeb-tab-line {
    margin-bottom: 2px !important;
  }
  `
      : ""
    }
  ${letterLayout
      ? ""
      : `
  /*
   * Shared application-templates.css sets p/table { break-inside: avoid-page }.
   * Rules scoped only under .pagedjs_page_content run too late — Paged.js measures
   * main.page before the wrapper exists, so two-line signer tails orphan on page 2.
   */
  main.page.letter-dense p,
  main.page.letter-dense table,
  main.page.letter-dense tr,
  main.page.letter-dense td,
  main.page.letter-dense .closing,
  main.page.letter-dense .sig,
  main.page.letter-dense .architect-block,
  main.page.letter-dense .consultant-block,
  main.page.letter-dense .dsc-stamp-slot,
  div.page.letter-dense p,
  div.page.letter-dense table,
  div.page.letter-dense tr,
  div.page.letter-dense td,
  div.page.letter-dense .closing,
  div.page.letter-dense .sig,
  div.page.letter-dense .architect-block,
  div.page.letter-dense .consultant-block,
  div.page.letter-dense .dsc-stamp-slot {
    break-inside: auto !important;
    page-break-inside: auto !important;
    break-before: auto !important;
    page-break-before: auto !important;
  }
  main.page.letter-dense .dsc-stamp-slot,
  div.page.letter-dense .dsc-stamp-slot {
    height: 40px !important;
    margin-top: 2px !important;
    margin-bottom: 2px !important;
  }
  main.page.letter-dense .sig,
  div.page.letter-dense .sig {
    display: contents !important;
  }
  main.page.letter-dense .architect-block .meta-line:nth-last-child(2),
  main.page.letter-dense .architect-block > p:last-child,
  main.page.letter-dense .consultant-block .meta-line:nth-last-child(2),
  main.page.letter-dense .consultant-block > p:last-child,
  div.page.letter-dense .architect-block .meta-line:nth-last-child(2),
  div.page.letter-dense .architect-block > p:last-child,
  div.page.letter-dense .consultant-block .meta-line:nth-last-child(2),
  div.page.letter-dense .consultant-block > p:last-child {
    break-before: avoid !important;
    page-break-before: avoid !important;
  }
  `
    }

  ${isFormGridSheet
      ? `
  /*
   * Paged.js measures main.page before .pagedjs_page_content exists.
   * Keep the particulars table splittable, but never split a row or cell —
   * mid-row splits clip on A4 print and drop rowspan columns on later pages.
   */
  main.page.form-grid table.grid,
  div.page.form-grid table.grid {
    break-inside: auto !important;
    page-break-inside: auto !important;
  }
  main.page.form-grid table.grid tr,
  main.page.form-grid table.grid td,
  main.page.form-grid table.grid th,
  div.page.form-grid table.grid tr,
  div.page.form-grid table.grid td,
  div.page.form-grid table.grid th {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
  }
  `
      : ""
    }

  /* Letterhead-safe A4 content frame.
     Reserve top/footer zones so flowing content does not overlap the printed
     letterhead branding/footer and naturally continues on page 2. */
  @page {
    size: ${pageSizeCss};
    margin: ${resolvedPageMarginTop} ${pageMarginRight} ${resolvedPageMarginBottom} ${pageMarginLeft};
    ${
      isFormGridSheet
        ? `@bottom-left {
      content: "BMC- CFO BUILDING DETAILS FORM 1 (For PASSIVE Fire Safety MEASURES)";
      font-family: Arial, Helvetica, sans-serif;
      font-size: 9pt;
      font-weight: bold;
      color: #111;
      vertical-align: bottom;
      padding-bottom: ${bottomCenterPadding};
      padding-top: 0;
    }
    @bottom-right {
      content: "Page " counter(page) " of " counter(pages);
      font-family: Arial, Helvetica, sans-serif;
      font-size: 10pt;
      color: #111;
      vertical-align: bottom;
      padding-bottom: ${bottomCenterPadding};
      padding-top: 0;
    }
    @bottom-center { content: none; }`
        : `@bottom-center {
      content: "Page " counter(page) " of " counter(pages);
      font-family: 'Carlito', 'Calibri', 'Helvetica', sans-serif;
      font-size: var(--application-letter-note-font-size);
      color: rgb(100, 100, 100);
      /* Fixed clear strip under letterhead — independent of content-area inset. */
      vertical-align: bottom;
      padding-bottom: ${bottomCenterPadding};
      padding-top: 0;
    }`
    }
  }
  @page :first {
    margin: ${resolvedPageMarginTopFirst} ${pageMarginRight} ${resolvedPageMarginBottom} ${pageMarginLeft};
  }
  ${
    useStampPaperMargins
      ? `@page :nth(2) {
    margin: ${stampPaperBackMarginTop} ${pageMarginRight} ${resolvedPageMarginBottom} ${pageMarginLeft};
  }`
      : ""
  }
  @page WordSection1 {
    size: ${pageSizeCss};
    margin: ${resolvedPageMarginTop} ${pageMarginRight} ${resolvedPageMarginBottom} ${pageMarginLeft};
    ${
      isFormGridSheet
        ? `@bottom-left {
      content: "BMC- CFO BUILDING DETAILS FORM 1 (For PASSIVE Fire Safety MEASURES)";
      font-family: Arial, Helvetica, sans-serif;
      font-size: 9pt;
      font-weight: bold;
      color: #111;
      vertical-align: bottom;
      padding-bottom: ${bottomCenterPadding};
      padding-top: 0;
    }
    @bottom-right {
      content: "Page " counter(page) " of " counter(pages);
      font-family: Arial, Helvetica, sans-serif;
      font-size: 10pt;
      color: #111;
      vertical-align: bottom;
      padding-bottom: ${bottomCenterPadding};
      padding-top: 0;
    }
    @bottom-center { content: none; }`
        : `@bottom-center {
      content: "Page " counter(page) " of " counter(pages);
      font-family: 'Carlito', 'Calibri', 'Helvetica', sans-serif;
      font-size: var(--application-letter-note-font-size);
      color: rgb(100, 100, 100);
      vertical-align: bottom;
      padding-bottom: ${bottomCenterPadding};
      padding-top: 0;
    }`
    }
  }
  @page WordSection1:first {
    margin: ${resolvedPageMarginTopFirst} ${pageMarginRight} ${resolvedPageMarginBottom} ${pageMarginLeft};
  }
  ${
    useStampPaperMargins
      ? `@page WordSection1:nth(2) {
    margin: ${stampPaperBackMarginTop} ${pageMarginRight} ${resolvedPageMarginBottom} ${pageMarginLeft};
  }`
      : ""
  }

  /*
   * Paged.js polyfill sets html/body/.pagedjs_pages to height/max-height:100%,
   * which clips the A4 sheet to the iframe viewport and hides the letterhead
   * footer (+ page #). Screen preview must grow with the page(s).
   */
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    height: auto !important;
    max-height: none !important;
    min-height: 0 !important;
    background-color: #ffffff !important;
    background-image: none !important;
    overflow-x: hidden !important;
    overflow-y: auto !important;
  }
  .pagedjs_pages {
    height: auto !important;
    max-height: none !important;
    min-height: 0 !important;
  }

  /* Normalize root wrapper width only (do not zero out paddings/margins that
     templates may intentionally use for their own sections). */
  div.WordSection1,
  main.page {
    width: 100% !important;
    max-width: 100% !important;
    box-sizing: border-box !important;
  }

  /* Fixed, global page content frame for paged preview (all templates).
     This avoids per-template padding differences between page 1 and 2. */
  .pagedjs_page_content {
    padding: ${resolvedContentPaddingTop} ${contentPaddingRight} ${resolvedContentPaddingBottom} ${contentPaddingLeft} !important;
    box-sizing: border-box !important;
  }

  .pagedjs_page_content ol:last-child,
  .pagedjs_page_content ul:last-child {
    margin-bottom: 0 !important;
  }

  /* Neutralize template wrapper in paged mode so only the fixed frame above
     controls spacing consistently on every page. */
  .pagedjs_page_content .WordSection1,
  .pagedjs_page_content main.page,
  .pagedjs_page_content div.page {
    margin: 0 !important;
    padding: 0 !important;
    padding-bottom: 0 !important;
    min-height: auto !important;
    width: 100% !important;
  }
  .pagedjs_page_content .to-label,
  .pagedjs_page_content .to-row .to-label,
  .pagedjs_page_content .to-block .to-label,
  .pagedjs_page_content .letter-header .address-qr-date-row td,
  .pagedjs_page_content .letter-header .qr-cell,
  .pagedjs_page_content .subject-reference-table td,
  .pagedjs_page_content .subject-reference-table tr:last-child td,
  .pagedjs_page_content .acceptance-closing,
  .pagedjs_page_content div.acceptance-closing {
    padding-bottom: 0 !important;
  }

  /* Carlito is metric-compatible with Calibri (Google's open-source clone).
     Forcing it everywhere gives consistent line widths regardless of which
     fonts the user has installed locally — without this the browser's
     default fallback (Times/Arial) wraps wider and overflows to 3 pages. */
  body, body * {
    font-family: 'Carlito', 'Calibri', 'Helvetica', sans-serif !important;
  }

  /* Saved PDF QR: use a background div in HTML, not <img> — Word sets img{width:100%}. */
  #app-saved-pdf-qr.application-saved-pdf-qr-pixel,
  div.application-saved-pdf-qr-pixel {
    width: 112px !important;
    height: 112px !important;
    max-width: 112px !important;
    max-height: 112px !important;
    min-width: 112px !important;
    min-height: 112px !important;
    flex: none !important;
    flex-grow: 0 !important;
    flex-shrink: 0 !important;
    align-self: flex-start !important;
    box-sizing: border-box !important;
    display: inline-block !important;
    overflow: hidden !important;
    line-height: 0 !important;
    vertical-align: top !important;
  }
  .application-saved-pdf-qr-fallback {
    width: 132px !important;
    max-width: 132px !important;
    min-width: 0 !important;
    margin-left: auto !important;
    margin-right: 0 !important;
    flex-shrink: 0 !important;
    box-sizing: border-box !important;
  }
  .application-saved-pdf-qr-firstpage-wrap {
    display: flex !important;
    justify-content: flex-end !important;
    width: 100% !important;
    margin: 12px 0 10px 0 !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  /* Template slots keep QR with To/Date — do not add letterhead offset hacks. */
  .letter-header .qr-cell,
  .letter-header .saved-pdf-qr-stack,
  .app-saved-pdf-qr-row > div:last-child {
    margin-top: 0 !important;
  }

  /* The Word template has a 80pt top gap before the signature block which,
     combined with page-break-inside:avoid, can shove the block onto a fresh
     page and create a wasted 3rd page. Squash that gap. */
  div[style*="margin-top:80.0pt"],
  div[style*="margin-top: 80.0pt"] {
    margin-top: 24pt !important;
  }

  /* Keep the closing italic line ("For information & record please.") with
     the C.C. block above it instead of letting Paged.js push it to a 3rd
     page. We target the last paragraph inside the WordSection1 wrapper. */
  div.WordSection1 > p:last-child,
  div.WordSection1 > p.MsoNormal:last-of-type {
    page-break-before: avoid !important;
    break-before: avoid !important;
  }

  /* Collapse empty Word paragraph spacers so the final line has more room
     to fit on page 2. (These are <p>...&nbsp;</p> rhythm fillers.) */
  div.WordSection1 > p.MsoNormal:nth-last-child(2) {
    margin: 0 !important;
    line-height: 1 !important;
    font-size: 0 !important;
  }

  /* Paged.js page boxes — one centered column, even when the pane is wider than two A4 sheets. */
  .pagedjs_pages {
    display: flex !important;
    flex-direction: column !important;
    flex-wrap: nowrap !important;
    align-items: center !important;
    width: 100% !important;
    box-sizing: border-box !important;
    padding: 28px 16px 36px !important;
    gap: 32px !important;
    background-color: transparent !important;
  }
  .pagedjs_page,
  .pagedjs_pagebox,
  .pagedjs_sheet,
  .pagedjs_area {
    background-color: #ffffff;
    background-image: none;
  }
  .pagedjs_page {
    display: block !important;
    float: none !important;
    clear: both !important;
    flex: 0 0 auto !important;
    width: var(--pagedjs-width) !important;
    height: var(--pagedjs-height) !important;
    box-shadow: none !important;
    border: 1px solid #e5e7eb !important;
    border-radius: 12px !important;
    outline: none !important;
    margin: 0 auto !important;
    overflow: hidden !important;
    background-clip: padding-box !important;
  }
  .pagedjs_sheet {
    overflow: hidden !important;
  }
  ${letterheadCssUrl
      ? `
  /* Letterhead once on first pagebox only — place AFTER base page rules so it wins. */
  .pagedjs_page.pagedjs_first_page,
  .pagedjs_pages > .pagedjs_page:first-of-type {
    background-image: none !important;
  }
  .pagedjs_page.pagedjs_first_page .pagedjs_pagebox,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_pagebox {
    background-image: url('${letterheadCssUrl}') !important;
    background-repeat: no-repeat !important;
    /* Horizontal overscale crops left-edge dirt; short height leaves page-# strip. */
    background-size: ${letterheadBgSize} !important;
    background-position: -12px 0 !important;
    background-color: #ffffff !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  .pagedjs_page.pagedjs_first_page .pagedjs_sheet,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_sheet,
  .pagedjs_page.pagedjs_first_page .pagedjs_area,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_area {
    background-image: none !important;
    background-color: transparent !important;
  }
  /* Bottom margin boxes must not paint white over the letterhead footer. */
  .pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom,
  .pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-left,
  .pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-center,
  .pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-right,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-left,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-center,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-right,
  .pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-left-corner,
  .pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-right-corner,
  .pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-left-corner-holder,
  .pagedjs_page.pagedjs_first_page .pagedjs_margin-bottom-right-corner-holder,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-left-corner,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-right-corner,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-left-corner-holder,
  .pagedjs_pages > .pagedjs_page:first-of-type .pagedjs_margin-bottom-right-corner-holder {
    background: transparent !important;
    background-color: transparent !important;
  }
  .pagedjs_page ~ .pagedjs_page,
  .pagedjs_page ~ .pagedjs_page .pagedjs_sheet,
  .pagedjs_page ~ .pagedjs_page .pagedjs_pagebox,
  .pagedjs_page ~ .pagedjs_page .pagedjs_area {
    background-image: none !important;
  }
  .pagedjs_page_content,
  .pagedjs_page_content > div,
  .pagedjs_page_content .page,
  .pagedjs_page_content .WordSection1,
  .pagedjs_page_content main.page {
    background-color: transparent !important;
    background-image: none !important;
  }`
      : ""
    }

  /*
   * Shared lead column (demo PDF ~0.6in): To address + Sub/Project/Ref values
   * start on the same vertical line for every HTML app.
   */
  .pagedjs_page_content {
    --letter-lead-col: 0.6in;
  }
  .pagedjs_page_content .to-row .to-label,
  .pagedjs_page_content .to-label,
  .pagedjs_page_content .subject-table .label,
  .pagedjs_page_content td.label {
    width: var(--letter-lead-col) !important;
    min-width: var(--letter-lead-col) !important;
    max-width: var(--letter-lead-col) !important;
    white-space: nowrap !important;
    text-align: left !important;
    vertical-align: top !important;
    box-sizing: border-box !important;
    padding-right: 0 !important;
  }
  .pagedjs_page_content .to-row,
  .pagedjs_page_content .subject-box .subject-table,
  .pagedjs_page_content table.subject-table {
    table-layout: fixed !important;
    width: 100% !important;
  }
  .pagedjs_page_content .to-row .to-content,
  .pagedjs_page_content .to-content,
  .pagedjs_page_content .subject-table .subject-text,
  .pagedjs_page_content .subject-table td:last-child {
    text-align: left !important;
    vertical-align: top !important;
  }
  .pagedjs_page_content .subject-reference-table {
    width: 100% !important;
    border-collapse: collapse !important;
    table-layout: fixed !important;
    margin: 0 0 8px !important;
  }
  .pagedjs_page_content .subject-reference-table tbody {
    display: table-row-group !important;
  }
  .pagedjs_page_content .subject-reference-table tr {
    display: table-row !important;
  }
  .pagedjs_page_content .subject-reference-table td {
    display: table-cell !important;
    padding: 0.15em 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    vertical-align: top !important;
  }
  .pagedjs_page_content .subject-reference-table .sr-label {
    display: table-cell !important;
    width: var(--letter-lead-col) !important;
    min-width: var(--letter-lead-col) !important;
    max-width: var(--letter-lead-col) !important;
    white-space: nowrap !important;
    text-align: left !important;
    font-weight: normal !important;
    padding-right: 0 !important;
    box-sizing: border-box !important;
  }
  .pagedjs_page_content .subject-reference-table .sr-value {
    display: table-cell !important;
    text-align: justify !important;
    text-justify: inter-word !important;
    text-align-last: left !important;
    hyphens: none !important;
    overflow-wrap: break-word !important;
  }

  /* Forms (IOD, Concession, etc.) must be allowed to split or Paged.js hides the document. */
  ${letterLayout
      ? ""
      : `
  .pagedjs_page_content table,
  .pagedjs_page_content tr,
  .pagedjs_page_content td,
  .pagedjs_page_content p {
    break-inside: auto !important;
    page-break-inside: auto !important;
  }

  /*
   * Letterheaded annexures: NEVER use break-inside/before:avoid on .closing /
   * .sig / .architect-block. Nested avoids + letterhead margins make Paged.js
   * drop most of the body (empty page, only a signer remnant — “content gone”).
   * Dense rhythm keeps page 1; content must always be allowed to split.
   */
  .pagedjs_page_content .closing,
  .pagedjs_page_content .sig,
  .pagedjs_page_content .cc,
  .pagedjs_page_content .cc-box,
  .pagedjs_page_content .architect-block,
  .pagedjs_page_content .consultant-block,
  .pagedjs_page_content .dsc-stamp-slot {
    break-inside: auto !important;
    page-break-inside: auto !important;
    break-before: auto !important;
    page-break-before: auto !important;
  }
  /*
   * C.C. label + address: auto table layout so width:1% shrink-wraps "C. C. to:".
   * Fixed layout (old shared CSS) collapses the label column and the text
   * overlaps the address — every appointment/acceptance app.
   */
  .pagedjs_page_content .cc-table,
  .pagedjs_page_content .cc-row {
    table-layout: auto !important;
    width: 100% !important;
  }
  .pagedjs_page_content .cc-table .cc-label,
  .pagedjs_page_content .cc-row .cc-label,
  .pagedjs_page_content td.cc-label {
    width: 1% !important;
    max-width: none !important;
    white-space: nowrap !important;
    vertical-align: top !important;
    padding-right: 8px !important;
  }
  .pagedjs_page_content .cc-table .cc-content,
  .pagedjs_page_content .cc-row .cc-content,
  .pagedjs_page_content td.cc-content {
    width: auto !important;
    vertical-align: top !important;
  }
  /* Keep appointment DSC pocket (180×60); minimal outer air. */
  .pagedjs_page_content .dsc-stamp-slot {
    width: 180px !important;
    height: 60px !important;
    margin-top: 2px !important;
    margin-bottom: 2px !important;
  }
  /*
   * Global letter typography for EVERY letterheaded form (Supervision, Document
   * Checklist, Plot Area, Notice/Plinth/DCC, …). Same as appointment:
   * 11pt / var(--application-letter-line-height) (1.5), Word-style inter-word justify.
   * Spill to page 2 if needed.
   */
  .pagedjs_page_content,
  .pagedjs_page_content .page,
  .pagedjs_page_content main.page {
    font-size: var(--application-letter-body-font-size) !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .annexure {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    font-size: var(--application-letter-body-font-size) !important;
    text-align: center !important;
  }
  .pagedjs_page_content .form-title {
    margin: 0 0 1px !important;
    font-size: var(--application-letter-title-font-size) !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: center !important;
  }
  .pagedjs_page_content .form-subtitle {
    margin: 0 0 2px !important;
    font-size: var(--application-letter-body-font-size) !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: center !important;
  }
  .pagedjs_page_content .to-block {
    margin: 0 0 1px !important;
  }
  .pagedjs_page_content .to-block .to-label,
  .pagedjs_page_content .to-block .to-content p,
  .pagedjs_page_content .letter-header .to-content p,
  .pagedjs_page_content .letter-header .bp-recipient-line {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
  }
  /* Stacked form To: indent address to the shared value column. */
  .pagedjs_page_content .to-block > .to-content {
    margin-left: var(--letter-lead-col) !important;
  }
  /* PDF key/value (Name/Address/meta): right-aligned shrink-wrap + colon column. */
  .pagedjs_page_content .meta-table,
  .pagedjs_page_content .label-value-table {
    width: 100% !important;
    border-collapse: collapse !important;
    table-layout: auto !important;
    margin: 0 0 1px !important;
  }
  .pagedjs_page_content .meta-table td,
  .pagedjs_page_content .label-value-table td {
    padding: 0.15em 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    vertical-align: top !important;
    font-size: var(--application-letter-body-font-size) !important;
  }
  .pagedjs_page_content .meta-table.meta-labels-left .lbl {
    text-align: left !important;
  }
  .pagedjs_page_content .meta-table .lbl,
  .pagedjs_page_content .field-label {
    width: 1% !important;
    max-width: none !important;
    white-space: nowrap !important;
    text-align: right !important;
    font-weight: normal !important;
    padding-right: 6px !important;
    font-size: var(--application-letter-body-font-size) !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .meta-colon,
  .pagedjs_page_content .field-colon {
    width: 10px !important;
    text-align: center !important;
    font-weight: normal !important;
    white-space: nowrap !important;
    padding: 0.15em 4px !important;
  }
  .pagedjs_page_content .meta-table td:last-child,
  .pagedjs_page_content .field-value,
  .pagedjs_page_content .section-value,
  .pagedjs_page_content .project-details .section-value,
  .pagedjs_page_content .subject-text {
    text-align: justify !important;
    text-justify: inter-word !important;
    text-align-last: left !important;
    hyphens: none !important;
    word-break: break-word !important;
    overflow-wrap: anywhere !important;
    font-size: var(--application-letter-body-font-size) !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .meta-table .value-bold,
  .pagedjs_page_content .field-value .value-bold,
  .pagedjs_page_content .pac-subject .value-bold,
  .pagedjs_page_content .value-bold {
    font-weight: bold !important;
  }
  /* Static column headers stay regular; filled tokens keep .value-bold. */
  .pagedjs_page_content table th {
    font-weight: normal !important;
  }
  .pagedjs_page_content table td .value-bold,
  .pagedjs_page_content table .value-bold {
    font-weight: bold !important;
  }
  /* Click preview value → focus matching Letter field (data-letter-token). */
  .pagedjs_page_content [data-letter-token],
  [data-letter-token] {
    cursor: pointer !important;
  }
  .pagedjs_page_content [data-letter-token]:hover,
  [data-letter-token]:hover {
    outline: 1px dashed rgba(37, 99, 235, 0.55) !important;
    outline-offset: 1px !important;
  }
  /*
   * Subject/Project/Ref on letterheaded forms — same --letter-lead-col as To.
   */
  .pagedjs_page_content .subject-reference-table,
  .pagedjs_page_content table.subject-table {
    width: 100% !important;
    border-collapse: collapse !important;
    table-layout: fixed !important;
    margin: 0 0 8px !important;
  }
  .pagedjs_page_content .subject-reference-table tbody,
  .pagedjs_page_content table.subject-table tbody {
    display: table-row-group !important;
  }
  .pagedjs_page_content .subject-reference-table tr,
  .pagedjs_page_content table.subject-table tr {
    display: table-row !important;
  }
  .pagedjs_page_content .subject-reference-table td,
  .pagedjs_page_content table.subject-table td {
    display: table-cell !important;
    padding: 0.15em 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    vertical-align: top !important;
    font-size: var(--application-letter-body-font-size) !important;
  }
  .pagedjs_page_content .sr-label,
  .pagedjs_page_content .subject-table .label,
  .pagedjs_page_content table.subject-table td.label {
    display: table-cell !important;
    width: var(--letter-lead-col) !important;
    min-width: var(--letter-lead-col) !important;
    max-width: var(--letter-lead-col) !important;
    white-space: nowrap !important;
    text-align: left !important;
    font-weight: normal !important;
    padding-right: 0 !important;
    font-size: var(--application-letter-body-font-size) !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    box-sizing: border-box !important;
  }
  .pagedjs_page_content .sr-value,
  .pagedjs_page_content .subject-table .subject-text,
  .pagedjs_page_content table.subject-table td:last-child {
    display: table-cell !important;
    text-align: justify !important;
    text-justify: inter-word !important;
    text-align-last: left !important;
    hyphens: none !important;
    word-break: break-word !important;
    overflow-wrap: anywhere !important;
    font-size: var(--application-letter-body-font-size) !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .sr-value .value-bold {
    font-weight: bold !important;
  }
  .pagedjs_page_content > p,
  .pagedjs_page_content .page > p,
  .pagedjs_page_content main.page > p {
    margin: 0 0 4px !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: justify !important;
    text-justify: inter-word !important;
    text-align-last: left !important;
    hyphens: none !important;
  }
  /* Dated / right-aligned date lines (e.g. NOCAS Site Elevation). */
  .pagedjs_page_content p.right,
  .pagedjs_page_content .page > p.right,
  .pagedjs_page_content main.page > p.right,
  .pagedjs_page_content p.pac-date,
  .pagedjs_page_content main.page > p.pac-date,
  .pagedjs_page_content main.page.letter-dense > p.pac-date {
    text-align: right !important;
    text-align-last: right !important;
    text-justify: auto !important;
  }
  .pagedjs_page_content p.pac-reference,
  .pagedjs_page_content main.page > p.pac-reference,
  .pagedjs_page_content main.page.letter-dense > p.pac-reference {
    margin-top: 12px !important;
    padding-top: 0 !important;
    border-top: none !important;
    text-align: center !important;
  }
  .pagedjs_page_content .body-indent {
    text-indent: 0.5in !important;
    text-align: justify !important;
    text-justify: inter-word !important;
    text-align-last: left !important;
    hyphens: none !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .closing {
    margin-top: 0 !important;
  }
  .pagedjs_page_content .closing > p {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
  }
  .pagedjs_page_content .closing > p.closing-line,
  .pagedjs_page_content .signature-table .signature-intro.closing-line,
  .pagedjs_page_content p.signature-intro.closing-line {
    text-indent: 0.5in !important;
  }
  .pagedjs_page_content .sig {
    margin-top: 0 !important;
  }
  .pagedjs_page_content .sig > p {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
  }
  .pagedjs_page_content .signer-block {
    margin: 0 0 12px auto !important;
    width: max-content !important;
    max-width: 100% !important;
    text-align: left !important;
  }
  .pagedjs_page_content .signer-block p {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
    text-align-last: left !important;
  }
  .pagedjs_page_content .signer-block .dsc-stamp-slot,
  .pagedjs_page_content .signer-block .dsc-stamp-slot--owner,
  .pagedjs_page_content .signer-block .dsc-stamp-slot:empty,
  .pagedjs_page_content .signer-block .dsc-stamp-slot--owner:empty {
    display: block !important;
    width: 180px !important;
    height: 60px !important;
    min-height: 60px !important;
    margin: 8px 0 !important;
    padding: 0 !important;
    box-sizing: border-box !important;
  }
  .pagedjs_page_content .witness-head,
  .pagedjs_page_content .closing > p.witness-head {
    margin: 8px 0 6px !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
    font-weight: normal !important;
  }
  .pagedjs_page_content .witness-block {
    margin: 0 0 10px !important;
  }
  .pagedjs_page_content .witness-line,
  .pagedjs_page_content .closing p.witness-line {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
  }
  .pagedjs_page_content .witness-no {
    display: inline-block !important;
    min-width: 1.4em !important;
    vertical-align: top !important;
  }
  .pagedjs_page_content .witness-text {
    display: inline-block !important;
    min-height: 4.5em !important;
    vertical-align: top !important;
    white-space: pre-line !important;
    text-align: left !important;
  }
  .pagedjs_page_content .witness-sign-line {
    width: 180px !important;
    height: 18px !important;
    margin: 2px 0 0 1.5em !important;
    border-bottom: 1px solid #111 !important;
  }
  .pagedjs_page_content .closing .cc {
    margin-top: 0 !important;
  }
  .pagedjs_page_content .closing .cc p {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
  }
  .pagedjs_page_content .signer-role,
  .pagedjs_page_content .architect-block .meta-line,
  .pagedjs_page_content .consultant-block .meta-line {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
    text-align: left !important;
  }
  .pagedjs_page_content .architect-block .label-value-table.signer-details,
  .pagedjs_page_content .consultant-block .label-value-table.signer-details {
    margin: 0 !important;
    width: auto !important;
    max-width: 100% !important;
    table-layout: auto !important;
    border-collapse: collapse !important;
  }
  .pagedjs_page_content .architect-block .signer-details td,
  .pagedjs_page_content .consultant-block .signer-details td {
    padding: 0 !important;
    line-height: 1.2 !important;
    vertical-align: top !important;
  }
  .pagedjs_page_content .architect-block .signer-details tr.architect-sign-date td,
  .pagedjs_page_content .consultant-block .signer-details tr.architect-sign-date td {
    padding-top: 1em !important;
  }
  .pagedjs_page_content .architect-block .signer-details .field-label,
  .pagedjs_page_content .consultant-block .signer-details .field-label {
    width: 1% !important;
    white-space: nowrap !important;
    text-align: left !important;
    padding: 0 4px 0 0 !important;
  }
  .pagedjs_page_content .architect-block .signer-details .field-colon,
  .pagedjs_page_content .consultant-block .signer-details .field-colon {
    width: 1% !important;
    text-align: left !important;
    padding: 0 4px 0 0 !important;
  }
  .pagedjs_page_content .architect-block .signer-details .field-value,
  .pagedjs_page_content .consultant-block .signer-details .field-value {
    width: auto !important;
    text-align: left !important;
    text-align-last: left !important;
    text-justify: auto !important;
    padding: 0 !important;
  }
  .pagedjs_page_content .architect-block .signer-details .field-value .value-bold,
  .pagedjs_page_content .consultant-block .signer-details .field-value .value-bold {
    font-weight: bold !important;
  }
  .pagedjs_page_content .architect-block .architect-sign-date,
  .pagedjs_page_content .consultant-block .architect-sign-date {
    margin-top: 1em !important;
  }
  .pagedjs_page_content .architect-block .signer-details .signer-role,
  .pagedjs_page_content .consultant-block .signer-details .signer-role {
    font-weight: bold !important;
    line-height: 1.2 !important;
    margin: 0 !important;
  }
  .pagedjs_page_content .architect-block .signer-details .field-value br,
  .pagedjs_page_content .consultant-block .signer-details .field-value br {
    line-height: 1.2 !important;
  }
  .pagedjs_page_content .letter-dense .architect-block .meta-line.architect-sign-date,
  .pagedjs_page_content .letter-dense .consultant-block .meta-line.architect-sign-date {
    margin-top: 1em !important;
    margin-bottom: 0 !important;
  }
  .pagedjs_page_content p {
    orphans: 1;
    widows: 1;
  }
  /* Uniform font size — beats per-template inline <style> (10pt/9pt) in Storage HTML. */
  .pagedjs_page_content,
  .pagedjs_page_content * {
    font-size: var(--application-letter-body-font-size) !important;
  }
  #preview-dummy-owner-sign,
  #preview-dummy-owner-sign *,
  #preview-dummy-consultant-sign,
  #preview-dummy-consultant-sign * {
    font-size: clamp(28px, 4.2vw, 36px) !important;
  }
  /*
   * Opt-in densify (main.page.letter-dense): tighter vertical margins only —
   * same 11pt + line-height as appointment (var(--application-letter-line-height)).
   * Selectors must beat global main.page > p line-height.
   * (0,2,2) — otherwise densify never reaches body paragraphs.
   */
  .pagedjs_page_content .letter-dense,
  .pagedjs_page_content .letter-dense.page,
  .pagedjs_page_content main.page.letter-dense {
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .letter-dense .annexure,
  .pagedjs_page_content .letter-dense .form-title,
  .pagedjs_page_content .letter-dense .form-subtitle,
  .pagedjs_page_content .letter-dense .to-block .to-label,
  .pagedjs_page_content .letter-dense .to-block .to-content p,
  .pagedjs_page_content main.page.letter-dense > p,
  .pagedjs_page_content .page.letter-dense > p,
  .pagedjs_page_content .letter-dense > p,
  .pagedjs_page_content main.page.letter-dense p.body-indent,
  .pagedjs_page_content .letter-dense p.body-indent,
  .pagedjs_page_content .letter-dense .meta-table td,
  .pagedjs_page_content .letter-dense .meta-table .lbl,
  .pagedjs_page_content .letter-dense .meta-table .meta-colon,
  .pagedjs_page_content .letter-dense .meta-table td:last-child,
  .pagedjs_page_content .letter-dense .subject-reference-table td,
  .pagedjs_page_content .letter-dense .section-head,
  .pagedjs_page_content .letter-dense .note,
  .pagedjs_page_content .letter-dense .clause-list li,
  .pagedjs_page_content .letter-dense .sub-list li,
  .pagedjs_page_content .letter-dense .form-table th,
  .pagedjs_page_content .letter-dense .form-table td,
  .pagedjs_page_content .letter-dense .closing > p,
  .pagedjs_page_content .letter-dense .sig > p,
  .pagedjs_page_content .letter-dense .closing .cc p,
  .pagedjs_page_content .letter-dense .cc p,
  .pagedjs_page_content .letter-dense .signer-role,
  .pagedjs_page_content .letter-dense .architect-block .meta-line,
  .pagedjs_page_content .letter-dense .consultant-block .meta-line {
    margin: 0 !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .letter-dense .subject-reference-table {
    margin: 0 0 1px !important;
  }
  .pagedjs_page_content .letter-dense .subject-reference-table td {
    padding: 0.15em 0 !important;
  }
  .pagedjs_page_content .letter-dense .section-head {
    margin: 3px 0 1px !important;
  }
  .pagedjs_page_content .letter-dense .note {
    margin: 0 0 2px !important;
  }
  .pagedjs_page_content .letter-dense .clause-list,
  .pagedjs_page_content .letter-dense .sub-list {
    margin: 1px 0 2px !important;
  }
  .pagedjs_page_content .letter-dense .clause-list li,
  .pagedjs_page_content .letter-dense .sub-list li {
    margin: 0 0 1px !important;
  }
  .pagedjs_page_content .letter-dense .meta-table,
  .pagedjs_page_content .letter-dense .label-value-table {
    margin: 0 0 1px !important;
  }
  .pagedjs_page_content .letter-dense .meta-table td,
  .pagedjs_page_content .letter-dense .label-value-table td {
    padding: 0.08em 0 !important;
  }
  .pagedjs_page_content .letter-dense .form-table {
    margin: 2px 0 4px !important;
  }
  .pagedjs_page_content .letter-dense .form-table th,
  .pagedjs_page_content .letter-dense .form-table td {
    padding: 2px 4px !important;
  }
  /*
   * letter-dense closing: never keep-together under letterhead chrome —
   * nested avoid + 84pt footer clearance parks the signer on page 2.
   * Densify rhythm keeps Place/Date above the letterhead footer.
   */
  .pagedjs_page_content .letter-dense .closing {
    margin-top: 6px !important;
    break-inside: auto !important;
    page-break-inside: auto !important;
    break-before: auto !important;
    page-break-before: auto !important;
  }
  .pagedjs_page_content .letter-dense .sig,
  .pagedjs_page_content .letter-dense .architect-block,
  .pagedjs_page_content .letter-dense .consultant-block,
  .pagedjs_page_content .letter-dense .architect-block .meta-line,
  .pagedjs_page_content .letter-dense .dsc-stamp-slot {
    break-inside: auto !important;
    page-break-inside: auto !important;
    break-before: auto !important;
    page-break-before: auto !important;
  }
  .pagedjs_page_content .letter-dense table th,
  .pagedjs_page_content .letter-dense table td {
    padding: 2px 4px !important;
    line-height: ${APPLICATION_LETTER_LINE_HEIGHT_CSS} !important;
  }
  .pagedjs_page_content .letter-dense .dsc-stamp-slot {
    height: 40px !important;
  }
  .pagedjs_page_content .letter-dense .sig {
    display: contents !important;
  }
  .pagedjs_page_content .letter-dense .architect-block .meta-line:nth-last-child(2),
  .pagedjs_page_content .letter-dense .architect-block > p:last-child,
  .pagedjs_page_content .letter-dense .consultant-block .meta-line:nth-last-child(2),
  .pagedjs_page_content .letter-dense .consultant-block > p:last-child {
    break-before: avoid !important;
    page-break-before: avoid !important;
  }
  .pagedjs_page_content .letter-dense .sig-grid {
    margin-top: 4px !important;
  }
  /* One blank line between Date and C.C. on Supervision memos. */
  .pagedjs_page_content .letter-dense .closing > .cc {
    margin-top: 1em !important;
  }
  /* Owner Personal ID & consultant appointment details: left-align keys (global meta/label-value stays right). */
  .pagedjs_page_content .keys-left .field-label,
  .pagedjs_page_content .label-value-table.consultant-details td.field-label,
  .pagedjs_page_content .label-value-table.consultant-details .field-label {
    text-align: left !important;
    text-align-last: left !important;
  }
  ${isFormGridSheet
        ? `
  /* CFO Building Details: compact 10pt BMC form (exception to global 11pt / 1.5). */
  .pagedjs_page_content .form-grid,
  .pagedjs_page_content .form-grid * {
    font-family: Arial, Helvetica, sans-serif !important;
  }
  .pagedjs_page_content .form-grid table.grid {
    break-inside: auto !important;
    page-break-inside: auto !important;
  }
  .pagedjs_page_content,
  .pagedjs_page_content .page,
  .pagedjs_page_content main.page,
  .pagedjs_page_content main.page.form-grid {
    font-size: 10pt !important;
    line-height: 1.2 !important;
  }
  .pagedjs_page_content .form-grid .bmc-org {
    margin: 0 !important;
    font-size: 13pt !important;
    font-weight: bold !important;
    line-height: 1.2 !important;
    text-align: center !important;
  }
  .pagedjs_page_content .form-grid .bmc-dept {
    margin: 1px 0 3px !important;
    font-size: 12pt !important;
    font-weight: bold !important;
    line-height: 1.2 !important;
    text-align: center !important;
  }
  .pagedjs_page_content .form-grid .form-title {
    margin: 0 !important;
    font-size: 10pt !important;
    font-weight: bold !important;
    line-height: 1.2 !important;
    text-align: center !important;
    text-decoration: none !important;
  }
  .pagedjs_page_content .form-grid .form-note {
    margin: 1px 0 6px !important;
    font-size: 10pt !important;
    line-height: 1.2 !important;
    text-align: center !important;
  }
  .pagedjs_page_content .form-grid .grid {
    margin: 0 !important;
  }
  .pagedjs_page_content .form-grid .grid thead {
    display: table-row-group !important;
  }
  .pagedjs_page_content .form-grid .grid tr,
  .pagedjs_page_content .form-grid .grid td,
  .pagedjs_page_content .form-grid .grid th {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
  }
  .pagedjs_page_content .form-grid .grid th,
  .pagedjs_page_content .form-grid .grid td {
    padding: 2px 4px !important;
    font-size: 10pt !important;
    line-height: 1.2 !important;
    border: 1px solid #111 !important;
  }
  .pagedjs_page_content .form-grid .grid th {
    font-weight: bold !important;
    font-style: italic !important;
    text-align: center !important;
    vertical-align: middle !important;
  }
  .pagedjs_page_content .form-grid .grid .sr {
    width: 5% !important;
    text-align: center !important;
    vertical-align: middle !important;
  }
  .pagedjs_page_content .form-grid .grid .part {
    width: 23% !important;
  }
  .pagedjs_page_content .form-grid .grid .ref {
    width: 23% !important;
  }
  .pagedjs_page_content .form-grid .grid .fill {
    width: 30% !important;
    text-align: center !important;
    vertical-align: middle !important;
  }
  .pagedjs_page_content .form-grid .grid .rem {
    width: 19% !important;
  }
  .pagedjs_page_content .form-grid .grid td.part,
  .pagedjs_page_content .form-grid .grid td.ref,
  .pagedjs_page_content .form-grid .grid td.rem {
    text-align: left !important;
    vertical-align: top !important;
    font-weight: normal !important;
    font-style: normal !important;
  }
  .pagedjs_page_content .form-grid .grid .fill .value-bold,
  .pagedjs_page_content .form-grid .grid .inner .value-bold {
    font-weight: normal !important;
  }
  .pagedjs_page_content .form-grid .grid table.inner {
    width: calc(100% + 8px) !important;
    margin: -2px -4px !important;
    border-collapse: collapse !important;
  }
  .pagedjs_page_content .form-grid .grid table.inner td,
  .pagedjs_page_content .form-grid .grid table.inner th {
    padding: 2px 3px !important;
    font-size: 10pt !important;
    line-height: 1.2 !important;
    font-weight: normal !important;
    font-style: normal !important;
    text-align: center !important;
    vertical-align: middle !important;
  }
  .pagedjs_page_content .form-grid .addr-line {
    display: block !important;
  }
  .pagedjs_page_content .form-grid .certify {
    margin: 8px 0 0 !important;
    font-size: 10pt !important;
    line-height: 1.2 !important;
    text-align: left !important;
  }
  .pagedjs_page_content .form-grid .note {
    margin: 8px 0 0 !important;
    font-size: 10pt !important;
    font-style: italic !important;
    line-height: 1.2 !important;
  }
  .pagedjs_page_content .form-grid .closing,
  .pagedjs_page_content .form-grid .sig {
    margin-top: 6px !important;
  }
  .pagedjs_page_content .form-grid .sig {
    margin-left: auto !important;
    width: 46% !important;
    text-align: left !important;
  }
  .pagedjs_page_content .form-grid .closing > p,
  .pagedjs_page_content .form-grid .sig > p,
  .pagedjs_page_content .form-grid .sig .signer-role {
    font-size: 10pt !important;
    line-height: 1.2 !important;
    text-align: left !important;
  }
  .pagedjs_page_content .form-grid .sig .value-bold {
    font-weight: normal !important;
  }
  .pagedjs_page_content .form-grid .sig .signer-role .value-bold {
    font-weight: bold !important;
  }
  .pagedjs_margin-bottom-left,
  .pagedjs_margin-bottom-right {
    vertical-align: bottom !important;
    overflow: visible !important;
    padding-bottom: ${bottomCenterPadding} !important;
    padding-top: 0 !important;
  }
  `
        : ""
      }`
    }

  ${letterLayout
      ? `
  .pagedjs_page_content .cc,
  .pagedjs_page_content .cc-box {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
  }`
      : ""
    }

  .pagedjs_margin-bottom-center {
    vertical-align: bottom !important;
    box-sizing: border-box !important;
    text-align: center !important;
    overflow: visible !important;
    /* Physical page bottom — clear strip under letterhead (ignores bottomPct height). */
    padding-bottom: ${bottomCenterPadding} !important;
    padding-top: 0 !important;
  }

  /* Print/PDF: clip to A4; preview gap/padding must not create blank spill pages.
     Bottom margin boxes stay visible so Page X of Y survives Chromium PDF. */
  @media print {
    html, body {
      background: #ffffff !important;
      background-image: none !important;
      overflow: hidden !important;
      max-height: none !important;
      height: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .pagedjs_pages {
      display: block !important;
      padding: 0 !important;
      width: auto !important;
      gap: 0 !important;
      margin: 0 !important;
      background-color: #ffffff !important;
    }
    .pagedjs_page {
      box-shadow: none !important;
      border: none !important;
      border-radius: 0 !important;
      outline: none !important;
      margin: 0 !important;
      overflow: hidden !important;
      width: var(--pagedjs-width) !important;
      height: var(--pagedjs-height) !important;
      break-after: page;
      page-break-after: always;
    }
    .pagedjs_sheet,
    .pagedjs_pagebox,
    .pagedjs_area {
      overflow: hidden !important;
    }
    .pagedjs_margin-bottom,
    .pagedjs_margin-bottom-left,
    .pagedjs_margin-bottom-center,
    .pagedjs_margin-bottom-right,
    .pagedjs_margin-bottom-left-corner,
    .pagedjs_margin-bottom-right-corner,
    .pagedjs_margin-bottom-left-corner-holder,
    .pagedjs_margin-bottom-right-corner-holder {
      overflow: visible !important;
    }
    .pagedjs_pagebox {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
  }
  ${acceptanceLetterBodyPagedCss}
  ${authorityAppointmentPagedCss}
</style>
${SAVED_PDF_QR_LOCK_SCRIPT_PAGED}
<script src="${previewOrigin}/pagedjs/paged.polyfill.js"></script>
${buildPagedPreviewStartScript(
      letterheadCssUrl,
      bottomCenterPadding,
      letterheadBgSize || "calc(100% + 24px) calc(100% - 18pt)"
    )}`;

  let out = html;
  if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, `${head}</head>`);
  } else {
    out = head + out;
  }
  if (/<\/body>/i.test(out)) {
    out = out.replace(/<\/body>/i, `${SAVED_PDF_QR_LOCK_STYLE}</body>`);
  } else {
    out = `${out}${SAVED_PDF_QR_LOCK_STYLE}`;
  }
  return out;
}

function injectPlumberPreviewPages(
  html: string,
  ownerLetterheadUrl?: string | null,
  showLetterhead = true
): string {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const marker = parsed.querySelector("p.MsoNormal.cc-start") as HTMLElement | null;
  const section = parsed.querySelector("div.WordSection1") as HTMLElement | null;
  if (!marker || !section) return html;

  /** API may append QR before `</body>`; rebuild only serializes section children — preserve for sheet 1. */
  const qrOutsideSection = getSavedPdfQrMarkupOutsideLetterRoot(html);

  const children = Array.from(section.childNodes);
  const markerIndex = children.findIndex((n) => n === marker);
  if (markerIndex < 0) return html;

  const serializeNodes = (nodes: Node[]) =>
    nodes
      .map((n) => {
        if (n.nodeType === Node.TEXT_NODE) return n.textContent || "";
        if (n.nodeType === Node.ELEMENT_NODE) return (n as HTMLElement).outerHTML;
        return "";
      })
      .join("");

  const before = serializeNodes(children.slice(0, markerIndex));
  const after = serializeNodes(children.slice(markerIndex));

  // Assigned URL only — ignore embedded CSS/data-URI defaults in the HTML.
  const letterheadUrl = showLetterhead ? ownerLetterheadUrl?.trim() || "" : "";

  const plumberHead = `
<style>
  html, body {
    margin: 0;
    padding: 0;
    background-color: #ffffff !important;
    background-image: none !important;
    overflow-x: hidden !important;
  }
  .preview-pages {
    display: flex !important;
    flex-direction: column !important;
    flex-wrap: nowrap !important;
    align-items: center !important;
    width: 100% !important;
    box-sizing: border-box !important;
    padding: 28px 16px 36px !important;
    gap: 32px !important;
    background-color: transparent !important;
  }
  .preview-sheet {
    display: block !important;
    float: none !important;
    clear: both !important;
    flex: 0 0 auto !important;
    width: 210mm !important;
    min-height: 297mm;
    background: #ffffff;
    box-shadow: none !important;
    border: 1px solid #e5e7eb !important;
    border-radius: 12px !important;
    outline: none !important;
    margin: 0 auto !important;
    box-sizing: border-box;
    overflow: hidden !important;
  }
  .preview-sheet--first {
    ${letterheadUrl ? `background-image: url('${letterheadUrl}');` : ""}
    ${letterheadUrl ? "background-repeat: no-repeat;" : ""}
    ${letterheadUrl ? "background-size: 210mm 297mm;" : ""}
    ${letterheadUrl ? "background-position: top center;" : ""}
  }
  .preview-sheet--first,
  .preview-sheet--second {
    position: relative;
    padding: ${letterheadUrl ? "135pt 42pt 120pt 56pt" : "18pt 42pt 24pt 56pt"};
  }
  .preview-sheet-page-num {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0pt;
    width: auto;
    text-align: center;
    font-family: 'Carlito', 'Calibri', 'Helvetica', sans-serif;
    font-size: var(--application-letter-note-font-size);
    color: rgb(100, 100, 100);
    pointer-events: none;
    z-index: 2;
  }
  .preview-sheet--first .WordSection1,
  .preview-sheet--second .WordSection1 {
    padding: 0 !important;
    margin: 0 !important;
    min-height: auto !important;
    width: 100% !important;
  }
  #app-saved-pdf-qr.application-saved-pdf-qr-pixel,
  div.application-saved-pdf-qr-pixel {
    width: 112px !important;
    height: 112px !important;
    max-width: 112px !important;
    max-height: 112px !important;
    flex: none !important;
    align-self: flex-start !important;
    box-sizing: border-box !important;
    overflow: hidden !important;
  }
  .application-saved-pdf-qr-fallback {
    width: 132px !important;
    max-width: 132px !important;
    margin-left: auto !important;
  }
  @media print {
    html, body {
      background: #ffffff !important;
      background-image: none !important;
      overflow: visible !important;
    }
    .preview-pages {
      display: block !important;
      padding: 0 !important;
      width: auto !important;
    }
    .preview-sheet {
      box-shadow: none !important;
      margin: 0 !important;
    }
  }
</style>`;

  const sectionClass = section.className || "WordSection1";
  const bodyAttrs = Array.from(parsed.body.attributes)
    .map((attr) => `${attr.name}="${attr.value}"`)
    .join(" ");
  const bodyOpen = bodyAttrs ? `<body ${bodyAttrs}>` : "<body>";

  const qrBlock =
    qrOutsideSection !== ""
      ? `<div class="application-saved-pdf-qr-firstpage-wrap" style="display:flex!important;justify-content:flex-end!important;width:100%!important;margin:12px 0 10px 0!important;clear:both!important;">${qrOutsideSection}</div>`
      : "";

  return `<html><head>${parsed.head.innerHTML}${plumberHead}</head>${bodyOpen}
<div class="preview-pages">
  <div class="preview-sheet preview-sheet--first"><div class="${sectionClass}">${before}</div>${qrBlock}<div class="preview-sheet-page-num" aria-hidden="true">Page 1 of 2</div></div>
  <div class="preview-sheet preview-sheet--second"><div class="${sectionClass}">${after}</div><div class="preview-sheet-page-num" aria-hidden="true">Page 2 of 2</div></div>
</div>
${SAVED_PDF_QR_LOCK_STYLE}
${SAVED_PDF_QR_LOCK_SCRIPT_INLINE}
</body></html>`;
}

/**
 * Global HTML preview path for all consultant template types.
 * Native browser text = razor-sharp preview at any zoom, instant load.
 *
 * Saved-PDF QR (optional): place `$project_Saved_Pdf_QR` or `{{SAVED_PDF_QR}}` in the
 * HTML where the QR should appear (recommended: `.letter-header .qr-cell` /
 * `.saved-pdf-qr-stack`). The API replaces the sentinel in place — no per-app code.
 * Catalog `show_qrcode` toggles injection. Apps without a sentinel get one shared
 * page-1 fallback. See `PROJECT_SAVED_PDF_QR_SENTINEL` in
 * `app/api/application-preview-html/constants.ts`.
 */
/** Parallel HTML fetches (dual appointment + acceptance). Refresh only if no session exists. */
export async function generateApplicationPreviewHtmlBatch(
  items: Array<{
    fields: TemplateFields;
    templateType: TemplateType;
    source?: ApplicationPreviewSource;
  }>,
  accessToken?: string
): Promise<string[]> {
  let token = accessToken?.trim();
  if (!token) {
    const { data: sessionData } = await supabase.auth.getSession();
    token = sessionData.session?.access_token?.trim();
  }
  if (!token) {
    const refreshed = await supabase.auth.refreshSession();
    token = refreshed.data.session?.access_token?.trim();
  }
  return Promise.all(
    items.map((item) =>
      fetchApplicationPreviewHtmlRaw(item.fields, item.templateType, item.source, {
        accessToken: token,
        skipSessionRefresh: true,
      })
    )
  );
}

export async function generateApplicationPreviewHtml(
  fields: TemplateFields,
  templateType: TemplateType,
  source?: ApplicationPreviewSource,
  accessToken?: string
): Promise<string> {
  const letterVariant =
    source?.letterVariant === "acceptance" || source?.architectHtmlVariant === "acceptance"
      ? "acceptance"
      : "appointment";
  const catalogDoc =
    source?.resolvedCatalogDocument !== undefined
      ? source.resolvedCatalogDocument
      : await resolveCatalogDocumentForPreview({
        applicationTitle: source?.selectedApplication,
        letterVariant,
        documentId: source?.catalogDocumentId,
      });
  const showLetterhead = catalogDocumentShowsLetterhead(catalogDoc);
  const letterheadSource = catalogDocumentLetterheadSource(catalogDoc);

  const rawHtml = await fetchApplicationPreviewHtmlRaw(fields, templateType, source, {
    accessToken,
    skipSessionRefresh: Boolean(accessToken),
  });
  const letterheadUrl = showLetterhead
    ? resolveLetterheadUrlForVariant(source, {
      letterheadSource,
      catalogDocument: catalogDoc,
    })
    : "";
  // Legacy Word-export plumber layout (cc-start); clean templates use letter-header + injectPaginatedStyles.
  if (
    templateType === "Plumber" &&
    !rawHtml.includes("eeb-tab-line") &&
    !rawHtml.includes("letter-header")
  ) {
    return injectPlumberPreviewPages(rawHtml, letterheadUrl, showLetterhead);
  }
  // Catalog letter_variant wins: forms (Supervision, PAC, Notice, …) stay
  // letterLayout=false so letter-dense + form margins apply. Do not OR with
  // HTML sniff when a catalog row exists — subject-reference-table alone used
  // to force letter mode and push C.C. onto page 2.
  const letterLayout = catalogDoc
    ? catalogDoc.letter_variant === "appointment" ||
    catalogDoc.letter_variant === "acceptance"
    : htmlLooksLikeAppointmentLetter(rawHtml);
  const letterheadContentInset = showLetterhead
    ? resolveLetterheadInsetForVariant(source, {
      letterheadSource,
      catalogDocument: catalogDoc,
    })
    : null;
  return injectPaginatedStyles(rawHtml, templateType, letterheadUrl, {
    showLetterhead,
    letterLayout,
    letterheadContentInset,
  });
}

/** Catalog maps `$project_Client_Name` from owner `name` (firm). Keep the person name. */
function keepOwnerPersonNameOnPreviewFields(
  formValues: Record<string, string | undefined>,
  source?: ApplicationPreviewSource
) {
  const applicants = source?.projectData?.applicant_details?.applicants || [];
  const ownerApplicant = applicants.find((applicant) =>
    isOwnerApplicantType(applicant.applicantType || applicant.applicant_type || "")
  );
  const ownerRow: Record<string, unknown> = {
    ...((ownerApplicant as Record<string, unknown> | undefined) || {}),
  };
  const salFromRoster = normalizeSalutation(ownerRow.salutation);
  const salFromMeta = normalizeSalutation(source?.clientSalutation);
  if (!salFromRoster && salFromMeta) {
    ownerRow.salutation = salFromMeta;
  }
  if (
    !String(ownerRow.entity_type ?? ownerRow.entityType ?? "").trim() &&
    source?.clientCompanyDesignation?.trim()
  ) {
    ownerRow.entity_type = source.clientCompanyDesignation.trim();
  }
  const person = personNameFromApplicantRecord(ownerRow);
  if (!person) return;
  formValues.project_Client_Name = person;
  formValues["{{CLIENT_NAME}}"] = person;
  const honorific = clientHonorificFromApplicant(ownerRow);
  formValues["{{CLIENT_HONORIFIC}}"] = honorific;
  formValues.project_Client_Honorific = honorific;
}

export async function fetchApplicationPreviewHtmlRaw(
  fields: TemplateFields,
  templateType: TemplateType,
  source?: ApplicationPreviewSource,
  opts?: { accessToken?: string; skipSessionRefresh?: boolean }
): Promise<string> {
  const formValues = mapToPdfFieldValues(fields, source, templateType);
  const applicationTitle = source?.selectedApplication?.trim() || "";
  const preloadedPlaceholders = source?.resolvedPlaceholders;
  const preloadedDoc = source?.resolvedCatalogDocument;
  if (preloadedPlaceholders && preloadedDoc) {
    const catalogFields = catalogPlaceholderFieldMap(
      preloadedPlaceholders,
      {
        title: source?.projectData?.title,
        project_info: source?.projectData?.project_info as Record<string, unknown> | null,
        save_plot_details: source?.projectData?.save_plot_details as Record<string, unknown> | null,
        building_details: (source?.projectData as { building_details?: Record<string, unknown> } | undefined)
          ?.building_details,
        applicant_details: source?.projectData?.applicant_details as
          | { applicants?: Record<string, unknown>[] }
          | null,
        consultant_coa_expiry: source?.coaExpiryDate ?? null,
        consultant_lbs_expiry: source?.lbsExpiryDate ?? null,
        application_created_at: source?.applicationCreatedAt ?? null,
      },
      catalogApplicantTypeForDocument(
        preloadedDoc,
        source?.resolvedApplicantType
      )
    );
    Object.assign(formValues, catalogFields);
    applyCatalogFieldOverrides(formValues, source?.fieldOverrides, preloadedPlaceholders);
    keepOwnerPersonNameOnPreviewFields(formValues, source);
    if (!catalogDocumentShowsLetterhead(preloadedDoc)) {
      delete formValues.project_Letterhead_Image_Url;
      delete formValues["{{LETTERHEAD_URL}}"];
    } else {
      const assigned = resolveLetterheadUrlForVariant(source, {
        catalogDocument: preloadedDoc,
      });
      if (assigned) {
        formValues.project_Letterhead_Image_Url = assigned;
        formValues["{{LETTERHEAD_URL}}"] = assigned;
      } else {
        delete formValues.project_Letterhead_Image_Url;
        delete formValues["{{LETTERHEAD_URL}}"];
      }
    }
  } else if (applicationTitle) {
    try {
      const catalogType = await fetchApplicationCatalogTypeByTitle(applicationTitle);
      if (catalogType) {
        const letterVariant =
          source?.letterVariant === "acceptance" || source?.architectHtmlVariant === "acceptance"
            ? "acceptance"
            : "appointment";
        const docs = await fetchDocumentsForApplicationType(catalogType.id);
        const variantDoc = pickCatalogDocument(docs, {
          documentId: source?.catalogDocumentId,
          letterVariant,
        });
        const placeholders = await fetchResolvedPlaceholdersForApplication(
          catalogType.id,
          variantDoc?.id
        );
        const catalogFields = catalogPlaceholderFieldMap(
          placeholders,
          {
            title: source?.projectData?.title,
            project_info: source?.projectData?.project_info as Record<string, unknown> | null,
            save_plot_details: source?.projectData?.save_plot_details as Record<string, unknown> | null,
            building_details: (source?.projectData as { building_details?: Record<string, unknown> } | undefined)
              ?.building_details,
            applicant_details: source?.projectData?.applicant_details as
              | { applicants?: Record<string, unknown>[] }
              | null,
            consultant_coa_expiry: source?.coaExpiryDate ?? null,
            consultant_lbs_expiry: source?.lbsExpiryDate ?? null,
            application_created_at: source?.applicationCreatedAt ?? null,
          },
          catalogApplicantTypeForDocument(variantDoc, catalogType.applicant_type)
        );
        Object.assign(formValues, catalogFields);
        applyCatalogFieldOverrides(formValues, source?.fieldOverrides, placeholders);
        keepOwnerPersonNameOnPreviewFields(formValues, source);
        if (!catalogDocumentShowsLetterhead(variantDoc)) {
          delete formValues.project_Letterhead_Image_Url;
          delete formValues["{{LETTERHEAD_URL}}"];
        } else {
          const assigned = resolveLetterheadUrlForVariant(source, {
            catalogDocument: variantDoc,
          });
          if (assigned) {
            formValues.project_Letterhead_Image_Url = assigned;
            formValues["{{LETTERHEAD_URL}}"] = assigned;
          } else {
            delete formValues.project_Letterhead_Image_Url;
            delete formValues["{{LETTERHEAD_URL}}"];
          }
        }
      }
    } catch (err) {
      console.warn("catalog placeholder overlay failed:", err);
    }
  }

  applyCatalogFieldOverrides(formValues, source?.fieldOverrides);
  // Re-attach grid row-count / layout meta (skipped by applyCatalogFieldOverrides).
  if (source?.fieldOverrides) {
    for (const [key, value] of Object.entries(source.fieldOverrides)) {
      if (isTokenGridInternalDraftKey(key)) formValues[key] = value;
    }
  }
  keepOwnerPersonNameOnPreviewFields(formValues, source);
  // Catalog `{{VALIDITY}}` often missing on applicant rows — use session COA/LBS expiry.
  if (!(formValues["{{VALIDITY}}"] || "").trim()) {
    const rawExpiry =
      source?.coaExpiryDate?.trim() || source?.lbsExpiryDate?.trim() || "";
    if (rawExpiry) {
      formValues["{{VALIDITY}}"] = formatCoaExpiryDisplay(rawExpiry) || rawExpiry;
    }
  }
  // Plot Area Certificate — DigiSatbara date even if catalog placeholder row is stale/missing.
  if (!(formValues["{{DATE_OF_PRC}}"] || "").trim()) {
    const savePlot = source?.projectData?.save_plot_details as
      | Record<string, unknown>
      | null
      | undefined;
    const prcDate = String(
      savePlot?.prcDownloadDate || savePlot?.prc_download_date || ""
    ).trim();
    if (prcDate) {
      formValues["{{DATE_OF_PRC}}"] = prcDate;
      formValues.date_of_prc = prcDate;
    }
  }
  // {{BUILDING_NO}} / {{FILE_NO}} = Project Details proposal number.
  {
    const proposalNo = String(
      source?.projectData?.project_info?.proposalNo ||
      (source?.projectData?.project_info as Record<string, unknown> | null | undefined)
        ?.proposal_no ||
      formValues["{{PROPOSAL_NUMBER}}"] ||
      formValues["{{FILE_NO}}"] ||
      formValues["{{BUILDING_NO}}"] ||
      ""
    ).trim();
    if (proposalNo) {
      if (!(formValues["{{BUILDING_NO}}"] || "").trim()) {
        formValues["{{BUILDING_NO}}"] = proposalNo;
        formValues.building_no = proposalNo;
      }
      if (!(formValues["{{FILE_NO}}"] || "").trim()) {
        formValues["{{FILE_NO}}"] = proposalNo;
        formValues.file_no = proposalNo;
      }
      if (!(formValues["{{PROPOSAL_NUMBER}}"] || "").trim()) {
        formValues["{{PROPOSAL_NUMBER}}"] = proposalNo;
        formValues.proposal_number = proposalNo;
      }
    }
  }
  // {{APPOINTMENT_DATE}} = application created_at (consultant / supervision memos).
  if (!(formValues["{{APPOINTMENT_DATE}}"] || "").trim()) {
    const appointmentDate =
      formatCatalogDateDmy(source?.applicationCreatedAt) ||
      formatCatalogDateDmy(new Date().toISOString());
    if (appointmentDate) {
      formValues["{{APPOINTMENT_DATE}}"] = appointmentDate;
      formValues.appointment_date = appointmentDate;
    }
  }
  // {{HEIGHT_OF_BUILDING}} / {{BUILDING_HEIGHT}} = Building Details → Height (meters).
  {
    let bd = source?.projectData?.building_details as
      | Record<string, unknown>
      | null
      | undefined;
    let height = String(bd?.height ?? "").trim();
    // Last resort: load height by project id when preview source omitted building_details.
    if (!height && source?.projectId?.trim()) {
      try {
        const { supabase } = await import("@/app/utils/supabase");
        const { data: bdRow } = await supabase
          .from("projects")
          .select("building_details")
          .eq("id", source.projectId.trim())
          .maybeSingle();
        bd = (bdRow?.building_details as Record<string, unknown> | null) ?? null;
        height = String(bd?.height ?? "").trim();
        if (bd && source.projectData) {
          source.projectData.building_details = bd as NonNullable<
            ApplicationPreviewSource["projectData"]
          >["building_details"];
        }
      } catch {
        // Preview still renders; height token may stay blank if fetch fails.
      }
    }
    if (height) {
      formValues["{{HEIGHT_OF_BUILDING}}"] = height;
      formValues.height_of_building = height;
      formValues["{{BUILDING_HEIGHT}}"] = height;
      formValues.building_height = height;
    }
    const rise = fireBuildingRiseFromHeight(
      height || formValues["{{HEIGHT_OF_BUILDING}}"] || formValues["{{BUILDING_HEIGHT}}"]
    );
    if (rise) {
      formValues["{{FIRE_BUILDING_RISE}}"] = rise;
      formValues.fire_building_rise = rise;
    }
    const occupancy = fireOccupancyGroupFromBuildingType(bd?.buildingType);
    if (occupancy) {
      formValues["{{FIRE_OCCUPANCY_GROUP}}"] = occupancy;
      formValues.fire_occupancy_group = occupancy;
    }
    const grossArea = fireGrossConstructionAreaSqm(bd);
    if (grossArea) {
      formValues["{{GROSS_BUILT_UP_AREA_SQM}}"] = grossArea;
      formValues.gross_built_up_area_sqm = grossArea;
      const say = numberToDigitWords(grossArea.replace(/,/g, ""));
      if (say) {
        formValues["{{GROSS_BUILT_UP_AREA_SAY_SQM}}"] = say;
        formValues.gross_built_up_area_say_sqm = say;
      }
      const scrutiny = fireFeeAmountFromGrossArea(grossArea, 15.9);
      const fireFee = fireFeeAmountFromGrossArea(grossArea, 159);
      if (scrutiny) formValues["{{SCRUTINY_FEE_AMOUNT}}"] = scrutiny;
      if (fireFee) formValues["{{FIRE_SERVICE_FEE_AMOUNT}}"] = fireFee;
    }
  }
  // Fire CFO — Architect email / telephone (roster or session consultant contact).
  {
    if (!(formValues["{{FIRE_ARCH_EMAIL}}"] || "").trim()) {
      const email = (source?.consultantEmail || "").trim();
      if (email) {
        formValues["{{FIRE_ARCH_EMAIL}}"] = email;
        formValues.fire_arch_email = email;
      }
    }
    if (!(formValues["{{FIRE_ARCH_FAX_NO}}"] || "").trim()) {
      formValues["{{FIRE_ARCH_FAX_NO}}"] = "-";
      formValues.fire_arch_fax_no = "-";
    }
    if (!(formValues["{{FIRE_ARCH_TEL_NO}}"] || "").trim()) {
      const tel = (source?.consultantMobile || "").trim();
      if (tel) {
        formValues["{{FIRE_ARCH_TEL_NO}}"] = tel;
        formValues.fire_arch_tel_no = tel;
      }
    }
  }
  // Architect OR L.S. from roster — role/reg for labeled C.C. / signer blocks.
  {
    const applicants = source?.projectData?.applicant_details?.applicants as
      | Record<string, unknown>[]
      | undefined;
    const role = resolveArchitectOrLsRoleLabel(applicants);
    if (role && !(formValues["{{ARCHITECT_OR_LS_ROLE}}"] || "").trim()) {
      formValues["{{ARCHITECT_OR_LS_ROLE}}"] = role;
    }
    const regLabel =
      role === "Licensed Surveyor"
        ? "Reg. No."
        : role === "Architect"
          ? "COA Reg. No."
          : "";
    if (regLabel && !(formValues["{{ARCHITECT_OR_LS_REG_LABEL}}"] || "").trim()) {
      formValues["{{ARCHITECT_OR_LS_REG_LABEL}}"] = regLabel;
    }
    const arch =
      findConsultantApplicantInList(applicants, "Architect") ||
      findConsultantApplicantInList(applicants, "Licensed Surveyor");
    if (arch && !(formValues["{{ARCHITECT_LS_REG_NO}}"] || "").trim()) {
      const reg = String(
        arch.registrationNumber ??
        arch.registrationNo ??
        arch.registration_number ??
        arch.coa_reg_no ??
        arch.coaRegNo ??
        arch.lbs_license_no ??
        arch.lbsLicenseNo ??
        ""
      ).trim();
      if (reg) formValues["{{ARCHITECT_LS_REG_NO}}"] = reg;
    }
    if (!(formValues["{{ARCHITECT_LS_VALIDITY}}"] || "").trim()) {
      const fromArch = arch
        ? String(
          arch.validity ??
          arch.registrationValidity ??
          arch.registration_validity ??
          arch.coa_expiry_date ??
          arch.coaExpiryDate ??
          arch.lbs_expiry_date ??
          arch.lbsExpiryDate ??
          ""
        ).trim()
        : "";
      const raw =
        fromArch ||
        source?.coaExpiryDate?.trim() ||
        source?.lbsExpiryDate?.trim() ||
        "";
      if (raw) {
        formValues["{{ARCHITECT_LS_VALIDITY}}"] =
          formatCoaExpiryDisplay(raw) || raw;
      }
    }
  }

  const plotBelongsFallback = String(
    source?.projectData?.save_plot_details?.plotBelongsTo ?? ""
  ).trim();
  if (plotBelongsFallback && !formValues.__plotBelongsTo) {
    formValues.__plotBelongsTo = plotBelongsFallback;
  }

  let access_token = opts?.accessToken?.trim();
  if (!access_token) {
    const { data: sessionData } = await supabase.auth.getSession();
    access_token = sessionData.session?.access_token;
  }
  if (!access_token && !opts?.skipSessionRefresh) {
    const refreshed = await supabase.auth.refreshSession();
    access_token = refreshed.data.session?.access_token;
  }

  injectOwnerAddressSeedsFromPreviewSource(formValues, source);
  reapplyApplicantAddressLayoutOnFieldMap(formValues, {
    ownerCity: source?.clientCity,
    ownerPincode: source?.clientPincode,
  });

  const response = await fetch("/api/application-preview-html", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(access_token ? { Authorization: `Bearer ${access_token}` } : {}),
    },
    body: JSON.stringify({
      templateType,
      ...(applicationTitle ? { applicationTitle } : {}),
      fields: formValues,
      ...(source?.projectId ? { projectId: source.projectId } : {}),
      ...(source?.ownerDebug ? { owner_debug: source.ownerDebug } : {}),
      ...((source?.letterVariant === "acceptance" || source?.architectHtmlVariant === "acceptance")
        ? { letterVariant: "acceptance" as const }
        : {}),
      ...(source?.catalogDocumentId?.trim()
        ? { catalogDocumentId: source.catalogDocumentId.trim() }
        : {}),
      ...(source?.applicationUrlsKey?.trim()
        ? { applicationUrlsKey: source.applicationUrlsKey.trim() }
        : {}),
      ...(source?.savedPdfUrlForQr?.trim()
        ? { savedPdfUrlForQr: source.savedPdfUrlForQr.trim() }
        : {}),
    }),
  });

  if (response.ok) return await response.text();

  const payload = (await response.json().catch(() => null)) as {
    error?: unknown;
  } | null;
  const rawErr = payload?.error;
  const message =
    typeof rawErr === "string"
      ? rawErr
      : rawErr &&
        typeof rawErr === "object" &&
        "message" in rawErr &&
        typeof (rawErr as { message?: unknown }).message === "string"
        ? (rawErr as { message: string }).message
        : `HTML preview load failed (${response.status}).`;
  throw new Error(message);
}

/**
 * Global HTML path for all consultant template types:
 * fetch populated HTML from `/api/application-preview-html`, then render to
 * a PDF blob in the browser via `html2canvas` + `jspdf`.
 */
export async function generateApplicationPreviewPdf(
  fields: TemplateFields,
  templateType: TemplateType,
  source?: ApplicationPreviewSource
): Promise<Blob> {
  // Use the exact same HTML contract as preview (Paged.js wrappers/styles),
  // then let Chromium print that final DOM.
  const html = await generateApplicationPreviewHtml(fields, templateType, source);
  const response = await fetch("/api/application-preview-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ html, templateType }),
  });
  const contentType = response.headers.get("content-type") || "";
  if (response.ok && contentType.includes("application/pdf")) {
    return await response.blob();
  }
  const payload = await response.json().catch(() => null);
  const message =
    typeof payload?.error === "string"
      ? payload.error
      : `Chromium PDF route failed (${response.status}).`;
  throw new Error(message);
}

/**
 * Inserts the mock “Owner” signature block used in {@link DocumentPreviewModal} into a
 * **fresh** appointment-letter HTML string (before `.signature-line` in the first column).
 *
 * Always use this + {@link generateApplicationPreviewHtml} for signed PDFs. Do **not** pass
 * a live iframe’s `documentElement.outerHTML` after Paged.js has run: the DOM then contains
 * both the pre-layout source and `.pagedjs_pages`, and Chromium prints overlapping duplicate text.
 */
function ensurePreviewSignatureFont(parsed: Document): void {
  const fontLinkId = "preview-owner-signature-font-link";
  if (parsed.getElementById(fontLinkId)) return;
  const link = parsed.createElement("link");
  link.id = fontLinkId;
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap";
  parsed.head.appendChild(link);
}

function buildMockSignatureWrap(
  parsed: Document,
  wrapId: string,
  label: string,
  rotateDeg: string
): HTMLDivElement {
  const wrap = parsed.createElement("div");
  wrap.id = wrapId;
  wrap.setAttribute("style", "margin-bottom:10px;padding-bottom:2px;display:inline-block;");
  wrap.innerHTML = `<span style="
          font-family:'Great Vibes','Segoe Script','Brush Script MT',cursive;
          font-size:clamp(28px,4.2vw,36px);
          font-weight:400;
          line-height:1.15;
          color:#0f172a;
          letter-spacing:0.02em;
          display:inline-block;
          transform:rotate(${rotateDeg});
          text-shadow:0 1px 0 rgba(255,255,255,0.6);
        ">${label}</span>`;
  return wrap;
}

/** Label shown in mock consultant/architect signature on acceptance letters. */
export function mockSecondSignerLabel(templateType?: TemplateType): string {
  if (!templateType || templateType === "Architect") return "Architect";
  return templateType;
}

export function injectMockOwnerSignatureIntoPreviewHtml(
  html: string,
  _templateType?: TemplateType,
  principalLabel: PrincipalApplicantLabel = "Owner"
): string {
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return html;
  }
  const parsed = new DOMParser().parseFromString(html, "text/html");
  ensurePreviewSignatureFont(parsed);

  const ownerSignatureBlock = parsed.querySelector(".owner-signature");
  if (ownerSignatureBlock && !ownerSignatureBlock.querySelector("#preview-dummy-owner-sign")) {
    const wrap = buildMockSignatureWrap(
      parsed,
      "preview-dummy-owner-sign",
      principalLabel,
      "-2deg"
    );
    wrap.style.display = "block";
    wrap.style.textAlign = "right";
    wrap.style.alignSelf = "flex-end";
    const details = ownerSignatureBlock.querySelector(".owner-signature-details");
    if (details instanceof HTMLElement) {
      details.style.width = "auto";
      details.style.textAlign = "right";
    }
    if (details) {
      ownerSignatureBlock.insertBefore(wrap, details);
    } else {
      ownerSignatureBlock.insertBefore(wrap, ownerSignatureBlock.firstChild);
    }
    return parsed.documentElement.outerHTML;
  }

  // Anchored on the owner stamp slot, not the first cell: acceptance letters carry
  // only the consultant's column, so a positional lookup would sign the wrong party.
  const ownerCell = parsed
    .querySelector(".signature-table .dsc-stamp-slot--owner")
    ?.closest("td");
  const signatureLine = ownerCell?.querySelector(".signature-line");
  if (!ownerCell || !signatureLine) return html;
  if (ownerCell.querySelector("#preview-dummy-owner-sign")) return html;

  const wrap = buildMockSignatureWrap(
    parsed,
    "preview-dummy-owner-sign",
    principalLabel,
    "-2deg"
  );
  ownerCell.insertBefore(wrap, signatureLine);
  (signatureLine as HTMLElement).style.marginTop = "4px";
  return parsed.documentElement.outerHTML;
}

/**
 * Mock “Architect” signature in the consultant column of `.signature-table`
 * (Architect appointment HTML and every acceptance letter).
 * Call after {@link injectMockOwnerSignatureIntoPreviewHtml} when persisting the architect signing step.
 */
export function injectMockConsultantSignatureIntoPreviewHtml(
  html: string,
  templateType?: TemplateType
): string {
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return html;
  }
  const parsed = new DOMParser().parseFromString(html, "text/html");
  // Located via the consultant stamp slot so the column order can change freely.
  const consultantCell = parsed
    .querySelector(".signature-table .dsc-stamp-slot--consultant")
    ?.closest("td");
  const signatureLine = consultantCell?.querySelector(".signature-line");
  if (consultantCell && signatureLine) {
    if (
      consultantCell.querySelector("#preview-dummy-consultant-sign") ||
      consultantCell.querySelector("#preview-dummy-architect-sign")
    ) {
      return html;
    }

    ensurePreviewSignatureFont(parsed);
    const label = mockSecondSignerLabel(templateType);
    const wrap = buildMockSignatureWrap(
      parsed,
      "preview-dummy-consultant-sign",
      label,
      "1.5deg"
    );
    consultantCell.insertBefore(wrap, signatureLine);
    (signatureLine as HTMLElement).style.marginTop = "4px";
    return parsed.documentElement.outerHTML;
  }

  const consultantSlot = parsed.querySelector(".dsc-stamp-slot--consultant");
  if (!consultantSlot || consultantSlot.querySelector("#preview-dummy-consultant-sign")) {
    return html;
  }

  ensurePreviewSignatureFont(parsed);
  const slotLabel = mockSecondSignerLabel(templateType);
  const slotWrap = buildMockSignatureWrap(
    parsed,
    "preview-dummy-consultant-sign",
    slotLabel,
    "1.5deg"
  );
  consultantSlot.appendChild(slotWrap);
  return parsed.documentElement.outerHTML;
}

/** @deprecated Use {@link injectMockConsultantSignatureIntoPreviewHtml} */
export function injectMockArchitectSignatureIntoPreviewHtml(
  html: string,
  templateType?: TemplateType
): string {
  return injectMockConsultantSignatureIntoPreviewHtml(html, templateType);
}

/**
 * Renders arbitrary preview HTML to PDF via the same `/api/application-preview-pdf` pipeline
 * as {@link generateApplicationPreviewPdf}. Prefer building HTML with
 * {@link generateApplicationPreviewHtml} + {@link injectMockOwnerSignatureIntoPreviewHtml}
 * for mock-signed saves (avoid iframe snapshots post-Paged.js).
 */
function base64ToPdfBlob(base64: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "application/pdf" });
}

export async function generateApplicationPreviewPdfFromHtml(
  html: string,
  templateType: TemplateType
): Promise<Blob> {
  const response = await fetch("/api/application-preview-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ html, templateType }),
  });
  const contentType = response.headers.get("content-type") || "";
  if (response.ok && contentType.includes("application/pdf")) {
    return await response.blob();
  }
  const payload = await response.json().catch(() => null);
  const message =
    typeof payload?.error === "string"
      ? payload.error
      : `Chromium PDF route failed (${response.status}).`;
  throw new Error(message);
}

function pdfBatchErrorMessage(status: number, payload: { error?: string } | null): string {
  if (typeof payload?.error === "string" && payload.error.trim()) {
    return payload.error;
  }
  if (status === 504) {
    return (
      "PDF generation timed out on the server (504). Wait a few seconds and try signing again. " +
      "If this keeps happening, confirm the Vercel project uses Pro with at least 60s function duration."
    );
  }
  return `Chromium PDF batch failed (${status}).`;
}

async function fetchApplicationPreviewPdfBatch(
  items: { html: string; templateType: TemplateType }[]
): Promise<Blob[]> {
  const response = await fetch("/api/application-preview-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      renders: items.map(({ html, templateType }) => ({ html, templateType })),
    }),
  });
  const payload = (await response.json().catch(() => null)) as {
    error?: string;
    pdfs?: string[];
  } | null;
  if (!response.ok) {
    throw new Error(pdfBatchErrorMessage(response.status, payload));
  }
  const pdfs = payload?.pdfs;
  if (!Array.isArray(pdfs) || pdfs.length !== items.length) {
    throw new Error("Chromium PDF batch returned an unexpected response.");
  }
  return pdfs.map((b64, i) => {
    if (typeof b64 !== "string" || !b64.trim()) {
      throw new Error(`Chromium PDF batch item ${i} was empty.`);
    }
    return base64ToPdfBlob(b64);
  });
}

/** One Chromium launch for appointment + acceptance (much faster than two separate POSTs). */
export async function generateApplicationPreviewPdfBatchFromHtml(
  items: { html: string; templateType: TemplateType }[]
): Promise<Blob[]> {
  if (items.length < 1) {
    throw new Error("At least one HTML document is required for batch PDF render.");
  }
  try {
    return await fetchApplicationPreviewPdfBatch(items);
  } catch (firstErr) {
    const shouldRetry =
      firstErr instanceof Error &&
      (firstErr.message.includes("(504)") || firstErr.message.includes("timed out"));
    if (!shouldRetry) throw firstErr;
    await new Promise<void>((r) => setTimeout(r, 2500));
    return await fetchApplicationPreviewPdfBatch(items);
  }
}

