"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ApplicationDocumentPreviewPane, {
  type ApplicationDocumentPreviewPaneHandle,
} from "@/app/components/ApplicationDocumentPreviewPane";
import DocumentPreviewModal from "@/app/components/DocumentPreviewModal";
import NocasCoordinateInput from "@/app/components/NocasCoordinateInput";
import {
  formatElevation,
  highestNocasElevation,
  highestNocasElevationFromRows,
  isNocasHighestElevationToken,
  NOCAS_HIGHEST_ELEVATION_TOKEN,
  nocasCoordinateKind,
  nocasElevationRow,
  sanitizeElevationInput,
} from "@/app/utils/nocasCoordinates";
import DscExpiryModal from "@/app/components/DscExpiryModal";
import DscPanVerifyModal from "@/app/components/DscPanVerifyModal";
import SignOnBehalfOwnerModal from "@/app/components/SignOnBehalfOwnerModal";
import { useApplicationPdfSaveSlot } from "@/app/dashboard/context/ApplicationPdfSaveSlotContext";
import { useApplicationSignSlot } from "@/app/dashboard/context/ApplicationSignSlotContext";
import { useApplicationLifecycleActionsSlot } from "@/app/dashboard/context/ApplicationLifecycleActionsSlotContext";
import {
  normalizeApplicationWorkflowStage,
  type ApplicationWorkflowStage,
} from "@/app/components/DraftApplicationsModal";
import { useUserMetadata } from "@/app/contexts/UserContext";
import { supabase } from "@/app/utils/supabase";
import { mergeSavePlotDetailsForCatalog } from "@/app/lib/projectDocumentAutofill/mergeSavePlotForCatalog";
import {
  extractPanHashFromCertDer,
  isValidPanFormat,
  pickPanFromUserMetadata,
} from "@/app/utils/dscPanFromCert";
import { assertDscValidForSigning, getDscValidityIssue } from "@/app/utils/dscValidity";
import type { CertInfo } from "@/app/lib/bridge/protocol";
import {
  collectOwnerSignerUserIds,
  isAnySameUserId,
  resolveAppointedArchitectUserId,
  resolveAppointedSecondSignerUserId,
  sameUserId,
} from "@/app/utils/applicationSigning";
import {
  canManageProject,
  isOwnerApplicantType,
  primaryApplicantLabelFromRoster,
  type PrincipalApplicantLabel,
} from "@/app/utils/projectAccess";
import { canUserAccessApplication } from "@/app/utils/applicationAccess";
import {
  consultantSignsAppointmentLetter,
  dualLetterPdfNeedsQrFreeFirstPass,
  isCleanAppointmentLetterType,
  prefersLiveHtmlApplicationPreview,
  shouldPreviewStoredApplicationPdf,
  shouldRunLegacyDualLetterQrRepass,
  shouldUseStoredPdfPreview,
} from "@/app/utils/cleanAppointmentLetterTypes";
import {
  fetchBuildingProposalOffices,
  fetchFireConsultantOffices,
} from "@/app/utils/fetchBuildingProposalOffices";
import {
  fetchApplicantDetailsFromTable,
  mergeApplicantDetailsPreferTable,
} from "@/app/utils/resolveApplicantDetailsForProject";
import {
  fetchApplicationForSigning,
  getAuthUserId,
  updateApplicationForSigning,
  type OwnerApplicationRow,
} from "@/app/utils/ownerApplicationRpc";
import {
  formatSavedApplicationTimestamp,
  plannedDocumentDraftPdfPublicUrl,
  plannedSavedApplicationPdfPublicUrl,
  readApplicationUrlFromUrls,
} from "@/app/utils/projectSavedApplicationPdfUrl";
import {
  fetchApplicationDocumentDrafts,
  upsertApplicationDocumentDraft,
  type ApplicationDocumentDraft,
} from "@/app/utils/applicationDocumentDrafts";
import { resolveApplicationUrlsKey } from "@/app/utils/applicationPdfUrlKeys";
import {
  pickEntitySignerFromMeta,
  personalIdentificationDesignationFromMeta,
} from "@/app/utils/applicantRecordFields";
import {
  resolveOwnerEntityTypeForDesignation,
  resolveOwnerSignatoryDesignationForPrint,
} from "@/app/utils/applicantRecordFields";
import {
  applyPersonalIdentificationFromApplicant,
  isPersonalIdentificationHtml,
  ownerApplicantRecordFromDetails,
} from "@/app/utils/personalIdentificationFields";
import { normalizeSalutation } from "@/app/utils/personSalutation";
import { templateTypeLicenseUrlKeys } from "@/app/utils/consultantTemplateTokens";
import {
  parseLetterheadContentInset,
  type LetterheadContentInset,
} from "@/app/utils/letterheadContentInset";
import type { TemplateFields, TemplateType } from "@/app/templates/templateGenerators";
import {
  type ApplicationPreviewSource,
  generateApplicationPreviewHtml,
  generateApplicationPreviewHtmlBatch,
  generateApplicationPreviewPdfBatchFromHtml,
  generateApplicationPreviewPdfFromHtml,
  injectMockConsultantSignatureIntoPreviewHtml,
  injectMockOwnerSignatureIntoPreviewHtml,
  mockSecondSignerLabel,
  mapApplicationPreviewFields,
  mapToPdfFieldValues,
  mapSelectedApplicationToTemplate,
  pickConsultantLookupUserIdsFromProject,
  templateTypeForLetterheadSource,
  prewarmPreviewPdfRuntime,
  buildDetailsFieldRowsForUi,
  type PdfDetailsFieldRow,
} from "@/app/templates/applicationPreview";
import { base64ToBlob, blobToBase64 } from "@/app/lib/bridge/pdfChunker";
import {
  resolveDscStampRectFromPdf,
  type DscStampLayout,
  type DscStampRole,
} from "@/app/lib/bridge/dscStampPlacement";
import {
  catalogApplicantTypeForDocument,
  catalogConsultantSignsAppointment,
  catalogDocumentLetterheadSource,
  findNocasArchitectApplicant,
  findNocasSurveyorApplicant,
  isNocasA1AuthToken,
  isNocasA1WitnessToken,
  isNocasSurveyorToken,
  nocasSurveyorUserId,
  catalogDocumentOptionLabel,
  catalogPlaceholderFieldMap,
  buildCatalogLetterFieldRows,
  buildCatalogMirrorFieldRows,
  catalogDocumentUsesMirrorTableLetterFields,
  groupCatalogLetterFieldRows,
  groupCatalogMirrorTableFieldRows,
  groupCatalogTokenGridFieldRows,
  inferVisibleRepeatableRowCount,
  parseCatalogParticularsTableLayout,
  parseCatalogStrikeLayouts,
  parseCatalogTokenGridLayouts,
  hiddenCatalogStrikeTokens,
  repeatableGridMinRows,
  visibleRepeatableGridRowCount,
  parseTokenGridRowCountsDraft,
  serializeTokenGridRowCountsDraft,
  serializeTokenGridRepeatableMeta,
  shiftRepeatableGridOverridesAfterDelete,
  TOKEN_GRID_REPEATABLE_META_DRAFT_KEY,
  TOKEN_GRID_ROW_COUNTS_DRAFT_KEY,
  particularsLabelForLetterFieldRow,
  referenceLabelForLetterFieldRow,
  type CatalogParticularsTableLayout,
  type CatalogStrikeGroup,
  type CatalogTokenGridLayout,
  fetchApplicationCatalogTypeByTitle,
  fetchCatalogSigningByTitle,
  fetchCatalogTemplateHtmlForFields,
  fetchDocumentsForApplicationType,
  fetchResolvedPlaceholdersForApplication,
  filterCatalogPlaceholdersUsedInTemplate,
  fireBuildingRiseFromHeight,
  fireOccupancyGroupFromBuildingType,
  fireGrossConstructionAreaSqm,
  fireFeeAmountFromGrossArea,
  pickCatalogDocument,
  type ApplicationCatalogDocument,
  type ApplicationCatalogType,
  type CatalogLetterFieldRow,
  type CatalogSigningInfo,
} from "@/app/utils/applicationCatalog";
import {
  pdfHasCompletedSignature,
  pdfHasUnsignedSignaturePlaceholder,
  assertPdfPriorSignaturesPreserved,
  assertPdfOriginalPrefixPreserved,
  countCompletedSignatures,
  pdfHasByteRangeMarker,
  preparePdfForNativeSigning,
} from "@/app/lib/bridge/pdfSigningPrep";
import { listCertsForSlot, listSlots, pingHost, signPdf } from "@/app/lib/bridge/signingOrchestrator";
import { mapBridgeError } from "@/app/lib/bridge/errorMapper";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/app/utils/buttonClasses";
import CustomSelect from "@/app/components/CustomSelect";
import Modal from "@/app/components/ui/Modal";
import { GripVertical, Loader2, RotateCcw, Trash2, XCircle } from "lucide-react";

type PreviewProjectData = {
  title?: string;
  user_id?: string | null;
  architect_user_id?: string | null;
  application_urls?: Record<string, unknown> | null;
  project_info?: {
    proposalNo?: string;
    fullNameOfApplicant?: string;
    propertyAddress?: string;
    pincode?: string;
  } | null;
  save_plot_details?: {
    ward?: string;
    zone?: string;
    plotBelongsTo?: "" | "CTS No." | "CS No." | "F.P.No";
    proposedCtsNumber?: string[] | string;
    villageName?: string;
    roadName?: string;
    grossPlotArea?: string | number;
  } | null;
  building_details?: {
    height?: string | number;
    buildingType?: string;
    fsiBuiltUpArea?: string | number;
    grossConstructionArea?: string | number;
    grossPlotAreaResidential?: string | number;
    grossPlotAreaCommercial?: string | number;
  } | null;
  applicant_details?: {
    applicants?: Array<{
      user_id?: string;
      userId?: string;
      id?: string;
      owner_id?: string;
      applicantType?: string;
      applicant_type?: string;
      email?: string;
      entity_name?: string;
      entityName?: string;
      letterhead_url?: string;
      letterheadUrl?: string;
      name?: string;
      salutation?: string;
      first_name?: string;
      middle_name?: string;
      last_name?: string;
      entity_type?: string;
      entityType?: string;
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
      residentialAddress?: string;
      pan?: string;
      pan_no?: string;
      panNo?: string;
    }>;
  } | null;
};

type MockSignAvailability = {
  actionAvailable: boolean;
  idleReason?: string;
  subtitle: string;
  /** Appointed architect completing the owner step with the owner's DSC. */
  onBehalfOfOwner?: boolean;
  canSignAsOwner?: boolean;
  canSignAsConsultant?: boolean;
  canApprove?: boolean;
};

export type ApplicationSignRole = "owner" | "consultant";

/** Architect dual-letter only: appointed architect may run owner signing with the owner's DSC. */
function canArchitectSignOnBehalfOfOwner(args: {
  templateType: TemplateType;
  authUserId: string;
  ownerSigned: boolean;
  projectData: PreviewProjectData | null;
  projectRowUserId: string | null | undefined;
  appointedSecondId?: string | null;
}): boolean {
  const { templateType, authUserId, ownerSigned, projectData, projectRowUserId } = args;
  if (templateType !== "Architect" || !isDualLetterType(templateType) || ownerSigned) {
    return false;
  }
  const uid = authUserId.trim();
  if (!uid) return false;
  const ownerSignerIds = collectOwnerSignerUserIds(projectData, projectRowUserId);
  if (isAnySameUserId(uid, ownerSignerIds)) return false;
  const appointedSecondId =
    args.appointedSecondId ?? resolveAppointedSecondSignerUserId(projectData, templateType);
  return sameUserId(uid, appointedSecondId);
}

function pickOwnerPanFromApplicants(projectData: PreviewProjectData | null): string {
  const applicants = projectData?.applicant_details?.applicants ?? [];
  for (const a of applicants) {
    const type = String(a.applicantType || a.applicant_type || "");
    if (!isOwnerApplicantType(type)) continue;
    const pan = pickPanFromUserMetadata({
      pan: a.pan,
      pan_no: a.pan_no || a.panNo,
    });
    if (isValidPanFormat(pan)) return pan.trim().toUpperCase();
  }
  return "";
}

function resolveDscStampRole(templateType: TemplateType, signingAcceptance: boolean): DscStampRole {
  if (signingAcceptance && isDualLetterType(templateType)) {
    return "consultant";
  }
  return "owner";
}

function resolveDscStampLayout(templateType: TemplateType, signingAcceptance: boolean): DscStampLayout {
  // Acceptance HTML has a single left-column consultant stamp (not the right dual-column slot).
  if (signingAcceptance && isDualLetterType(templateType)) {
    return "acceptanceLeft";
  }
  if (isCleanAppointmentLetterType(templateType) && !signingAcceptance) {
    return "cleanRight";
  }
  return "dualColumn";
}

function resolveSlotIdForSigning(slot: Record<string, unknown>, fallbackIndex: number): number | null {
  const raw = slot.slotId ?? slot.id ?? slot.slot ?? slot.slotID;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() && !Number.isNaN(Number(raw))) return Number(raw);
  if (Number.isInteger(fallbackIndex) && fallbackIndex >= 0) return fallbackIndex;
  return null;
}

function pickSignerLabel(cert: { subject?: string; label?: string; id: string }): string {
  const match = cert.subject?.match(/CN\s*=\s*([^,]+)/i);
  return (
    match?.[1]?.trim() ||
    cert.label?.trim() ||
    cert.subject?.trim() ||
    `Cert ${cert.id.slice(0, 8)}`
  );
}

type ResolvedSigningCert = {
  slotId: number;
  cert: CertInfo;
};

/** Prefer token-present slot, then first usable; first cert on that slot. */
async function resolveSigningCert(): Promise<ResolvedSigningCert> {
  await pingHost();
  const slots = await listSlots();
  const usableSlots = slots
    .map((slot, index) => {
      const slotId = resolveSlotIdForSigning(slot as unknown as Record<string, unknown>, index);
      return slotId === null ? null : { ...slot, slotId };
    })
    .filter((slot): slot is (typeof slots)[number] & { slotId: number } => slot !== null);
  if (usableSlots.length === 0) {
    throw new Error("No DSC slot detected. Insert token and retry.");
  }
  const preferred = usableSlots.find((s) => s.tokenPresent) ?? usableSlots[0];
  const certs = await listCertsForSlot(preferred.slotId);
  const cert = certs[0];
  if (!cert) {
    throw new Error("No DSC certificate found on the selected token.");
  }
  return { slotId: preferred.slotId, cert };
}

async function signPdfBlobWithDsc(
  blob: Blob,
  fileName: string,
  pinHint: string | undefined,
  templateType: TemplateType,
  signingAcceptance: boolean,
  stampOptions?: { role?: DscStampRole; layout?: DscStampLayout },
  preResolved?: ResolvedSigningCert
): Promise<Blob> {
  const resolved = preResolved ?? (await resolveSigningCert());
  const { slotId, cert } = resolved;
  assertDscValidForSigning(cert);

  const sourceBuffer = await blob.arrayBuffer();
  const sourceBytes = new Uint8Array(sourceBuffer);
  const hadPriorSignatureMarkers = pdfHasByteRangeMarker(sourceBytes);
  const ownerSignedInput = pdfHasCompletedSignature(sourceBytes);
  const role = stampOptions?.role ?? resolveDscStampRole(templateType, signingAcceptance);
  const layout = stampOptions?.layout ?? resolveDscStampLayout(templateType, signingAcceptance);
  const stampRect = await resolveDscStampRectFromPdf(sourceBuffer, role, layout);

  const prepared = await preparePdfForNativeSigning(sourceBuffer, {
    stamp: {
      ...stampRect,
      signerLabel: pickSignerLabel(cert),
      signedAt: new Date(),
      reason: "Document approval",
    },
  });
  const preparedBlob = new Blob([new Uint8Array(prepared)], {
    type: blob.type || "application/pdf",
  });
  const signed = await signPdf({
    pdfBase64: await blobToBase64(preparedBlob),
    slotId,
    certId: cert.id,
    fileName,
    contentType: preparedBlob.type,
    pinHint,
    certSource: "fresh_slot_lookup",
  });
  if (!signed.signedPdfBase64) {
    throw new Error("DSC signing failed: connector returned empty payload.");
  }
  const signedBlob = base64ToBlob(signed.signedPdfBase64, "application/pdf");
  const signedBytes = new Uint8Array(await signedBlob.arrayBuffer());
  const priorSigCount = countCompletedSignatures(sourceBytes);
  const afterSigCount = countCompletedSignatures(signedBytes);
  if (afterSigCount !== priorSigCount + 1) {
    throw new Error(
      `DSC signing did not add exactly one signature (before: ${priorSigCount}, after: ${afterSigCount}).`
    );
  }
  if (hadPriorSignatureMarkers) {
    assertPdfOriginalPrefixPreserved(sourceBytes, signedBytes);
    if (ownerSignedInput) {
      assertPdfPriorSignaturesPreserved(sourceBytes, signedBytes);
    }
  }
  return signedBlob;
}

function computeMockSignAvailability(args: {
  templateType: TemplateType;
  authUserId: string | null;
  ownerSignedAt: string | null;
  architectSignedAt: string | null;
  projectData: PreviewProjectData | null;
  projectRowUserId: string | null | undefined;
}): MockSignAvailability {
  const {
    templateType,
    authUserId,
    ownerSignedAt,
    architectSignedAt,
    projectData,
    projectRowUserId,
  } = args;
  const uid = typeof authUserId === "string" ? authUserId.trim() : "";
  if (!uid) {
    return {
      actionAvailable: false,
      idleReason: "Sign in to use signing.",
      subtitle: "Sign in to sign or approve this application.",
    };
  }

  const ownerSigned = Boolean(ownerSignedAt?.trim());
  const secondSigned = Boolean(architectSignedAt?.trim());
  const ownerSignerIds = collectOwnerSignerUserIds(projectData, projectRowUserId);
  const isOwner = isAnySameUserId(uid, ownerSignerIds);
  const principalLabel: PrincipalApplicantLabel = primaryApplicantLabelFromRoster(
    projectData?.applicant_details?.applicants
  );
  const principalLower = principalLabel.toLowerCase();
  const appointedSecondId = resolveAppointedSecondSignerUserId(projectData, templateType);
  const isSecondSigner = sameUserId(uid, appointedSecondId);
  const secondRoleLabel =
    templateType === "Architect" ? "architect" : mockSecondSignerLabel(templateType).toLowerCase();
  const onBehalf = canArchitectSignOnBehalfOfOwner({
    templateType,
    authUserId: uid,
    ownerSigned,
    projectData,
    projectRowUserId,
    appointedSecondId,
  });

  if (isDualLetterType(templateType)) {
    const canSignAsOwner = !ownerSigned && (isOwner || onBehalf);
    const canSignAsConsultant = !secondSigned && isSecondSigner;
    const bothSigned = ownerSigned && secondSigned;
    const canApprove = bothSigned && (isOwner || isSecondSigner);

    if (bothSigned) {
      return {
        actionAvailable: canApprove,
        canSignAsOwner: false,
        canSignAsConsultant: false,
        canApprove,
        onBehalfOfOwner: false,
        idleReason: canApprove
          ? undefined
          : `Signing is complete. Only the ${principalLower} or appointed signer can approve.`,
        subtitle: canApprove
          ? "Both signatures are complete. Click Approved to move the application."
          : "Both signatures are complete.",
      };
    }

    const waitingParts: string[] = [];
    if (!ownerSigned) waitingParts.push(principalLower);
    if (!secondSigned) waitingParts.push(secondRoleLabel);

    return {
      actionAvailable: false,
      canSignAsOwner,
      canSignAsConsultant,
      canApprove: false,
      onBehalfOfOwner: onBehalf,
      idleReason: `Waiting for ${waitingParts.join(" and ")} signature${waitingParts.length > 1 ? "s" : ""}.`,
      subtitle: `${principalLabel} and consultant may sign independently. Approved unlocks after both sign.`,
    };
  }

  if (ownerSigned) {
    const canApprove = isOwner;
    return {
      actionAvailable: canApprove,
      canSignAsOwner: false,
      canSignAsConsultant: false,
      canApprove,
      idleReason: canApprove ? undefined : `Only the project ${principalLower} can approve.`,
      subtitle: canApprove
        ? `${principalLabel} has signed. Click Approved to move the application.`
        : "This application has been signed.",
    };
  }
  if (isOwner) {
    return {
      actionAvailable: false,
      canSignAsOwner: true,
      canSignAsConsultant: false,
      canApprove: false,
      idleReason: `Waiting for ${principalLower} signature.`,
      subtitle: `Sign as ${principalLabel} from Application Details, then approve.`,
    };
  }
  return {
    actionAvailable: false,
    canSignAsOwner: false,
    canSignAsConsultant: false,
    canApprove: false,
    idleReason: `Only the project ${principalLower} can sign.`,
    subtitle: `Only the project ${principalLower} can sign this application.`,
  };
}

type DirectSignPermissionOutcome =
  | { allowed: true }
  | { allowed: false; softMessage: string };

function checkDirectSignPermissions(args: {
  templateType: TemplateType;
  authUserId: string;
  ownerSigned: boolean;
  architectSigned: boolean;
  projectData: PreviewProjectData | null;
  projectRowUserId: string | null | undefined;
  appointedSecondId: string | null | undefined;
  onBehalfOfOwner?: boolean;
  role: ApplicationSignRole;
}): DirectSignPermissionOutcome {
  const {
    templateType,
    authUserId,
    ownerSigned,
    architectSigned,
    projectData,
    projectRowUserId,
    appointedSecondId,
    onBehalfOfOwner = false,
    role,
  } = args;
  const hasDualLetters = isDualLetterType(templateType);
  const uid = authUserId.trim();
  const ownerSignerIds = collectOwnerSignerUserIds(projectData, projectRowUserId);
  const secondRoleLabel =
    templateType === "Architect"
      ? "architect"
      : mockSecondSignerLabel(templateType).toLowerCase();

  if (hasDualLetters && ownerSigned && architectSigned && role === "owner") {
    throw new Error("This application is already fully signed.");
  }

  if (role === "owner") {
    if (ownerSigned) {
      return {
        allowed: false,
        softMessage: "The owner signature is already saved.",
      };
    }
    const onBehalfAllowed =
      onBehalfOfOwner &&
      canArchitectSignOnBehalfOfOwner({
        templateType,
        authUserId: uid,
        ownerSigned,
        projectData,
        projectRowUserId,
        appointedSecondId,
      });
    if (onBehalfAllowed) {
      return { allowed: true };
    }
    if (!isAnySameUserId(uid, ownerSignerIds)) {
      throw new Error("Only the project owner can sign as Owner.");
    }
    return { allowed: true };
  }

  if (!hasDualLetters) {
    throw new Error("This application does not have a consultant signature step.");
  }
  if (architectSigned) {
    return {
      allowed: false,
      softMessage: `The ${secondRoleLabel} signature is already saved.`,
    };
  }
  if (!appointedSecondId?.trim()) {
    throw new Error(
      `This project has no appointed ${secondRoleLabel}. Add them on Applicant Details before signing.`
    );
  }
  if (!sameUserId(uid, appointedSecondId)) {
    throw new Error(`Only the appointed ${secondRoleLabel} can sign this letter.`);
  }
  return { allowed: true };
}

function pickCoaRegNoFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  for (const key of ["coa_reg_no", "COA_reg_no", "coaRegNo"]) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function pickCoaExpiryFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  for (const key of ["coa_expiry_date", "COA_expiry_date", "coaExpiryDate"]) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function pickLbsLicenseFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  for (const key of ["lbs_license_no", "LBS_license_no", "lbsLicenseNo"]) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function pickLbsExpiryFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  for (const key of ["lbs_expiry_date", "LBS_expiry_date", "lbsExpiryDate"]) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function pickAddressLineFromMeta(meta: unknown, index: 1 | 2 | 3): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;

  // Address is read strictly from explicit address_line1/2/3 keys
  // (with camelCase / PascalCase variants). We deliberately do NOT split
  // combined `address` / `residentialAddress` strings — the data layer is
  // expected to store each line separately.
  const keys =
    index === 1
      ? ["address_line1", "addressLine1", "AddressLine1"]
      : index === 2
        ? ["address_line2", "addressLine2", "AddressLine2"]
        : ["address_line3", "addressLine3", "AddressLine3"];
  for (const key of keys) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function pickCityFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  const v = m.city;
  if (typeof v === "string" && v.trim()) return v.trim();
  return undefined;
}

function pickPincodeFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  for (const key of ["pincode", "pin_code", "zip"]) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function pickConsultantCompanyFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  for (const key of ["entity_name", "firm_name", "company_name", "name"]) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function pickConsultantNameFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  const explicit =
    (typeof m.name === "string" && m.name.trim()) ? m.name.trim() : "";
  if (explicit) return explicit;
  const first = typeof m.first_name === "string" ? m.first_name.trim() : "";
  const middle = typeof m.middle_name === "string" ? m.middle_name.trim() : "";
  const last = typeof m.last_name === "string" ? m.last_name.trim() : "";
  const full = [first, middle, last].filter(Boolean).join(" ").trim();
  return full || undefined;
}

function pickConsultantMobileFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  for (const key of ["alternate_phone", "alternatePhone", "mobile", "phone"]) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function pickConsultantEmailFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  for (const key of ["email", "Email"]) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function unwrapUserMetaRecord(meta: unknown): Record<string, unknown> | null {
  if (!meta || typeof meta !== "object") return null;
  const m = meta as Record<string, unknown>;
  for (const key of ["raw_user_meta_data", "user_metadata", "metadata"]) {
    const nested = m[key];
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      return { ...m, ...(nested as Record<string, unknown>) };
    }
  }
  return m;
}

function metaString(
  meta: Record<string, unknown> | null,
  ...keys: string[]
): string {
  if (!meta) return "";
  for (const key of keys) {
    const v = meta[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function pickEntityNameFromMeta(meta: unknown): string | undefined {
  const m = unwrapUserMetaRecord(meta);
  const value = metaString(
    m,
    "entity_name",
    "entityName",
    "company_name",
    "companyName",
    "firm_name"
  );
  return value || undefined;
}

function pickEntityTypeFromMeta(meta: unknown): string | undefined {
  const m = unwrapUserMetaRecord(meta);
  const value = metaString(m, "entity_type", "entityType");
  return value || undefined;
}

function pickSalutationFromMeta(meta: unknown): string | undefined {
  const m = unwrapUserMetaRecord(meta);
  const value = normalizeSalutation(metaString(m, "salutation"));
  return value || undefined;
}

function pickPersonFullNameFromMeta(meta: unknown): string | undefined {
  const m = unwrapUserMetaRecord(meta);
  if (!m) return undefined;
  const first = metaString(m, "first_name", "firstName");
  const middle = metaString(m, "middle_name", "middleName");
  const last = metaString(m, "last_name", "lastName");
  const full = [first, middle, last].filter(Boolean).join(" ").trim();
  if (full) return full;
  const fallback = metaString(m, "name");
  const company = pickEntityNameFromMeta(m) || "";
  if (fallback && company && fallback.toLowerCase() === company.toLowerCase()) {
    return undefined;
  }
  return fallback || undefined;
}

function isAuthUserUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

function pickLetterheadUrlFromMeta(meta: unknown): string | undefined {
  if (!meta || typeof meta !== "object") return undefined;
  const m = meta as Record<string, unknown>;
  for (const key of ["letterhead_url", "letterheadUrl"]) {
    const v = m[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function pickLetterheadInsetFromMeta(
  meta: unknown
): LetterheadContentInset | null {
  if (!meta || typeof meta !== "object") return null;
  const m = meta as Record<string, unknown>;
  return parseLetterheadContentInset(
    m.letterhead_content_inset ?? m.letterheadContentInset
  );
}

function normalizeLookupId(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value).trim();
  return s;
}

function readLocalStoredUserMetadata(): unknown | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("userMetadata");
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

async function fetchRawUserMetadataFromApi(
  userMetadata: unknown,
  preferredPortalIds?: string[],
  preferredEmail?: string
): Promise<unknown | null> {
  const portalFromMeta =
    typeof userMetadata === "object" &&
    userMetadata !== null &&
    typeof (userMetadata as { user_id?: unknown }).user_id === "string"
      ? (userMetadata as { user_id: string }).user_id.trim()
      : undefined;

  let portalFromStorage: string | undefined;
  if (typeof window !== "undefined") {
    portalFromStorage = localStorage.getItem("consultantUserId")?.trim() || undefined;
  }

  const { data: authData } = await supabase.auth.getUser();
  const authUuid = authData.user?.id;

  const preferred = [
    ...new Set((preferredPortalIds ?? []).map((s) => String(s).trim()).filter(Boolean)),
  ];
  // When looking up a specific owner/consultant, do not fall back to the
  // logged-in architect — that previously returned the wrong profile.
  const candidates = (
    preferred.length > 0
      ? preferred
      : [portalFromMeta, portalFromStorage, authUuid]
  ).filter((id): id is string => Boolean(id));

  for (const user_id of candidates) {
    try {
      const res = await fetch("/api/get-user-metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id,
          ...(preferredEmail?.trim() ? { email: preferredEmail.trim() } : {}),
        }),
      });
      if (!res.ok) continue;
      const payload = (await res.json()) as { metadata?: unknown };
      if (payload.metadata && typeof payload.metadata === "object") {
        return payload.metadata;
      }
    } catch {
      /* try next */
    }
  }
  return null;
}


type BuildApplicationPreviewContextInput = {
  userMetadata: unknown;
  projectData: PreviewProjectData | null;
  selectedApplication: string | null;
  applicationNo: string | null;
  applicationCreatedAt: string | null;
  projectId: string | null;
  /** For all dual-letter types: `appointment` → default template, `acceptance` → acceptance template. */
  letterVariant?: "appointment" | "acceptance";
  /** Catalog `application_documents.id` when the type has multiple documents. */
  catalogDocumentId?: string | null;
  /** Session Letter fields overrides (catalog tokens / legacy keys). */
  fieldOverrides?: Record<string, string> | null;
  /** When false, skip consultant/owner profile HTTP calls. Department forms already have project fields. */
  includeConsultantProfiles?: boolean;
  /** Selected catalog document — drives `letterhead_source` for profile letterhead lookup. */
  catalogDocument?: import("@/app/utils/applicationCatalog").ApplicationCatalogDocument | null;
  /** @deprecated Use `letterVariant`. */
  architectHtmlVariant?: "appointment" | "acceptance";
};

async function buildApplicationPreviewContext(
  input: BuildApplicationPreviewContextInput
): Promise<{
  fields: TemplateFields;
  previewSource: ApplicationPreviewSource;
  templateType: TemplateType;
  fieldMapping: Record<string, string | undefined>;
}> {
  const {
    userMetadata,
    projectData,
    selectedApplication,
    applicationNo,
    applicationCreatedAt,
    projectId,
    letterVariant: inputLetterVariant,
    catalogDocumentId,
    fieldOverrides,
    architectHtmlVariant,
    includeConsultantProfiles = true,
    catalogDocument: inputCatalogDocument,
  } = input;

  const localMeta = readLocalStoredUserMetadata();
  const templateType = mapSelectedApplicationToTemplate(selectedApplication);
  const letterheadSource = catalogDocumentLetterheadSource(inputCatalogDocument ?? null);
  const letterheadLookupTemplateType = templateTypeForLetterheadSource(
    letterheadSource,
    inputCatalogDocument ?? null,
    templateType
  );

  const [applicantDetailsFromTable, buildingProposalOfficesByKey, fireConsultantOfficesByKey, buildingDetailsRow] =
    await Promise.all([
      projectId ? fetchApplicantDetailsFromTable(supabase, projectId) : null,
      // Always load BP + Fire Brigade offices — Document Checklist / department forms need
      // {{BP_ADDRESS_LINE_*}} and Fire NOC letters need {{FIRE_*}} even when consultant
      // profile enrichment is skipped.
      fetchBuildingProposalOffices(supabase),
      fetchFireConsultantOffices(supabase),
      // Always load building_details — preview RPC / stale projectData often omit height.
      projectId
        ? supabase
            .from("projects")
            .select("building_details")
            .eq("id", projectId)
            .maybeSingle()
            .then((res: { data: { building_details?: Record<string, unknown> | null } | null }) =>
              res.data?.building_details ?? null
            )
        : Promise.resolve(null),
    ]);
  const mergedApplicants =
    mergeApplicantDetailsPreferTable(projectData, applicantDetailsFromTable) ?? projectData;
  const effectiveProjectData = mergedApplicants
    ? {
        ...mergedApplicants,
        building_details:
          (buildingDetailsRow as PreviewProjectData["building_details"]) ??
          mergedApplicants.building_details ??
          null,
      }
    : mergedApplicants;

  let coaRegNo =
    pickCoaRegNoFromMeta(userMetadata) ||
    pickCoaRegNoFromMeta(localMeta);
  let coaExpiryDate =
    pickCoaExpiryFromMeta(userMetadata) ||
    pickCoaExpiryFromMeta(localMeta);
  let lbsLicenseNo =
    pickLbsLicenseFromMeta(userMetadata) || pickLbsLicenseFromMeta(localMeta);
  let lbsExpiryDate =
    pickLbsExpiryFromMeta(userMetadata) || pickLbsExpiryFromMeta(localMeta);
  let consultantAddressLine1 =
    pickAddressLineFromMeta(userMetadata, 1) ||
    pickAddressLineFromMeta(localMeta, 1);
  let consultantAddressLine2 =
    pickAddressLineFromMeta(userMetadata, 2) ||
    pickAddressLineFromMeta(localMeta, 2);
  let consultantAddressLine3 =
    pickAddressLineFromMeta(userMetadata, 3) ||
    pickAddressLineFromMeta(localMeta, 3);
  let consultantCity =
    pickCityFromMeta(userMetadata) || pickCityFromMeta(localMeta) || "";
  let consultantPincode =
    pickPincodeFromMeta(userMetadata) || pickPincodeFromMeta(localMeta) || "";
  let consultantCompanyName =
    pickConsultantCompanyFromMeta(userMetadata) ||
    pickConsultantCompanyFromMeta(localMeta);
  let consultantName =
    pickConsultantNameFromMeta(userMetadata) ||
    pickConsultantNameFromMeta(localMeta);
  let consultantMobile =
    pickConsultantMobileFromMeta(userMetadata) ||
    pickConsultantMobileFromMeta(localMeta);
  let consultantEmail =
    pickConsultantEmailFromMeta(userMetadata) ||
    pickConsultantEmailFromMeta(localMeta);
  // Acceptance letters print on the appointed consultant's letterhead, so this is
  // only filled from the server-resolved consultant profile (never the viewer's own).
  let consultantLetterheadUrl = "";
  let consultantLetterheadInset: LetterheadContentInset | null = null;
  const ownerApplicants = (projectData?.applicant_details?.applicants || []).filter((a) =>
    isOwnerApplicantType(a.applicantType || a.applicant_type || "")
  );
  const ownerApplicant = ownerApplicants[0];
  // Prefer firm name from applicant_details; fall back to auth.users metadata below.
  let clientCompanyName =
    pickEntityNameFromMeta(ownerApplicant) ||
    (typeof ownerApplicant?.entity_name === "string"
      ? ownerApplicant.entity_name.trim()
      : "") ||
    (typeof ownerApplicant?.entityName === "string"
      ? ownerApplicant.entityName.trim()
      : "");
  // Owner/Developer roster often stores company in `name`; prefer person name for signatures.
  const applicantRosterName =
    typeof ownerApplicant?.name === "string" ? ownerApplicant.name.trim() : "";
  const personFromApplicant = pickPersonFullNameFromMeta(ownerApplicant);
  const rosterNameIsCompany =
    Boolean(applicantRosterName) &&
    Boolean(clientCompanyName) &&
    applicantRosterName.toLowerCase() === clientCompanyName.toLowerCase();
  let clientName =
    personFromApplicant ||
    (!rosterNameIsCompany ? applicantRosterName : "") ||
    "";
  let clientCompanyDesignation = resolveOwnerEntityTypeForDesignation({
    applicantEntityType:
      ownerApplicant?.entity_type?.trim() ||
      ownerApplicant?.entityType?.trim() ||
      pickEntityTypeFromMeta(ownerApplicant),
    companyName: clientCompanyName,
  });
  let ownerLetterheadUrl =
    ownerApplicant?.letterhead_url?.trim() ||
    ownerApplicant?.letterheadUrl?.trim() ||
    pickLetterheadUrlFromMeta(ownerApplicant);
  let ownerLetterheadInset =
    pickLetterheadInsetFromMeta(ownerApplicant);
  let clientAddressLine1 =
    ownerApplicant?.address_line1?.trim() ||
    (ownerApplicant as { addressLine1?: string } | undefined)?.addressLine1?.trim() ||
    "";
  let clientAddressLine2 =
    ownerApplicant?.address_line2?.trim() ||
    (ownerApplicant as { addressLine2?: string } | undefined)?.addressLine2?.trim() ||
    "";
  let clientAddressLine3 =
    ownerApplicant?.address_line3?.trim() ||
    (ownerApplicant as { addressLine3?: string } | undefined)?.addressLine3?.trim() ||
    "";
  let clientCity = ownerApplicant?.city?.trim() || "";
  let clientPincode =
    ownerApplicant?.pincode?.trim() ||
    ownerApplicant?.pin_code?.trim() ||
    ownerApplicant?.zip?.trim() ||
    "";
  let clientSalutation =
    pickSalutationFromMeta(ownerApplicant) ||
    normalizeSalutation(ownerApplicant?.salutation) ||
    "";

  const mergeConsultantMeta = (
    meta: unknown,
    prefer = false,
    isAppointedConsultantProfile = prefer
  ) => {
    const nextCoaRegNo = pickCoaRegNoFromMeta(meta);
    const nextCoaExpiryDate = pickCoaExpiryFromMeta(meta);
    const nextLbsLicenseNo = pickLbsLicenseFromMeta(meta);
    const nextLbsExpiryDate = pickLbsExpiryFromMeta(meta);
    const nextAddressLine1 = pickAddressLineFromMeta(meta, 1);
    const nextAddressLine2 = pickAddressLineFromMeta(meta, 2);
    const nextAddressLine3 = pickAddressLineFromMeta(meta, 3);
    const nextCity = pickCityFromMeta(meta);
    const nextPincode = pickPincodeFromMeta(meta);
    const nextCompanyName = pickConsultantCompanyFromMeta(meta);
    const nextConsultantName = pickConsultantNameFromMeta(meta);
    const nextConsultantMobile = pickConsultantMobileFromMeta(meta);
    const nextConsultantEmail = pickConsultantEmailFromMeta(meta);
    const nextLetterheadUrl = pickLetterheadUrlFromMeta(meta);
    const nextLetterheadInset = pickLetterheadInsetFromMeta(meta);

    // Appointed profile is authoritative: empty letterhead must clear any prior URL
    // (e.g. viewer Architect letterhead must not stick on SE acceptance).
    if (isAppointedConsultantProfile) {
      consultantLetterheadUrl = nextLetterheadUrl || "";
      consultantLetterheadInset = nextLetterheadInset;
    }
    if ((prefer || !coaRegNo) && nextCoaRegNo) coaRegNo = nextCoaRegNo;
    if ((prefer || !coaExpiryDate) && nextCoaExpiryDate) coaExpiryDate = nextCoaExpiryDate;
    if ((prefer || !lbsLicenseNo) && nextLbsLicenseNo) lbsLicenseNo = nextLbsLicenseNo;
    if ((prefer || !lbsExpiryDate) && nextLbsExpiryDate) lbsExpiryDate = nextLbsExpiryDate;
    if ((prefer || !consultantAddressLine1) && nextAddressLine1) consultantAddressLine1 = nextAddressLine1;
    if ((prefer || !consultantAddressLine2) && nextAddressLine2) consultantAddressLine2 = nextAddressLine2;
    if ((prefer || !consultantAddressLine3) && nextAddressLine3) consultantAddressLine3 = nextAddressLine3;
    if ((prefer || !consultantCity) && nextCity) consultantCity = nextCity;
    if ((prefer || !consultantPincode) && nextPincode) consultantPincode = nextPincode;
    if ((prefer || !consultantCompanyName) && nextCompanyName) consultantCompanyName = nextCompanyName;
    if ((prefer || !consultantName) && nextConsultantName) consultantName = nextConsultantName;
    if ((prefer || !consultantMobile) && nextConsultantMobile) consultantMobile = nextConsultantMobile;
    if ((prefer || !consultantEmail) && nextConsultantEmail) consultantEmail = nextConsultantEmail;
  };

  // Load the letterhead_source party (Document Checklist tabs each have their own).
  let consultantLookupUserIds =
    letterheadSource === "owner"
      ? []
      : pickConsultantLookupUserIdsFromProject(
          letterheadLookupTemplateType,
          effectiveProjectData
        );
  // No viewer-id fallback when the roster has no appointed person for
  // letterhead_source — missing assigned letterhead must stay blank.

  if (includeConsultantProfiles) {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (token) {
      const res = await fetch("/api/preview-consultant-metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_token: token,
          ...(consultantLookupUserIds.length
            ? { consultant_lookup_user_ids: consultantLookupUserIds }
            : {}),
        }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { metadata?: unknown };
        if (
          process.env.NODE_ENV === "development" &&
          templateType === "Fire Safety Consultant"
        ) {
          console.log("[fire-preview-metadata-api]", payload.metadata ?? null);
        }
        // Without lookup ids the endpoint returns the caller's own profile, which
        // must not be mistaken for the appointed consultant's letterhead.
        if (payload.metadata) {
          mergeConsultantMeta(payload.metadata, true, consultantLookupUserIds.length > 0);
        }
      }
    }
  } catch {
    /* fall through to client-only sources */
  }

  // Prefer appointed-profile letterhead only — viewer merge skips letterhead unless appointed.
  mergeConsultantMeta((await supabase.auth.getUser()).data.user?.user_metadata);

  // Always load the appointed consultant profile from server when we know their user id.
  // JWT may have COA/reg only while address/company live in admin user_metadata.
  const consultantProfileLookupIds =
    consultantLookupUserIds.length > 0
      ? consultantLookupUserIds
      : letterheadSource === "owner"
        ? []
        : pickConsultantLookupUserIdsFromProject(
            letterheadLookupTemplateType,
            effectiveProjectData
          );
  if (consultantProfileLookupIds.length > 0) {
    const serverMeta = await fetchRawUserMetadataFromApi(
      userMetadata,
      consultantProfileLookupIds
    );
    if (serverMeta) mergeConsultantMeta(serverMeta, true);
  } else if (
    letterheadLookupTemplateType === "Licensed Surveyor"
      ? !lbsLicenseNo || !lbsExpiryDate
      : !coaRegNo || !coaExpiryDate
  ) {
    const serverMeta = await fetchRawUserMetadataFromApi(userMetadata, consultantLookupUserIds);
    if (serverMeta) mergeConsultantMeta(serverMeta);
  }

  // Do NOT fall back to the viewer's own letterhead_url. letterhead_source must
  // resolve only from the appointed owner / architect_or_ls / consultant profile.
  // Missing assigned letterhead → blank (no default image, no reserved space).
  }

  const ownerLookupUserIds = [
    ...new Set(
      [
        ...ownerApplicants.flatMap((owner) => [
          normalizeLookupId(owner.user_id),
          normalizeLookupId(owner.userId),
          normalizeLookupId((owner as { owner_id?: unknown }).owner_id),
          normalizeLookupId((owner as { ownerId?: unknown }).ownerId),
        ]),
        normalizeLookupId(effectiveProjectData?.user_id),
      ].filter((id) => Boolean(id) && isAuthUserUuid(id))
    ),
  ];
  let ownerMetaSnapshot: unknown = null;
  const ownerMetaResults = includeConsultantProfiles
    ? await Promise.all(
        ownerLookupUserIds.map((ownerLookupUserId) =>
          fetchRawUserMetadataFromApi(userMetadata, [ownerLookupUserId], ownerApplicant?.email)
        )
      )
    : [];
  for (const ownerMeta of ownerMetaResults) {
    if (!ownerMeta) continue;
    ownerMetaSnapshot = ownerMeta;
    if (!clientCompanyDesignation) {
      const resolvedType = pickEntityTypeFromMeta(ownerMeta);
      if (resolvedType) clientCompanyDesignation = resolvedType;
    }
    {
      const resolvedClientName = pickPersonFullNameFromMeta(ownerMeta);
      const clientNameIsCompany =
        Boolean(clientName) &&
        Boolean(clientCompanyName) &&
        clientName.toLowerCase() === clientCompanyName.toLowerCase();
      if (resolvedClientName && (!clientName || clientNameIsCompany)) {
        clientName = resolvedClientName;
      }
    }
    if (!ownerLetterheadUrl) {
      const resolvedLetterheadUrl = pickLetterheadUrlFromMeta(ownerMeta);
      if (resolvedLetterheadUrl) ownerLetterheadUrl = resolvedLetterheadUrl;
    }
    if (!ownerLetterheadInset) {
      const resolvedInset = pickLetterheadInsetFromMeta(ownerMeta);
      if (resolvedInset) ownerLetterheadInset = resolvedInset;
    }
    if (!clientAddressLine1) {
      const resolved = pickAddressLineFromMeta(ownerMeta, 1);
      if (resolved) clientAddressLine1 = resolved;
    }
    if (!clientAddressLine2) {
      const resolved = pickAddressLineFromMeta(ownerMeta, 2);
      if (resolved) clientAddressLine2 = resolved;
    }
    if (!clientAddressLine3) {
      const resolved = pickAddressLineFromMeta(ownerMeta, 3);
      if (resolved) clientAddressLine3 = resolved;
    }
    if (!clientCity) {
      const resolved = pickCityFromMeta(ownerMeta);
      if (resolved) clientCity = resolved;
    }
    if (!clientPincode) {
      const resolved = pickPincodeFromMeta(ownerMeta);
      if (resolved) clientPincode = resolved;
    }
    const resolvedSalutation = pickSalutationFromMeta(ownerMeta);
    if (resolvedSalutation) {
      clientSalutation = resolvedSalutation;
    }
    const resolvedCompany = pickEntityNameFromMeta(ownerMeta);
    if (resolvedCompany && !clientCompanyName) {
      clientCompanyName = resolvedCompany;
    }
    // If company was resolved after name, drop roster name that is just the firm.
    if (
      clientName &&
      clientCompanyName &&
      clientName.toLowerCase() === clientCompanyName.toLowerCase()
    ) {
      const personFromMeta = pickPersonFullNameFromMeta(ownerMeta);
      clientName = personFromMeta || "";
    }
    if (
      clientCompanyDesignation &&
      resolvedCompany &&
      clientCompanyDesignation.trim().toLowerCase() === resolvedCompany.trim().toLowerCase()
    ) {
      clientCompanyDesignation = "";
    }
    const resolvedType = pickEntityTypeFromMeta(ownerMeta);
    if (resolvedType) {
      clientCompanyDesignation = resolveOwnerEntityTypeForDesignation({
        applicantEntityType: clientCompanyDesignation || resolvedType,
        ownerMeta: ownerMeta as Record<string, unknown>,
        companyName: resolvedCompany || clientCompanyName,
      });
    }
    if (clientCompanyDesignation && clientName && clientCompanyName) break;
  }

  if (!clientCompanyDesignation && ownerMetaSnapshot) {
    clientCompanyDesignation = resolveOwnerEntityTypeForDesignation({
      applicantEntityType: pickEntityTypeFromMeta(ownerMetaSnapshot),
      ownerMeta: ownerMetaSnapshot as Record<string, unknown>,
      companyName: clientCompanyName,
    });
  }

  if (process.env.NODE_ENV === "development") {
    console.log("[preview-owner-debug]", {
      ownerApplicants,
      ownerLookupUserIds,
      clientCompanyName,
      clientName,
      clientCompanyDesignation,
      ownerMeta: ownerMetaSnapshot,
    });
    console.log("[preview-owner-raw_user_meta_data]", ownerMetaSnapshot);
  }

  const resolvedOwnerEntityType =
    pickEntityTypeFromMeta(ownerMetaSnapshot) ||
    clientCompanyDesignation ||
    "";
  const clientSignatoryDesignation = resolvedOwnerEntityType
    ? resolveOwnerSignatoryDesignationForPrint({
        entityType: resolvedOwnerEntityType,
        entitySigner: pickEntitySignerFromMeta(
          ownerMetaSnapshot as Record<string, unknown> | null
        ),
      })
    : "";

  const previewProjectData = (() => {
    const salutation = clientSalutation.trim();
    const entityType = resolvedOwnerEntityType.trim();
    if (!effectiveProjectData?.applicant_details?.applicants?.length) {
      return effectiveProjectData;
    }
    if (!salutation && !entityType) return effectiveProjectData;
    const applicants = effectiveProjectData.applicant_details.applicants.map((row) => {
      if (!isOwnerApplicantType(row.applicantType || row.applicant_type || "")) {
        return row;
      }
      const patch: Record<string, string> = {};
      if (salutation && !normalizeSalutation(row.salutation)) {
        patch.salutation = salutation;
      }
      const existingType = String(row.entity_type || row.entityType || "").trim();
      if (entityType && !existingType) {
        patch.entity_type = entityType;
      }
      return Object.keys(patch).length > 0 ? { ...row, ...patch } : row;
    });
    return {
      ...effectiveProjectData,
      applicant_details: { applicants },
    };
  })();

  const fields = mapApplicationPreviewFields(
    {
      selectedApplication,
      applicationNo,
      applicationCreatedAt,
      coaRegNo,
      coaExpiryDate,
      lbsLicenseNo,
      lbsExpiryDate,
      consultantAddressLine1,
      consultantAddressLine2,
      consultantAddressLine3,
      consultantCity,
      consultantPincode,
      consultantName,
      consultantCompanyName,
      consultantMobile,
      consultantEmail,
      clientCompanyName,
      clientName,
      clientCompanyDesignation,
      clientSignatoryDesignation,
      clientAddressLine1,
      clientAddressLine2,
      clientAddressLine3,
      clientCity,
      clientPincode,
      projectData,
      ...(fireConsultantOfficesByKey ? { fireConsultantOfficesByKey } : {}),
    },
    templateType
  );
  const previewSource = {
    projectId,
    selectedApplication,
    applicationNo,
    applicationCreatedAt,
    coaRegNo,
    coaExpiryDate,
    lbsLicenseNo,
    lbsExpiryDate,
    consultantAddressLine1,
    consultantAddressLine2,
    consultantAddressLine3,
    consultantCity,
    consultantPincode,
    consultantName,
    consultantCompanyName,
    consultantMobile,
    consultantEmail,
    clientCompanyName,
    clientName,
    clientSalutation,
    clientCompanyDesignation,
    clientSignatoryDesignation,
    clientAddressLine1,
    clientAddressLine2,
    clientAddressLine3,
    clientCity,
    clientPincode,
    ownerLetterheadUrl,
    consultantLetterheadUrl,
    ownerLetterheadInset,
    consultantLetterheadInset,
    ...(inputCatalogDocument
      ? { resolvedCatalogDocument: inputCatalogDocument }
      : {}),
    ownerDebug: {
      ownerApplicants,
      ownerLookupUserIds,
      ownerMetaSnapshot,
      resolvedClientCompanyName: clientCompanyName,
      resolvedClientName: clientName,
      resolvedClientCompanyDesignation: clientCompanyDesignation,
      resolvedOwnerLetterheadUrl: ownerLetterheadUrl,
    },
    consultantLookupUserIds,
    projectData: previewProjectData,
    ...(buildingProposalOfficesByKey
      ? { buildingProposalOfficesByKey }
      : {}),
    ...(fireConsultantOfficesByKey
      ? { fireConsultantOfficesByKey }
      : {}),
    // Pass letterVariant for all types that have an acceptance template.
    ...(isDualLetterType(templateType, selectedApplication)
      ? {
          letterVariant: (inputLetterVariant ?? architectHtmlVariant) ?? "appointment",
        }
      : {}),
    ...(catalogDocumentId?.trim() ? { catalogDocumentId: catalogDocumentId.trim() } : {}),
    ...(fieldOverrides && Object.keys(fieldOverrides).length > 0
      ? { fieldOverrides }
      : {}),
  };

  const fieldMapping = mapToPdfFieldValues(fields, previewSource, templateType);
  // #region agent log
  if (templateType === "Architect") {
    const archApplicant = (effectiveProjectData?.applicant_details?.applicants || []).find((a) =>
      (a.applicantType || a.applicant_type || "").toLowerCase().includes("architect")
    );
    fetch("http://127.0.0.1:7676/ingest/9114059f-cf91-488c-b3e8-ff96cf74a24d", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "9d94e9" },
      body: JSON.stringify({
        sessionId: "9d94e9",
        runId: "post-fix",
        hypothesisId: "C",
        location: "application-details/page.tsx:buildApplicationPreviewContext",
        message: "Architect preview context built",
        data: {
          templateType,
          architectUserId: effectiveProjectData?.architect_user_id ?? null,
          consultantLookupUserIds,
          architectApplicantHasUserId: Boolean(archApplicant?.user_id || archApplicant?.userId),
          architectApplicantHasName: Boolean(archApplicant?.name?.trim()),
          architectApplicantHasAddr1: Boolean(archApplicant?.address_line1?.trim()),
          fieldNameArchitect: Boolean(fieldMapping["project_Name_Architect."]?.trim()),
          fieldCompanyArchitect: Boolean(fieldMapping.project_Company_Name_Architect?.trim()),
          fieldAddr1Architect: Boolean(fieldMapping["project_Address_line1_Architect"]?.trim()),
          fieldRegNoArchitect: Boolean(fieldMapping.project_RegNo_Architect?.trim()),
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
  }
  // #endregion
  return { fields, previewSource, templateType, fieldMapping };
}

/** All consultant types that have both appointment and acceptance letter templates. */
const TYPES_WITH_ACCEPTANCE = new Set<TemplateType>([
  "Architect",
  "Licensed Surveyor",
  "Fire Safety Consultant",
  "Landscape Consultant",
  "Geotechnical Consultant",
  "M&E Consultant",
  "Plumber",
  "Town Planner",
  "Structural Engineer",
  "Environmental Consultant",
  "PMC / Project Manager",
  "Site Supervisor",
]);

const catalogSigningByTitle = new Map<string, CatalogSigningInfo>();
let dualLetterApplicationTitle = "";

function catalogSigningFor(applicationTitle?: string | null): CatalogSigningInfo | undefined {
  const key = (applicationTitle ?? dualLetterApplicationTitle).trim().toLowerCase();
  return key ? catalogSigningByTitle.get(key) : undefined;
}

/** Whether this type uses dual letters (appointment + acceptance). Catalog titles win when loaded. */
const isDualLetterType = (t: TemplateType, applicationTitle?: string | null) => {
  const title = (applicationTitle ?? dualLetterApplicationTitle).trim();
  const info = catalogSigningFor(title);
  if (info) return info.hasAcceptanceHtml;
  if (catalogSigningByTitle.size > 0 && title) return false;
  return TYPES_WITH_ACCEPTANCE.has(t);
};

/** Consultant DSC on the appointment letter: catalog `sign` array, else Architect/LS fallback. */
function consultantSignsThisAppointment(
  templateType: TemplateType,
  applicationTitle?: string | null
): boolean {
  const info = catalogSigningFor(applicationTitle);
  if (info) return catalogConsultantSignsAppointment(info);
  return consultantSignsAppointmentLetter(templateType);
}

/** `application_urls` key for each type's acceptance PDF. */
const ACCEPTANCE_URL_KEY_BY_TEMPLATE_TYPE: Partial<Record<TemplateType, string>> = {
  Architect: "Architect_acceptance",
  "Licensed Surveyor": "Licensed_Surveyor_acceptance",
  "Fire Safety Consultant": "Fire_Safety_acceptance",
  "Landscape Consultant": "Landscape_Consultant_acceptance",
  "Geotechnical Consultant": "Geotechnical_Consultant_acceptance",
  "M&E Consultant": "ME_Consultant_acceptance",
  Plumber: "Plumber_acceptance",
  "Town Planner": "Town_Planner_acceptance",
  "Structural Engineer": "Structural_Engineer_acceptance",
  "Environmental Consultant": "Environmental_Consultant_acceptance",
  "PMC / Project Manager": "PMC_Project_Manager_acceptance",
  "Site Supervisor": "Site_Supervisor_acceptance",
};

const ARCHITECT_ACCEPTANCE_URL_KEY = "Architect_acceptance";

const LICENSE_PREVIEW_VALUE = "license";

const DETAILS_PANE_PERCENT_KEY = "application-details-pane-percent";
const DETAILS_PANE_DEFAULT_PERCENT = 40;
const DETAILS_PANE_MIN_PERCENT = 25;
const DETAILS_PANE_MAX_PERCENT = 70;

function clampDetailsPanePercent(value: number): number {
  return Math.min(
    DETAILS_PANE_MAX_PERCENT,
    Math.max(DETAILS_PANE_MIN_PERCENT, value)
  );
}

function readStoredDetailsPanePercent(): number {
  if (typeof window === "undefined") return DETAILS_PANE_DEFAULT_PERCENT;
  try {
    const raw = sessionStorage.getItem(DETAILS_PANE_PERCENT_KEY);
    if (raw == null) return DETAILS_PANE_DEFAULT_PERCENT;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DETAILS_PANE_DEFAULT_PERCENT;
    return clampDetailsPanePercent(parsed);
  } catch {
    return DETAILS_PANE_DEFAULT_PERCENT;
  }
}

/** Storage / QR key: catalog document id for multi-doc types, else templateType / acceptance. */
function applicationUrlsKeyFor(
  templateType: TemplateType,
  opts?: {
    letterVariant?: "appointment" | "acceptance" | null;
    catalogDocumentId?: string | null;
  }
): string {
  return resolveApplicationUrlsKey({
    templateType,
    letterVariant: opts?.letterVariant,
    catalogDocumentId: opts?.catalogDocumentId,
    isDualLetter: isDualLetterType(templateType),
    acceptanceKeyByTemplateType: ACCEPTANCE_URL_KEY_BY_TEMPLATE_TYPE,
  });
}

/** Narrows a raw `<select>` value to a known fallback, otherwise keeps catalog document ids. */
function normalizePreviewDocSelection(value: string): string {
  return value.trim();
}

function applicationTemplateSavedInUrls(
  raw: unknown,
  templateType: TemplateType
): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const o = raw as Record<string, unknown>;
  const acceptanceKey = ACCEPTANCE_URL_KEY_BY_TEMPLATE_TYPE[templateType];
  if (acceptanceKey) {
    const a = o[templateType];
    const b = o[acceptanceKey];
    return (
      typeof a === "string" &&
      a.trim().length > 0 &&
      typeof b === "string" &&
      b.trim().length > 0
    );
  }
  const e = o[templateType];
  return typeof e === "string" && e.trim().length > 0;
}

/** Stored PDF URL for preview (dual-letter types: appointment vs acceptance). */
async function fetchProjectApplicationUrls(
  projectId: string,
  seed?: unknown,
  opts?: { forceFresh?: boolean }
): Promise<unknown> {
  if (
    !opts?.forceFresh &&
    seed &&
    typeof seed === "object" &&
    !Array.isArray(seed)
  ) {
    return seed;
  }
  const { data: urlsRow } = await supabase
    .from("projects")
    .select("application_urls")
    .eq("id", projectId)
    .maybeSingle();
  const fromRow = urlsRow?.application_urls;
  if (fromRow && typeof fromRow === "object" && !Array.isArray(fromRow)) {
    return fromRow;
  }
  const { data: rpcData } = await supabase.rpc("get_project_for_preview", {
    p_project_id: projectId,
  });
  if (rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)) {
    return (rpcData as PreviewProjectData).application_urls;
  }
  return undefined;
}

function getStoredApplicationPdfUrl(
  raw: unknown,
  templateType: TemplateType,
  letterVariant: "appointment" | "acceptance" = "appointment",
  catalogDocumentId?: string | null
): string | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const key = applicationUrlsKeyFor(templateType, { letterVariant, catalogDocumentId });
  const v = o[key];
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

/** Avoid browser showing a cached PDF after owner/architect re-sign overwrites storage. */
function storedPdfUrlWithCacheBuster(
  url: string,
  opts?: { ownerSignedAt?: string | null; architectSignedAt?: string | null }
): string {
  // Include BOTH timestamps so signing second (owner after architect, or vice versa)
  // always busts CDN/browser cache of the previous single-signature PDF.
  const parts = [opts?.ownerSignedAt?.trim(), opts?.architectSignedAt?.trim()].filter(
    (v): v is string => Boolean(v)
  );
  if (parts.length === 0) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}v=${encodeURIComponent(parts.join("|"))}`;
}

function resolveStoredPreviewPdfUrl(
  urlsRaw: unknown,
  templateType: TemplateType,
  letterVariant: "appointment" | "acceptance",
  opts?: {
    ownerSignedAt?: string | null;
    architectSignedAt?: string | null;
    catalogDocumentId?: string | null;
  }
): string | null {
  const storedUrl = getStoredApplicationPdfUrl(
    urlsRaw,
    templateType,
    letterVariant,
    opts?.catalogDocumentId
  );
  if (!storedUrl) return null;
  return storedPdfUrlWithCacheBuster(storedUrl, opts);
}

type PreviewHtmlCacheEntry = {
  html: string;
  fields: TemplateFields;
  templateType: TemplateType;
  previewSource: ApplicationPreviewSource;
  fieldMapping: Record<string, string | undefined>;
};

/** Bump when appointment/acceptance page layout CSS changes (invalidates in-session HTML cache). */
const PREVIEW_HTML_LAYOUT_REV = "cfo-form-landscape-v108";

function previewHtmlCacheKey(
  catalogDocumentId: string | null | undefined,
  variant: "appointment" | "acceptance"
): string {
  const id = catalogDocumentId?.trim();
  return `${PREVIEW_HTML_LAYOUT_REV}:${id || variant}`;
}

type BuiltApplicationPreview = {
  fields: TemplateFields;
  templateType: TemplateType;
  previewSource: ApplicationPreviewSource;
};

async function qrUrlForPlannedSave(
  projectId: string,
  urlsKey: string,
  urlsRaw: unknown,
  savedAt?: string
): Promise<string | undefined> {
  if (savedAt) {
    return plannedSavedApplicationPdfPublicUrl(projectId, urlsKey, savedAt);
  }
  const stored = readApplicationUrlFromUrls(urlsRaw, urlsKey);
  if (stored) return stored;
  // Do not guess the legacy `{projectId}/saved-applications/{key}.pdf` URL — new saves
  // use catalog paths or `{category}+{timestamp}.pdf`; a wrong QR 404s when scanned.
  return undefined;
}

/** HTML for save/sign PDFs with QR (stored or predicted public URL). */
async function buildApplicationSavePdfHtml(
  built: BuiltApplicationPreview,
  applicationUrlsKey: string,
  urlsRaw: unknown,
  projectId: string,
  signatures?: { owner: boolean; consultant: boolean; variant?: "appointment" | "acceptance" },
  savedAt?: string
): Promise<string> {
  const savedPdfUrlForQr = await qrUrlForPlannedSave(
    projectId,
    applicationUrlsKey,
    urlsRaw,
    savedAt
  );
  let html = await generateApplicationPreviewHtml(built.fields, built.templateType, {
    ...built.previewSource,
    applicationUrlsKey,
    ...(savedPdfUrlForQr ? { savedPdfUrlForQr } : {}),
  });
  if (signatures?.owner) {
    html = injectMockOwnerSignatureIntoPreviewHtml(
      html,
      built.templateType,
      primaryApplicantLabelFromRoster(
        built.previewSource.projectData?.applicant_details?.applicants
      )
    );
  }
  if (signatures?.consultant) {
    const variant = signatures.variant ?? built.previewSource.letterVariant ?? "appointment";
    const injectSecondColumn =
      variant === "acceptance" || built.templateType === "Architect";
    if (injectSecondColumn) {
      html = injectMockConsultantSignatureIntoPreviewHtml(html, built.templateType);
    }
  }
  return html;
}

/** One Chromium PDF pass with QR (stored or predicted public URL). */
async function buildApplicationSavePdfBlob(
  built: BuiltApplicationPreview,
  applicationUrlsKey: string,
  urlsRaw: unknown,
  projectId: string,
  signatures?: { owner: boolean; consultant: boolean; variant?: "appointment" | "acceptance" },
  savedAt?: string
): Promise<Blob> {
  const html = await buildApplicationSavePdfHtml(
    built,
    applicationUrlsKey,
    urlsRaw,
    projectId,
    signatures,
    savedAt
  );
  return generateApplicationPreviewPdfFromHtml(html, built.templateType);
}

/** Load the PDF for signing for a specific letter (appointment vs acceptance). */
async function loadUnsignedLetterPdfForSigning(params: {
  urlsRaw: unknown;
  urlsKey: string;
  letterVariant: "appointment" | "acceptance";
  previewBase: BuildApplicationPreviewContextInput;
  projectId: string;
  /** Appointment consultant step: prefer loading owner-signed appointment from storage. */
  requireOwnerSignedPdf?: boolean;
  /** Always rebuild from HTML (ignore stored PDF) — used for acceptance so layout CSS is current. */
  forceFresh?: boolean;
  /** Bust CDN/browser cache when loading stored PDF (match preview URL versioning). */
  cacheVersion?: string | null;
  ownerSignedAt?: string | null;
  architectSignedAt?: string | null;
  /** Stamp baked into the QR when this PDF is rendered for a new storage object. */
  savedAt?: string;
}): Promise<{ blob: Blob; builtFresh: boolean }> {
  let storedUrl = params.forceFresh
    ? null
    : readApplicationUrlFromUrls(params.urlsRaw, params.urlsKey);
  if (storedUrl) {
    storedUrl = storedPdfUrlWithCacheBuster(storedUrl, {
      ownerSignedAt: params.ownerSignedAt ?? params.cacheVersion,
      architectSignedAt: params.architectSignedAt,
    });
  }
  if (storedUrl && /^https?:\/\//.test(storedUrl)) {
    const res = await fetch(storedUrl, { cache: "no-store" });
    if (res.ok) {
      const blob = await res.blob();
      if (params.requireOwnerSignedPdf) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const completedSigCount = countCompletedSignatures(bytes);
        if (completedSigCount >= 2) {
          throw new Error(
            "This acceptance PDF already has two digital signatures baked in. " +
              "If Adobe shows Rev. 1 as invalid, that file was produced by an older signing build and cannot be repaired in place. " +
              "Reset the application to draft, save fresh unsigned letters, then have the owner and consultant sign again."
          );
        }
        if (!pdfHasCompletedSignature(bytes)) {
          if (pdfHasUnsignedSignaturePlaceholder(bytes)) {
            throw new Error(
              "The acceptance letter PDF was prepared but the owner's digital signature is not complete. Ask the owner to sign again from IN Process."
            );
          }
          throw new Error(
            "The acceptance letter PDF does not contain the owner's digital signature. " +
              "Use Preview → switch Letter to Acceptance to verify (Appointment may already be signed). " +
              "If the acceptance letter is unsigned, ask the owner to sign again from IN Process — both letters are saved together."
          );
        }
      }
      return { blob, builtFresh: false };
    }
    if (params.requireOwnerSignedPdf) {
      throw new Error(
        "Could not load the owner-signed acceptance PDF. Save and sign as owner first, then try again."
      );
    }
  } else if (params.requireOwnerSignedPdf) {
    throw new Error(
      "Owner-signed acceptance PDF not found. Ask the owner to sign first, then try again."
    );
  }

  const built = await buildApplicationPreviewContext({
    ...params.previewBase,
    letterVariant: params.letterVariant,
  });
  const blob = await buildApplicationSavePdfBlob(
    built,
    params.urlsKey,
    params.urlsRaw,
    params.projectId,
    undefined,
    params.savedAt
  );
  return { blob, builtFresh: true };
}

function dualLetterBuiltContexts(
  base: BuiltApplicationPreview,
  _templateType: TemplateType
): { appointment: BuiltApplicationPreview; acceptance: BuiltApplicationPreview } {
  return {
    appointment: {
      fields: base.fields,
      templateType: base.templateType,
      previewSource: {
        ...base.previewSource,
        letterVariant: "appointment",
        architectHtmlVariant: undefined,
        catalogDocumentId: undefined,
      },
    },
    acceptance: {
      fields: base.fields,
      templateType: base.templateType,
      previewSource: {
        ...base.previewSource,
        letterVariant: "acceptance",
        architectHtmlVariant: "acceptance",
        catalogDocumentId: undefined,
      },
    },
  };
}

/** Appointment + acceptance: one context build, parallel HTML, parallel PDF pages, one upload. */
async function buildDualLetterPdfBlobs(
  previewBase: BuildApplicationPreviewContextInput,
  templateType: TemplateType,
  urlsRaw: unknown,
  signatures?: { owner: boolean; consultant: boolean },
  cachedBase?: BuiltApplicationPreview | null,
  accessToken?: string,
  opts?: { omitSavedPdfQr?: boolean; savedAt?: string }
): Promise<{
  appointmentBlob: Blob;
  acceptanceBlob: Blob;
  acceptanceKey: string;
}> {
  if (!previewBase.projectId?.trim()) {
    throw new Error("Missing project for PDF save.");
  }
  const projectId = previewBase.projectId;
  const acceptanceKey =
    ACCEPTANCE_URL_KEY_BY_TEMPLATE_TYPE[templateType] ?? `${templateType}_acceptance`;

  const base =
    cachedBase ??
    (await buildApplicationPreviewContext({
      ...previewBase,
      letterVariant: "appointment",
    }));
  const { appointment: appointmentBuilt, acceptance: acceptanceBuilt } =
    dualLetterBuiltContexts(base, templateType);

  const appointmentQr = opts?.omitSavedPdfQr
    ? undefined
    : await qrUrlForPlannedSave(projectId, templateType, urlsRaw, opts?.savedAt);
  const acceptanceQr = opts?.omitSavedPdfQr
    ? undefined
    : await qrUrlForPlannedSave(projectId, acceptanceKey, urlsRaw, opts?.savedAt);

  const applySignatures = (
    html: string,
    variant: "appointment" | "acceptance"
  ): string => {
    if (!signatures?.owner && !signatures?.consultant) return html;
    let out = html;
    if (signatures.owner) {
      out = injectMockOwnerSignatureIntoPreviewHtml(
        out,
        templateType,
        primaryApplicantLabelFromRoster(
          appointmentBuilt.previewSource.projectData?.applicant_details?.applicants
        )
      );
    }
    if (
      signatures.consultant &&
      (variant === "acceptance" || consultantSignsThisAppointment(templateType))
    ) {
      out = injectMockConsultantSignatureIntoPreviewHtml(out, templateType);
    }
    return out;
  };

  let [appointmentHtml, acceptanceHtml] = await generateApplicationPreviewHtmlBatch(
    [
      {
        fields: appointmentBuilt.fields,
        templateType,
        source: {
          ...appointmentBuilt.previewSource,
          applicationUrlsKey: templateType,
          ...(appointmentQr ? { savedPdfUrlForQr: appointmentQr } : {}),
        },
      },
      {
        fields: acceptanceBuilt.fields,
        templateType,
        source: {
          ...acceptanceBuilt.previewSource,
          applicationUrlsKey: acceptanceKey,
          ...(acceptanceQr ? { savedPdfUrlForQr: acceptanceQr } : {}),
        },
      },
    ],
    accessToken
  );
  appointmentHtml = applySignatures(appointmentHtml, "appointment");
  acceptanceHtml = applySignatures(acceptanceHtml, "acceptance");

  const [appointmentBlob, acceptanceBlob] = await generateApplicationPreviewPdfBatchFromHtml([
    { html: appointmentHtml, templateType },
    { html: acceptanceHtml, templateType },
  ]);

  return { appointmentBlob, acceptanceBlob, acceptanceKey };
}

/** Consultant acceptance step: one PDF + one upload (owner step already saved appointment). */
async function buildAcceptanceLetterPdfBlob(
  previewBase: BuildApplicationPreviewContextInput,
  templateType: TemplateType,
  urlsRaw: unknown,
  signatures: { owner: boolean; consultant: boolean },
  opts?: { omitSavedPdfQr?: boolean; savedAt?: string }
): Promise<{ acceptanceBlob: Blob; acceptanceKey: string }> {
  if (!previewBase.projectId?.trim()) {
    throw new Error("Missing project for PDF save.");
  }
  const acceptanceKey =
    ACCEPTANCE_URL_KEY_BY_TEMPLATE_TYPE[templateType] ?? `${templateType}_acceptance`;
  const base = await buildApplicationPreviewContext({
    ...previewBase,
    letterVariant: "acceptance",
  });
  const { acceptance: acceptanceBuilt } = dualLetterBuiltContexts(base, templateType);
  const acceptanceQr = opts?.omitSavedPdfQr
    ? undefined
    : await qrUrlForPlannedSave(
        previewBase.projectId,
        acceptanceKey,
        urlsRaw,
        opts?.savedAt
      );
  let acceptanceHtml = await generateApplicationPreviewHtml(
    acceptanceBuilt.fields,
    templateType,
    {
      ...acceptanceBuilt.previewSource,
      ...(acceptanceQr ? { savedPdfUrlForQr: acceptanceQr } : {}),
    }
  );
  if (signatures.owner) {
    acceptanceHtml = injectMockOwnerSignatureIntoPreviewHtml(
      acceptanceHtml,
      templateType,
      primaryApplicantLabelFromRoster(
        acceptanceBuilt.previewSource.projectData?.applicant_details?.applicants
      )
    );
  }
  if (signatures.consultant) {
    acceptanceHtml = injectMockConsultantSignatureIntoPreviewHtml(acceptanceHtml, templateType);
  }
  const [acceptanceBlob] = await generateApplicationPreviewPdfBatchFromHtml([
    { html: acceptanceHtml, templateType },
  ]);
  return { acceptanceBlob, acceptanceKey };
}

async function submitSavedApplicationPdfs(params: {
  projectId: string;
  templateType: TemplateType;
  authToken: string;
  authUserId: string;
  applicationUrlsKey: string;
  appointmentBlob?: Blob;
  acceptanceBlob?: Blob | null;
  acceptanceUrlsKey?: string;
  /** New object stamp for the primary PDF. Omit to overwrite the stored object (DSC re-sign). */
  savedAt?: string;
  /** New object stamp for the acceptance PDF. */
  savedAtAcceptance?: string;
  /** When both are set, the PDF is stored at `{typeSlug}/{documentSlug}/{projectId}.pdf`. */
  applicationTypeSlug?: string;
  documentSlug?: string;
}): Promise<{ publicUrl?: string; publicUrls?: Record<string, string>; storagePath?: string }> {
  const slug = (key: string) => key.replace(/[/\\]/g, "-").replace(/\s+/g, "_");
  const formData = new FormData();
  formData.append("projectId", params.projectId);
  formData.append("templateType", params.templateType);
  formData.append("user_id", params.authUserId);
  if (params.appointmentBlob) {
    formData.append("pdf", params.appointmentBlob, `${slug(params.applicationUrlsKey)}.pdf`);
    formData.append("applicationUrlsKey", params.applicationUrlsKey);
    if (params.savedAt) formData.append("savedAt", params.savedAt);
  }
  if (params.acceptanceBlob && params.acceptanceUrlsKey) {
    formData.append("pdf_acceptance", params.acceptanceBlob, `${slug(params.acceptanceUrlsKey)}.pdf`);
    formData.append("applicationUrlsKey_acceptance", params.acceptanceUrlsKey);
    if (params.savedAtAcceptance) formData.append("savedAt_acceptance", params.savedAtAcceptance);
  }
  if (params.applicationTypeSlug && params.documentSlug) {
    formData.append("applicationTypeSlug", params.applicationTypeSlug);
    formData.append("documentSlug", params.documentSlug);
  }

  const response = await fetch("/api/save-application-pdf", {
    method: "POST",
    headers: { Authorization: `Bearer ${params.authToken}` },
    body: formData,
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as {
      error?: string;
      details?: string;
    } | null;
    const msg =
      typeof errBody?.error === "string"
        ? errBody.error + (errBody.details ? ` (${errBody.details})` : "")
        : `Save failed (${response.status}).`;
    throw new Error(msg);
  }

  const jsonBody = (await response.json().catch(() => null)) as {
    publicUrl?: string;
    publicUrls?: Record<string, string>;
    storagePath?: string;
  } | null;
  return {
    publicUrl:
      typeof jsonBody?.publicUrl === "string" && jsonBody.publicUrl.trim()
        ? jsonBody.publicUrl.trim()
        : undefined,
    publicUrls:
      jsonBody?.publicUrls && typeof jsonBody.publicUrls === "object"
        ? jsonBody.publicUrls
        : undefined,
    storagePath:
      typeof jsonBody?.storagePath === "string" && jsonBody.storagePath.trim()
        ? jsonBody.storagePath.trim()
        : undefined,
  };
}

/** Persist appointment + acceptance PDFs for any dual-letter consultant type. */
async function persistDualLetterPdfs(
  previewBase: BuildApplicationPreviewContextInput,
  templateType: TemplateType,
  signatures: { owner: boolean; consultant: boolean },
  auth: { token: string; userId: string },
  opts?: { acceptanceOnly?: boolean },
  cachedBase?: BuiltApplicationPreview | null
): Promise<{ appointmentUrl: string | null; acceptanceUrl: string | null }> {
  let urlsRaw: unknown = previewBase.projectData?.application_urls;
  if (previewBase.projectId?.trim()) {
    const { data: urlsRow } = await supabase
      .from("projects")
      .select("application_urls")
      .eq("id", previewBase.projectId)
      .maybeSingle();
    if (urlsRow?.application_urls != null) urlsRaw = urlsRow.application_urls;
  }

  if (!previewBase.projectId?.trim()) {
    throw new Error("Missing project for PDF save.");
  }

  if (opts?.acceptanceOnly) {
    const qrFreeFirst = dualLetterPdfNeedsQrFreeFirstPass(templateType);
    const runQrRepass = shouldRunLegacyDualLetterQrRepass(templateType, signatures);
    const savedAt = formatSavedApplicationTimestamp();
    const { acceptanceBlob, acceptanceKey } = await buildAcceptanceLetterPdfBlob(
      previewBase,
      templateType,
      urlsRaw,
      signatures,
      { omitSavedPdfQr: qrFreeFirst, savedAt }
    );
    await submitSavedApplicationPdfs({
      projectId: previewBase.projectId,
      templateType,
      authToken: auth.token,
      authUserId: auth.userId,
      applicationUrlsKey: templateType,
      acceptanceBlob,
      acceptanceUrlsKey: acceptanceKey,
      savedAtAcceptance: savedAt,
    });
    if (runQrRepass) {
      const { data: urlsRow } = await supabase
        .from("projects")
        .select("application_urls")
        .eq("id", previewBase.projectId)
        .maybeSingle();
      const urlsAfter = urlsRow?.application_urls;
      const { acceptanceBlob: acceptanceWithQr, acceptanceKey: key2 } =
        await buildAcceptanceLetterPdfBlob(
          previewBase,
          templateType,
          urlsAfter,
          signatures
        );
      await submitSavedApplicationPdfs({
        projectId: previewBase.projectId,
        templateType,
        authToken: auth.token,
        authUserId: auth.userId,
        applicationUrlsKey: templateType,
        acceptanceBlob: acceptanceWithQr,
        acceptanceUrlsKey: key2,
      });
    }
    return { appointmentUrl: null, acceptanceUrl: null };
  }

  const qrFreeFirst = dualLetterPdfNeedsQrFreeFirstPass(templateType);
  const runQrRepass = shouldRunLegacyDualLetterQrRepass(templateType, signatures);
  const savedAt = formatSavedApplicationTimestamp();
  const { appointmentBlob, acceptanceBlob, acceptanceKey } = await buildDualLetterPdfBlobs(
    previewBase,
    templateType,
    urlsRaw,
    signatures,
    cachedBase,
    auth.token,
    { omitSavedPdfQr: qrFreeFirst, savedAt }
  );

  const { publicUrl } = await submitSavedApplicationPdfs({
    projectId: previewBase.projectId,
    templateType,
    authToken: auth.token,
    authUserId: auth.userId,
    appointmentBlob,
    applicationUrlsKey: templateType,
    acceptanceBlob,
    acceptanceUrlsKey: acceptanceKey,
    savedAt,
    savedAtAcceptance: savedAt,
  });

  if (runQrRepass) {
    const { data: urlsRow } = await supabase
      .from("projects")
      .select("application_urls")
      .eq("id", previewBase.projectId)
      .maybeSingle();
    const urlsAfter = urlsRow?.application_urls;
    const repass = await buildDualLetterPdfBlobs(
      previewBase,
      templateType,
      urlsAfter,
      undefined,
      cachedBase,
      auth.token
    );
    await submitSavedApplicationPdfs({
      projectId: previewBase.projectId,
      templateType,
      authToken: auth.token,
      authUserId: auth.userId,
      appointmentBlob: repass.appointmentBlob,
      applicationUrlsKey: templateType,
      acceptanceBlob: repass.acceptanceBlob,
      acceptanceUrlsKey: repass.acceptanceKey,
    });
  } else if (qrFreeFirst && (signatures.owner || signatures.consultant)) {
    // #region agent log
    fetch("http://127.0.0.1:7676/ingest/9114059f-cf91-488c-b3e8-ff96cf74a24d", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "9d94e9" },
      body: JSON.stringify({
        sessionId: "9d94e9",
        runId: "post-fix",
        hypothesisId: "G",
        location: "application-details/page.tsx:persistDualLetterPdfs",
        message: "Skipped QR repass on sign (signatures + QR breaks legacy PDF)",
        data: {
          templateType,
          ownerSig: signatures.owner,
          consultantSig: signatures.consultant,
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
    // #endregion
  }

  const appointmentUrl =
    typeof publicUrl === "string" && publicUrl.trim() ? publicUrl.trim() : null;

  return { appointmentUrl, acceptanceUrl: null };
}

function fireApplicationNotification(
  appId: string,
  stage: "draft" | "saved" | "in_process" | "approved_verified" | "rejected"
) {
  supabase.auth.getSession().then(({ data: { session } }) => {
    const token = session?.access_token;
    if (token) {
      fetch(`/api/applications/${appId}/notify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ stage }),
      }).catch((err) =>
        console.error("Application notification request failed:", err)
      );
    }
  });
}

function scrollDocumentViewToTop(scroller: HTMLElement | null) {
  if (!scroller) return;
  const reset = () => {
    scroller.scrollTop = 0;
    let parent = scroller.parentElement;
    while (parent) {
      const overflowY = window.getComputedStyle(parent).overflowY;
      if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollTop !== 0) {
        parent.scrollTop = 0;
      }
      parent = parent.parentElement;
    }
  };
  reset();
  requestAnimationFrame(reset);
}

export default function ApplicationDetailsPage() {
  const { userMetadata } = useUserMetadata();
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedApplication = searchParams.get("selectedApplication");
  dualLetterApplicationTitle = selectedApplication?.trim() || "";

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const signing = await fetchCatalogSigningByTitle();
      if (cancelled) return;
      catalogSigningByTitle.clear();
      for (const [title, info] of signing) catalogSigningByTitle.set(title, info);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const applicationNo = searchParams.get("applicationNo");
  const applicationId = searchParams.get("applicationId");
  const projectId = searchParams.get("projectId");
  const isReadOnlyMode = searchParams.get("mode") === "readonly";
  const previewTemplateType = mapSelectedApplicationToTemplate(selectedApplication);
  const [projectData, setProjectData] = useState<PreviewProjectData | null>(null);
  const [applicationCreatedAt, setApplicationCreatedAt] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  /** When Approved preview uses HTML iframe (letterhead), DSC/sign still loads bytes from this Storage URL. */
  const [storedSigningPdfUrl, setStoredSigningPdfUrl] = useState<string | null>(null);
  const [letterVariant, setLetterVariant] = useState<
    "appointment" | "acceptance"
  >("appointment");
  /** Which document the preview shows: a letter (appointment/acceptance) or the consultant's license. */
  const [previewDocKind, setPreviewDocKind] = useState<"letter" | "license">("letter");
  const [catalogDocuments, setCatalogDocuments] = useState<ApplicationCatalogDocument[]>([]);
  const [catalogApplicationType, setCatalogApplicationType] =
    useState<ApplicationCatalogType | null>(null);
  const [catalogDocumentsReady, setCatalogDocumentsReady] = useState(false);
  const [catalogTypeIsAppointment, setCatalogTypeIsAppointment] = useState(false);
  const [selectedCatalogDocumentId, setSelectedCatalogDocumentId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCatalogDocumentsReady(false);
    setCatalogDocuments([]);
    setCatalogApplicationType(null);
    setSelectedCatalogDocumentId(null);
    setPreviewDocKind("letter");
    setLetterVariant("appointment");
    setCatalogTypeIsAppointment(false);
    previewHtmlCacheRef.current.clear();
    savePdfArtifactRef.current = null;

    const title = selectedApplication?.trim();
    if (!title) {
      setCatalogDocumentsReady(true);
      return;
    }

    (async () => {
      const type = await fetchApplicationCatalogTypeByTitle(title);
      if (cancelled) return;
      if (!type) {
        setCatalogDocuments([]);
        setCatalogApplicationType(null);
        setCatalogTypeIsAppointment(false);
        setCatalogDocumentsReady(true);
        return;
      }
      const docs = await fetchDocumentsForApplicationType(type.id);
      if (cancelled) return;
      setCatalogDocuments(docs);
      setCatalogApplicationType(type);
      setCatalogTypeIsAppointment(type.category === "appointment_letter");
      const appointment = docs.find((d) => d.letter_variant === "appointment");
      setSelectedCatalogDocumentId(appointment?.id ?? docs[0]?.id ?? null);
      setCatalogDocumentsReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedApplication]);
  /** Neutral (non-error) message shown in the preview modal, e.g. license not uploaded. */
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewFieldMapping, setPreviewFieldMapping] = useState<Record<string, string | undefined> | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const [isSigningPdf, setIsSigningPdf] = useState(false);
  const [savePdfMessage, setSavePdfMessage] = useState<string | null>(null);
  const [savePdfError, setSavePdfError] = useState<string | null>(null);
  const [previewReadyForSave, setPreviewReadyForSave] = useState(false);
  const [pdfSavedForCurrentPreview, setPdfSavedForCurrentPreview] = useState(false);
  const [detailsFieldRows, setDetailsFieldRows] = useState<CatalogLetterFieldRow[]>([]);
  const [piiPhotoCanUpload, setPiiPhotoCanUpload] = useState(false);
  const [piiPhotoUploading, setPiiPhotoUploading] = useState(false);
  const [piiPhotoError, setPiiPhotoError] = useState<string | null>(null);
  const [particularsTableLayout, setParticularsTableLayout] =
    useState<CatalogParticularsTableLayout | null>(null);
  const [tokenGridLayouts, setTokenGridLayouts] = useState<CatalogTokenGridLayout[]>([]);
  const [strikeLayouts, setStrikeLayouts] = useState<CatalogStrikeGroup[]>([]);
  /** Visible body-row counts for repeatable token grids (`grid-0` → N). */
  const [tokenGridRowCounts, setTokenGridRowCounts] = useState<Record<string, number>>({});
  const tokenGridRowCountsRef = useRef<Record<string, number>>({});
  /** Survives document tab switches within the session (draft blob may lack counts). */
  const tokenGridRowCountsByDocRef = useRef<Record<string, Record<string, number>>>({});
  const tokenGridLayoutsRef = useRef<CatalogTokenGridLayout[]>([]);
  /** Session overrides for catalog Letter fields — applied to preview + PDF. */
  const [letterFieldOverrides, setLetterFieldOverrides] = useState<Record<string, string>>({});
  const letterFieldOverridesRef = useRef<Record<string, string>>({});
  const useMirrorTableLetterFields = useMemo(
    () => catalogDocumentUsesMirrorTableLetterFields(particularsTableLayout),
    [particularsTableLayout]
  );
  const detailsFieldSections = useMemo(() => {
    const sections = (() => {
      const gridOpts = {
        rowCounts: tokenGridRowCounts,
        overrides: letterFieldOverrides,
      };
      const hasMirror =
        useMirrorTableLetterFields && particularsTableLayout != null;
      const hasGrids = tokenGridLayouts.length > 0;
      if (hasMirror && hasGrids && particularsTableLayout) {
        // Token grids (e.g. Form 1 Table B) first, then Sr-mirror rows (Table A),
        // then leftover Date/Project/Signatory by section_label.
        const gridSections = groupCatalogTokenGridFieldRows(
          detailsFieldRows,
          tokenGridLayouts,
          gridOpts
        ).filter((section) => section.grid);
        const usedByGrid = new Set(
          gridSections.flatMap((section) => section.rows.map((row) => row.id))
        );
        const remaining = detailsFieldRows.filter((row) => !usedByGrid.has(row.id));
        const mirrorSections = groupCatalogMirrorTableFieldRows(
          remaining,
          particularsTableLayout
        );
        const srSections = mirrorSections.filter((section) => section.srNo != null);
        const otherSections = mirrorSections.filter((section) => section.srNo == null);
        return [...otherSections, ...srSections, ...gridSections];
      }
      if (hasMirror && particularsTableLayout) {
        return groupCatalogMirrorTableFieldRows(
          detailsFieldRows,
          particularsTableLayout
        );
      }
      if (hasGrids) {
        return groupCatalogTokenGridFieldRows(
          detailsFieldRows,
          tokenGridLayouts,
          gridOpts
        );
      }
      return groupCatalogLetterFieldRows(detailsFieldRows);
    })();
    const elevationGrid = sections.find(
      (section) =>
        section.grid && section.rows.some((row) => nocasElevationRow(row.token) != null)
    );
    if (!elevationGrid) return sections;
    const highest = highestNocasElevationFromRows(elevationGrid.rows);
    return sections.map((section) =>
      !section.grid && section.rows.some((row) => isNocasHighestElevationToken(row.token))
        ? {
            ...section,
            rows: section.rows.map((row) =>
              isNocasHighestElevationToken(row.token)
                ? {
                    ...row,
                    label: row.label === row.token ? "Highest Site Elevation" : row.label,
                    value: highest,
                    readOnly: true,
                  }
                : row
            ),
          }
        : section
    );
  }, [
    detailsFieldRows,
    useMirrorTableLetterFields,
    particularsTableLayout,
    tokenGridLayouts,
    tokenGridRowCounts,
    letterFieldOverrides,
  ]);
  const [openFieldSections, setOpenFieldSections] = useState<Record<string, boolean>>({});
  /** Preview token click — open accordion then focus after paint. */
  const [pendingFocusLetterToken, setPendingFocusLetterToken] = useState<string | null>(
    null
  );
  const prevCatalogDocumentIdRef = useRef<string | null>(null);
  useEffect(() => {
    const prevId = prevCatalogDocumentIdRef.current;
    if (prevId && Object.keys(tokenGridRowCountsRef.current).length > 0) {
      tokenGridRowCountsByDocRef.current[prevId] = {
        ...(tokenGridRowCountsByDocRef.current[prevId] ?? {}),
        ...tokenGridRowCountsRef.current,
      };
    }
    // Flush pending auto-save for the document we're leaving.
    if (prevId && applicationId && autoDraftPersistTimerRef.current) {
      clearTimeout(autoDraftPersistTimerRef.current);
      autoDraftPersistTimerRef.current = null;
      const existing = documentDraftsRef.current[prevId];
      const wasSaved = existing?.status === "saved";
      const fieldValues =
        existing?.fieldValues && Object.keys(existing.fieldValues).length > 0
          ? existing.fieldValues
          : { ...letterFieldOverridesRef.current };
      const sessionCounts = tokenGridRowCountsByDocRef.current[prevId];
      if (sessionCounts && Object.keys(sessionCounts).length > 0) {
        fieldValues[TOKEN_GRID_ROW_COUNTS_DRAFT_KEY] =
          serializeTokenGridRowCountsDraft(sessionCounts);
      }
      void upsertApplicationDocumentDraft({
        applicationId,
        catalogDocumentId: prevId,
        fieldValues,
        status: "draft",
        pdfPath: wasSaved ? null : existing?.pdfPath ?? null,
      })
        .then(() => {
          rememberDocumentDraft({
            applicationId,
            catalogDocumentId: prevId,
            fieldValues,
            status: "draft",
            pdfPath: wasSaved ? null : existing?.pdfPath ?? null,
            updatedAt: new Date().toISOString(),
          });
        })
        .catch((err) => {
          console.error("Flush document draft on tab switch failed:", err);
        });
    }
    prevCatalogDocumentIdRef.current = selectedCatalogDocumentId;
    setOpenFieldSections({});
    setParticularsTableLayout(null);
    setTokenGridLayouts([]);
    tokenGridLayoutsRef.current = [];
    setStrikeLayouts([]);
    // Counts restored from draft/session in the effect below — do not wipe the
    // per-doc session map or left pane comes back as 1 while preview cache keeps N.
    setTokenGridRowCounts({});
    tokenGridRowCountsRef.current = {};
    setPendingFocusLetterToken(null);
  }, [selectedCatalogDocumentId]);
  const [detailsFieldsFallbackRows, setDetailsFieldsFallbackRows] = useState<PdfDetailsFieldRow[]>(
    []
  );
  const [, setDetailsFieldsDocumentLabel] = useState<string | null>(null);
  const [detailsFieldsLoading, setDetailsFieldsLoading] = useState(false);
  const [detailsFieldsError, setDetailsFieldsError] = useState<string | null>(null);
  /** Preview selection whose document has finished loading (including an error or notice). */
  const [previewReadyKey, setPreviewReadyKey] = useState<string | null>(null);
  const [documentDrafts, setDocumentDrafts] = useState<Record<string, ApplicationDocumentDraft>>({});
  const documentDraftsRef = useRef<Record<string, ApplicationDocumentDraft>>({});
  const [documentDraftsLoaded, setDocumentDraftsLoaded] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSubmittingApplication, setIsSubmittingApplication] = useState(false);
  const revertSavedDocumentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Debounced DB upsert of letter-field drafts (incl. repeatable row counts). */
  const autoDraftPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const letterFieldsPreviewDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Drops stale letter/license preview results when a newer load starts. */
  const previewLoadRequestRef = useRef(0);
  /** Live HTML preview cache keyed by catalog document id (or appointment/acceptance). */
  const previewHtmlCacheRef = useRef<Map<string, PreviewHtmlCacheEntry>>(new Map());
  const sidePreviewLoadRef = useRef<() => Promise<void> | null>(() => null);
  const [applicationWorkflowStage, setApplicationWorkflowStage] =
    useState<ApplicationWorkflowStage>("draft");
  const [ownerSignedAt, setOwnerSignedAt] = useState<string | null>(null);
  const [architectSignedAt, setArchitectSignedAt] = useState<string | null>(null);
  /** Cached row from the single mount fetch — reused for access check (avoid duplicate RPC). */
  const [signingApplicationRow, setSigningApplicationRow] =
    useState<OwnerApplicationRow | null>(null);
  const [signingApplicationLoaded, setSigningApplicationLoaded] = useState(false);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [applicationAccessState, setApplicationAccessState] = useState<
    "loading" | "granted" | "denied"
  >("loading");
  const [saveSuccessDialogOpen, setSaveSuccessDialogOpen] = useState(false);
  const [applicationPdfSavedDialogOpen, setApplicationPdfSavedDialogOpen] =
    useState(false);
  const [signedDocSuccessDialogOpen, setSignedDocSuccessDialogOpen] = useState(false);
  const [pendingDashboardUrl, setPendingDashboardUrl] = useState<string | null>(null);
  const [dscPanVerify, setDscPanVerify] = useState<{
    isMatch: boolean;
    pan: string;
    signerLabel: string;
    requireMatch?: boolean;
    panPossessive?: string;
  } | null>(null);
  const dscPanVerifyResolveRef = useRef<((proceed: boolean) => void) | null>(null);
  const [dscExpiryPrompt, setDscExpiryPrompt] = useState<{
    title: string;
    message: string;
    allowContinue: boolean;
  } | null>(null);
  const dscExpiryResolveRef = useRef<((proceed: boolean) => void) | null>(null);
  const [onBehalfConfirmOpen, setOnBehalfConfirmOpen] = useState(false);
  const { setSlot } = useApplicationPdfSaveSlot();
  const { setSlot: setSignApplicationSlot } = useApplicationSignSlot();
  const { setSlot: setLifecycleActionsSlot } = useApplicationLifecycleActionsSlot();
  const [lifecycleActionBusy, setLifecycleActionBusy] = useState<
    "delete" | "reject" | "back_to_draft" | null
  >(null);
  const [lifecycleConfirmType, setLifecycleConfirmType] = useState<
    "delete" | "reject" | "back_to_draft" | null
  >(null);
  const runLifecycleActionRef = useRef<
    ((type: "delete" | "reject" | "back_to_draft") => Promise<void>) | null
  >(null);
  const [autoMockSignAfterPreviewOpen, setAutoMockSignAfterPreviewOpen] = useState(false);
  const [sidebarPdfStatus, setSidebarPdfStatus] = useState<string | null>(null);
  const previewPdfContextRef = useRef<{
    fields: TemplateFields;
    templateType: TemplateType;
    previewSource: ApplicationPreviewSource;
  } | null>(null);
  /**
   * Last successful draft Save PDF for this document fingerprint.
   * Re-save with unchanged fields reuses the blob (skips Chromium on Vercel).
   */
  const savePdfArtifactRef = useRef<{
    fingerprint: string;
    blob: Blob;
    urlsKey: string;
  } | null>(null);
  /** Drop reuse of Chromium PDFs built before the current letter layout CSS. */
  const savePdfLayoutRevRef = useRef(PREVIEW_HTML_LAYOUT_REV);
  if (savePdfLayoutRevRef.current !== PREVIEW_HTML_LAYOUT_REV) {
    savePdfLayoutRevRef.current = PREVIEW_HTML_LAYOUT_REV;
    savePdfArtifactRef.current = null;
    previewHtmlCacheRef.current.clear();
  }
  const saveApplicationPdfRef = useRef<() => Promise<void>>(async () => Promise.resolve());
  const saveInFlightRef = useRef(false);
  const signInFlightRef = useRef(false);
  const openPreviewForSignRef = useRef<() => Promise<void>>(async () => Promise.resolve());
  const signDirectlyRef = useRef<
    (opts?: { onBehalfOfOwner?: boolean; role?: ApplicationSignRole }) => Promise<void>
  >(async () => Promise.resolve());
  const approveApplicationRef = useRef<() => Promise<void>>(async () => Promise.resolve());

  const promptDscPanVerify = (args: {
    isMatch: boolean;
    pan: string;
    signerLabel: string;
    requireMatch?: boolean;
    panPossessive?: string;
  }): Promise<boolean> =>
    new Promise((resolve) => {
      dscPanVerifyResolveRef.current = resolve;
      setDscPanVerify(args);
    });

  const promptDscExpiry = (args: {
    title: string;
    message: string;
    allowContinue: boolean;
  }): Promise<boolean> =>
    new Promise((resolve) => {
      dscExpiryResolveRef.current = resolve;
      setDscExpiryPrompt(args);
    });

  const handleDscExpiryDecision = (proceed: boolean) => {
    setDscExpiryPrompt(null);
    const resolve = dscExpiryResolveRef.current;
    dscExpiryResolveRef.current = null;
    resolve?.(proceed);
  };

  const handleDscPanVerifyDecision = (proceed: boolean) => {
    setDscPanVerify(null);
    const resolve = dscPanVerifyResolveRef.current;
    dscPanVerifyResolveRef.current = null;
    resolve?.(proceed);
  };
  const buildApplicationPreviewPdfBlob = async (
    _urlsRaw?: unknown,
    accessToken?: string,
    storage?: { applicationTypeSlug: string; documentSlug: string }
  ): Promise<{ blob: Blob; savedAt: string; urlsKey: string }> => {
    const ctx = previewPdfContextRef.current;
    if (!ctx) {
      throw new Error("Preview data is missing. Close the preview and click Preview again.");
    }
    if (!projectId?.trim()) {
      throw new Error("Missing project.");
    }
    const urlsKey = applicationUrlsKeyFor(ctx.templateType, {
      letterVariant: ctx.previewSource.letterVariant ?? "appointment",
      catalogDocumentId:
        ctx.previewSource.catalogDocumentId ?? selectedCatalogDocumentId,
    });
    const savedAt = formatSavedApplicationTimestamp();
    const savedPdfUrlForQr = storage
      ? plannedDocumentDraftPdfPublicUrl({
          applicationTypeSlug: storage.applicationTypeSlug,
          documentSlug: storage.documentSlug,
          projectId,
        })
      : await plannedSavedApplicationPdfPublicUrl(projectId, urlsKey, savedAt);
    const fingerprint = JSON.stringify({
      layoutRev: PREVIEW_HTML_LAYOUT_REV,
      urlsKey,
      qr: savedPdfUrlForQr,
      catalogDocumentId:
        ctx.previewSource.catalogDocumentId ?? selectedCatalogDocumentId ?? null,
      letterVariant: ctx.previewSource.letterVariant ?? "appointment",
      templateType: ctx.templateType,
      fields: ctx.fields,
      overrides: letterFieldOverridesRef.current,
    });
    const cached = savePdfArtifactRef.current;
    if (cached && cached.fingerprint === fingerprint && cached.blob.size > 0) {
      return { blob: cached.blob, savedAt, urlsKey: cached.urlsKey };
    }
    // Overlap Chromium launch with HTML generation on cold Vercel instances.
    prewarmPreviewPdfRuntime();
    const html = await generateApplicationPreviewHtml(
      ctx.fields,
      ctx.templateType,
      {
        ...ctx.previewSource,
        applicationUrlsKey: urlsKey,
        savedPdfUrlForQr,
      },
      accessToken
    );
    const blob = await generateApplicationPreviewPdfFromHtml(html, ctx.templateType);
    savePdfArtifactRef.current = { fingerprint, blob, urlsKey };
    return { blob, savedAt, urlsKey };
  };

  useEffect(() => {
    if (!isReadOnlyMode || !projectId) return;
    const loadProject = async () => {
      const coreSelect =
        "title,project_info,save_plot_details,building_details,applicant_details,user_id,architect_user_id,application_urls";

      const { data: directData, error: directError } = await supabase
        .from("projects")
        .select(coreSelect)
        .eq("id", projectId)
        .single();

      if (!directError && directData) {
        setProjectData(directData as PreviewProjectData);
        return;
      }

      if (directError) {
        console.warn("Direct project select failed, trying get_project_for_preview:", directError.message);
      }

      const { data: rpcData, error: rpcError } = await supabase.rpc("get_project_for_preview", {
        p_project_id: projectId,
      });

      if (rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)) {
        setProjectData(rpcData as PreviewProjectData);
        return;
      }

      if (rpcError) {
        console.error("Failed to load project for preview mapping:", rpcError);
      }
      setProjectData(null);
    };
    void loadProject();
  }, [isReadOnlyMode, projectId]);

  useEffect(() => {
    if (!isReadOnlyMode || !applicationId) {
      setSigningApplicationRow(null);
      setSigningApplicationLoaded(false);
      return;
    }
    let cancelled = false;
    setSigningApplicationLoaded(false);
    setSigningApplicationRow(null);
    const loadApplication = async () => {
      const { data, error } = await fetchApplicationForSigning(applicationId);
      if (cancelled) return;
      if (error || !data) {
        console.error("Failed to load application for preview mapping:", error);
        setSigningApplicationRow(null);
        setSigningApplicationLoaded(true);
        return;
      }
      setSigningApplicationRow(data);
      setSigningApplicationLoaded(true);
      setApplicationCreatedAt(data.created_at ?? null);
      setApplicationWorkflowStage(normalizeApplicationWorkflowStage(data.workflow_stage));
      setOwnerSignedAt(
        typeof data.owner_signed_at === "string" && data.owner_signed_at.trim()
          ? data.owner_signed_at.trim()
          : null
      );
      setArchitectSignedAt(
        typeof data.architect_signed_at === "string" && data.architect_signed_at.trim()
          ? data.architect_signed_at.trim()
          : null
      );
    };
    void loadApplication();
    return () => {
      cancelled = true;
    };
  }, [isReadOnlyMode, applicationId]);

  useEffect(() => {
    if (!isReadOnlyMode || !applicationId || !projectId) {
      setApplicationAccessState("granted");
      return;
    }
    if (!projectData || !signingApplicationLoaded || !authUserId) return;

    const data = signingApplicationRow;
    if (!data) {
      setApplicationAccessState("denied");
      return;
    }

    const applicants = projectData.applicant_details?.applicants ?? [];
    const granted = canUserAccessApplication({
      authUserId,
      project: projectData,
      applicants,
      permissionType: selectedApplication || data.permission_type || "",
    });
    setApplicationAccessState(granted ? "granted" : "denied");
  }, [
    isReadOnlyMode,
    applicationId,
    projectId,
    projectData,
    selectedApplication,
    signingApplicationRow,
    signingApplicationLoaded,
    authUserId,
  ]);

  const handleAccessDeniedLogout = async () => {
    const returnPath =
      typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}`
        : "/userdashboard";
    try {
      await supabase.auth.signOut({ scope: "global" });
      ["consultantId", "consultantUserId", "consultantType", "userMetadata"].forEach(
        (key) => localStorage.removeItem(key)
      );
      sessionStorage.clear();
    } catch (err) {
      console.error("Logout failed:", err);
    }
    router.replace(`/login?returnUrl=${encodeURIComponent(returnPath)}`);
  };

  useEffect(() => {
    if (!isReadOnlyMode || !applicationId) {
      setAuthUserId(null);
      return;
    }
    let cancelled = false;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      const sessionUserId = data.session?.user?.id;
      if (sessionUserId) {
        setAuthUserId(sessionUserId);
        return;
      }
      const { data: userData, error } = await supabase.auth.getUser();
      if (cancelled) return;
      if (error || !userData.user?.id) {
        setAuthUserId(null);
        return;
      }
      setAuthUserId(userData.user.id);
    });
    return () => {
      cancelled = true;
    };
  }, [isReadOnlyMode, applicationId]);

  const mockSignAvailability = useMemo(
    () =>
      computeMockSignAvailability({
        templateType: previewTemplateType,
        authUserId,
        ownerSignedAt,
        architectSignedAt,
        projectData,
        projectRowUserId: projectData?.user_id,
      }),
    [
      previewTemplateType,
      authUserId,
      ownerSignedAt,
      architectSignedAt,
      projectData,
    ]
  );

  const principalApplicantLabel = useMemo(
    () => primaryApplicantLabelFromRoster(projectData?.applicant_details?.applicants),
    [projectData]
  );

  const mockSignMode = useMemo((): "owner_only" | "owner_and_architect" => {
    if (!isDualLetterType(previewTemplateType)) return "owner_only";
    const ownerSigned = Boolean(ownerSignedAt?.trim());
    const secondSigned = Boolean(architectSignedAt?.trim());
    const appointedId = resolveAppointedSecondSignerUserId(projectData, previewTemplateType);
    if (ownerSigned && !secondSigned && authUserId && sameUserId(authUserId, appointedId)) {
      return "owner_and_architect";
    }
    return "owner_only";
  }, [
    previewTemplateType,
    ownerSignedAt,
    architectSignedAt,
    projectData,
    authUserId,
  ]);

  useEffect(() => {
    if (!isReadOnlyMode || !isDualLetterType(previewTemplateType)) return;
    if (applicationWorkflowStage !== "in_process") return;
    if (!ownerSignedAt?.trim() || architectSignedAt?.trim()) return;
    const appointedId = resolveAppointedSecondSignerUserId(projectData, previewTemplateType);
    if (authUserId && sameUserId(authUserId, appointedId)) {
      setLetterVariant("acceptance");
      const acceptanceDoc = catalogDocuments.find((d) => d.letter_variant === "acceptance");
      if (acceptanceDoc) setSelectedCatalogDocumentId(acceptanceDoc.id);
    }
  }, [
    isReadOnlyMode,
    previewTemplateType,
    applicationWorkflowStage,
    ownerSignedAt,
    architectSignedAt,
    projectData,
    authUserId,
    catalogDocuments,
  ]);

  const mockSecondSignLabel = useMemo(
    () => mockSecondSignerLabel(previewTemplateType),
    [previewTemplateType]
  );

  /** Overlay library draft Save Plot (incl. DigiSatbara date) onto a project row for preview. */
  const withCatalogSavePlot = (
    row: PreviewProjectData | null
  ): PreviewProjectData | null => {
    if (!row) return null;
    return {
      ...row,
      save_plot_details: mergeSavePlotDetailsForCatalog(
        row.save_plot_details as Record<string, unknown> | null
      ) as PreviewProjectData["save_plot_details"],
    };
  };

  /** Returns the cached project row, loading it (direct select, then RPC) when missing. */
  const ensureProjectDataForPreview = async (): Promise<PreviewProjectData | null> => {
    if (!projectId) return null;

    const needsBuildingDetails =
      !projectData?.building_details ||
      !String(
        (projectData.building_details as { height?: unknown } | null | undefined)?.height ?? ""
      ).trim();

    if (projectData && !needsBuildingDetails) {
      return withCatalogSavePlot(projectData);
    }

    const coreSelect =
      "title,project_info,save_plot_details,building_details,applicant_details,user_id,architect_user_id,application_urls";
    const { data: directData } = await supabase
      .from("projects")
      .select(coreSelect)
      .eq("id", projectId)
      .single();
    if (directData) {
      const loaded = {
        ...(projectData || {}),
        ...(directData as PreviewProjectData),
      } as PreviewProjectData;
      setProjectData(loaded);
      return withCatalogSavePlot(loaded);
    }

    const { data: rpcData } = await supabase.rpc("get_project_for_preview", {
      p_project_id: projectId,
    });
    if (rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)) {
      const loaded = {
        ...(projectData || {}),
        ...(rpcData as PreviewProjectData),
      } as PreviewProjectData;
      // RPC may still omit building_details — pull it directly.
      if (
        !loaded.building_details ||
        !String((loaded.building_details as { height?: unknown })?.height ?? "").trim()
      ) {
        const { data: bdRow } = await supabase
          .from("projects")
          .select("building_details")
          .eq("id", projectId)
          .maybeSingle();
        if (bdRow?.building_details) {
          loaded.building_details =
            bdRow.building_details as PreviewProjectData["building_details"];
        }
      }
      setProjectData(loaded);
      return withCatalogSavePlot(loaded);
    }
    return projectData ? withCatalogSavePlot(projectData) : null;
  };

  /**
   * Shows the appointed consultant's already-uploaded license document.
   * Read-only: the URL comes from the consultant's auth metadata, nothing is generated or stored.
   */
  const loadLicensePreview = async (opts?: { keepModalOpen?: boolean; openModal?: boolean }) => {
    const keepModalOpen = opts?.keepModalOpen ?? false;
    const openModal = opts?.openModal ?? true;
    const requestId = ++previewLoadRequestRef.current;
    const stale = () => requestId !== previewLoadRequestRef.current;

    try {
      setPreviewError(null);
      setPreviewNotice(null);
      setSavePdfMessage(null);
      setSavePdfError(null);
      // A license is not a letter — never let the save/sign pipeline pick it up.
      setPreviewReadyForSave(false);
      setPdfSavedForCurrentPreview(false);
      setStoredSigningPdfUrl(null);
      previewPdfContextRef.current = null;

      setPreviewHtml(null);
      if (!keepModalOpen) {
        setPreviewUrl((prev) => {
          if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
          return null;
        });
      }

      setIsPreviewLoading(true);
      if (openModal) setPreviewOpen(true);

      const clearPreviewUrl = () =>
        setPreviewUrl((prev) => {
          if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
          return null;
        });

      const projectForPreview = await ensureProjectDataForPreview();
      if (stale()) return;
      if (!projectForPreview) {
        setPreviewError(
          "Project data could not be loaded. Confirm you have access to this project and try again."
        );
        return;
      }

      const lookupUserIds = pickConsultantLookupUserIdsFromProject(
        previewTemplateType,
        projectForPreview
      );
      if (lookupUserIds.length === 0) {
        clearPreviewUrl();
        setPreviewNotice("License not available.");
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (stale()) return;
      const token = sessionData.session?.access_token;
      let metadata: Record<string, unknown> | null = null;
      if (token) {
        const res = await fetch("/api/preview-consultant-metadata", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            access_token: token,
            consultant_lookup_user_ids: lookupUserIds,
          }),
        });
        if (res.ok) {
          const payload = (await res.json()) as { metadata?: unknown };
          if (stale()) return;
          if (payload.metadata && typeof payload.metadata === "object") {
            metadata = payload.metadata as Record<string, unknown>;
          }
        }
      }

      const licenseUrl = metadata
        ? templateTypeLicenseUrlKeys(previewTemplateType)
            .map((key) => String(metadata?.[key] ?? "").trim())
            .find(Boolean) ?? ""
        : "";

      if (!licenseUrl) {
        clearPreviewUrl();
        setPreviewNotice("License not available.");
        return;
      }

      if (stale()) return;
      setPreviewUrl((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return licenseUrl;
      });
    } catch (err) {
      if (stale()) return;
      setPreviewUrl((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return null;
      });
      setPreviewError(
        err instanceof Error ? err.message : "License could not be loaded."
      );
    } finally {
      if (!stale()) setIsPreviewLoading(false);
    }
  };

  const clearLetterPreviewHtmlCache = () => {
    previewHtmlCacheRef.current.clear();
    savePdfArtifactRef.current = null;
  };

  const applyCachedPreviewHtml = (entry: PreviewHtmlCacheEntry, openModal: boolean) => {
    previewPdfContextRef.current = {
      fields: entry.fields,
      templateType: entry.templateType,
      previewSource: entry.previewSource,
    };
    setPreviewError(null);
    setPreviewNotice(null);
    setPreviewDocKind("letter");
    setPreviewReadyForSave(true);
    setPreviewFieldMapping(entry.fieldMapping);
    setPreviewUrl((prev) => {
      if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
      return null;
    });
    setPreviewHtml(entry.html);
    setIsPreviewLoading(false);
    if (openModal) setPreviewOpen(true);
  };

  /** Point Download PDF at this letter only — never leave a sibling appointment/acceptance URL. */
  const syncStoredPdfDownloadForLetter = (
    templateType: TemplateType,
    variant: "appointment" | "acceptance",
    catalogDocumentId: string | null | undefined,
    urlsRaw?: unknown
  ) => {
    const raw =
      urlsRaw ??
      (projectData?.application_urls &&
      typeof projectData.application_urls === "object" &&
      !Array.isArray(projectData.application_urls)
        ? projectData.application_urls
        : undefined);
    const resolvedVariant = isDualLetterType(templateType) ? variant : "appointment";
    const storedUrl = raw
      ? getStoredApplicationPdfUrl(raw, templateType, resolvedVariant, catalogDocumentId)
      : null;
    if (storedUrl) {
      setStoredSigningPdfUrl(
        storedPdfUrlWithCacheBuster(storedUrl, {
          ownerSignedAt,
          architectSignedAt,
        })
      );
      setPdfSavedForCurrentPreview(true);
    } else {
      setStoredSigningPdfUrl(null);
      setPdfSavedForCurrentPreview(false);
    }
  };

  const loadPreviewContent = async (
    variant: "appointment" | "acceptance",
    opts?: {
      keepModalOpen?: boolean;
      resetSaveState?: boolean;
      catalogDocumentId?: string | null;
      /** When false, refresh preview state without opening the modal. */
      openModal?: boolean;
    }
  ) => {
    const keepModalOpen = opts?.keepModalOpen ?? false;
    const openModal = opts?.openModal ?? true;
    const resetSaveState = opts?.resetSaveState ?? !keepModalOpen;
    const resolvedCatalogDocumentId =
      opts?.catalogDocumentId !== undefined
        ? opts.catalogDocumentId
        : selectedCatalogDocumentId;
    const cacheKey = previewHtmlCacheKey(resolvedCatalogDocumentId, variant);
    const cachedEntry = previewHtmlCacheRef.current.get(cacheKey);
    const requestId = ++previewLoadRequestRef.current;
    const stale = () => requestId !== previewLoadRequestRef.current;

    try {
      setPreviewError(null);
      // Any letter load takes the dropdown out of the License selection.
      setPreviewDocKind("letter");
      setPreviewNotice(null);
      if (resetSaveState) {
        setSavePdfMessage(null);
        setSavePdfError(null);
        setPreviewReadyForSave(false);
        setPdfSavedForCurrentPreview(false);
        setStoredSigningPdfUrl(null);
        previewPdfContextRef.current = null;
      }

      if (!keepModalOpen) {
        setPreviewOpen(false);
        setPreviewHtml(null);
        setPreviewUrl((prev) => {
          if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
          return null;
        });
      }

      // Draft Appointment/Acceptance: never keep a post-save blob/PDF in the side
      // pane when (re)loading a tab — prefer live HTML so layout CSS is visible.
      const preferLiveDraftHtml =
        applicationWorkflowStage === "draft" && keepModalOpen;

      // Tab switch / side preview: show cached letter immediately (no loading flash).
      if (cachedEntry && keepModalOpen && !resetSaveState) {
        applyCachedPreviewHtml(cachedEntry, openModal);
        // Re-bind Download PDF to this document (cached HTML path used to keep the sibling URL).
        syncStoredPdfDownloadForLetter(
          cachedEntry.templateType,
          variant,
          resolvedCatalogDocumentId,
          projectData?.application_urls
        );
        // This request already invalidated in-flight loads via previewLoadRequestRef;
        // those stale finally-blocks will not clear loading — do it here.
        if (!stale()) setIsPreviewLoading(false);
        return;
      }

      if (preferLiveDraftHtml) {
        setPreviewUrl((prev) => {
          if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
          return null;
        });
      }

      setIsPreviewLoading(true);
      if (!keepModalOpen && openModal) setPreviewOpen(true);

      const projectForPreview = await ensureProjectDataForPreview();
      if (stale()) return;

      if (!projectForPreview) {
        setPreviewError(
          "Project data could not be loaded. Confirm you have access to this project and try again."
        );
        if (openModal) setPreviewOpen(true);
        return;
      }

      let workflowStageForPreview = applicationWorkflowStage;
      if (applicationId && !signingApplicationLoaded) {
        const { data: appRow } = await supabase
          .from("applications")
          .select("workflow_stage")
          .eq("id", applicationId)
          .maybeSingle();
        if (stale()) return;
        if (appRow?.workflow_stage != null && appRow.workflow_stage !== "") {
          workflowStageForPreview = normalizeApplicationWorkflowStage(
            String(appRow.workflow_stage)
          );
          setApplicationWorkflowStage(workflowStageForPreview);
        }
      }

      const knownCatalogDocumentEarly = pickCatalogDocument(catalogDocuments, {
        documentId: resolvedCatalogDocumentId,
        letterVariant: variant,
      });
      const [{ fields, previewSource, templateType, fieldMapping }, resolvedPlaceholders] =
        await Promise.all([
          buildApplicationPreviewContext({
            userMetadata,
            projectData: projectForPreview,
            selectedApplication,
            applicationNo,
            applicationCreatedAt,
            projectId,
            letterVariant: variant,
            catalogDocumentId: resolvedCatalogDocumentId,
            catalogDocument: knownCatalogDocumentEarly,
            fieldOverrides: letterFieldOverridesWithGridMeta(),
            // Letterheaded department forms (Document Checklist, etc.) need consultant
            // profile letterhead_url when letterhead_source is architect_or_ls / consultant.
            includeConsultantProfiles:
              catalogApplicationType?.category === "appointment_letter" ||
              Boolean(knownCatalogDocumentEarly?.show_letterhead),
          }),
          catalogApplicationType
            ? fetchResolvedPlaceholdersForApplication(
                catalogApplicationType.id,
                knownCatalogDocumentEarly?.id
              )
            : Promise.resolve(null),
        ]);
      if (stale()) return;

      const useStoredPdfPreview = shouldUseStoredPdfPreview(
        templateType,
        workflowStageForPreview
      );
      const previewStoredPdf = shouldPreviewStoredApplicationPdf(
        templateType,
        workflowStageForPreview,
        { ownerSignedAt, architectSignedAt }
      );

      if (useStoredPdfPreview && projectId) {
        // Prefer project seed / cached urls; signature timestamps already bust PDF cache.
        const raw = await fetchProjectApplicationUrls(projectId, projectForPreview.application_urls, {
          forceFresh: false,
        });
        if (stale()) return;
        const resolvedVariant = isDualLetterType(templateType) ? variant : "appointment";
        const savedPdfUrl = getStoredApplicationPdfUrl(
          raw,
          templateType,
          resolvedVariant,
          resolvedCatalogDocumentId
        );

        if (savedPdfUrl && previewStoredPdf) {
          const pdfUrl = storedPdfUrlWithCacheBuster(savedPdfUrl, {
            ownerSignedAt,
            architectSignedAt,
          });
          previewPdfContextRef.current = { fields, templateType, previewSource };
          setPdfSavedForCurrentPreview(true);
          setPreviewReadyForSave(true);
          setStoredSigningPdfUrl(pdfUrl);
          setPreviewHtml(null);
          setPreviewUrl((prev) => {
            if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
            return pdfUrl;
          });
          setPreviewFieldMapping(fieldMapping);
          if (openModal) setPreviewOpen(true);
          return;
        }

        if (workflowStageForPreview === "approved_verified") {
          setPreviewError(
            isDualLetterType(templateType)
              ? `No signed PDF on file for the ${resolvedVariant} letter.`
              : "No signed PDF on file for this application."
          );
          return;
        }
      }

      const resolvedPreviewVariant = isDualLetterType(templateType)
        ? variant
        : "appointment";
      const hasSignatureTimestamp = Boolean(
        ownerSignedAt?.trim() || architectSignedAt?.trim()
      );
      const urlsRawForQr =
        !projectId
          ? undefined
          : workflowStageForPreview === "draft" && !hasSignatureTimestamp
            ? projectForPreview.application_urls
            : await fetchProjectApplicationUrls(projectId, projectForPreview.application_urls, {
                // Only force-refresh when a signature may have rewritten Storage URLs.
                forceFresh:
                  workflowStageForPreview !== "draft" && hasSignatureTimestamp,
              });
      if (stale()) return;
      const qrKey = applicationUrlsKeyFor(templateType, {
        letterVariant: resolvedPreviewVariant,
        catalogDocumentId: resolvedCatalogDocumentId,
      });
      // Preview QR only when this document's PDF is already in Storage.
      // Predicted URLs 404 in draft — save flow still embeds the predicted URL in the PDF.
      const savedPdfUrlForQr = readApplicationUrlFromUrls(urlsRawForQr, qrKey);
      const storedPdfUrl = urlsRawForQr
        ? getStoredApplicationPdfUrl(
            urlsRawForQr,
            templateType,
            resolvedPreviewVariant,
            resolvedCatalogDocumentId
          )
        : null;
      if (storedPdfUrl) {
        const resolvedStoredUrl = storedPdfUrlWithCacheBuster(storedPdfUrl, {
          ownerSignedAt,
          architectSignedAt,
        });
        setStoredSigningPdfUrl(resolvedStoredUrl);
        if (previewStoredPdf) {
          previewPdfContextRef.current = { fields, templateType, previewSource };
          setPdfSavedForCurrentPreview(true);
          setPreviewReadyForSave(true);
          setPreviewHtml(null);
          setPreviewUrl((prev) => {
            if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
            return resolvedStoredUrl;
          });
          setPreviewFieldMapping(fieldMapping);
          if (openModal) setPreviewOpen(true);
          return;
        }
      }

      const { data: previewSessionData } = await supabase.auth.getSession();
      if (stale()) return;
      const previewAuthToken = previewSessionData.session?.access_token;

      const knownCatalogDocument = knownCatalogDocumentEarly;
      const activeHtmlSource: ApplicationPreviewSource = {
        ...previewSource,
        // Always pass the document key so Concession never inherits Architect's QR.
        // Omit savedPdfUrlForQr until this document's PDF exists (draft → no QR).
        applicationUrlsKey: qrKey,
        ...(savedPdfUrlForQr ? { savedPdfUrlForQr } : {}),
        ...(knownCatalogDocument ? { resolvedCatalogDocument: knownCatalogDocument } : {}),
        ...(resolvedPlaceholders
          ? {
              resolvedPlaceholders,
              resolvedApplicantType: catalogApplicantTypeForDocument(
                knownCatalogDocument,
                catalogApplicationType?.applicant_type ?? null
              ),
            }
          : {}),
      };

      let html = await generateApplicationPreviewHtml(
        fields,
        templateType,
        activeHtmlSource,
        previewAuthToken
      );
      if (stale()) return;

      const siblingVariant: "appointment" | "acceptance" =
        variant === "appointment" ? "acceptance" : "appointment";
      const siblingCatalogDoc = catalogDocuments.find(
        (d) => d.letter_variant === siblingVariant
      );
      const siblingCacheKey = previewHtmlCacheKey(
        siblingCatalogDoc?.id ?? null,
        siblingVariant
      );
      const shouldPrefetchSibling =
        workflowStageForPreview === "draft" &&
        Boolean(siblingCatalogDoc?.id) &&
        !previewHtmlCacheRef.current.has(siblingCacheKey) &&
        (catalogTypeIsAppointment || isDualLetterType(templateType));

      if (shouldPrefetchSibling && siblingCatalogDoc) {
        const siblingDocId = siblingCatalogDoc.id;
        const siblingCatalogTypeId = catalogApplicationType?.id;
        const siblingApplicantType = catalogApplicantTypeForDocument(
          siblingCatalogDoc,
          catalogApplicationType?.applicant_type ?? null
        );
        const includeConsultantProfiles =
          catalogApplicationType?.category === "appointment_letter";
        void (async () => {
          try {
            const siblingBuilt = await buildApplicationPreviewContext({
              userMetadata,
              projectData: projectForPreview,
              selectedApplication,
              applicationNo,
              applicationCreatedAt,
              projectId,
              letterVariant: siblingVariant,
              catalogDocumentId: siblingDocId,
              catalogDocument: siblingCatalogDoc,
              fieldOverrides: letterFieldOverridesWithGridMeta(),
              includeConsultantProfiles,
            });
            if (stale()) return;
            const siblingQrKey = applicationUrlsKeyFor(siblingBuilt.templateType, {
              letterVariant: siblingVariant,
              catalogDocumentId: siblingDocId,
            });
            const siblingSavedPdfUrlForQr = readApplicationUrlFromUrls(
              urlsRawForQr,
              siblingQrKey
            );
            const siblingPlaceholders = siblingCatalogTypeId
              ? await fetchResolvedPlaceholdersForApplication(
                  siblingCatalogTypeId,
                  siblingDocId
                )
              : null;
            if (stale()) return;
            const siblingHtml = await generateApplicationPreviewHtml(
              siblingBuilt.fields,
              siblingBuilt.templateType,
              {
                ...siblingBuilt.previewSource,
                applicationUrlsKey: siblingQrKey,
                ...(siblingSavedPdfUrlForQr
                  ? { savedPdfUrlForQr: siblingSavedPdfUrlForQr }
                  : {}),
                resolvedCatalogDocument: siblingCatalogDoc,
                ...(siblingPlaceholders
                  ? {
                      resolvedPlaceholders: siblingPlaceholders,
                      resolvedApplicantType: siblingApplicantType,
                    }
                  : {}),
              },
              previewAuthToken
            );
            if (stale() || !siblingHtml?.trim()) return;
            if (previewHtmlCacheRef.current.has(siblingCacheKey)) return;
            previewHtmlCacheRef.current.set(siblingCacheKey, {
              html: siblingHtml,
              fields: siblingBuilt.fields,
              templateType: siblingBuilt.templateType,
              previewSource: siblingBuilt.previewSource,
              fieldMapping: siblingBuilt.fieldMapping,
            });
          } catch (err) {
            console.warn("Sibling letter preview prefetch failed:", err);
          }
        })();
      }

      if (ownerSignedAt?.trim()) {
        html = injectMockOwnerSignatureIntoPreviewHtml(
          html,
          templateType,
          primaryApplicantLabelFromRoster(
            previewSource.projectData?.applicant_details?.applicants
          )
        );
      }
      if (
        architectSignedAt?.trim() &&
        (resolvedPreviewVariant === "acceptance" || templateType === "Architect")
      ) {
        html = injectMockConsultantSignatureIntoPreviewHtml(html, templateType);
      }

      if (!html || !html.trim()) {
        setPreviewError("Preview HTML was empty. Check that the template file exists under html/.");
        if (openModal) setPreviewOpen(true);
        return;
      }

      previewPdfContextRef.current = { fields, templateType, previewSource };
      previewHtmlCacheRef.current.set(cacheKey, {
        html,
        fields,
        templateType,
        previewSource,
        fieldMapping,
      });
      // Draft stage still stores a PDF on Save — treat that as saved so Preview
      // shows Download PDF instead of Print / Save as PDF.
      // Always re-bind (or clear) to THIS letter — switching Appointment ↔ Acceptance
      // must not leave the sibling PDF as the Download target.
      if (storedPdfUrl) {
        setPdfSavedForCurrentPreview(true);
        setStoredSigningPdfUrl(
          storedPdfUrlWithCacheBuster(storedPdfUrl, {
            ownerSignedAt,
            architectSignedAt,
          })
        );
      } else {
        setStoredSigningPdfUrl(null);
        setPdfSavedForCurrentPreview(false);
      }
      setPreviewReadyForSave(true);
      setPreviewUrl((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return null;
      });
      setPreviewHtml(html);
      setPreviewFieldMapping(fieldMapping);
      if (openModal) setPreviewOpen(true);
    } catch (error: unknown) {
      if (stale()) return;
      console.error("Preview generation failed:", error);
      const message = error instanceof Error ? error.message : "Failed to generate preview.";
      setPreviewError(message);
      if (openModal) setPreviewOpen(true);
    } finally {
      if (!stale()) setIsPreviewLoading(false);
    }
  };

  const handlePreview = async () => {
    const previewAlreadyLoaded =
      previewReadyKey === previewDocSelection &&
      Boolean(previewHtml || previewUrl) &&
      !previewError;
    if (previewAlreadyLoaded) {
      setPreviewOpen(true);
      return;
    }
    if (previewDocKind === "license") {
      await loadLicensePreview({ keepModalOpen: false });
      return;
    }
    await loadPreviewContent(letterVariant, {
      keepModalOpen: false,
      resetSaveState: true,
      catalogDocumentId: selectedCatalogDocumentId,
    });
  };

  const handleLetterVariantChange = (
    next: "appointment" | "acceptance",
    opts?: { force?: boolean; catalogDocumentId?: string | null }
  ) => {
    if (next === letterVariant && !opts?.force && !opts?.catalogDocumentId) return;
    setLetterVariant(next);
    const matchingId =
      opts?.catalogDocumentId ??
      catalogDocuments.find((d) => d.letter_variant === next)?.id ??
      null;
    if (matchingId) setSelectedCatalogDocumentId(matchingId);
  };

  const usingCatalogDocs = catalogDocumentsReady && catalogDocuments.length > 0;

  const previewDocumentOptions = useMemo(() => {
    if (!catalogDocumentsReady) {
      return [{ value: "", label: "Loading…" }];
    }
    if (catalogDocuments.length > 0) {
      const opts = catalogDocuments.map((doc) => ({
        value: doc.id,
        label: catalogDocumentOptionLabel(doc),
      }));
      if (catalogTypeIsAppointment) {
        opts.push({ value: LICENSE_PREVIEW_VALUE, label: "License" });
      }
      return opts;
    }
    const opts = [{ value: "appointment", label: "Appointment" }];
    if (isDualLetterType(previewTemplateType)) {
      opts.push({ value: "acceptance", label: "Acceptance" });
    }
    opts.push({ value: LICENSE_PREVIEW_VALUE, label: "License" });
    return opts;
  }, [
    catalogDocumentsReady,
    catalogDocuments,
    catalogTypeIsAppointment,
    previewTemplateType,
  ]);

  /** Dropdown selection spanning catalog documents and the consultant's license. */
  const previewDocSelection: string = !catalogDocumentsReady
    ? ""
    : previewDocKind === "license"
      ? LICENSE_PREVIEW_VALUE
      : usingCatalogDocs
        ? selectedCatalogDocumentId ?? ""
        : letterVariant;

  const documentPaneScrollRef = useRef<HTMLDivElement | null>(null);
  const detailsPaneScrollRef = useRef<HTMLDivElement | null>(null);
  const previewPaneScrollRef = useRef<HTMLDivElement | null>(null);
  const previewPaneHandleRef = useRef<ApplicationDocumentPreviewPaneHandle | null>(null);
  const [detailsPanePercent, setDetailsPanePercent] = useState(readStoredDetailsPanePercent);
  const [isResizingPanes, setIsResizingPanes] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(DETAILS_PANE_PERCENT_KEY, String(detailsPanePercent));
    } catch {
      // ignore quota / private-mode failures
    }
  }, [detailsPanePercent]);

  const handlePaneResizeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const container = documentPaneScrollRef.current;
    const handle = event.currentTarget;
    if (!container) return;

    const previousUserSelect = document.body.style.userSelect;
    const previousCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    setIsResizingPanes(true);

    // Delta-based resize so the grip stays under the pointer (no jump from grab offset).
    const startX = event.clientX;
    const startPercent = detailsPanePercent;
    const splitterWidth = handle.getBoundingClientRect().width;
    const availableWidth = Math.max(
      1,
      container.getBoundingClientRect().width - splitterWidth
    );

    handle.setPointerCapture(event.pointerId);

    let rafId = 0;
    let latestX = startX;
    let pendingPercent = startPercent;

    const applyResize = () => {
      rafId = 0;
      const deltaPercent = ((latestX - startX) / availableWidth) * 100;
      pendingPercent = clampDetailsPanePercent(startPercent + deltaPercent);
      // Update layout via CSS vars directly — avoids lag from re-rendering this page every move.
      container.style.setProperty("--details-pane-grow", String(pendingPercent));
      container.style.setProperty("--preview-pane-grow", String(100 - pendingPercent));
    };

    const onMove = (moveEvent: PointerEvent) => {
      latestX = moveEvent.clientX;
      if (rafId) return;
      rafId = window.requestAnimationFrame(applyResize);
    };

    const onUp = (upEvent: PointerEvent) => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      latestX = upEvent.clientX;
      applyResize();
      setDetailsPanePercent(pendingPercent);
      document.body.style.userSelect = previousUserSelect;
      document.body.style.cursor = previousCursor;
      setIsResizingPanes(false);
      if (handle.hasPointerCapture(upEvent.pointerId)) {
        handle.releasePointerCapture(upEvent.pointerId);
      }
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
    };

    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  };

  const handlePreviewDocSelectionChange = (next: string) => {
    if (next === previewDocSelection) return;
    if (next === LICENSE_PREVIEW_VALUE) {
      setPreviewDocKind("license");
      return;
    }
    const leavingLicense = previewDocKind === "license";
    setPreviewDocKind("letter");
    setPreviewNotice(null);

    const catalogDoc = catalogDocuments.find((d) => d.id === next);
    if (catalogDoc) {
      setSelectedCatalogDocumentId(catalogDoc.id);
      const nextVariant =
        catalogDoc.letter_variant === "acceptance" ? "acceptance" : "appointment";
      handleLetterVariantChange(nextVariant, {
        force: leavingLicense || nextVariant === letterVariant,
        catalogDocumentId: catalogDoc.id,
      });
      return;
    }

    if (next === "acceptance" || next === "appointment") {
      handleLetterVariantChange(next, { force: leavingLicense });
    }
  };

  // Sidebar “Sign application” auto-signs whatever the modal shows, so it must
  // always open the letter — never the license.
  openPreviewForSignRef.current = async () => {
    await loadPreviewContent(letterVariant, {
      keepModalOpen: false,
      resetSaveState: true,
      catalogDocumentId: selectedCatalogDocumentId,
    });
  };

  useEffect(() => {
    letterFieldOverridesRef.current = letterFieldOverrides;
  }, [letterFieldOverrides]);

  useEffect(() => {
    tokenGridRowCountsRef.current = tokenGridRowCounts;
  }, [tokenGridRowCounts]);

  useEffect(() => {
    tokenGridLayoutsRef.current = tokenGridLayouts;
  }, [tokenGridLayouts]);

  useEffect(() => {
    documentDraftsRef.current = documentDrafts;
  }, [documentDrafts]);

  /** Merge row counts + repeatable meta into the draft/override blob for persist + preview. */
  const letterFieldOverridesWithGridMeta = useCallback(
    (overrides?: Record<string, string> | null) => {
      const base = { ...(overrides ?? letterFieldOverridesRef.current) };
      delete base[TOKEN_GRID_ROW_COUNTS_DRAFT_KEY];
      delete base[TOKEN_GRID_REPEATABLE_META_DRAFT_KEY];
      const layouts = tokenGridLayoutsRef.current;
      const counts: Record<string, number> = { ...tokenGridRowCountsRef.current };
      for (const layout of layouts) {
        if (!layout.repeatable) continue;
        if (counts[layout.id] == null) {
          counts[layout.id] = repeatableGridMinRows(layout);
        } else {
          counts[layout.id] = visibleRepeatableGridRowCount(layout, counts);
        }
      }
      if (Object.keys(counts).length > 0) {
        base[TOKEN_GRID_ROW_COUNTS_DRAFT_KEY] =
          serializeTokenGridRowCountsDraft(counts);
      }
      const elevationLayout = layouts.find((layout) =>
        layout.rowPatterns?.some((pattern) => pattern?.includes("NOCAS_ELEV_"))
      );
      if (elevationLayout) {
        const rowCount = counts[elevationLayout.id] ?? elevationLayout.rowTokens.length;
        base[NOCAS_HIGHEST_ELEVATION_TOKEN] = highestNocasElevation(base, rowCount);
      }
      const metaJson = serializeTokenGridRepeatableMeta(layouts);
      if (metaJson !== "[]") {
        base[TOKEN_GRID_REPEATABLE_META_DRAFT_KEY] = metaJson;
      }
      return base;
    },
    []
  );

  useEffect(() => {
    if (!isReadOnlyMode || !applicationId) {
      setDocumentDrafts({});
      documentDraftsRef.current = {};
      setDocumentDraftsLoaded(false);
      return;
    }
    let cancelled = false;
    setDocumentDraftsLoaded(false);
    void (async () => {
      try {
        const rows = await fetchApplicationDocumentDrafts(applicationId);
        if (cancelled) return;
        const next: Record<string, ApplicationDocumentDraft> = {};
        for (const row of rows) {
          if (row.catalogDocumentId) next[row.catalogDocumentId] = row;
        }
        documentDraftsRef.current = next;
        setDocumentDrafts(next);
      } catch (err) {
        console.error("Failed to load application document drafts:", err);
        if (!cancelled) {
          documentDraftsRef.current = {};
          setDocumentDrafts({});
        }
      } finally {
        if (!cancelled) setDocumentDraftsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isReadOnlyMode, applicationId]);

  useEffect(() => {
    const docId = selectedCatalogDocumentId;
    const saved =
      docId && documentDraftsLoaded
        ? documentDraftsRef.current[docId]?.fieldValues ?? {}
        : {};
    const savedCounts = parseTokenGridRowCountsDraft(saved);
    const sessionCounts =
      docId && tokenGridRowCountsByDocRef.current[docId]
        ? tokenGridRowCountsByDocRef.current[docId]
        : {};
    const mergedCounts: Record<string, number> = { ...savedCounts };
    for (const [gridId, n] of Object.entries(sessionCounts)) {
      mergedCounts[gridId] = Math.max(mergedCounts[gridId] ?? 0, n);
    }
    const nextOverrides = { ...saved };
    if (Object.keys(mergedCounts).length > 0) {
      nextOverrides[TOKEN_GRID_ROW_COUNTS_DRAFT_KEY] =
        serializeTokenGridRowCountsDraft(mergedCounts);
    }
    letterFieldOverridesRef.current = nextOverrides;
    setLetterFieldOverrides(nextOverrides);
    tokenGridRowCountsRef.current = mergedCounts;
    setTokenGridRowCounts(mergedCounts);
    if (docId) {
      tokenGridRowCountsByDocRef.current[docId] = mergedCounts;
    }
    setDetailsFieldsDocumentLabel(null);
  }, [selectedCatalogDocumentId, selectedApplication, documentDraftsLoaded]);

  useEffect(() => {
    if (!isReadOnlyMode || !projectId || !projectData || !catalogDocumentsReady) return;
    if (!documentDraftsLoaded) return;
    let cancelled = false;
    setDetailsFieldsLoading(true);
    setDetailsFieldsError(null);
    void (async () => {
      try {
        const catalogType = catalogApplicationType;
        if (catalogType) {
          const variantDoc = pickCatalogDocument(catalogDocuments, {
            documentId: selectedCatalogDocumentId,
            letterVariant,
          });
          const [placeholders, templateHtml] = await Promise.all([
            fetchResolvedPlaceholdersForApplication(catalogType.id, variantDoc?.id),
            fetchCatalogTemplateHtmlForFields(variantDoc?.html),
          ]);
          const docPlaceholders = filterCatalogPlaceholdersUsedInTemplate(
            placeholders,
            templateHtml
          );
          const savePlotForCatalog = mergeSavePlotDetailsForCatalog(
            projectData.save_plot_details as Record<string, unknown> | null
          );
          let buildingDetailsForCatalog =
            (projectData.building_details as Record<string, unknown> | null | undefined) ?? null;
          if (
            !buildingDetailsForCatalog ||
            (typeof buildingDetailsForCatalog === "object" &&
              (!String(
                (buildingDetailsForCatalog as { height?: unknown }).height ?? ""
              ).trim() ||
                !String(
                  (buildingDetailsForCatalog as { buildingType?: unknown }).buildingType ?? ""
                ).trim() ||
                !String(
                  (buildingDetailsForCatalog as { grossConstructionArea?: unknown })
                    .grossConstructionArea ?? ""
                ).trim()))
          ) {
            const { data: bdRow } = await supabase
              .from("projects")
              .select("building_details")
              .eq("id", projectId)
              .maybeSingle();
            const fetched = (bdRow as { building_details?: Record<string, unknown> } | null)
              ?.building_details;
            if (fetched && typeof fetched === "object") {
              buildingDetailsForCatalog = fetched;
              setProjectData((prev) =>
                prev ? { ...prev, building_details: fetched as PreviewProjectData["building_details"] } : prev
              );
            }
          }
          if (
            !String(
              (buildingDetailsForCatalog as { height?: unknown } | null)?.height ?? ""
            ).trim()
          ) {
            const { data: rpcData } = await supabase.rpc("get_project_for_preview", {
              p_project_id: projectId,
            });
            const rpcDetails =
              rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)
                ? (rpcData as { building_details?: Record<string, unknown> }).building_details
                : null;
            if (rpcDetails && typeof rpcDetails === "object") {
              buildingDetailsForCatalog = rpcDetails;
            }
          }
          if (
            !String(
              (buildingDetailsForCatalog as { height?: unknown } | null)?.height ?? ""
            ).trim()
          ) {
            const { data: consultantRow } = await supabase.rpc(
              "get_project_by_id_for_consultant",
              { p_project_id: projectId }
            );
            const consultantDetails =
              consultantRow && typeof consultantRow === "object" && !Array.isArray(consultantRow)
                ? (consultantRow as { building_details?: Record<string, unknown> }).building_details
                : null;
            if (consultantDetails && typeof consultantDetails === "object") {
              buildingDetailsForCatalog = consultantDetails;
            }
          }
          const letterFieldApplicantDetails = projectData.applicant_details as
            | { applicants?: Record<string, unknown>[] }
            | null;
          // {{SALUTATION}} comes from raw_user_meta_data of the user linked to the project.
          let metadataSalutation = "";
          let metadataDesignation = "";
          const needsSalutation = docPlaceholders.some(
            (ph) => ph.id === "salutation" || ph.token === "{{SALUTATION}}"
          );
          const needsIdentificationDesignation =
            docPlaceholders.some(
              (ph) =>
                ph.id === "signatory_designation" || ph.token === "{{SIGNATORY_DESIGNATION}}"
            );
          const needsPersonalIdentificationFields = isPersonalIdentificationHtml(templateHtml);
          let personalIdentificationMeta: Record<string, unknown> | null = null;
          if (needsSalutation || needsIdentificationDesignation || needsPersonalIdentificationFields) {
            const projectUserId = String(projectData.user_id ?? "").trim();
            if (projectUserId) {
              const meta = await fetchRawUserMetadataFromApi(null, [projectUserId]);
              personalIdentificationMeta = unwrapUserMetaRecord(meta);
              if (needsSalutation) metadataSalutation = pickSalutationFromMeta(meta) || "";
              if (needsIdentificationDesignation) {
                const mappedDesignation = personalIdentificationDesignationFromMeta(
                  unwrapUserMetaRecord(meta)
                );
                metadataDesignation =
                  mappedDesignation === "Name of Person" &&
                  !templateHtml?.includes("PERSONAL IDENTIFICATION INFORMATION")
                    ? ""
                    : mappedDesignation;
              }
            }
          }
          let nocasSurveyorMeta: Record<string, unknown> | null = null;
          if (docPlaceholders.some((ph) => isNocasSurveyorToken(ph.token))) {
            const surveyor = findNocasSurveyorApplicant(letterFieldApplicantDetails?.applicants);
            const surveyorId = nocasSurveyorUserId(surveyor);
            if (surveyorId) {
              nocasSurveyorMeta = unwrapUserMetaRecord(
                await fetchRawUserMetadataFromApi(null, [surveyorId])
              );
            }
          }
          let nocasArchitectMeta: Record<string, unknown> | null = null;
          if (docPlaceholders.some((ph) => isNocasA1AuthToken(ph.token))) {
            const architect = findNocasArchitectApplicant(
              letterFieldApplicantDetails?.applicants
            );
            const architectId =
              nocasSurveyorUserId(architect) ||
              String(projectData.architect_user_id ?? "").trim();
            if (architectId) {
              nocasArchitectMeta = unwrapUserMetaRecord(
                await fetchRawUserMetadataFromApi(null, [architectId])
              );
            }
          }
          if (cancelled) return;
          const mapped = catalogPlaceholderFieldMap(
            docPlaceholders,
            {
              title: projectData.title,
              project_info: projectData.project_info as Record<string, unknown> | null,
              save_plot_details: savePlotForCatalog,
              building_details: buildingDetailsForCatalog,
              applicant_details: letterFieldApplicantDetails,
              consultant_coa_expiry:
                pickCoaExpiryFromMeta(userMetadata) ||
                pickCoaExpiryFromMeta(readLocalStoredUserMetadata()) ||
                null,
              consultant_lbs_expiry:
                pickLbsExpiryFromMeta(userMetadata) ||
                pickLbsExpiryFromMeta(readLocalStoredUserMetadata()) ||
                null,
              // Architect viewing Fire docs — profile contact fills CFO Tel / Email when roster omits phone.
              architect_email:
                pickConsultantEmailFromMeta(userMetadata) ||
                pickConsultantEmailFromMeta(readLocalStoredUserMetadata()) ||
                null,
              architect_mobile:
                pickConsultantMobileFromMeta(userMetadata) ||
                pickConsultantMobileFromMeta(readLocalStoredUserMetadata()) ||
                null,
              application_created_at: applicationCreatedAt,
              nocas_surveyor_meta: nocasSurveyorMeta,
              nocas_architect_meta: nocasArchitectMeta,
            },
            catalogApplicantTypeForDocument(
              variantDoc,
              catalogType.applicant_type
            )
          );
          const catalogHeight = String(
            (buildingDetailsForCatalog as { height?: unknown } | null)?.height ?? ""
          ).trim();
          if (catalogHeight) {
            mapped["{{HEIGHT_OF_BUILDING}}"] = catalogHeight;
            mapped.height_of_building = catalogHeight;
            mapped["{{BUILDING_HEIGHT}}"] = catalogHeight;
            const rise = fireBuildingRiseFromHeight(catalogHeight);
            if (rise) {
              mapped["{{FIRE_BUILDING_RISE}}"] = rise;
              mapped.fire_building_rise = rise;
            }
          }
          const occupancy = fireOccupancyGroupFromBuildingType(
            (buildingDetailsForCatalog as { buildingType?: unknown } | null)?.buildingType
          );
          if (occupancy) {
            mapped["{{FIRE_OCCUPANCY_GROUP}}"] = occupancy;
            mapped.fire_occupancy_group = occupancy;
          }
          const grossArea = fireGrossConstructionAreaSqm(
            buildingDetailsForCatalog as { grossConstructionArea?: unknown } | null
          );
          if (grossArea) {
            mapped["{{GROSS_BUILT_UP_AREA_SQM}}"] = grossArea;
            mapped.gross_built_up_area_sqm = grossArea;
            const scrutiny = fireFeeAmountFromGrossArea(grossArea, 15.9);
            const fireFee = fireFeeAmountFromGrossArea(grossArea, 159);
            if (scrutiny) mapped["{{SCRUTINY_FEE_AMOUNT}}"] = scrutiny;
            if (fireFee) mapped["{{FIRE_SERVICE_FEE_AMOUNT}}"] = fireFee;
          }
          if (
            metadataSalutation &&
            docPlaceholders.some((ph) => ph.id === "salutation" || ph.token === "{{SALUTATION}}")
          ) {
            mapped["{{SALUTATION}}"] = metadataSalutation;
          }
          if (metadataDesignation && needsIdentificationDesignation) {
            mapped["{{SIGNATORY_DESIGNATION}}"] = metadataDesignation;
          }
          if (needsPersonalIdentificationFields) {
            Object.assign(
              mapped,
              applyPersonalIdentificationFromApplicant(
                mapped,
                ownerApplicantRecordFromDetails(letterFieldApplicantDetails)
              )
            );
          }
          if (cancelled) return;
          const linkedPhotoUrl = String(
            personalIdentificationMeta?.authorized_signatory_photo_url ?? ""
          ).trim();
          setPiiPhotoCanUpload(
            needsPersonalIdentificationFields && !/^https?:\/\//i.test(linkedPhotoUrl)
          );
          setDetailsFieldsDocumentLabel(
            variantDoc ? catalogDocumentOptionLabel(variantDoc) : null
          );
          setParticularsTableLayout(parseCatalogParticularsTableLayout(templateHtml));
          const grids = parseCatalogTokenGridLayouts(templateHtml);
          tokenGridLayoutsRef.current = grids;
          setTokenGridLayouts(grids);
          setStrikeLayouts(parseCatalogStrikeLayouts(templateHtml));
          const mappedRows = buildCatalogLetterFieldRows(
            docPlaceholders,
            mapped,
            letterFieldOverridesRef.current,
            projectData.save_plot_details?.plotBelongsTo
          );
          setDetailsFieldRows(mappedRows);
          const valueMap: Record<string, string> = {
            ...mapped,
            ...letterFieldOverridesRef.current,
          };
          for (const row of mappedRows) {
            valueMap[row.token] = row.value;
            if (row.legacyToken) valueMap[row.legacyToken] = row.value;
          }
          const savedCounts = parseTokenGridRowCountsDraft(
            letterFieldOverridesRef.current
          );
          const liveCounts = tokenGridRowCountsRef.current;
          const nextCounts: Record<string, number> = {
            ...savedCounts,
            ...liveCounts,
          };
          for (const layout of grids) {
            if (!layout.repeatable) continue;
            const inferred = inferVisibleRepeatableRowCount(layout, valueMap);
            nextCounts[layout.id] = Math.max(
              repeatableGridMinRows(layout),
              savedCounts[layout.id] ?? 0,
              liveCounts[layout.id] ?? 0,
              inferred
            );
          }
          tokenGridRowCountsRef.current = nextCounts;
          setTokenGridRowCounts(nextCounts);
          if (selectedCatalogDocumentId) {
            const prevSession =
              tokenGridRowCountsByDocRef.current[selectedCatalogDocumentId] ?? {};
            const sessionMerged = { ...nextCounts };
            for (const [gridId, n] of Object.entries(prevSession)) {
              sessionMerged[gridId] = Math.max(sessionMerged[gridId] ?? 0, n);
            }
            for (const layout of grids) {
              if (!layout.repeatable) continue;
              sessionMerged[layout.id] = Math.max(
                repeatableGridMinRows(layout),
                sessionMerged[layout.id] ?? 0
              );
            }
            tokenGridRowCountsByDocRef.current[selectedCatalogDocumentId] =
              sessionMerged;
            tokenGridRowCountsRef.current = sessionMerged;
            setTokenGridRowCounts(sessionMerged);
          }
          // Keep counts in the override blob for the next draft/preview round-trip.
          letterFieldOverridesRef.current = letterFieldOverridesWithGridMeta(
            letterFieldOverridesRef.current
          );
          setLetterFieldOverrides(letterFieldOverridesRef.current);
          setDetailsFieldsFallbackRows([]);
          // Do not call loadPreviewContent here — it races the side-preview effect,
          // cancels in-flight requests, and can leave isPreviewLoading stuck true.
          // Unused repeatable rows are trimmed in /api/application-preview-html
          // (HTML parse fallback when client meta is not yet attached).
          return;
        }

        const ctx = await buildApplicationPreviewContext({
          userMetadata,
          projectData,
          selectedApplication,
          applicationNo,
          applicationCreatedAt,
          projectId,
          letterVariant,
          catalogDocumentId: selectedCatalogDocumentId,
          catalogDocument: pickCatalogDocument(catalogDocuments, {
            documentId: selectedCatalogDocumentId,
            letterVariant,
          }),
          fieldOverrides: letterFieldOverridesRef.current,
        });
        if (cancelled) return;
        setPiiPhotoCanUpload(false);
        setDetailsFieldsDocumentLabel(null);
        setParticularsTableLayout(null);
        setTokenGridLayouts([]);
        tokenGridLayoutsRef.current = [];
        setStrikeLayouts([]);
        tokenGridRowCountsRef.current = {};
        setTokenGridRowCounts({});
        setDetailsFieldRows([]);
        setDetailsFieldsFallbackRows(
          buildDetailsFieldRowsForUi(ctx.fieldMapping, ctx.templateType, ctx.previewSource)
        );
      } catch (err: unknown) {
        if (!cancelled) {
          const message =
            err instanceof Error ? err.message : "Failed to resolve application fields.";
          setDetailsFieldsError(message);
          setDetailsFieldsDocumentLabel(null);
          setParticularsTableLayout(null);
          setTokenGridLayouts([]);
          tokenGridLayoutsRef.current = [];
          setStrikeLayouts([]);
          tokenGridRowCountsRef.current = {};
          setTokenGridRowCounts({});
          setDetailsFieldRows([]);
          setDetailsFieldsFallbackRows([]);
        }
      } finally {
        if (!cancelled) {
          setDetailsFieldsLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    isReadOnlyMode,
    projectId,
    projectData,
    applicationCreatedAt,
    selectedApplication,
    applicationNo,
    userMetadata,
    letterVariant,
    selectedCatalogDocumentId,
    catalogDocumentsReady,
    catalogApplicationType,
    catalogDocuments,
    documentDraftsLoaded,
  ]);

  sidePreviewLoadRef.current = () => {
    if (!isReadOnlyMode || applicationAccessState !== "granted") return null;
    if (!catalogDocumentsReady || !projectId || !projectData) return null;
    if (!previewDocSelection) return null;
    if (previewDocSelection === LICENSE_PREVIEW_VALUE) {
      return loadLicensePreview({ keepModalOpen: true, openModal: false });
    }
    return loadPreviewContent(letterVariant, {
      keepModalOpen: true,
      resetSaveState: false,
      catalogDocumentId: selectedCatalogDocumentId,
      openModal: false,
    });
  };

  useEffect(() => {
    if (letterFieldsPreviewDebounceRef.current) {
      clearTimeout(letterFieldsPreviewDebounceRef.current);
      letterFieldsPreviewDebounceRef.current = null;
    }
    let cancelled = false;
    const key = previewDocSelection;
    setPreviewReadyKey(null);
    const pending = sidePreviewLoadRef.current();
    if (!pending) return;
    void pending.finally(() => {
      if (!cancelled) setPreviewReadyKey(key);
    });
    return () => {
      cancelled = true;
    };
  }, [
    isReadOnlyMode,
    applicationAccessState,
    catalogDocumentsReady,
    projectId,
    Boolean(projectData),
    previewDocSelection,
    letterVariant,
    selectedCatalogDocumentId,
  ]);

  const handlePersonalIdentificationPhotoUpload = async (file: File) => {
    if (!projectId) return;
    setPiiPhotoUploading(true);
    setPiiPhotoError(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        throw new Error("Please sign in again to add a photo.");
      }
      const body = new FormData();
      body.append("photo", file);
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/personal-identification-photo`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
          body,
        }
      );
      const payload = (await response.json().catch(() => null)) as {
        url?: string;
        error?: string;
      } | null;
      if (!response.ok || !payload?.url) {
        throw new Error(payload?.error || "Failed to upload photo.");
      }
      setPiiPhotoCanUpload(false);
      clearLetterPreviewHtmlCache();
      await loadPreviewContent(letterVariant, {
        keepModalOpen: true,
        resetSaveState: false,
        catalogDocumentId: selectedCatalogDocumentId,
        openModal: false,
      });
    } catch (error) {
      setPiiPhotoError(
        error instanceof Error ? error.message : "Failed to upload photo."
      );
    } finally {
      setPiiPhotoUploading(false);
    }
  };

  const schedulePreviewRefreshForLetterFields = () => {
    if (letterFieldsPreviewDebounceRef.current) {
      clearTimeout(letterFieldsPreviewDebounceRef.current);
    }
    letterFieldsPreviewDebounceRef.current = setTimeout(() => {
      if (previewDocKind === "license") return;
      void loadPreviewContent(letterVariant, {
        keepModalOpen: true,
        resetSaveState: false,
        catalogDocumentId: selectedCatalogDocumentId,
        openModal: previewOpen,
      });
    }, 300);
  };

  const rememberDocumentDraft = (draft: ApplicationDocumentDraft) => {
    const next = { ...documentDraftsRef.current, [draft.catalogDocumentId]: draft };
    documentDraftsRef.current = next;
    setDocumentDrafts(next);
  };

  const persistDocumentDraft = async (
    catalogDocumentId: string,
    status: "draft" | "saved",
    pdfPath: string | null,
    fieldValues: Record<string, string>
  ) => {
    if (!applicationId) throw new Error("Missing application.");
    await upsertApplicationDocumentDraft({
      applicationId,
      catalogDocumentId,
      fieldValues,
      status,
      pdfPath,
    });
    rememberDocumentDraft({
      applicationId,
      catalogDocumentId,
      fieldValues,
      status,
      pdfPath,
      updatedAt: new Date().toISOString(),
    });
  };

  /** Silent debounced upsert so row counts / letter fields survive across days. */
  const scheduleAutoPersistDocumentDraft = (catalogDocumentId: string) => {
    if (!applicationId || !isReadOnlyMode) return;
    if (applicationWorkflowStage !== "draft") return;
    if (autoDraftPersistTimerRef.current) {
      clearTimeout(autoDraftPersistTimerRef.current);
    }
    autoDraftPersistTimerRef.current = setTimeout(() => {
      autoDraftPersistTimerRef.current = null;
      const docId = catalogDocumentId;
      if (!docId || !applicationId) return;
      const existing = documentDraftsRef.current[docId];
      // Editing a previously saved PDF moves it back to draft (no pdf path).
      const wasSaved = existing?.status === "saved";
      void persistDocumentDraft(
        docId,
        "draft",
        wasSaved ? null : existing?.pdfPath ?? null,
        letterFieldOverridesWithGridMeta()
      ).catch((err) => {
        console.error("Auto-save document draft failed:", err);
      });
    }, 800);
  };

  const commitLetterFieldOverrides = (
    patch: Record<string, string>,
    rowUpdates?: Array<{ id: string; value: string }>
  ) => {
    // Keep row-count / layout meta inside the override blob so fields reload
    // and draft restore cannot wipe visible repeatable rows back to 1.
    const withMeta = letterFieldOverridesWithGridMeta({
      ...letterFieldOverridesRef.current,
      ...patch,
    });
    letterFieldOverridesRef.current = withMeta;
    setLetterFieldOverrides(withMeta);
    // Field edits make cached Appointment/Acceptance HTML stale.
    clearLetterPreviewHtmlCache();
    if (rowUpdates?.length) {
      setDetailsFieldRows((rows) =>
        rows.map((r) => {
          const hit = rowUpdates.find((u) => u.id === r.id);
          return hit ? { ...r, value: hit.value } : r;
        })
      );
    }
    const docId = selectedCatalogDocumentId;
    if (docId) {
      tokenGridRowCountsByDocRef.current[docId] = {
        ...tokenGridRowCountsRef.current,
      };
    }
    const existing = docId ? documentDraftsRef.current[docId] : undefined;
    // Always keep in-memory draft fieldValues (incl. row counts) so tab switches
    // restore the left pane — and debounce a DB upsert for next-day resume.
    if (docId && applicationId) {
      const wasSaved = existing?.status === "saved";
      rememberDocumentDraft({
        applicationId,
        catalogDocumentId: docId,
        fieldValues: withMeta,
        status: wasSaved ? "draft" : existing?.status ?? "draft",
        pdfPath: wasSaved ? null : existing?.pdfPath ?? null,
        updatedAt: new Date().toISOString(),
      });
      scheduleAutoPersistDocumentDraft(docId);
    }
    schedulePreviewRefreshForLetterFields();
  };

  const handleLetterFieldChange = (row: CatalogLetterFieldRow, nextValue: string) => {
    const patch: Record<string, string> = { [row.token]: nextValue };
    if (row.legacyToken) patch[row.legacyToken] = nextValue;
    commitLetterFieldOverrides(patch, [{ id: row.id, value: nextValue }]);
  };

  const commitTokenGridRowCounts = (nextCounts: Record<string, number>) => {
    tokenGridRowCountsRef.current = nextCounts;
    setTokenGridRowCounts(nextCounts);
    const docId = selectedCatalogDocumentId;
    if (docId) {
      tokenGridRowCountsByDocRef.current[docId] = { ...nextCounts };
    }
    commitLetterFieldOverrides({});
  };

  const handleAddRepeatableGridRow = (gridId: string) => {
    const layout = tokenGridLayouts.find((item) => item.id === gridId);
    const minRows = repeatableGridMinRows(layout);
    const current = Math.max(
      minRows,
      tokenGridRowCounts[gridId] ?? 0,
      tokenGridRowCountsRef.current[gridId] ?? 0
    );
    commitTokenGridRowCounts({
      ...tokenGridRowCountsRef.current,
      ...tokenGridRowCounts,
      [gridId]: current + 1,
    });
  };

  const handleDeleteRepeatableGridRow = (gridId: string, rowIndex0: number) => {
    const layout = tokenGridLayouts.find((item) => item.id === gridId);
    if (!layout?.repeatable) return;
    const minRows = repeatableGridMinRows(layout);
    const visibleCount = tokenGridRowCountsRef.current[gridId] ?? minRows;
    if (visibleCount <= minRows) return;
    const deletedIndex1 = rowIndex0 + 1;
    const shiftPatch = shiftRepeatableGridOverridesAfterDelete(
      layout,
      deletedIndex1,
      visibleCount,
      letterFieldOverridesRef.current
    );
    const nextCounts = {
      ...tokenGridRowCountsRef.current,
      [gridId]: visibleCount - 1,
    };
    tokenGridRowCountsRef.current = nextCounts;
    setTokenGridRowCounts(nextCounts);
    commitLetterFieldOverrides(shiftPatch);
  };

  /** Preview click on `{{TOKEN}}` / stamped value → open accordion + focus left input. */
  const focusLetterFieldFromPreviewToken = useCallback(
    (rawToken: string) => {
      const bare = rawToken.replace(/^\{\{|\}\}$/g, "").trim().toUpperCase();
      if (!bare) return;
      const token = `{{${bare}}}`;
      const matchesRow = (row: CatalogLetterFieldRow) => {
        const rowBare = row.token.replace(/^\{\{|\}\}$/g, "").toUpperCase();
        const legacyBare = (row.legacyToken || "").replace(/^\{\{|\}\}$/g, "").toUpperCase();
        return (
          row.token === token ||
          rowBare === bare ||
          legacyBare === bare ||
          row.legacyToken === token
        );
      };
      setOpenFieldSections((current) => {
        const next = { ...current };
        detailsFieldSections.forEach((section, index) => {
          if (section.rows.some(matchesRow)) {
            next[`${section.title}-${index}`] = true;
          }
        });
        return next;
      });
      setPendingFocusLetterToken(token);
    },
    [detailsFieldSections]
  );

  useEffect(() => {
    if (!pendingFocusLetterToken) return;
    const bare = pendingFocusLetterToken.replace(/^\{\{|\}\}$/g, "").toUpperCase();
    const token = pendingFocusLetterToken.startsWith("{{")
      ? pendingFocusLetterToken
      : `{{${bare}}}`;
    let cancelled = false;
    const tryFocus = () => {
      if (cancelled) return true;
      const candidates = Array.from(
        document.querySelectorAll(
          "input[data-letter-field-token], textarea[data-letter-field-token]"
        )
      ) as Array<HTMLInputElement | HTMLTextAreaElement>;
      const el =
        candidates.find((node) => {
          const attr = (node.getAttribute("data-letter-field-token") || "").trim();
          const attrBare = attr.replace(/^\{\{|\}\}$/g, "").toUpperCase();
          return attr === token || attrBare === bare;
        }) ?? null;
      if (!el) return false;
      try {
        el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      } catch {
        el.scrollIntoView();
      }
      try {
        el.focus({ preventScroll: true });
      } catch {
        el.focus();
      }
      if (typeof el.select === "function" && !el.readOnly) {
        try {
          el.select();
        } catch {
          /* ignore */
        }
      }
      setPendingFocusLetterToken(null);
      return true;
    };
    if (tryFocus()) return;
    const t1 = window.setTimeout(() => {
      if (tryFocus()) return;
      window.setTimeout(() => {
        if (!tryFocus()) setPendingFocusLetterToken(null);
      }, 250);
    }, 50);
    return () => {
      cancelled = true;
      window.clearTimeout(t1);
    };
  }, [pendingFocusLetterToken, openFieldSections, detailsFieldSections]);

  // Blob iframe `event.source` can be unreliable — also accept token clicks at page level.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "app-letter-token-click") return;
      const raw = String(event.data.token || "").trim();
      if (!raw) return;
      focusLetterFieldFromPreviewToken(raw);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [focusLetterFieldFromPreviewToken]);

  const handleMirrorRemarksChange = (
    remarksToken: string,
    nextValue: string,
    remarksRow: CatalogLetterFieldRow | null
  ) => {
    const patch: Record<string, string> = { [remarksToken]: nextValue };
    if (remarksRow?.legacyToken) patch[remarksRow.legacyToken] = nextValue;
    commitLetterFieldOverrides(
      patch,
      remarksRow ? [{ id: remarksRow.id, value: nextValue }] : undefined
    );
  };

  useEffect(() => {
    return () => {
      if (previewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (letterFieldsPreviewDebounceRef.current) {
        clearTimeout(letterFieldsPreviewDebounceRef.current);
      }
    };
  }, []);

  // Pre-load html2canvas/jsPDF and keep Chromium warm so Save/Re-save is faster on Vercel.
  useEffect(() => {
    if (!projectId) return;
    type IdleHandle = number;
    type IdleWindow = Window & {
      requestIdleCallback?: (cb: IdleRequestCallback, opts?: { timeout: number }) => IdleHandle;
      cancelIdleCallback?: (handle: IdleHandle) => void;
    };
    const w = window as IdleWindow;
    const handle = w.requestIdleCallback
      ? w.requestIdleCallback(() => prewarmPreviewPdfRuntime(), { timeout: 2000 })
      : (window.setTimeout(prewarmPreviewPdfRuntime, 800) as unknown as IdleHandle);
    return () => {
      if (w.cancelIdleCallback) w.cancelIdleCallback(handle);
      else window.clearTimeout(handle as unknown as number);
    };
  }, [projectId]);

  // Re-warm Chromium when the letter is ready to Save (Fluid instances go idle quickly).
  useEffect(() => {
    if (!previewReadyForSave || !projectId) return;
    const t = window.setTimeout(() => prewarmPreviewPdfRuntime(), 300);
    return () => window.clearTimeout(t);
  }, [previewReadyForSave, projectId, selectedCatalogDocumentId]);

  const handleMockSignComplete = async () => {
    if (!projectId) {
      setSavePdfError("Missing project. Open Application Details from your dashboard with a project selected.");
      return;
    }
    if (signInFlightRef.current || isSigningPdf) {
      return;
    }
    signInFlightRef.current = true;

    let resolvedApplicationId = applicationId;
    if (!resolvedApplicationId?.trim() && selectedApplication) {
      const { data: appLookup } = await supabase
        .from("applications")
        .select("id")
        .eq("project_id", projectId)
        .eq("permission_type", selectedApplication)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (appLookup?.id) resolvedApplicationId = appLookup.id;
    }

    if (!resolvedApplicationId?.trim()) {
      setSavePdfError(
        "Missing application id. Use Application Details from the user dashboard (application number link) so signing can update your application."
      );
      signInFlightRef.current = false;
      return;
    }

    const ctx = previewPdfContextRef.current;
    if (!ctx) {
      setSavePdfError("Preview context is missing. Close the preview and open Preview again.");
      signInFlightRef.current = false;
      return;
    }

    setIsSigningPdf(true);
    setSavePdfMessage(null);
    setSavePdfError(null);
    setSidebarPdfStatus(null);

    try {
      const {
        data: { user: authUser },
        error: authUserErr,
      } = await supabase.auth.getUser();
      if (authUserErr || !authUser?.id) {
        throw new Error("Not signed in. Please log in again.");
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const authToken = sessionData.session?.access_token;
      if (!authToken) {
        throw new Error("Missing session token. Please log in again.");
      }

      const { data: appSignRow, error: appSignErr } = await fetchApplicationForSigning(
        resolvedApplicationId
      );
      if (appSignErr || !appSignRow) {
        throw new Error("Could not load application signing state.");
      }

      let projectRowUserId: string | null =
        typeof projectData?.user_id === "string" ? projectData.user_id : null;
      const hasDualLetters = isDualLetterType(ctx.templateType);
      let appointedSecondId = resolveAppointedSecondSignerUserId(projectData, ctx.templateType);

      if (!projectRowUserId || (hasDualLetters && !appointedSecondId)) {
        const { data: rpcProj } = await supabase.rpc("get_project_for_preview", {
          p_project_id: projectId,
        });
        if (rpcProj && typeof rpcProj === "object" && !Array.isArray(rpcProj)) {
          const rp = rpcProj as PreviewProjectData;
          if (!projectRowUserId && typeof rp.user_id === "string") projectRowUserId = rp.user_id;
          if (!projectData) setProjectData(rp);
          appointedSecondId = resolveAppointedSecondSignerUserId(rp, ctx.templateType) ?? appointedSecondId;
        } else {
          const { data: projSignRow, error: projSignErr } = await supabase
            .from("projects")
            .select("user_id, architect_user_id")
            .eq("id", projectId)
            .single();
          if (projSignErr || !projSignRow) {
            throw new Error("Could not load project for signing permissions.");
          }
          projectRowUserId =
            typeof projSignRow.user_id === "string" ? projSignRow.user_id : projectRowUserId;
          if (!projectData) {
            setProjectData({
              user_id: projSignRow.user_id,
              architect_user_id: projSignRow.architect_user_id,
            } as PreviewProjectData);
          }
          appointedSecondId =
            resolveAppointedSecondSignerUserId(projectData, ctx.templateType) ?? appointedSecondId;
        }
      }

      const ownerSignedAt =
        typeof appSignRow.owner_signed_at === "string" && appSignRow.owner_signed_at.trim().length > 0
          ? appSignRow.owner_signed_at
          : null;
      const architectSignedAt =
        typeof appSignRow.architect_signed_at === "string" &&
        appSignRow.architect_signed_at.trim().length > 0
          ? appSignRow.architect_signed_at
          : null;
      const ownerSigned = Boolean(ownerSignedAt);
      const architectSigned = Boolean(architectSignedAt);
      const ownerSignerIds = collectOwnerSignerUserIds(projectData, projectRowUserId);

      const uid = authUser.id;
      const secondRoleLabel =
        ctx.templateType === "Architect"
          ? "architect"
          : mockSecondSignerLabel(ctx.templateType).toLowerCase();

      if (hasDualLetters && ownerSigned && architectSigned) {
        throw new Error("This application is already fully signed.");
      }

      const mockSignRole: ApplicationSignRole =
        hasDualLetters &&
        !architectSigned &&
        sameUserId(uid, appointedSecondId) &&
        (!isAnySameUserId(uid, ownerSignerIds) || ownerSigned)
          ? "consultant"
          : "owner";

      if (mockSignRole === "owner") {
        if (ownerSigned) {
          setSavePdfMessage("The owner signature is already saved.");
          signInFlightRef.current = false;
          setIsSigningPdf(false);
          return;
        }
        const onBehalfAllowed = canArchitectSignOnBehalfOfOwner({
          templateType: ctx.templateType,
          authUserId: uid,
          ownerSigned,
          projectData,
          projectRowUserId,
          appointedSecondId,
        });
        if (!onBehalfAllowed && !isAnySameUserId(uid, ownerSignerIds)) {
          throw new Error("Only the project owner can sign as Owner.");
        }
      } else {
        if (architectSigned) {
          setSavePdfMessage(`The ${secondRoleLabel} signature is already saved.`);
          signInFlightRef.current = false;
          setIsSigningPdf(false);
          return;
        }
        if (!appointedSecondId?.trim()) {
          throw new Error(
            `This project has no appointed ${secondRoleLabel}. Add them on Applicant Details before signing.`
          );
        }
        if (!sameUserId(uid, appointedSecondId)) {
          throw new Error(
            `Only the appointed ${secondRoleLabel} can sign as ${secondRoleLabel}.`
          );
        }
      }

      let publicUrl: string | null = null;

      // When the same person is both project owner and the appointed architect,
      // sign both steps in one pass to save time.
      const canSignBoth =
        hasDualLetters &&
        !ownerSigned &&
        Boolean(appointedSecondId) &&
        sameUserId(uid, appointedSecondId) &&
        isAnySameUserId(uid, ownerSignerIds);

      let projectForPdf = projectData;
      if (
        !projectForPdf?.applicant_details ||
        (hasDualLetters && ctx.templateType === "Architect" && !projectForPdf?.architect_user_id)
      ) {
        const coreSelect =
          "title,project_info,save_plot_details,building_details,applicant_details,user_id,architect_user_id,application_urls";
        const { data: directData } = await supabase
          .from("projects")
          .select(coreSelect)
          .eq("id", projectId)
          .single();
        if (directData) {
          projectForPdf = directData as PreviewProjectData;
          setProjectData(projectForPdf);
        } else {
          const { data: rpcData } = await supabase.rpc("get_project_for_preview", {
            p_project_id: projectId,
          });
          if (rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)) {
            projectForPdf = rpcData as PreviewProjectData;
            setProjectData(projectForPdf);
          }
        }
      }

      const previewBase: BuildApplicationPreviewContextInput = {
        userMetadata,
        projectData: projectForPdf,
        selectedApplication,
        applicationNo,
        applicationCreatedAt,
        projectId,
      };

      if (hasDualLetters) {
        const consultantSigning = mockSignRole === "consultant";
        const consultantDualAppointment =
          consultantSigning && consultantSignsThisAppointment(ctx.templateType);
        setSidebarPdfStatus(
          consultantDualAppointment
            ? "Signing acceptance & appointment…"
            : consultantSigning
              ? "Signing acceptance letter…"
              : "Signing appointment & acceptance…"
        );
        const { appointmentUrl } = await persistDualLetterPdfs(
          previewBase,
          ctx.templateType,
          {
            owner: true,
            consultant: consultantSigning || canSignBoth,
          },
          { token: authToken, userId: authUser.id },
          consultantDualAppointment
            ? undefined
            : { acceptanceOnly: consultantSigning },
          {
            fields: ctx.fields,
            templateType: ctx.templateType,
            previewSource: ctx.previewSource,
          }
        );
        publicUrl = appointmentUrl;
        setSidebarPdfStatus(null);

        const nowIso = new Date().toISOString();

        if (!ownerSigned && mockSignRole === "owner") {
          const onBehalfOwner =
            canArchitectSignOnBehalfOfOwner({
              templateType: ctx.templateType,
              authUserId: uid,
              ownerSigned,
              projectData,
              projectRowUserId,
              appointedSecondId,
            }) && !isAnySameUserId(uid, ownerSignerIds);
          const ownerSignedById = onBehalfOwner
            ? ownerSignerIds.find((id) => id.trim()) || projectRowUserId || uid
            : uid;
          const signingPatch = canSignBoth
            ? {
                owner_signed_at: nowIso,
                owner_signed_by: uid,
                architect_signed_at: nowIso,
                architect_signed_by: uid,
                workflow_stage: "in_process",
              }
            : {
                owner_signed_at: nowIso,
                owner_signed_by: ownerSignedById,
                workflow_stage: "in_process",
              };

          let recordOk = false;
          let recordErr: Error | null = null;
          if (onBehalfOwner && !canSignBoth && signingPatch.owner_signed_at) {
            const onBehalfRes = await fetch(
              `/api/applications/${encodeURIComponent(resolvedApplicationId)}/sign-on-behalf-owner`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${authToken}`,
                },
                body: JSON.stringify({
                  owner_signed_at: signingPatch.owner_signed_at,
                  owner_signed_by: signingPatch.owner_signed_by,
                  workflow_stage: signingPatch.workflow_stage,
                }),
              }
            );
            const onBehalfData = (await onBehalfRes.json().catch(() => ({}))) as {
              ok?: boolean;
              error?: string;
            };
            if (onBehalfRes.ok && onBehalfData.ok !== false) {
              recordOk = true;
            } else {
              const { ok, error: updErr } = await updateApplicationForSigning(
                resolvedApplicationId,
                uid,
                signingPatch
              );
              recordOk = ok;
              recordErr = ok
                ? null
                : updErr ||
                  new Error(onBehalfData.error || "On-behalf owner signature could not be recorded.");
            }
          } else {
            const { ok, error: updErr } = await updateApplicationForSigning(
              resolvedApplicationId,
              uid,
              signingPatch
            );
            recordOk = ok;
            recordErr = updErr;
          }
          if (recordErr || !recordOk) {
            console.error("Failed to record signature:", recordErr);
            throw new Error("PDF saved but signature could not be recorded (check permissions).");
          }

          if (canSignBoth) {
            setApplicationWorkflowStage("in_process");
            setOwnerSignedAt(nowIso);
            setArchitectSignedAt(nowIso);
            if (resolvedApplicationId) fireApplicationNotification(resolvedApplicationId, "in_process");
          } else {
            setApplicationWorkflowStage("in_process");
            setOwnerSignedAt(nowIso);
            if (resolvedApplicationId) fireApplicationNotification(resolvedApplicationId, "in_process");
          }
          setPdfSavedForCurrentPreview(true);
          setSavePdfMessage(null);
          if (previewUrl?.startsWith("blob:")) {
            URL.revokeObjectURL(previewUrl);
          }
          if (publicUrl) {
            setPreviewUrl(publicUrl);
            setPreviewHtml(null);
          }
          setPreviewOpen(false);
          const deptOwner =
            typeof appSignRow.department === "string" ? appSignRow.department.trim() : "";
          const dashboardUrlOwner =
            deptOwner.length > 0
              ? `/userdashboard?department=${encodeURIComponent(deptOwner)}`
              : "/userdashboard";
          setPendingDashboardUrl(dashboardUrlOwner);
          setSaveSuccessDialogOpen(true);
          return;
        }

        if (consultantSigning) {
          const { ok, error: updErr } = await updateApplicationForSigning(resolvedApplicationId, uid, {
            architect_signed_at: nowIso,
            architect_signed_by: uid,
            workflow_stage: "in_process",
          });
          if (updErr || !ok) {
            console.error("Failed to record consultant signature / stage:", updErr);
            throw new Error(
              "Signed PDF was saved, but the consultant signature could not be recorded (check permissions)."
            );
          }
          setApplicationWorkflowStage("in_process");
          setArchitectSignedAt(nowIso);
          if (resolvedApplicationId) fireApplicationNotification(resolvedApplicationId, "in_process");
          setPdfSavedForCurrentPreview(true);
          setSavePdfMessage(null);
          if (previewUrl?.startsWith("blob:")) {
            URL.revokeObjectURL(previewUrl);
          }
          if (publicUrl) {
            setPreviewUrl(publicUrl);
            setPreviewHtml(null);
          }
          const dept =
            typeof appSignRow.department === "string" ? appSignRow.department.trim() : "";
          const dashboardUrl =
            dept.length > 0
              ? `/userdashboard?department=${encodeURIComponent(dept)}`
              : "/userdashboard";
          setPendingDashboardUrl(dashboardUrl);
          setPreviewOpen(false);
          setSaveSuccessDialogOpen(true);
          if (!publicUrl && projectId) {
            const { data: urlsRow } = await supabase
              .from("projects")
              .select("application_urls")
              .eq("id", projectId)
              .maybeSingle();
            const raw = urlsRow?.application_urls;
            const urlsKey = applicationUrlsKeyFor(ctx.templateType, {
              letterVariant: "appointment",
              catalogDocumentId:
                ctx.previewSource.catalogDocumentId ?? selectedCatalogDocumentId,
            });
            const entry =
              raw && typeof raw === "object" && !Array.isArray(raw)
                ? (raw as Record<string, unknown>)[urlsKey]
                : undefined;
            const fallback =
              typeof entry === "string" && entry.trim().length > 0 ? entry.trim() : null;
            if (fallback) {
              setPreviewUrl(fallback);
              setPreviewHtml(null);
            }
          }
          return;
        }
      } else {
        setSidebarPdfStatus("Signing application…");
        const signUrlsKey = applicationUrlsKeyFor(ctx.templateType, {
          letterVariant: "appointment",
          catalogDocumentId:
            ctx.previewSource.catalogDocumentId ?? selectedCatalogDocumentId,
        });
        const signSavedAt = formatSavedApplicationTimestamp();
        const savedPdfUrlForQr = await plannedSavedApplicationPdfPublicUrl(
          projectId,
          signUrlsKey,
          signSavedAt
        );
        let signHtml = await generateApplicationPreviewHtml(
          ctx.fields,
          ctx.templateType,
          {
            ...ctx.previewSource,
            applicationUrlsKey: signUrlsKey,
            savedPdfUrlForQr,
          },
          authToken
        );
        signHtml = injectMockOwnerSignatureIntoPreviewHtml(
          signHtml,
          ctx.templateType,
          primaryApplicantLabelFromRoster(
            ctx.previewSource.projectData?.applicant_details?.applicants
          )
        );
        const signedBlob = await generateApplicationPreviewPdfFromHtml(signHtml, ctx.templateType);
        const uploaded = await submitSavedApplicationPdfs({
          projectId,
          templateType: ctx.templateType,
          authToken,
          authUserId: authUser.id,
          appointmentBlob: signedBlob,
          applicationUrlsKey: signUrlsKey,
          savedAt: signSavedAt,
        });
        publicUrl = uploaded.publicUrl ?? null;
        setSidebarPdfStatus(null);
      }

      if (hasDualLetters) {
        return;
      }

      const nowIso = new Date().toISOString();
      const { ok: signedOk, error: stageErr } = await updateApplicationForSigning(
        resolvedApplicationId,
        uid,
        {
          owner_signed_at: nowIso,
          owner_signed_by: uid,
          workflow_stage: "in_process",
        }
      );

      if (stageErr || !signedOk) {
        console.error("Failed to update application workflow_stage:", stageErr);
        setSavePdfError(
          "Signed PDF was saved, but the owner signature could not be recorded (check permissions)."
        );
        return;
      }

      setApplicationWorkflowStage("in_process");
      setOwnerSignedAt(nowIso);
      if (applicationId) fireApplicationNotification(applicationId, "in_process");
      setPdfSavedForCurrentPreview(true);
      setSavePdfMessage(null);

      if (previewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
      if (publicUrl) {
        setPreviewUrl(publicUrl);
        setPreviewHtml(null);
      }

      const dept =
        typeof appSignRow.department === "string" ? appSignRow.department.trim() : "";
      const dashboardUrl =
        dept.length > 0
          ? `/userdashboard?department=${encodeURIComponent(dept)}`
          : "/userdashboard";
      setPendingDashboardUrl(dashboardUrl);
      setPreviewOpen(false);
      setSaveSuccessDialogOpen(true);

      if (!publicUrl && projectId) {
        const { data: urlsRow } = await supabase
          .from("projects")
          .select("application_urls")
          .eq("id", projectId)
          .maybeSingle();
        const raw = urlsRow?.application_urls;
        const urlsKey = applicationUrlsKeyFor(ctx.templateType, {
          letterVariant: "appointment",
          catalogDocumentId:
            ctx.previewSource.catalogDocumentId ?? selectedCatalogDocumentId,
        });
        const entry =
          raw && typeof raw === "object" && !Array.isArray(raw)
            ? (raw as Record<string, unknown>)[urlsKey]
            : undefined;
        const fallback =
          typeof entry === "string" && entry.trim().length > 0 ? entry.trim() : null;
        if (fallback) {
          setPreviewUrl(fallback);
          setPreviewHtml(null);
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to save signed PDF.";
      setSavePdfError(message);
    } finally {
      signInFlightRef.current = false;
      setIsSigningPdf(false);
      setSidebarPdfStatus(null);
    }
  };

  /** Sign silently (no preview modal): build context then run the signing pipeline. */
  const handleSignDirectly = async (opts?: {
    onBehalfOfOwner?: boolean;
    role?: ApplicationSignRole;
  }) => {
    if (!projectId) {
      setSavePdfError("Missing project. Open Application Details from your dashboard with a project selected.");
      return;
    }
    if (signInFlightRef.current || isSigningPdf) {
      return;
    }
    const onBehalfOfOwner = Boolean(opts?.onBehalfOfOwner);
    const requestedRole: ApplicationSignRole = opts?.role === "consultant" ? "consultant" : "owner";
    signInFlightRef.current = true;
    setIsSigningPdf(true);
    setSavePdfError(null);
    setSavePdfMessage(null);

    let resolvedApplicationId = applicationId;
    try {
      let projectForSign = projectData;
      if (!projectForSign) {
        const coreSelect =
          "title,project_info,save_plot_details,building_details,applicant_details,user_id,architect_user_id,application_urls";
        const { data: directData } = await supabase
          .from("projects")
          .select(coreSelect)
          .eq("id", projectId)
          .single();
        if (directData) {
          projectForSign = directData as PreviewProjectData;
          setProjectData(projectForSign);
        } else {
          const { data: rpcData } = await supabase.rpc("get_project_for_preview", {
            p_project_id: projectId,
          });
          if (rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)) {
            projectForSign = rpcData as PreviewProjectData;
            setProjectData(projectForSign);
          }
        }
      }
      if (!projectForSign) {
        throw new Error("Project data could not be loaded.");
      }

      resolvedApplicationId = applicationId;
      if (!resolvedApplicationId?.trim() && selectedApplication) {
        const { data: appLookup } = await supabase
          .from("applications")
          .select("id")
          .eq("project_id", projectId)
          .eq("permission_type", selectedApplication)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (appLookup?.id) resolvedApplicationId = appLookup.id;
      }
      if (!resolvedApplicationId?.trim()) {
        throw new Error(
          "Missing application id. Use Application Details from the user dashboard (application number link)."
        );
      }

      const {
        data: { user: authUser },
        error: authUserErr,
      } = await supabase.auth.getUser();
      if (authUserErr || !authUser?.id) {
        throw new Error("Not signed in. Please log in again.");
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const authToken = sessionData.session?.access_token;
      if (!authToken) throw new Error("Missing session token. Please log in again.");

      const { data: appSignRow, error: appSignErr } = await fetchApplicationForSigning(
        resolvedApplicationId
      );
      if (appSignErr || !appSignRow) {
        throw new Error("Could not load application signing state.");
      }

      const templateTypeForSign = mapSelectedApplicationToTemplate(selectedApplication);
      const isDualForSign = isDualLetterType(templateTypeForSign);
      const ownerAlreadySignedForContext =
        typeof appSignRow.owner_signed_at === "string" &&
        appSignRow.owner_signed_at.trim().length > 0;
      const signRole: ApplicationSignRole =
        isDualForSign && requestedRole === "consultant" ? "consultant" : "owner";
      const signingLetterVariant: "appointment" | "acceptance" =
        isDualForSign && signRole === "consultant" ? "acceptance" : "appointment";

      const previewBase: BuildApplicationPreviewContextInput = {
        userMetadata,
        projectData: projectForSign,
        selectedApplication,
        applicationNo,
        applicationCreatedAt,
        projectId,
        fieldOverrides: letterFieldOverridesWithGridMeta(),
      };

      const { fields, previewSource, templateType } = await buildApplicationPreviewContext({
        ...previewBase,
        letterVariant: signingLetterVariant,
        catalogDocumentId: isDualForSign ? undefined : selectedCatalogDocumentId,
      });

      previewPdfContextRef.current = { fields, templateType, previewSource };

      const ctx = previewPdfContextRef.current;
      let urlsRaw: unknown = projectForSign.application_urls;
      if (projectId) {
        const { data: urlsRow } = await supabase
          .from("projects")
          .select("application_urls")
          .eq("id", projectId)
          .maybeSingle();
        urlsRaw = urlsRow?.application_urls ?? urlsRaw;
      }

      const ownerSignedAtRow =
        typeof appSignRow.owner_signed_at === "string" && appSignRow.owner_signed_at.trim().length > 0
          ? appSignRow.owner_signed_at
          : null;
      const architectSignedAtRow =
        typeof appSignRow.architect_signed_at === "string" &&
        appSignRow.architect_signed_at.trim().length > 0
          ? appSignRow.architect_signed_at
          : null;
      const appointedSecondId = resolveAppointedSecondSignerUserId(
        projectForSign,
        ctx.templateType
      );
      const permission = checkDirectSignPermissions({
        templateType: ctx.templateType,
        authUserId: authUser.id,
        ownerSigned: Boolean(ownerSignedAtRow),
        architectSigned: Boolean(architectSignedAtRow),
        projectData: projectForSign,
        projectRowUserId: projectForSign.user_id,
        appointedSecondId,
        onBehalfOfOwner: onBehalfOfOwner && signRole === "owner",
        role: signRole,
      });
      if (!permission.allowed) {
        setSavePdfMessage(permission.softMessage);
        signInFlightRef.current = false;
        setIsSigningPdf(false);
        setSidebarPdfStatus(null);
        return;
      }

      const ownerSignerIdsForPan = collectOwnerSignerUserIds(
        projectForSign,
        projectForSign.user_id
      );
      const primaryOwnerUserId =
        ownerSignerIdsForPan.find((id) => id.trim()) ||
        (typeof projectForSign.user_id === "string" ? projectForSign.user_id.trim() : "") ||
        "";

      setSidebarPdfStatus(
        onBehalfOfOwner && signRole === "owner"
          ? "Checking DSC against the owner's PAN…"
          : signRole === "consultant"
            ? "Checking DSC against the consultant's PAN…"
            : "Checking DSC against your PAN…"
      );
      setSavePdfError(null);

      let userPan = "";
      if (onBehalfOfOwner) {
        if (!primaryOwnerUserId) {
          throw new Error(
            "Could not resolve the project owner. Add the owner on Applicant Details before signing on their behalf."
          );
        }
        const ownerMeta = await fetchRawUserMetadataFromApi(null, [primaryOwnerUserId]);
        userPan =
          pickPanFromUserMetadata(ownerMeta) || pickOwnerPanFromApplicants(projectForSign);
        if (!isValidPanFormat(userPan)) {
          throw new Error(
            "The project owner's PAN is missing or invalid. The owner must update their profile with a valid PAN before you can sign on their behalf."
          );
        }
      } else {
        const serverMeta = await fetchRawUserMetadataFromApi(userMetadata, [authUser.id]);
        userPan =
          pickPanFromUserMetadata(serverMeta) ||
          pickPanFromUserMetadata(userMetadata) ||
          pickPanFromUserMetadata(authUser.user_metadata) ||
          pickPanFromUserMetadata(readLocalStoredUserMetadata());
        if (!isValidPanFormat(userPan)) {
          throw new Error(
            "Your PAN is missing or invalid in your profile. Update Profile with a valid PAN before signing."
          );
        }
      }

      const resolvedCert = await resolveSigningCert();
      if (!resolvedCert.cert.derBase64?.trim()) {
        throw new Error(
          "DSC certificate details were incomplete. Reconnect the token and retry."
        );
      }
      const { panHash, commonName } = extractPanHashFromCertDer(resolvedCert.cert.derBase64);
      const verifyRes = await fetch("/api/verify-pan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pan: userPan, certSerialNumber: panHash }),
      });
      const verifyData = (await verifyRes.json()) as { isMatch?: boolean; error?: string };
      if (!verifyRes.ok) {
        throw new Error(verifyData.error || "Failed to verify PAN against DSC.");
      }
      const isMatch = Boolean(verifyData.isMatch);
      const allowOnBehalfPanMismatch =
        process.env.NEXT_PUBLIC_ALLOW_ON_BEHALF_PAN_MISMATCH === "true";
      const enforceStrictOwnerPanMatch =
        onBehalfOfOwner &&
        process.env.NODE_ENV === "production" &&
        !allowOnBehalfPanMismatch;
      const signerLabel = commonName || pickSignerLabel(resolvedCert.cert);

      setSidebarPdfStatus(null);
      const proceed = await promptDscPanVerify({
        isMatch,
        pan: userPan,
        signerLabel,
        requireMatch: enforceStrictOwnerPanMatch,
        panPossessive:
          onBehalfOfOwner && signRole === "owner"
            ? "the owner's"
            : signRole === "consultant"
              ? "the consultant's"
              : "your",
      });
      if (!proceed) {
        signInFlightRef.current = false;
        setIsSigningPdf(false);
        setSidebarPdfStatus(null);
        return;
      }
      if (enforceStrictOwnerPanMatch && !isMatch) {
        signInFlightRef.current = false;
        setIsSigningPdf(false);
        setSidebarPdfStatus(null);
        return;
      }

      const validityIssue = getDscValidityIssue(resolvedCert.cert);
      if (validityIssue) {
        const allowContinue = process.env.NODE_ENV !== "production";
        const proceedExpired = await promptDscExpiry({
          title:
            validityIssue.kind === "notYetValid"
              ? "DSC not yet valid"
              : "DSC validity expired",
          message: validityIssue.message,
          allowContinue,
        });
        if (!proceedExpired) {
          signInFlightRef.current = false;
          setIsSigningPdf(false);
          setSidebarPdfStatus(null);
          return;
        }
      }

      const isDual = isDualLetterType(ctx.templateType);
      const ownerAlreadySigned = Boolean(ownerSignedAtRow);
      const signingAcceptance = isDual && signRole === "consultant";
      const consultantDualAppointment =
        signingAcceptance && consultantSignsThisAppointment(ctx.templateType);
      setSidebarPdfStatus(
        consultantDualAppointment
          ? "Signing acceptance & appointment with DSC…"
          : "Signing application with DSC…"
      );
      const primaryLetterVariant: "appointment" | "acceptance" = signingAcceptance
        ? "acceptance"
        : "appointment";
      const key = applicationUrlsKeyFor(ctx.templateType, {
        letterVariant: primaryLetterVariant,
        catalogDocumentId: isDual
          ? undefined
          : (ctx.previewSource.catalogDocumentId ?? selectedCatalogDocumentId),
      });

      const primarySavedAt = formatSavedApplicationTimestamp();
      const { blob: unsignedBlob, builtFresh: primaryBuiltFresh } =
        await loadUnsignedLetterPdfForSigning({
          urlsRaw,
          urlsKey: key,
          letterVariant: primaryLetterVariant,
          previewBase,
          projectId,
          // Acceptance is consultant-only DSC; do not require an owner signature on that PDF.
          // Appointment owner step also starts from unsigned/stored PDF without requiring a prior DSC.
          requireOwnerSignedPdf: false,
          // Always rebuild acceptance from current HTML so left-align / bottom margin CSS apply.
          forceFresh: signingAcceptance,
          ownerSignedAt: ownerSignedAtRow,
          architectSignedAt: architectSignedAtRow,
          savedAt: primarySavedAt,
        });
      if (primaryBuiltFresh && !signingAcceptance) {
        const seeded = await submitSavedApplicationPdfs({
          projectId,
          templateType: ctx.templateType,
          authToken,
          authUserId: authUser.id,
          appointmentBlob: unsignedBlob,
          applicationUrlsKey: key,
          savedAt: primarySavedAt,
        });
        if (seeded.publicUrl) {
          urlsRaw = {
            ...(urlsRaw && typeof urlsRaw === "object" && !Array.isArray(urlsRaw)
              ? (urlsRaw as Record<string, string>)
              : {}),
            ...(seeded.publicUrls ?? { [key]: seeded.publicUrl }),
          };
        }
      }
      const signFileName = signingAcceptance
        ? `${ctx.templateType.replace(/[/\\]/g, "-")}-acceptance-consultant.pdf`
        : `${ctx.templateType.replace(/[/\\]/g, "-")}-application.pdf`;
      const signedBlob = await signPdfBlobWithDsc(
        unsignedBlob,
        signFileName,
        undefined,
        ctx.templateType,
        signingAcceptance,
        signingAcceptance
          ? { role: "consultant", layout: "acceptanceLeft" }
          : { role: "owner", layout: "dualColumn" },
        resolvedCert
      );

      let acceptanceUpload: { acceptanceBlob?: Blob; acceptanceUrlsKey?: string } = {};
      let appointmentUpload: { appointmentBlob?: Blob; applicationUrlsKey?: string } = {};

      if (consultantDualAppointment) {
        const acceptanceKey =
          ACCEPTANCE_URL_KEY_BY_TEMPLATE_TYPE[ctx.templateType] ?? `${ctx.templateType}_acceptance`;
        acceptanceUpload = {
          acceptanceBlob: signedBlob,
          acceptanceUrlsKey: acceptanceKey,
        };
        // Always add the consultant DSC to the appointment letter too.
        // If owner signed first, load that stored PDF and stamp consultant on it
        // (do not forceFresh — that would wipe the owner signature).
        const { blob: appointmentUnsigned } = await loadUnsignedLetterPdfForSigning({
          urlsRaw,
          urlsKey: ctx.templateType,
          letterVariant: "appointment",
          previewBase,
          projectId,
          requireOwnerSignedPdf: ownerAlreadySigned,
          forceFresh: false,
          ownerSignedAt: ownerSignedAtRow,
          architectSignedAt: architectSignedAtRow,
        });
        const signedAppointment = await signPdfBlobWithDsc(
          appointmentUnsigned,
          `${ctx.templateType.replace(/[/\\]/g, "-")}-appointment-consultant.pdf`,
          undefined,
          ctx.templateType,
          false,
          { role: "consultant", layout: "dualColumn" },
          resolvedCert
        );
        appointmentUpload = {
          appointmentBlob: signedAppointment,
          applicationUrlsKey: ctx.templateType,
        };
      }
      // Owner dual-letter path: DSC appointment only. Acceptance is consultant-signed later.

      const uploaded = await submitSavedApplicationPdfs({
        projectId,
        templateType: ctx.templateType,
        authToken,
        authUserId: authUser.id,
        appointmentBlob: consultantDualAppointment
          ? appointmentUpload.appointmentBlob
          : signingAcceptance
            ? undefined
            : signedBlob,
        applicationUrlsKey: consultantDualAppointment
          ? (appointmentUpload.applicationUrlsKey ?? ctx.templateType)
          : key,
        ...acceptanceUpload,
        savedAtAcceptance:
          signingAcceptance && primaryBuiltFresh ? primarySavedAt : undefined,
      });

      const nowIso = new Date().toISOString();
      const ownerSignedById =
        onBehalfOfOwner && primaryOwnerUserId.trim()
          ? primaryOwnerUserId.trim()
          : authUser.id;
      const patch = signingAcceptance
        ? {
            architect_signed_at: nowIso,
            architect_signed_by: authUser.id,
            workflow_stage: "in_process" as const,
          }
        : {
            owner_signed_at: nowIso,
            owner_signed_by: ownerSignedById,
            workflow_stage: "in_process" as const,
          };

      let stageOk = false;
      let stageError: Error | null = null;

      if (onBehalfOfOwner && !signingAcceptance && patch.owner_signed_at) {
        const onBehalfRes = await fetch(
          `/api/applications/${encodeURIComponent(resolvedApplicationId)}/sign-on-behalf-owner`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              owner_signed_at: patch.owner_signed_at,
              owner_signed_by: patch.owner_signed_by,
              workflow_stage: patch.workflow_stage,
            }),
          }
        );
        const onBehalfData = (await onBehalfRes.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };
        if (onBehalfRes.ok && onBehalfData.ok !== false) {
          stageOk = true;
        } else {
          stageError = new Error(
            onBehalfData.error || "On-behalf owner signature could not be recorded."
          );
          // Fall back to RPC in case migration already allows architects.
          const { ok, error } = await updateApplicationForSigning(
            resolvedApplicationId,
            authUser.id,
            patch
          );
          stageOk = ok;
          stageError = ok ? null : error || stageError;
        }
      } else {
        const { ok, error } = await updateApplicationForSigning(
          resolvedApplicationId,
          authUser.id,
          patch
        );
        stageOk = ok;
        stageError = error;
      }

      if (!stageOk || stageError) {
        const detail = stageError?.message?.trim();
        console.error("updateApplicationForSigning failed after PDF save:", detail || "not allowed");
        throw new Error(
          detail
            ? `Signed PDF was saved, but application stage update failed: ${detail}`
            : "Signed PDF was saved, but application stage update failed. Please retry once."
        );
      }

      setPdfSavedForCurrentPreview(true);
      setSavePdfMessage(null);
      setSavePdfError(null);
      const mergedUrls =
        uploaded.publicUrls ??
        (uploaded.publicUrl ? { [key]: uploaded.publicUrl } : undefined);
      const previewVariant = signingAcceptance
        ? "acceptance"
        : isDual
          ? letterVariant
          : "appointment";
      const previewStoredUrl =
        mergedUrls != null
          ? getStoredApplicationPdfUrl(
              mergedUrls,
              ctx.templateType,
              previewVariant,
              isDual
                ? undefined
                : (ctx.previewSource.catalogDocumentId ?? selectedCatalogDocumentId)
            )
          : uploaded.publicUrl;
      if (previewStoredUrl) {
        const pdfUrl = storedPdfUrlWithCacheBuster(previewStoredUrl, {
          ownerSignedAt: signingAcceptance ? ownerSignedAtRow ?? ownerSignedAt : nowIso,
          architectSignedAt: signingAcceptance ? nowIso : architectSignedAtRow ?? architectSignedAt,
        });
        setStoredSigningPdfUrl(pdfUrl);
        setPreviewHtml(null);
        setPreviewDocKind("letter");
        setPreviewNotice(null);
        setPreviewUrl((prev) => {
          if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
          return pdfUrl;
        });
      }
      if (signingAcceptance) {
        setLetterVariant("acceptance");
        setArchitectSignedAt(nowIso);
      } else {
        setOwnerSignedAt(nowIso);
      }
      setApplicationWorkflowStage("in_process");
      fireApplicationNotification(resolvedApplicationId, "in_process");
      setSaveSuccessDialogOpen(true);
      setPreviewOpen(false);
    } catch (err: unknown) {
      const mapped = mapBridgeError(err);
      const message = mapped.hint ? `${mapped.message} ${mapped.hint}` : mapped.message;
      setSavePdfError(message);
      throw err;
    } finally {
      signInFlightRef.current = false;
      setIsSigningPdf(false);
      setSidebarPdfStatus(null);
    }
  };

  signDirectlyRef.current = handleSignDirectly;

  const handleApproveApplication = async () => {
    if (!projectId || !applicationId?.trim()) {
      setSavePdfError("Missing application. Open Application Details from your dashboard.");
      return;
    }
    if (signInFlightRef.current || isSigningPdf) return;
    if (applicationWorkflowStage !== "in_process") {
      setSavePdfError("Only applications In Process can be approved.");
      return;
    }
    const avail = mockSignAvailability;
    if (!avail.canApprove) {
      setSavePdfMessage(avail.idleReason || "Both signatures are required before approval.");
      return;
    }

    signInFlightRef.current = true;
    setIsSigningPdf(true);
    setSidebarPdfStatus("Moving application to Approved…");
    setSavePdfError(null);
    try {
      const {
        data: { user: authUser },
        error: authUserErr,
      } = await supabase.auth.getUser();
      if (authUserErr || !authUser?.id) {
        throw new Error("Not signed in. Please log in again.");
      }
      const { data: appSignRow, error: appSignErr } = await fetchApplicationForSigning(
        applicationId
      );
      if (appSignErr || !appSignRow) {
        throw new Error("Could not load application signing state.");
      }
      const templateType = mapSelectedApplicationToTemplate(selectedApplication);
      const isDual = isDualLetterType(templateType);
      const ownerDone =
        typeof appSignRow.owner_signed_at === "string" &&
        appSignRow.owner_signed_at.trim().length > 0;
      const consultantDone =
        typeof appSignRow.architect_signed_at === "string" &&
        appSignRow.architect_signed_at.trim().length > 0;
      if (isDual && !(ownerDone && consultantDone)) {
        throw new Error("Both owner and consultant must sign before approval.");
      }
      if (!isDual && !ownerDone) {
        throw new Error("The owner must sign before approval.");
      }

      const { ok, error } = await updateApplicationForSigning(applicationId, authUser.id, {
        workflow_stage: "approved_verified",
      });
      if (!ok || error) {
        throw new Error(
          error?.message ||
            "Could not move the application to Approved. Check permissions and try again."
        );
      }
      setApplicationWorkflowStage("approved_verified");
      fireApplicationNotification(applicationId, "approved_verified");
      setSignedDocSuccessDialogOpen(true);
      setSavePdfMessage(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Approval failed.";
      setSavePdfError(message);
    } finally {
      signInFlightRef.current = false;
      setIsSigningPdf(false);
      setSidebarPdfStatus(null);
    }
  };
  approveApplicationRef.current = handleApproveApplication;

  const handleSignRoleSelect = (role: ApplicationSignRole) => {
    const avail = mockSignAvailability;
    if (role === "owner") {
      if (!avail.canSignAsOwner) return;
      if (avail.onBehalfOfOwner) {
        setOnBehalfConfirmOpen(true);
        return;
      }
      void signDirectlyRef.current({ role: "owner" });
      return;
    }
    if (!avail.canSignAsConsultant) return;
    void signDirectlyRef.current({ role: "consultant" });
  };


  const handleSaveApplicationPdf = async () => {
    if (!projectId) {
      setSavePdfError("Missing project.");
      return;
    }
    if (saveInFlightRef.current || isSavingPdf) {
      return;
    }
    saveInFlightRef.current = true;
    setIsSavingPdf(true);
    if (revertSavedDocumentTimerRef.current) {
      clearTimeout(revertSavedDocumentTimerRef.current);
      revertSavedDocumentTimerRef.current = null;
    }
    setSavePdfMessage(null);
    setSavePdfError(null);
    setSidebarPdfStatus(null);
    try {
      // Session + Chromium warmup overlap context prep / HTML build.
      const sessionPromise = supabase.auth.getSession();
      prewarmPreviewPdfRuntime();

      let ctx = previewPdfContextRef.current;
      const saveTemplateType = mapSelectedApplicationToTemplate(selectedApplication);
      const ctxMatchesSelection =
        Boolean(ctx) &&
        ctx!.templateType === saveTemplateType &&
        (ctx!.previewSource.catalogDocumentId ?? null) ===
          (selectedCatalogDocumentId ?? null);
      // Reuse preview context when present — avoids a full project reload on every Re-save.
      if (!ctxMatchesSelection) {
        let projectForSave = projectData;
        if (projectId) {
          const coreSelect =
            "title,project_info,save_plot_details,building_details,applicant_details,user_id,architect_user_id,application_urls";
          const { data: directData } = await supabase
            .from("projects")
            .select(coreSelect)
            .eq("id", projectId)
            .single();
          if (directData) {
            projectForSave = directData as PreviewProjectData;
            setProjectData(projectForSave);
          } else {
            const { data: rpcData } = await supabase.rpc("get_project_for_preview", {
              p_project_id: projectId,
            });
            if (rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)) {
              projectForSave = rpcData as PreviewProjectData;
              setProjectData(projectForSave);
            }
          }
        }
        const built = await buildApplicationPreviewContext({
          userMetadata,
          projectData: projectForSave,
          selectedApplication,
          applicationNo,
          applicationCreatedAt,
          projectId,
          letterVariant,
          catalogDocumentId: selectedCatalogDocumentId,
          catalogDocument: pickCatalogDocument(catalogDocuments, {
            documentId: selectedCatalogDocumentId,
            letterVariant,
          }),
          fieldOverrides: letterFieldOverridesWithGridMeta(),
        });
        previewPdfContextRef.current = {
          fields: built.fields,
          templateType: built.templateType,
          previewSource: built.previewSource,
        };
        setPreviewFieldMapping(built.fieldMapping);
        setPreviewReadyForSave(true);
        ctx = previewPdfContextRef.current;
      }
      if (!ctx) {
        throw new Error("Could not prepare application data for saving.");
      }

      const { data: sessionData } = await sessionPromise;
      const authToken = sessionData.session?.access_token;
      const authUserId = sessionData.session?.user?.id;
      if (!authToken || !authUserId) {
        throw new Error("Not signed in. Please log in again.");
      }

      const catalogDoc = catalogDocuments.find((d) => d.id === selectedCatalogDocumentId);
      const typeSlug = catalogApplicationType?.slug?.trim() ?? "";
      const documentSlug = catalogDoc?.slug?.trim() ?? "";
      if (previewDocKind === "license" || !applicationId || !catalogDoc || !typeSlug || !documentSlug) {
        throw new Error("Select a document before saving.");
      }

      setSidebarPdfStatus("Saving document…");
      // Storage slug path predicts the public QR URL — no application_urls round-trip needed.
      const storage = { applicationTypeSlug: typeSlug, documentSlug };
      const { blob, savedAt, urlsKey } = await buildApplicationPreviewPdfBlob(
        undefined,
        authToken,
        storage
      );
      const uploaded = await submitSavedApplicationPdfs({
        projectId,
        templateType: ctx.templateType,
        authToken,
        authUserId,
        appointmentBlob: blob,
        applicationUrlsKey: urlsKey,
        applicationTypeSlug: typeSlug,
        documentSlug,
      });
      const pdfPath = uploaded.storagePath ?? `${typeSlug}/${documentSlug}/${projectId}.pdf`;
      // Show saved PDF immediately; draft row write can finish in parallel.
      const persistPromise = persistDocumentDraft(
        catalogDoc.id,
        "saved",
        pdfPath,
        letterFieldOverridesWithGridMeta()
      );
      setPdfSavedForCurrentPreview(true);
      setSavePdfMessage("Document saved.");

      // Instant side preview = exact bytes just uploaded (letterhead + QR), no CDN lag.
      const localPreviewUrl = URL.createObjectURL(blob);
      setPreviewHtml(null);
      setPreviewUrl((prev) => {
        if (prev?.startsWith("blob:")) URL.revokeObjectURL(prev);
        return localPreviewUrl;
      });

      const pdfUrl = uploaded.publicUrl?.trim() || null;
      if (pdfUrl) {
        const bustedPdfUrl = storedPdfUrlWithCacheBuster(pdfUrl, {
          ownerSignedAt: savedAt,
        });
        setStoredSigningPdfUrl(bustedPdfUrl);
        setProjectData((prev) => {
          if (!prev) return prev;
          const prevUrls =
            prev.application_urls && typeof prev.application_urls === "object"
              ? { ...(prev.application_urls as Record<string, unknown>) }
              : {};
          const fromUpload =
            uploaded.publicUrls && typeof uploaded.publicUrls === "object"
              ? { ...uploaded.publicUrls }
              : {};
          return {
            ...prev,
            application_urls: {
              ...prevUrls,
              ...fromUpload,
              [urlsKey]: pdfUrl,
            },
          };
        });
      } else {
        setStoredSigningPdfUrl(localPreviewUrl);
      }

      // Drop pre-save HTML (often missing QR) so tab switches rebuild with saved URL.
      const savedVariant =
        (ctx.previewSource.letterVariant as "appointment" | "acceptance" | undefined) ??
        letterVariant;
      previewHtmlCacheRef.current.delete(
        previewHtmlCacheKey(catalogDoc.id, savedVariant)
      );
      const siblingVariant: "appointment" | "acceptance" =
        savedVariant === "appointment" ? "acceptance" : "appointment";
      const siblingDoc = catalogDocuments.find((d) => d.letter_variant === siblingVariant);
      previewHtmlCacheRef.current.delete(
        previewHtmlCacheKey(siblingDoc?.id ?? null, siblingVariant)
      );
      await persistPromise;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to save PDF.";
      setSavePdfError(message);
    } finally {
      saveInFlightRef.current = false;
      setIsSavingPdf(false);
      setSidebarPdfStatus(null);
    }
  };

  saveApplicationPdfRef.current = handleSaveApplicationPdf;

  const handleSaveApplicationDraft = async () => {
    if (!applicationId || !selectedCatalogDocumentId || previewDocKind === "license") {
      setSavePdfError("Select a document before saving a draft.");
      return;
    }
    if (isSavingDraft || saveInFlightRef.current) return;
    setIsSavingDraft(true);
    setSavePdfError(null);
    setSavePdfMessage(null);
    try {
      if (revertSavedDocumentTimerRef.current) {
        clearTimeout(revertSavedDocumentTimerRef.current);
        revertSavedDocumentTimerRef.current = null;
      }
      await persistDocumentDraft(
        selectedCatalogDocumentId,
        "draft",
        null,
        letterFieldOverridesWithGridMeta()
      );
      setSavePdfMessage("Draft saved.");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to save draft.";
      setSavePdfError(message);
    } finally {
      setIsSavingDraft(false);
    }
  };

  const activeCatalogDocuments = catalogDocuments.filter((doc) => doc.is_active);
  const hiddenRepeatableTokens = useMemo(() => {
    const hidden = new Set<string>();
    for (const layout of tokenGridLayouts) {
      if (!layout.repeatable) continue;
      const visible = visibleRepeatableGridRowCount(layout, tokenGridRowCounts);
      for (let r = visible; r < layout.rowTokens.length; r += 1) {
        for (const token of layout.rowTokens[r] ?? []) {
          if (!token) continue;
          hidden.add(token);
          hidden.add(token.replace(/^\{\{|\}\}$/g, ""));
        }
      }
    }
    return hidden;
  }, [tokenGridLayouts, tokenGridRowCounts]);
  const strikeFieldMap = useMemo(() => {
    const map: Record<string, string> = { ...letterFieldOverrides };
    for (const row of detailsFieldRows) {
      map[row.token] = row.value;
      if (row.legacyToken) map[row.legacyToken] = row.value;
    }
    return map;
  }, [detailsFieldRows, letterFieldOverrides]);
  const hiddenStrikeTokens = useMemo(
    () => hiddenCatalogStrikeTokens(strikeLayouts, strikeFieldMap),
    [strikeLayouts, strikeFieldMap]
  );
  const letterFieldHiddenByStrike = (row: CatalogLetterFieldRow) => {
    const bare = row.token.replace(/^\{\{|\}\}$/g, "");
    return hiddenStrikeTokens.has(row.token) || hiddenStrikeTokens.has(bare);
  };
  const letterFieldFilled = (row: CatalogLetterFieldRow) => {
    if (row.readOnly) return true;
    const bare = row.token.replace(/^\{\{|\}\}$/g, "");
    if (hiddenRepeatableTokens.has(row.token) || hiddenRepeatableTokens.has(bare)) {
      return true;
    }
    if (letterFieldHiddenByStrike(row)) return true;
    return row.value.trim().length > 0;
  };
  const canSaveDocument =
    applicationWorkflowStage === "draft" &&
    previewDocKind !== "license" &&
    Boolean(applicationId && selectedCatalogDocumentId && catalogApplicationType?.slug) &&
    !detailsFieldsLoading &&
    !detailsFieldsError &&
    (detailsFieldRows.length === 0
      ? detailsFieldsFallbackRows.every((row) => row.value.trim().length > 0)
      : detailsFieldRows.every(letterFieldFilled) &&
        detailsFieldSections.every((section) => {
          if (!section.grid?.repeatable) return true;
          const stacked = section.grid.stackedCells;
          if (stacked) {
            return stacked
              .flat()
              .every(
                (fields) =>
                  !fields || fields.every((field) => letterFieldFilled(field))
              );
          }
          return section.grid.cells
            .flat()
            .every((cell) => !cell || letterFieldFilled(cell));
        }));
  const currentDocumentDraft = selectedCatalogDocumentId
    ? documentDrafts[selectedCatalogDocumentId]
    : undefined;
  const documentSaved =
    currentDocumentDraft?.status === "saved" && Boolean(currentDocumentDraft.pdfPath);
  const canSubmit =
    applicationWorkflowStage === "draft" &&
    documentDraftsLoaded &&
    activeCatalogDocuments.length > 0 &&
    activeCatalogDocuments.every((doc) => {
      const draft = documentDrafts[doc.id];
      return draft?.status === "saved" && Boolean(draft.pdfPath);
    });

  const handleSubmitApplication = async () => {
    if (!applicationId || !canSubmit || isSubmittingApplication) return;
    setIsSubmittingApplication(true);
    setSavePdfError(null);
    setSavePdfMessage(null);
    try {
      const ownerIdForStage = await getAuthUserId();
      const { ok: stageOk, error: stageErr } = ownerIdForStage
        ? await updateApplicationForSigning(applicationId, ownerIdForStage, {
            workflow_stage: "in_process",
          })
        : { ok: false, error: new Error("Not signed in") };
      if (stageErr || !stageOk) {
        throw stageErr ?? new Error("Could not move application to In Process.");
      }
      setApplicationWorkflowStage("in_process");
      fireApplicationNotification(applicationId, "saved");
      const deptFetch = await fetchApplicationForSigning(applicationId);
      const dept =
        typeof deptFetch.data?.department === "string" ? deptFetch.data.department.trim() : "";
      const dashboardUrl =
        dept.length > 0 ? `/userdashboard?department=${encodeURIComponent(dept)}` : "/userdashboard";
      setPendingDashboardUrl(dashboardUrl);
      setApplicationPdfSavedDialogOpen(true);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to submit application.";
      setSavePdfError(message);
    } finally {
      setIsSubmittingApplication(false);
    }
  };

  useEffect(() => {
    if (!isReadOnlyMode || !projectId) {
      setSlot(null);
      return;
    }
    if (applicationWorkflowStage !== "draft") {
      setSlot(null);
      return;
    }
    setSlot({
      onSaveDraft: handleSaveApplicationDraft,
      onSaveDocument: () => saveApplicationPdfRef.current(),
      onSubmit: handleSubmitApplication,
      onSave: () => saveApplicationPdfRef.current(),
      saveDraftBusy: isSavingDraft,
      saveDocumentBusy: isSavingPdf,
      submitBusy: isSubmittingApplication,
      canSaveDocument,
      documentSaved,
      canSubmit,
      disabled: !canSaveDocument,
      busy: isSavingPdf || isSavingDraft || isSubmittingApplication,
      done: false,
      statusText: sidebarPdfStatus ?? undefined,
    });
    return () => {
      setSlot(null);
    };
  }, [
    isReadOnlyMode,
    projectId,
    applicationWorkflowStage,
    isSavingPdf,
    isSavingDraft,
    isSubmittingApplication,
    canSaveDocument,
    documentSaved,
    canSubmit,
    sidebarPdfStatus,
    applicationId,
    selectedCatalogDocumentId,
    setSlot,
  ]);

  useEffect(() => {
    if (!previewOpen) {
      setAutoMockSignAfterPreviewOpen(false);
    }
  }, [previewOpen]);

  useEffect(() => {
    if (!isReadOnlyMode || !projectId) {
      setSignApplicationSlot(null);
      return;
    }
    if (applicationWorkflowStage !== "in_process") {
      setSignApplicationSlot(null);
      return;
    }
    const avail = mockSignAvailability;
    setSignApplicationSlot({
      mode: "approve",
      onSign: async () => {
        await approveApplicationRef.current();
      },
      disabled: isSavingPdf || isSigningPdf,
      busy: isSigningPdf && Boolean(avail.canApprove),
      subtitle: avail.subtitle,
      statusText: sidebarPdfStatus ?? undefined,
      actionAvailable: Boolean(avail.canApprove),
      unavailableHint: avail.idleReason,
      actionLabel: "Approved",
      busyLabel: "Approving…",
    });
    return () => {
      setSignApplicationSlot(null);
    };
  }, [
    isReadOnlyMode,
    projectId,
    applicationWorkflowStage,
    isSavingPdf,
    isSigningPdf,
    sidebarPdfStatus,
    setSignApplicationSlot,
    mockSignAvailability,
  ]);

  useEffect(() => {
    if (!isReadOnlyMode || !projectId || !applicationId || !authUserId) {
      setLifecycleActionsSlot(null);
      return;
    }

    const canManage = canManageProject(
      {
        user_id: projectData?.user_id,
        architect_user_id: projectData?.architect_user_id,
      },
      authUserId
    );
    if (!canManage) {
      setLifecycleActionsSlot(null);
      return;
    }

    const getToken = async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      return sessionData.session?.access_token ?? null;
    };

    const runLifecycleAction = async (
      type: "delete" | "reject" | "back_to_draft"
    ) => {
      if (lifecycleActionBusy) return;

      const token = await getToken();
      if (!token) {
        window.alert("You must be signed in to continue.");
        return;
      }

      setLifecycleActionBusy(type);
      try {
        const endpoint =
          type === "delete"
            ? `/api/applications/${encodeURIComponent(applicationId)}`
            : type === "back_to_draft"
              ? `/api/applications/${encodeURIComponent(applicationId)}/back-to-draft`
              : `/api/applications/${encodeURIComponent(applicationId)}/reject`;
        const response = await fetch(endpoint, {
          method: type === "delete" ? "DELETE" : "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
          const errBody = (await response.json().catch(() => null)) as {
            error?: string;
            details?: string;
          } | null;
          const msg =
            typeof errBody?.error === "string"
              ? errBody.error + (errBody.details ? ` (${errBody.details})` : "")
              : "Action failed. Please try again.";
          window.alert(msg);
          return;
        }

        setLifecycleConfirmType(null);

        if (type === "delete") {
          router.push("/userdashboard/applications?stage=draft");
          return;
        }
        if (type === "back_to_draft") {
          setApplicationWorkflowStage("draft");
          setPdfSavedForCurrentPreview(false);
          setOwnerSignedAt(null);
          setArchitectSignedAt(null);
          return;
        }
        setApplicationWorkflowStage("rejected");
        router.push("/userdashboard/applications?stage=rejected");
      } catch (err) {
        console.error(`Lifecycle action ${type} failed:`, err);
        window.alert("Something went wrong. Please try again.");
      } finally {
        setLifecycleActionBusy(null);
      }
    };

    runLifecycleActionRef.current = runLifecycleAction;

    if (applicationWorkflowStage === "draft") {
      setLifecycleActionsSlot({
        delete: {
          onClick: async () => {
            setLifecycleConfirmType("delete");
          },
          busy: lifecycleActionBusy === "delete",
        },
      });
    } else if (applicationWorkflowStage === "in_process") {
      setLifecycleActionsSlot({
        backToDraft: {
          onClick: async () => {
            setLifecycleConfirmType("back_to_draft");
          },
          busy: lifecycleActionBusy === "back_to_draft",
        },
        reject: {
          onClick: async () => {
            setLifecycleConfirmType("reject");
          },
          busy: lifecycleActionBusy === "reject",
        },
        delete: {
          onClick: async () => {
            setLifecycleConfirmType("delete");
          },
          busy: lifecycleActionBusy === "delete",
        },
      });
    } else {
      setLifecycleConfirmType(null);
      setLifecycleActionsSlot(null);
    }

    return () => {
      runLifecycleActionRef.current = null;
      setLifecycleActionsSlot(null);
    };
  }, [
    isReadOnlyMode,
    projectId,
    applicationId,
    authUserId,
    projectData?.user_id,
    projectData?.architect_user_id,
    applicationWorkflowStage,
    lifecycleActionBusy,
    setLifecycleActionsSlot,
    router,
  ]);

  if (!isReadOnlyMode) {
    return (
      <div className="w-full space-y-6">
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-100 px-5 py-5 md:px-6">
            <h2 className="text-xl font-semibold tracking-tight text-brand-navy">
              Application Details
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              This section is available only when opening a project from an application number.
            </p>
          </div>
        </section>
      </div>
    );
  }

  if (applicationAccessState === "loading") {
    return (
      <div className="flex w-full justify-center py-16">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-gray-200 border-t-brand-blue" />
      </div>
    );
  }

  if (applicationAccessState === "denied") {
    return (
      <div className="w-full space-y-6">
        <section className="overflow-hidden rounded-xl border border-rose-200 bg-white shadow-sm">
          <div className="border-b border-rose-100 bg-rose-50/60 px-5 py-5 md:px-6">
            <h2 className="text-xl font-semibold tracking-tight text-brand-navy">Access denied</h2>
            <p className="mt-1 text-sm text-gray-600">
              You do not have permission to view this application, or you may be signed in with the
              wrong account. Please log in with the owner or consultant account that received the
              notification email.
            </p>
          </div>
          <div className="px-5 py-4 md:px-6">
            <button
              type="button"
              onClick={() => void handleAccessDeniedLogout()}
              className={`rounded-lg px-4 py-2.5 text-sm font-semibold ${BTN_PRIMARY}`}
            >
              Log out and sign in with another account
            </button>
          </div>
        </section>
      </div>
    );
  }

  const signRoleOptions = [
    {
      value: "owner",
      label: `Sign as ${principalApplicantLabel}${
        mockSignAvailability.onBehalfOfOwner ? " (on behalf)" : ""
      }${ownerSignedAt ? " (done)" : ""}`,
      disabled: !mockSignAvailability.canSignAsOwner,
    },
    ...(isDualLetterType(previewTemplateType)
      ? [
          {
            value: "consultant",
            label: `Sign as ${mockSecondSignLabel}${architectSignedAt ? " (done)" : ""}`,
            disabled: !mockSignAvailability.canSignAsConsultant,
          },
        ]
      : []),
  ];

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      <section className="relative flex min-h-0 w-full flex-1 flex-col">
        <div className="sticky top-0 z-10 -mx-2 flex shrink-0 flex-wrap items-start justify-between gap-2 border-b border-gray-100 bg-white px-2 py-3">
          <div
            role="tablist"
            aria-label="Document type"
            className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
          >
            {!catalogDocumentsReady ? (
              <span className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-medium text-gray-400">
                Loading…
              </span>
            ) : (
              previewDocumentOptions.map((opt) => {
                const disabled = !opt.value;
                const selected = opt.value === previewDocSelection;
                return (
                  <button
                    key={opt.value || opt.label}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    disabled={disabled}
                    onClick={() => {
                      handlePreviewDocSelectionChange(normalizePreviewDocSelection(opt.value));
                      scrollDocumentViewToTop(detailsPaneScrollRef.current);
                      scrollDocumentViewToTop(previewPaneScrollRef.current);
                    }}
                    className={[
                      "rounded-lg px-3 py-2 text-left text-sm font-medium leading-snug transition-colors",
                      disabled
                        ? "cursor-not-allowed bg-gray-50 text-gray-300"
                        : selected
                          ? "bg-brand-blue text-white shadow-sm"
                          : "bg-gray-100 text-gray-600 hover:bg-gray-200 hover:text-gray-900",
                    ].join(" ")}
                  >
                    {opt.label}
                  </button>
                );
              })
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {applicationWorkflowStage === "in_process" && isReadOnlyMode && (
              <div className="flex items-center gap-2 text-sm text-gray-700">
                <span className="whitespace-nowrap text-xs font-medium uppercase tracking-wide text-gray-500">
                  Sign
                </span>
                <div className="w-56 shrink-0">
                  <CustomSelect
                    value=""
                    onChange={(v) => {
                      if (v === "owner" || v === "consultant") {
                        handleSignRoleSelect(v);
                      }
                    }}
                    options={signRoleOptions}
                    placeholder="Select role…"
                    disabled={isSigningPdf || isSavingPdf}
                    aria-label="Sign as role"
                  />
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={handlePreview}
              disabled={isPreviewLoading}
              className={`rounded-lg px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${BTN_SECONDARY}`}
            >
              {isPreviewLoading ? "Generating..." : "Preview"}
            </button>
          </div>
        </div>

        {(detailsFieldsError || savePdfMessage || savePdfError) && (
          <div className="shrink-0 space-y-1 pt-3">
            {detailsFieldsError && (
              <p className="text-sm text-status-danger">{detailsFieldsError}</p>
            )}
            {savePdfMessage && (
              <p className="text-sm text-status-success">{savePdfMessage}</p>
            )}
            {savePdfError && (
              <p className="text-sm text-status-danger">{savePdfError}</p>
            )}
          </div>
        )}

        <div
          ref={documentPaneScrollRef}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden pt-3 lg:flex-row lg:items-stretch lg:gap-0"
          style={
            {
              ["--details-pane-grow" as string]: detailsPanePercent,
              ["--preview-pane-grow" as string]: 100 - detailsPanePercent,
            } as CSSProperties
          }
        >
          <div
            ref={detailsPaneScrollRef}
            className="min-h-0 w-full min-w-0 max-h-[46vh] overflow-y-auto overflow-x-hidden overscroll-contain lg:max-h-none lg:h-full lg:[flex:var(--details-pane-grow)_1_0%]"
          >
          {detailsFieldsLoading &&
          detailsFieldRows.length === 0 &&
          detailsFieldsFallbackRows.length === 0 &&
          !detailsFieldsError ? (
            <p className="text-sm text-gray-500">Resolving fields…</p>
          ) : detailsFieldRows.length === 0 &&
            detailsFieldsFallbackRows.length === 0 &&
            !detailsFieldsError ? (
            <p className="text-sm text-gray-500">No letter fields to show yet.</p>
          ) : (
            <div className="min-w-0 space-y-1.5 pr-1">
              {detailsFieldSections.map((section, sectionIndex) => {
                const sectionKey = `${section.title}-${sectionIndex}`;
                const open = openFieldSections[sectionKey] ?? sectionIndex === 0;
                const sectionGrid = section.grid;
                const isNocasCoordinateGrid = Boolean(
                  sectionGrid && section.rows.some((row) => nocasCoordinateKind(row.token))
                );
                // Mirror Particulars|To be filled only for Sr-grouped rows from the
                // document table — Date/Project/Signatory stay Field|Value.
                const useSectionMirror =
                  useMirrorTableLetterFields &&
                  !sectionGrid &&
                  section.srNo != null;
                const mirrorRows = useSectionMirror
                  ? buildCatalogMirrorFieldRows(section.rows)
                  : [];
                const visibleSectionRows = section.rows.filter(
                  (row) => !letterFieldHiddenByStrike(row)
                );
                const fieldCount = sectionGrid
                  ? section.rows.length
                  : useSectionMirror
                    ? mirrorRows.length
                    : visibleSectionRows.length;
                const inputClass = (readOnly: boolean) =>
                  readOnly
                    ? "field-sizing-content max-h-none w-full cursor-default resize-none overflow-hidden break-words rounded border border-transparent bg-transparent px-2 py-1.5 text-sm leading-snug text-slate-700 outline-none"
                    : "field-sizing-content max-h-none w-full resize-none overflow-hidden break-words rounded border border-slate-200 bg-white px-2 py-1.5 text-sm leading-snug text-slate-900 outline-none transition-colors hover:border-slate-300 focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20";
                const autosizeTextArea = (el: HTMLTextAreaElement | null) => {
                  if (!el) return;
                  el.style.height = "auto";
                  el.style.height = `${el.scrollHeight}px`;
                };
                return (
              <section
                key={sectionKey}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => {
                    const willOpen = !open;
                    setOpenFieldSections((current) => ({
                      ...current,
                      [sectionKey]: willOpen,
                    }));
                    const srFromTitle = Number.parseInt(
                      String(section.title).match(/^(\d+)\b/)?.[1] || "",
                      10
                    );
                    const srNo =
                      section.srNo ??
                      (Number.isFinite(srFromTitle) && srFromTitle > 0
                        ? srFromTitle
                        : null);
                    if (willOpen && srNo != null) {
                      // Defer until accordion + preview layout settle.
                      window.requestAnimationFrame(() => {
                        window.setTimeout(() => {
                          previewPaneHandleRef.current?.scrollToSrNo(srNo);
                        }, 50);
                      });
                    }
                  }}
                  className="flex w-full items-center gap-2 bg-slate-50 px-2.5 py-1.5 text-left hover:bg-slate-100"
                >
                  <svg
                    viewBox="0 0 20 20"
                    className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform ${open ? "rotate-90" : ""}`}
                    aria-hidden="true"
                  >
                    <path d="M7 5l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-wider text-brand-navy">
                    {section.title}
                  </span>
                  <span className="shrink-0 text-[10px] font-medium text-slate-400">
                    {fieldCount}
                  </span>
                </button>
              {open ? (
              <div className="border-t border-slate-200 bg-white">
                {sectionGrid ? (
                <div className="min-w-0 overflow-x-auto">
                  <table
                    className={`w-full table-fixed border-collapse text-left ${
                      isNocasCoordinateGrid ? "min-w-[32rem]" : "min-w-[28rem]"
                    }`}
                  >
                    {isNocasCoordinateGrid ? (
                      <colgroup>
                        {sectionGrid.headers.map((_, colIndex) => {
                          const token = sectionGrid.cells[0]?.[colIndex]?.token ?? "";
                          const width = nocasCoordinateKind(token)
                            ? "w-[33%]"
                            : nocasElevationRow(token) != null
                              ? "w-[13%]"
                              : undefined;
                          return <col key={`${sectionKey}-col-${colIndex}`} className={width} />;
                        })}
                        {sectionGrid.repeatable && sectionGrid.gridId ? (
                          <col className="w-[6%]" />
                        ) : null}
                      </colgroup>
                    ) : null}
                    <thead className="sticky top-0 z-[1]">
                      <tr className="bg-slate-100">
                        {sectionGrid.headers.map((header, headerIndex) => (
                          <th
                            key={`${sectionKey}-h-${headerIndex}`}
                            scope="col"
                            title={header}
                            className={`border-b border-slate-200 bg-slate-100 px-2 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600 ${
                              headerIndex < sectionGrid.headers.length - 1 ||
                              sectionGrid.repeatable
                                ? "border-r"
                                : ""
                            }`}
                          >
                            <span className="whitespace-normal break-words normal-case tracking-normal">
                              {header}
                            </span>
                          </th>
                        ))}
                        {sectionGrid.repeatable && sectionGrid.gridId ? (
                          <th
                            scope="col"
                            className="w-10 border-b border-slate-200 bg-slate-100 px-1 py-2 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-500"
                          >
                            <span className="sr-only">Remove row</span>
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {sectionGrid.cells.map((cellRow, rowIndex) => (
                        <tr
                          key={`${sectionKey}-r-${rowIndex}`}
                          className={rowIndex % 2 === 0 ? "bg-white" : "bg-slate-50/70"}
                        >
                          {cellRow.map((row, colIndex) => {
                            const staticText =
                              sectionGrid.staticCells?.[rowIndex]?.[colIndex]?.trim() ||
                              "";
                            const stackedFields =
                              sectionGrid.stackedCells?.[rowIndex]?.[colIndex] ??
                              (row ? [row] : []);
                            return (
                            <td
                              key={
                                stackedFields[0]?.id ??
                                row?.id ??
                                `${sectionKey}-c-${rowIndex}-${colIndex}`
                              }
                              className={`border-b border-slate-200 align-top ${
                                isNocasCoordinateGrid ? "p-1" : "p-1.5"
                              } ${
                                colIndex < cellRow.length - 1 || sectionGrid.repeatable
                                  ? "border-r"
                                  : ""
                              }`}
                            >
                              {stackedFields.length ? (
                                <div className="flex min-w-0 flex-col gap-1">
                                  {stackedFields.map((field) => {
                                    const coordinateKind = nocasCoordinateKind(field.token);
                                    if (coordinateKind) {
                                      return (
                                        <NocasCoordinateInput
                                          key={field.id}
                                          token={field.token}
                                          label={`${coordinateKind === "lat" ? "Latitude" : "Longitude"} ${rowIndex + 1}`}
                                          kind={coordinateKind}
                                          value={field.value}
                                          readOnly={field.readOnly}
                                          onChange={(next) => handleLetterFieldChange(field, next)}
                                        />
                                      );
                                    }
                                    if (nocasElevationRow(field.token) != null) {
                                      return (
                                        <input
                                          key={field.id}
                                          type="text"
                                          inputMode="decimal"
                                          data-letter-field-token={field.token}
                                          value={field.value}
                                          readOnly={field.readOnly}
                                          onChange={(e) => {
                                            if (!field.readOnly) {
                                              handleLetterFieldChange(
                                                field,
                                                sanitizeElevationInput(e.target.value)
                                              );
                                            }
                                          }}
                                          onBlur={(e) => {
                                            if (field.readOnly) return;
                                            const raw = e.currentTarget.value;
                                            const formatted = formatElevation(raw);
                                            const next = /\d/.test(formatted) ? formatted : "";
                                            if (next !== raw) handleLetterFieldChange(field, next);
                                          }}
                                          placeholder={field.readOnly ? undefined : "0.00"}
                                          aria-label={`Site Elevation ${rowIndex + 1}`}
                                          aria-readonly={field.readOnly || undefined}
                                          className={`${inputClass(field.readOnly)} min-w-0 !px-1 text-right`}
                                        />
                                      );
                                    }
                                    return (
                                    <textarea
                                      key={field.id}
                                      data-letter-field-token={field.token}
                                      value={field.value}
                                      readOnly={field.readOnly}
                                      rows={1}
                                      ref={autosizeTextArea}
                                      onChange={(e) => {
                                        autosizeTextArea(e.currentTarget);
                                        if (!field.readOnly) {
                                          handleLetterFieldChange(field, e.target.value);
                                        }
                                      }}
                                      placeholder={
                                        field.readOnly
                                          ? undefined
                                          : isNocasCoordinateGrid
                                            ? "Corner"
                                            : `Enter ${field.label}`
                                      }
                                      aria-label={field.label}
                                      aria-readonly={field.readOnly || undefined}
                                      title={
                                        field.readOnly
                                          ? "This value comes from the project and can’t be edited"
                                          : undefined
                                      }
                                      className={inputClass(field.readOnly)}
                                    />
                                    );
                                  })}
                                </div>
                              ) : staticText ? (
                                <span className="block px-2 py-1.5 text-center text-sm font-medium text-slate-700">
                                  {staticText}
                                </span>
                              ) : (
                                <span className="px-2 py-1.5 text-sm text-slate-300">—</span>
                              )}
                            </td>
                            );
                          })}
                          {sectionGrid.repeatable && sectionGrid.gridId ? (
                            <td className="border-b border-slate-200 p-1 align-middle text-center">
                              <button
                                type="button"
                                disabled={
                                  sectionGrid.cells.length <=
                                  repeatableGridMinRows(sectionGrid)
                                }
                                onClick={() =>
                                  handleDeleteRepeatableGridRow(
                                    sectionGrid.gridId!,
                                    rowIndex
                                  )
                                }
                                aria-label={`Remove row ${rowIndex + 1}`}
                                title={
                                  sectionGrid.cells.length <=
                                  repeatableGridMinRows(sectionGrid)
                                    ? `At least ${repeatableGridMinRows(sectionGrid)} row${
                                        repeatableGridMinRows(sectionGrid) === 1
                                          ? ""
                                          : "s"
                                      } required`
                                    : "Remove row"
                                }
                                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-500"
                              >
                                <svg
                                  viewBox="0 0 20 20"
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                >
                                  <path
                                    d="M6 6l8 8M14 6l-8 8"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.8"
                                    strokeLinecap="round"
                                  />
                                </svg>
                              </button>
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sectionGrid.repeatable && sectionGrid.gridId ? (
                    <div className="border-t border-slate-100 px-2 py-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleAddRepeatableGridRow(sectionGrid.gridId!)
                        }
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-brand-navy transition-colors hover:border-brand-blue hover:bg-slate-50"
                      >
                        <span aria-hidden="true" className="text-sm leading-none">
                          +
                        </span>
                        Add row
                      </button>
                    </div>
                  ) : null}
                </div>
                ) : useSectionMirror ? (
                <div className="min-w-0 overflow-x-hidden">
                  <table className="w-full table-fixed border-collapse text-left">
                    <colgroup>
                      <col
                        className={
                          particularsTableLayout?.hasReferenceColumn
                            ? "w-[28%]"
                            : particularsTableLayout?.hasRemarksColumn === false
                              ? "w-[42%]"
                              : "w-[36%]"
                        }
                      />
                      {particularsTableLayout?.hasReferenceColumn ? (
                        <col className="w-[22%]" />
                      ) : null}
                      <col
                        className={
                          particularsTableLayout?.hasReferenceColumn
                            ? "w-[28%]"
                            : particularsTableLayout?.hasRemarksColumn === false
                              ? "w-[58%]"
                              : "w-[40%]"
                        }
                      />
                      {particularsTableLayout?.hasRemarksColumn === false ? null : (
                        <col className="w-[22%]" />
                      )}
                    </colgroup>
                    <thead className="sticky top-0 z-[1]">
                      <tr className="bg-slate-100">
                        <th
                          scope="col"
                          className="border-b border-r border-slate-200 bg-slate-100 px-2 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600"
                        >
                          Particulars
                        </th>
                        {particularsTableLayout?.hasReferenceColumn ? (
                          <th
                            scope="col"
                            className="border-b border-r border-slate-200 bg-slate-100 px-2 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600"
                          >
                            Reference
                          </th>
                        ) : null}
                        <th
                          scope="col"
                          className={`border-b bg-slate-100 px-2 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600 ${
                            particularsTableLayout?.hasRemarksColumn === false
                              ? ""
                              : "border-r border-slate-200"
                          }`}
                        >
                          To be filled
                        </th>
                        {particularsTableLayout?.hasRemarksColumn === false ? null : (
                          <th
                            scope="col"
                            className="border-b border-slate-200 bg-slate-100 px-2 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600"
                          >
                            Remarks
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {mirrorRows.map((mirror, rowIndex) => {
                        const row = mirror.value;
                        const particularsLabel = particularsLabelForLetterFieldRow(
                          row,
                          particularsTableLayout
                        );
                        const referenceLabel = referenceLabelForLetterFieldRow(
                          row,
                          particularsTableLayout
                        );
                        const remarksBare = mirror.remarksToken.replace(
                          /^\{\{|\}\}$/g,
                          ""
                        );
                        const hasExplicitRemarks =
                          mirror.remarks != null ||
                          Object.prototype.hasOwnProperty.call(
                            letterFieldOverrides,
                            mirror.remarksToken
                          ) ||
                          Object.prototype.hasOwnProperty.call(
                            letterFieldOverrides,
                            remarksBare
                          );
                        const remarksRaw = mirror.remarks
                          ? mirror.remarks.value
                          : letterFieldOverrides[mirror.remarksToken] ??
                            letterFieldOverrides[remarksBare] ??
                            "";
                        // Never echo the value cell into Remarks (Word sheet leaves it blank).
                        const remarksValue =
                          !hasExplicitRemarks ||
                          (remarksRaw.trim() !== "" &&
                            remarksRaw.trim() === row.value.trim() &&
                            !mirror.remarks)
                            ? ""
                            : remarksRaw;
                        const remarksReadOnly = Boolean(mirror.remarks?.readOnly);
                        return (
                          <tr
                            key={row.id}
                            className={rowIndex % 2 === 0 ? "bg-white" : "bg-slate-50/70"}
                          >
                            <th
                              scope="row"
                              title={particularsLabel}
                              className="border-b border-r border-slate-200 px-2 py-2 align-top text-xs font-medium leading-snug text-slate-700"
                            >
                              <span className="whitespace-normal break-words font-medium">
                                {particularsLabel}
                              </span>
                            </th>
                            {particularsTableLayout?.hasReferenceColumn ? (
                              <td
                                title={referenceLabel || undefined}
                                className="border-b border-r border-slate-200 px-2 py-2 align-top text-[11px] leading-snug text-slate-500"
                              >
                                <span className="whitespace-normal break-words">
                                  {referenceLabel || "—"}
                                </span>
                              </td>
                            ) : null}
                            <td
                              className={`border-b p-1.5 align-top ${
                                particularsTableLayout?.hasRemarksColumn === false
                                  ? "border-slate-200"
                                  : "border-r border-slate-200"
                              }`}
                            >
                              <textarea
                                data-letter-field-token={row.token}
                                value={row.value}
                                readOnly={row.readOnly}
                                rows={1}
                                ref={autosizeTextArea}
                                onChange={(e) => {
                                  autosizeTextArea(e.currentTarget);
                                  if (!row.readOnly) handleLetterFieldChange(row, e.target.value);
                                }}
                                placeholder={row.readOnly ? undefined : `Enter ${row.label}`}
                                aria-label={row.label}
                                aria-readonly={row.readOnly || undefined}
                                title={
                                  row.readOnly
                                    ? "This value comes from the project and can’t be edited"
                                    : undefined
                                }
                                className={inputClass(row.readOnly)}
                              />
                            </td>
                            {particularsTableLayout?.hasRemarksColumn === false ? null : (
                              <td className="border-b border-slate-200 p-1.5 align-top">
                                <textarea
                                  data-letter-field-token={mirror.remarksToken}
                                  value={remarksValue}
                                  readOnly={remarksReadOnly}
                                  rows={1}
                                  ref={autosizeTextArea}
                                  onChange={(e) => {
                                    autosizeTextArea(e.currentTarget);
                                    if (!remarksReadOnly) {
                                      handleMirrorRemarksChange(
                                        mirror.remarksToken,
                                        e.target.value,
                                        mirror.remarks
                                      );
                                    }
                                  }}
                                  placeholder="—"
                                  aria-label={`Remarks for ${row.label}`}
                                  aria-readonly={remarksReadOnly || undefined}
                                  className={inputClass(remarksReadOnly)}
                                />
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                ) : (
                <div className="min-w-0 overflow-x-hidden">
                  <table className="w-full table-fixed border-collapse text-left">
                    <colgroup>
                      <col className="w-[42%]" />
                      <col className="w-[58%]" />
                    </colgroup>
                    <thead className="sticky top-0 z-[1]">
                      <tr className="bg-slate-100">
                        <th
                          scope="col"
                          className="border-b border-r border-slate-200 bg-slate-100 px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600"
                        >
                          Field
                        </th>
                        <th
                          scope="col"
                          className="border-b border-slate-200 bg-slate-100 px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-600"
                        >
                          Value
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleSectionRows.map((row, rowIndex) => {
                        const rowBare = row.token.replace(/^\{\{|\}\}$/g, "");
                        const strikeGroup = strikeLayouts.find(
                          (group) =>
                            group.source === "choice" &&
                            group.token != null &&
                            group.token.replace(/^\{\{|\}\}$/g, "") === rowBare
                        );
                        const selectedStrike = strikeGroup?.options.some(
                          (option) => option.id === row.value
                        )
                          ? row.value
                          : "";
                        return (
                        <tr
                          key={row.id}
                          className={rowIndex % 2 === 0 ? "bg-white" : "bg-slate-50/70"}
                        >
                          <th
                            scope="row"
                            title={row.label}
                            className="border-b border-r border-slate-200 px-2.5 py-2 align-middle text-xs font-medium leading-snug text-slate-700"
                          >
                            <span className="line-clamp-2 break-words font-medium">
                              {row.label}
                            </span>
                          </th>
                          <td className="border-b border-slate-200 p-1.5 align-middle">
                            {strikeGroup ? (
                              <div
                                className="flex flex-col gap-1 px-1 py-0.5"
                                role="radiogroup"
                                aria-label={row.label}
                              >
                                {strikeGroup.options.map((option, optionIndex) => (
                                  <label
                                    key={option.id}
                                    className="flex cursor-pointer items-start gap-1.5 text-xs leading-snug text-slate-800"
                                  >
                                    <input
                                      type="radio"
                                      name={`strike-${row.id}`}
                                      data-letter-field-token={
                                        optionIndex === 0 ? row.token : undefined
                                      }
                                      checked={selectedStrike === option.id}
                                      disabled={row.readOnly}
                                      onChange={() => {
                                        if (!row.readOnly) {
                                          handleLetterFieldChange(row, option.id);
                                        }
                                      }}
                                      className="mt-0.5"
                                    />
                                    <span>{option.label}</span>
                                  </label>
                                ))}
                              </div>
                            ) : isNocasA1WitnessToken(row.token) ? (
                            <textarea
                              data-letter-field-token={row.token}
                              value={row.value}
                              readOnly={row.readOnly}
                              rows={3}
                              ref={autosizeTextArea}
                              onChange={(e) => {
                                autosizeTextArea(e.currentTarget);
                                if (!row.readOnly) handleLetterFieldChange(row, e.target.value);
                              }}
                              placeholder={row.readOnly ? undefined : "Name\nAddress"}
                              aria-label={row.label}
                              aria-readonly={row.readOnly || undefined}
                              title={
                                row.readOnly
                                  ? "This value comes from the project and can’t be edited"
                                  : undefined
                              }
                              className={inputClass(row.readOnly)}
                            />
                            ) : (
                            <input
                              type="text"
                              data-letter-field-token={row.token}
                              value={row.value}
                              readOnly={row.readOnly}
                              onChange={(e) => {
                                if (!row.readOnly) handleLetterFieldChange(row, e.target.value);
                              }}
                              placeholder={
                                isNocasHighestElevationToken(row.token)
                                  ? "Highest elevation from the rows above"
                                  : row.readOnly
                                    ? undefined
                                    : `Enter ${row.label}`
                              }
                              aria-label={row.label}
                              aria-readonly={row.readOnly || undefined}
                              title={
                                isNocasHighestElevationToken(row.token)
                                  ? "Calculated from the highest Site Elevation (AMSL) row"
                                  : row.readOnly
                                    ? "This value comes from the project and can’t be edited"
                                    : undefined
                              }
                              className={inputClass(row.readOnly)}
                            />
                            )}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                )}
              </div>
              ) : null}
              {piiPhotoCanUpload &&
              section.title.trim().toLowerCase() === "person" ? (
                <div className="border-t border-slate-200 bg-white px-2.5 py-2">
                  <div className="grid grid-cols-[42%_58%] items-center">
                    <span className="text-xs font-medium text-slate-700">Photo</span>
                    <label
                      className={`inline-flex w-fit items-center rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-brand-navy hover:border-brand-blue hover:bg-slate-50 ${
                        piiPhotoUploading ? "cursor-wait opacity-60" : "cursor-pointer"
                      }`}
                    >
                      {piiPhotoUploading ? "Uploading..." : "Add Photo"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={piiPhotoUploading}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void handlePersonalIdentificationPhotoUpload(file);
                        }}
                      />
                    </label>
                  </div>
                  {piiPhotoError ? (
                    <p className="mt-1 text-xs text-red-600">{piiPhotoError}</p>
                  ) : null}
                </div>
              ) : null}
              </section>
                );
              })}
              {detailsFieldRows.length === 0
                ? detailsFieldsFallbackRows.map((row) => (
                    <div
                      key={row.key}
                      className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-[minmax(8rem,11rem)_1fr] sm:gap-3"
                    >
                      <div className="text-sm font-medium text-gray-600">{row.label}</div>
                      <div
                        className="break-words text-sm text-gray-900 sm:min-w-0 sm:break-all"
                        title={row.value.length > 120 ? row.value : undefined}
                      >
                        {row.value}
                      </div>
                    </div>
                  ))
                : null}
            </div>
          )}
          </div>
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize details and document preview"
            aria-valuemin={DETAILS_PANE_MIN_PERCENT}
            aria-valuemax={DETAILS_PANE_MAX_PERCENT}
            aria-valuenow={Math.round(detailsPanePercent)}
            title="Drag to resize"
            onPointerDown={handlePaneResizeStart}
            className={`relative z-10 hidden w-3 shrink-0 cursor-col-resize touch-none self-stretch lg:flex lg:items-center lg:justify-center ${
              isResizingPanes ? "bg-brand-blue/5" : "hover:bg-slate-100/80"
            }`}
          >
            <div
              className={`absolute inset-y-0 left-1/2 w-px -translate-x-1/2 ${
                isResizingPanes ? "bg-brand-blue" : "bg-slate-300"
              }`}
            />
            <div
              className={`relative flex h-8 w-4 items-center justify-center rounded-md border bg-white shadow-sm ${
                isResizingPanes
                  ? "border-brand-blue text-brand-blue"
                  : "border-slate-300 text-slate-500"
              }`}
            >
              <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
          </div>
          <div
            ref={previewPaneScrollRef}
            className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden lg:h-full lg:[flex:var(--preview-pane-grow)_1_0%]"
          >
            <ApplicationDocumentPreviewPane
              ref={previewPaneHandleRef}
              scrollParentRef={previewPaneScrollRef}
              title={
                selectedApplication ? `${selectedApplication} Preview` : "Application Preview"
              }
              htmlContent={previewHtml}
              fileUrl={previewUrl}
              isLoading={isPreviewLoading}
              loadError={previewError}
              notice={previewNotice}
              onLetterTokenClick={focusLetterFieldFromPreviewToken}
            />
          </div>
        </div>
      </section>

      <DocumentPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        fileUrl={previewUrl}
        htmlContent={previewHtml}
        fieldMapping={previewFieldMapping}
        isLoading={isPreviewLoading}
        loadError={previewError}
        title={selectedApplication ? `${selectedApplication} Preview` : "Application Preview"}
        autoMockSignAfterOpen={autoMockSignAfterPreviewOpen}
        mockSignMode={mockSignMode}
        mockSecondSignLabel={mockSecondSignLabel}
        mockPrincipalSignLabel={principalApplicantLabel}
        onSave={projectId ? handleSaveApplicationPdf : undefined}
        isSaving={isSavingPdf}
        saveDisabled={!projectId || !previewReadyForSave}
        saveCompleted={pdfSavedForCurrentPreview}
        storedPdfDownloadUrl={storedSigningPdfUrl}
        saveFeedbackError={savePdfError}
        saveFeedbackSuccess={savePdfError ? null : savePdfMessage}
        hideSaveButton={true}
        showMockSignButton={
          applicationWorkflowStage === "in_process" && mockSignAvailability.actionAvailable
        }
        onMockSignComplete={handleMockSignComplete}
        mockSignBusy={isSigningPdf}
        showLetterVariantSelector
        showAcceptanceOption={isDualLetterType(previewTemplateType)}
        documentOptions={previewDocumentOptions}
        letterVariant={previewDocSelection}
        onLetterVariantChange={handlePreviewDocSelectionChange}
        letterVariantDisabled={
          isPreviewLoading || isSavingPdf || isSigningPdf || !catalogDocumentsReady
        }
        notice={previewNotice}
      />

      {applicationPdfSavedDialogOpen && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="application-pdf-saved-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
            <div className="bg-brand-navy px-6 py-3">
              <h2 id="application-pdf-saved-title" className="text-lg font-semibold text-white">
                Application saved
              </h2>
            </div>
            <div className="px-6 py-5">
              <p className="text-sm text-gray-600">
                Every document is saved. The application is now in{" "}
                <span className="font-medium text-gray-800">In Process</span>.
              </p>
            </div>
            <div className="flex justify-end border-t border-gray-100 px-6 py-4">
              <button
                type="button"
                onClick={() => {
                  setApplicationPdfSavedDialogOpen(false);
                  const url = pendingDashboardUrl ?? "/userdashboard";
                  setPendingDashboardUrl(null);
                  router.push(url);
                }}
                className={`rounded-lg px-5 py-2 text-sm font-semibold ${BTN_PRIMARY}`}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      <DscPanVerifyModal
        open={Boolean(dscPanVerify)}
        isMatch={dscPanVerify?.isMatch ?? false}
        pan={dscPanVerify?.pan ?? ""}
        signerLabel={dscPanVerify?.signerLabel}
        requireMatch={dscPanVerify?.requireMatch}
        panPossessive={dscPanVerify?.panPossessive}
        onContinue={() => handleDscPanVerifyDecision(true)}
        onCancel={() => handleDscPanVerifyDecision(false)}
      />

      <DscExpiryModal
        open={Boolean(dscExpiryPrompt)}
        title={dscExpiryPrompt?.title}
        message={dscExpiryPrompt?.message ?? ""}
        allowContinue={dscExpiryPrompt?.allowContinue}
        onContinue={() => handleDscExpiryDecision(true)}
        onCancel={() => handleDscExpiryDecision(false)}
      />

      <SignOnBehalfOwnerModal
        open={onBehalfConfirmOpen}
        principalLabel={principalApplicantLabel}
        onCancel={() => setOnBehalfConfirmOpen(false)}
        onContinue={() => {
          setOnBehalfConfirmOpen(false);
          void signDirectlyRef.current({ onBehalfOfOwner: true, role: "owner" });
        }}
      />

      {saveSuccessDialogOpen && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-success-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
            <div className="bg-brand-navy px-6 py-3">
              <h2 id="save-success-title" className="text-lg font-semibold text-white">
                Application signed
              </h2>
            </div>
            <div className="px-6 py-5">
              <p className="text-sm text-gray-600">
                Your application has been signed and saved. The application is now in{" "}
                <span className="font-medium text-gray-800">In Process</span>.
              </p>
            </div>
            <div className="flex justify-end border-t border-gray-100 px-6 py-4">
              <button
                type="button"
                onClick={() => {
                  setSaveSuccessDialogOpen(false);
                  const url = pendingDashboardUrl ?? "/userdashboard";
                  setPendingDashboardUrl(null);
                  router.push(url);
                }}
                className={`rounded-lg px-5 py-2 text-sm font-semibold ${BTN_PRIMARY}`}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {signedDocSuccessDialogOpen && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signed-doc-success-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
            <div className="bg-brand-navy px-6 py-3">
              <h2 id="signed-doc-success-title" className="text-lg font-semibold text-white">
                Signed document saved
              </h2>
            </div>
            <div className="px-6 py-5">
              <p className="text-sm text-gray-600">
                Your signed application PDF has been saved to the project. The application is now in{" "}
                <span className="font-medium text-gray-800">Approved or Verified</span>.
              </p>
            </div>
            <div className="flex justify-end border-t border-gray-100 px-6 py-4">
              <button
                type="button"
                onClick={() => {
                  setSignedDocSuccessDialogOpen(false);
                  const url = pendingDashboardUrl ?? "/userdashboard";
                  setPendingDashboardUrl(null);
                  router.push(url);
                }}
                className={`rounded-lg px-5 py-2 text-sm font-semibold ${BTN_PRIMARY}`}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(lifecycleConfirmType)}
        onClose={() => {
          if (!lifecycleActionBusy) setLifecycleConfirmType(null);
        }}
        title={
          lifecycleConfirmType === "delete"
            ? "Delete application?"
            : lifecycleConfirmType === "back_to_draft"
              ? "Move back to draft?"
              : "Reject this application?"
        }
        maxWidth="sm"
      >
        {lifecycleConfirmType && (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  lifecycleConfirmType === "delete"
                    ? "bg-rose-50 text-rose-600"
                    : lifecycleConfirmType === "back_to_draft"
                      ? "bg-slate-100 text-brand-navy"
                      : "bg-amber-50 text-amber-600"
                }`}
              >
                {lifecycleConfirmType === "delete" ? (
                  <Trash2 className="h-4 w-4" />
                ) : lifecycleConfirmType === "back_to_draft" ? (
                  <RotateCcw className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-brand-navy">
                  {selectedApplication?.trim() || "Application"}
                </p>
                <p className="mt-0.5 truncate text-xs text-gray-500">
                  {projectData?.title?.trim() || "This project"}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-gray-600">
                  {lifecycleConfirmType === "delete"
                    ? "This application will be permanently removed. This cannot be undone."
                    : lifecycleConfirmType === "back_to_draft"
                      ? "This application will return to Draft and existing signatures will be cleared."
                      : "This application will move to Rejected. Owner and consultant will be notified."}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLifecycleConfirmType(null)}
                disabled={Boolean(lifecycleActionBusy)}
                className="rounded-lg border border-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void runLifecycleActionRef.current?.(lifecycleConfirmType)}
                disabled={Boolean(lifecycleActionBusy)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  lifecycleConfirmType === "delete"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : lifecycleConfirmType === "back_to_draft"
                      ? "bg-brand-navy hover:bg-brand-navy/90"
                      : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {lifecycleActionBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : lifecycleConfirmType === "delete" ? (
                  <Trash2 className="h-4 w-4" />
                ) : lifecycleConfirmType === "back_to_draft" ? (
                  <RotateCcw className="h-4 w-4" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                {lifecycleActionBusy
                  ? lifecycleConfirmType === "delete"
                    ? "Deleting…"
                    : lifecycleConfirmType === "back_to_draft"
                      ? "Moving…"
                      : "Rejecting…"
                  : lifecycleConfirmType === "delete"
                    ? "Yes, delete"
                    : lifecycleConfirmType === "back_to_draft"
                      ? "Yes, move to draft"
                      : "Yes, reject"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

