import { NextRequest, NextResponse } from "next/server";
import type { TemplateType } from "@/app/templates/templateGenerators";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import path from "node:path";
import { readFile } from "node:fs/promises";

import { CATALOG_SAVED_PDF_QR_SENTINEL, PROJECT_SAVED_PDF_QR_SENTINEL } from "./constants";
import {
  CLEAN_APPOINTMENT_HTML_TYPES,
  isLegacySubAppointmentHtml,
  mergeBuildingProposalOfficerZoneParagraphs,
} from "@/app/utils/cleanAppointmentLetterTypes";
import {
  applyNocasElevationFields,
  spaceNocasCoordinatesInHtml,
} from "@/app/utils/nocasCoordinates";
import { isNocasSurveyorType } from "@/app/utils/nocasSurveyorType";
import {
  finalizeHtmlAddressLines,
  prepareTemplateHtmlForAddressLines,
  reapplyApplicantAddressLayoutOnFieldMap,
} from "@/app/utils/addressLinePreviewLayout";
import { enrichConsultantAppointmentFields } from "@/app/utils/enrichConsultantAppointmentFields";
import { normalizeSalutation } from "@/app/utils/personSalutation";
import { personalIdentificationDesignationFromMeta } from "@/app/utils/applicantRecordFields";
import {
  applyPersonalIdentificationFromApplicant,
  isPersonalIdentificationHtml,
  ownerApplicantRecordFromDetails,
  renderPersonalIdentificationFields,
} from "@/app/utils/personalIdentificationFields";
import {
  applyCatalogStrikeGroupsToHtml,
  blankUnusedCatalogStrikeFieldsInHtml,
  applyRepeatableTokenGridRowCountsFromPreviewFields,
  catalogDocumentShowsLetterhead,
  catalogDocumentShowsQrcode,
  findNocasArchitectApplicant,
  findNocasSurveyorApplicant,
  isTokenGridInternalDraftKey,
  NOCAS_A1_AUTH_TOKENS,
  NOCAS_SURVEYOR_TOKENS,
  nocasA1AuthFieldsFromArchitect,
  applyEditableLetterFieldDefaults,
  nocasSurveyorFieldsFromApplicant,
  nocasSurveyorFirmFromApplicant,
  normalizePlotTypeLabelsInTemplateHtml,
  plotBelongsToFromPreviewFields,
  PLOT_BELONGS_TO_FIELD_KEY,
  resolveCatalogDocumentForPreview,
  nocasSurveyorUserId,
  fireBuildingRiseFromHeight,
  fireOccupancyGroupFromBuildingType,
  fireGrossConstructionAreaSqm,
  fireFeeAmountFromGrossArea,
  numberToDigitWords,
} from "@/app/utils/applicationCatalog";
import { fetchApplicantDetailsWithFallback } from "@/app/utils/resolveApplicantDetailsForProject";
import {
  primaryApplicantLabelFromRoster,
  type ApplicantLike,
} from "@/app/utils/projectAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Closer to this project's Supabase region when the function is deployed on Vercel. */
export const preferredRegion = "bom1";

const templateTextCache = new Map<string, string>();

function readTemplateCache(key: string): string | undefined {
  if (process.env.NODE_ENV === "development") return undefined;
  return templateTextCache.get(key);
}

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
const supabaseServiceRoleKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";

/**
 * Ensure {{HEIGHT_OF_BUILDING}} / {{BUILDING_HEIGHT}} are filled from
 * `projects.building_details.height` when the client omitted them.
 */
async function fillBuildingHeightFieldsFromProject(
  fields: Record<string, string | undefined>,
  projectId: string | undefined
): Promise<Record<string, string | undefined>> {
  const existing = (
    fields["{{HEIGHT_OF_BUILDING}}"] ||
    fields["{{BUILDING_HEIGHT}}"] ||
    fields.height_of_building ||
    fields.building_height ||
    ""
  ).trim();
  const withRise = (
    next: Record<string, string | undefined>,
    height: string
  ): Record<string, string | undefined> => {
    const rise = fireBuildingRiseFromHeight(height);
    if (!rise) return next;
    return {
      ...next,
      "{{FIRE_BUILDING_RISE}}": rise,
      fire_building_rise: rise,
    };
  };
  const withOccupancy = (
    next: Record<string, string | undefined>,
    buildingType: unknown
  ): Record<string, string | undefined> => {
    const occupancy = fireOccupancyGroupFromBuildingType(buildingType);
    if (!occupancy) return next;
    return {
      ...next,
      "{{FIRE_OCCUPANCY_GROUP}}": occupancy,
      fire_occupancy_group: occupancy,
    };
  };
  const withGrossConstructionArea = (
    next: Record<string, string | undefined>,
    buildingDetails: Record<string, unknown> | null
  ): Record<string, string | undefined> => {
    const area = fireGrossConstructionAreaSqm(buildingDetails);
    if (!area) return next;
    const filled: Record<string, string | undefined> = {
      ...next,
      "{{GROSS_BUILT_UP_AREA_SQM}}": area,
      gross_built_up_area_sqm: area,
    };
    const say = numberToDigitWords(area.replace(/,/g, ""));
    if (say) {
      filled["{{GROSS_BUILT_UP_AREA_SAY_SQM}}"] = say;
      filled.gross_built_up_area_say_sqm = say;
    }
    const scrutiny = fireFeeAmountFromGrossArea(area, 15.9);
    const fireFee = fireFeeAmountFromGrossArea(area, 159);
    if (scrutiny) filled["{{SCRUTINY_FEE_AMOUNT}}"] = scrutiny;
    if (fireFee) filled["{{FIRE_SERVICE_FEE_AMOUNT}}"] = fireFee;
    return filled;
  };
  if (!projectId?.trim() || !supabaseUrl || !supabaseServiceRoleKey) {
    return existing ? withRise(fields, existing) : fields;
  }
  try {
    const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await admin
      .from("projects")
      .select("building_details")
      .eq("id", projectId.trim())
      .maybeSingle();
    const bd =
      data?.building_details && typeof data.building_details === "object"
        ? (data.building_details as Record<string, unknown>)
        : null;
    const height = existing || String(bd?.height ?? "").trim();
    let next = fields;
    if (height && !existing) {
      next = {
        ...next,
        "{{HEIGHT_OF_BUILDING}}": height,
        "{{BUILDING_HEIGHT}}": height,
        height_of_building: height,
        building_height: height,
      };
    }
    if (height) next = withRise(next, height);
    next = withOccupancy(next, bd?.buildingType);
    next = withGrossConstructionArea(next, bd);
    return next;
  } catch (err) {
    console.warn("[application-preview-html] building height fill failed:", err);
    return existing ? withRise(fields, existing) : fields;
  }
}

function pickArchitectFromApplicantsJson(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  const list = Array.isArray((raw as { applicants?: unknown }).applicants)
    ? ((raw as { applicants: unknown[] }).applicants as Record<string, unknown>[])
    : [];
  const match = list.find((row) => {
    const t = String(row.applicantType ?? row.applicant_type ?? "").toLowerCase();
    if (isNocasSurveyorType(t)) return false;
    return t.includes("architect") || t.includes("licensed surveyor");
  });
  return match || null;
}

/** Fill {{FIRE_ARCH_EMAIL}} / {{FIRE_ARCH_TEL_NO}} from Architect roster + auth metadata. */
async function fillArchitectContactFieldsFromProject(
  fields: Record<string, string | undefined>,
  projectId: string | undefined
): Promise<Record<string, string | undefined>> {
  const needEmail = !(fields["{{FIRE_ARCH_EMAIL}}"] || fields.fire_arch_email || "").trim();
  const needTel = !(fields["{{FIRE_ARCH_TEL_NO}}"] || fields.fire_arch_tel_no || "").trim();
  const faxRaw = (fields["{{FIRE_ARCH_FAX_NO}}"] || fields.fire_arch_fax_no || "").trim();
  const needFax = !faxRaw;
  if ((!needEmail && !needTel && !needFax) || !projectId?.trim() || !supabaseUrl || !supabaseServiceRoleKey) {
    if (needFax) {
      return {
        ...fields,
        "{{FIRE_ARCH_FAX_NO}}": "-",
        fire_arch_fax_no: "-",
      };
    }
    return fields;
  }
  try {
    const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: project } = await admin
      .from("projects")
      .select("applicant_details,architect_user_id")
      .eq("id", projectId.trim())
      .maybeSingle();
    const arch = pickArchitectFromApplicantsJson(project?.applicant_details);
    let email = String(arch?.email ?? arch?.Email ?? "").trim();
    let tel = String(
      arch?.alternate_phone ??
        arch?.alternatePhone ??
        arch?.mobile ??
        arch?.phone ??
        arch?.telephone ??
        ""
    ).trim();
    const userId = String(
      arch?.user_id ?? arch?.userId ?? project?.architect_user_id ?? ""
    ).trim();
    if (userId && ((needEmail && !email) || (needTel && !tel))) {
      const { data: userData } = await admin.auth.admin.getUserById(userId);
      const meta = (userData.user?.user_metadata || {}) as Record<string, unknown>;
      if (!email) {
        email = String(meta.email ?? userData.user?.email ?? "").trim();
      }
      if (!tel) {
        tel = String(
          meta.alternate_phone ?? meta.mobile ?? meta.phone ?? ""
        ).trim();
      }
    }
    const next = { ...fields };
    if (needEmail && email) {
      next["{{FIRE_ARCH_EMAIL}}"] = email;
      next.fire_arch_email = email;
    }
    if (needTel && tel) {
      next["{{FIRE_ARCH_TEL_NO}}"] = tel;
      next.fire_arch_tel_no = tel;
    }
    if (needFax) {
      next["{{FIRE_ARCH_FAX_NO}}"] = "-";
      next.fire_arch_fax_no = "-";
    }
    return next;
  } catch (err) {
    console.warn("[application-preview-html] architect contact fill failed:", err);
    return fields;
  }
}

/** Fill NOCAS surveyor fields from the project's Licensed Surveyor - NOCAS roster row + profile. */
async function fillNocasSurveyorFields(
  fields: Record<string, string | undefined>,
  projectId: string | undefined,
  html: string
): Promise<Record<string, string | undefined>> {
  if (
    !projectId?.trim() ||
    !supabaseUrl ||
    !supabaseServiceRoleKey ||
    !NOCAS_SURVEYOR_TOKENS.some((token) => html.includes(token))
  ) {
    return fields;
  }
  try {
    const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const roster = await fetchApplicantDetailsWithFallback(admin, projectId);
    let surveyor = findNocasSurveyorApplicant(roster?.applicants);
    if (!surveyor && !roster?.applicants?.length) {
      const { data: project } = await admin
        .from("projects")
        .select("applicant_details")
        .eq("id", projectId.trim())
        .maybeSingle();
      surveyor = findNocasSurveyorApplicant(
        (project?.applicant_details as { applicants?: unknown } | null)?.applicants
      );
    }
    if (!surveyor) return fields;
    const userId = nocasSurveyorUserId(surveyor);
    let meta: Record<string, unknown> | null = null;
    if (userId) {
      const { data: userData } = await admin.auth.admin.getUserById(userId);
      if (userData?.user) {
        meta = (userData.user.user_metadata || {}) as Record<string, unknown>;
      }
    }
    const resolved = nocasSurveyorFieldsFromApplicant(surveyor, meta);
    const next = { ...fields };
    for (const token of NOCAS_SURVEYOR_TOKENS) {
      if (resolved[token]) next[token] = resolved[token];
    }
    const firm = nocasSurveyorFirmFromApplicant(surveyor, meta);
    if (firm && html.includes("{{CONSULTANT_FIRM}}")) next["{{CONSULTANT_FIRM}}"] = firm;
    return next;
  } catch (err) {
    console.warn("[application-preview-html] NOCAS surveyor fill failed:", err);
    return fields;
  }
}

/** Fill Undertaking 1A authorisation tokens from the project's appointed Architect. */
async function fillNocasA1ArchitectAuthFields(
  fields: Record<string, string | undefined>,
  projectId: string | undefined,
  html: string
): Promise<Record<string, string | undefined>> {
  if (
    !projectId?.trim() ||
    !supabaseUrl ||
    !supabaseServiceRoleKey ||
    !NOCAS_A1_AUTH_TOKENS.some((token) => html.includes(token))
  ) {
    return fields;
  }
  try {
    const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const roster = await fetchApplicantDetailsWithFallback(admin, projectId);
    let architect = findNocasArchitectApplicant(roster?.applicants);
    let architectUserId = nocasSurveyorUserId(architect);
    if (!architectUserId) {
      const { data: project } = await admin
        .from("projects")
        .select("applicant_details,architect_user_id")
        .eq("id", projectId.trim())
        .maybeSingle();
      if (!architect) {
        architect = findNocasArchitectApplicant(
          (project?.applicant_details as { applicants?: unknown } | null)?.applicants
        );
        architectUserId = nocasSurveyorUserId(architect);
      }
      if (!architectUserId) {
        architectUserId = String(project?.architect_user_id ?? "").trim();
      }
    }
    let meta: Record<string, unknown> | null = null;
    if (architectUserId) {
      const { data: userData } = await admin.auth.admin.getUserById(architectUserId);
      if (userData?.user) {
        meta = (userData.user.user_metadata || {}) as Record<string, unknown>;
        if (!meta.email && userData.user.email) meta.email = userData.user.email;
      }
    }
    if (!architect && !meta) return fields;
    const resolved = nocasA1AuthFieldsFromArchitect(architect, meta);
    const next = { ...fields };
    for (const token of NOCAS_A1_AUTH_TOKENS) {
      if (resolved[token] && !String(next[token] ?? "").trim()) {
        next[token] = resolved[token];
      }
    }
    return next;
  } catch (err) {
    console.warn("[application-preview-html] Undertaking 1A architect fill failed:", err);
    return fields;
  }
}

/**
 * Fill {{SALUTATION}} from raw_user_meta_data of the user linked to this project
 * (`projects.user_id`), the same account whose profile supplies the person's details.
 */
async function fillSalutationFromApplicantMetadata(
  fields: Record<string, string | undefined>,
  projectId: string | undefined,
  html: string
): Promise<Record<string, string | undefined>> {
  if (!html.includes("{{SALUTATION}}") || !projectId?.trim() || !supabaseUrl || !supabaseServiceRoleKey) {
    return fields;
  }
  try {
    const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: project } = await admin
      .from("projects")
      .select("user_id")
      .eq("id", projectId.trim())
      .maybeSingle();
    const userId = String(project?.user_id ?? "").trim();
    let salutation = "";
    if (userId) {
      const { data: userData } = await admin.auth.admin.getUserById(userId);
      const meta = (userData.user?.user_metadata || {}) as Record<string, unknown>;
      salutation = normalizeSalutation(meta.salutation);
    }
    return {
      ...fields,
      "{{SALUTATION}}": salutation,
      SALUTATION: salutation,
    };
  } catch (err) {
    console.warn("[application-preview-html] salutation fill failed:", err);
    return fields;
  }
}

function isPersonalIdentificationTemplate(html: string): boolean {
  return (
    html.includes("PERSONAL IDENTIFICATION INFORMATION") &&
    html.includes('class="photo-box"')
  );
}

async function loadProjectUserMetadata(
  projectId: string
): Promise<Record<string, unknown> | null> {
  if (!supabaseUrl || !supabaseServiceRoleKey) return null;
  const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: project } = await admin
    .from("projects")
    .select("user_id")
    .eq("id", projectId.trim())
    .maybeSingle();
  const userId = String(project?.user_id ?? "").trim();
  if (!userId) return null;
  const { data: userData } = await admin.auth.admin.getUserById(userId);
  return (userData.user?.user_metadata || {}) as Record<string, unknown>;
}

/** {{SIGNATORY_DESIGNATION}} from the linked user's entity_type / entity_signer mapping. */
async function fillPersonalIdentificationDesignation(
  fields: Record<string, string | undefined>,
  projectId: string | undefined,
  html: string
): Promise<Record<string, string | undefined>> {
  if (!html.includes("{{SIGNATORY_DESIGNATION}}") || !projectId?.trim()) {
    return fields;
  }
  try {
    const meta = await loadProjectUserMetadata(projectId);
    const mapped = personalIdentificationDesignationFromMeta(meta);
    const designation =
      mapped === "Name of Person" && !isPersonalIdentificationTemplate(html) ? "" : mapped;
    return {
      ...fields,
      "{{SIGNATORY_DESIGNATION}}": designation,
      SIGNATORY_DESIGNATION: designation,
    };
  } catch (err) {
    console.warn("[application-preview-html] designation fill failed:", err);
    return fields;
  }
}

async function loadOwnerApplicantRecord(
  projectId: string
): Promise<Record<string, unknown> | null> {
  if (!supabaseUrl || !supabaseServiceRoleKey) return null;
  const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: roster } = await admin.rpc("get_applicant_details_for_project", {
    p_project_id: projectId.trim(),
  });
  const fromRpc = ownerApplicantRecordFromDetails(roster);
  if (fromRpc) return fromRpc;
  const { data: project } = await admin
    .from("projects")
    .select("applicant_details")
    .eq("id", projectId.trim())
    .maybeSingle();
  return ownerApplicantRecordFromDetails(project?.applicant_details);
}

/** PII identity and address fields from the owner applicant_details row. */
async function fillPersonalIdentificationFields(
  fields: Record<string, string | undefined>,
  projectId: string | undefined,
  html: string
): Promise<Record<string, string | undefined>> {
  if (!isPersonalIdentificationHtml(html) || !projectId?.trim()) return fields;
  try {
    const applicant = await loadOwnerApplicantRecord(projectId);
    return applyPersonalIdentificationFromApplicant(fields, applicant);
  } catch (err) {
    console.warn("[application-preview-html] identification fields fill failed:", err);
    return applyPersonalIdentificationFromApplicant(fields, null);
  }
}

/** Profile photo on Personal Identification Information, from authorized_signatory_photo_url. */
async function fillPersonalIdentificationPhoto(
  html: string,
  projectId: string | undefined
): Promise<string> {
  if (!isPersonalIdentificationTemplate(html) || !projectId?.trim()) return html;
  try {
    const meta = await loadProjectUserMetadata(projectId);
    const photoUrl = String(meta?.authorized_signatory_photo_url ?? "").trim();
    if (!/^https?:\/\//i.test(photoUrl)) return html;
    return html.replace(
      /(<div class="photo-box"[^>]*>)\s*Photo\s*(<\/div>)/,
      `$1<img src="${escapeHtml(photoUrl)}" alt="Photo" />$2`
    );
  } catch (err) {
    console.warn("[application-preview-html] photo fill failed:", err);
    return html;
  }
}

const TEMPLATE_BUCKET =
  process.env.SUPABASE_APPLICATION_TEMPLATE_BUCKET?.trim() ||
  process.env.NEXT_PUBLIC_APPLICATION_TEMPLATE_BUCKET?.trim() ||
  "Application_Templates";

const TEMPLATE_PATH_MAP: Record<TemplateType, string> = {
  Architect: "General/consultants/architect/appointment.html",
  "Licensed Surveyor": "General/consultants/licensed-surveyor/appointment.html",
  "Structural Engineer": "General/consultants/structural-engineer/appointment.html",
  "Fire Safety Consultant": "General/consultants/fire-safety-consultant/appointment.html",
  "M&E Consultant": "General/consultants/me-consultant/appointment.html",
  Plumber: "General/consultants/plumber/appointment.html",
  "Parking Consultant": "General/consultants/parking-consultant/appointment.html",
  "Rainwater Consultant": "General/consultants/rainwater-consultant/appointment.html",
  "Site Supervisor": "General/consultants/site-supervisor/appointment.html",
  Horticulturist: "General/consultants/horticulturist/appointment.html",
  "Landscape Consultant": "General/consultants/landscape-consultant/appointment.html",
  "Geotechnical Consultant": "General/consultants/geotechnical-consultant/appointment.html",
  "Environmental Consultant": "General/consultants/environmental-consultant/appointment.html",
  "Town Planner": "General/consultants/town-planner/appointment.html",
  "PMC / Project Manager": "General/consultants/pmc-project-manager/appointment.html",
};

/** Storage errors sometimes expose `message` as JSON (e.g. `{ "url": "..." }`) — normalize for UI. */
function describeStorageTemplateDownloadError(
  err: { message?: string; statusCode?: string },
  objectPath: string,
  bucket: string
): string {
  const raw = (err.message ?? "").trim();
  let parsed: Record<string, unknown> | null = null;
  if (raw.startsWith("{")) {
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  const status = err.statusCode ?? (parsed?.statusCode as string | undefined);
  const nestedMsg =
    parsed && typeof parsed.message === "string" ? parsed.message.trim() : "";
  const looksLikeJsonOnlyUrl =
    parsed &&
    typeof parsed.url === "string" &&
    Object.keys(parsed).length <= 2 &&
    !nestedMsg;

  const combined = `${raw} ${nestedMsg}`.toLowerCase();
  const likelyMissing =
    status === "404" ||
    /not\s*found|does\s*not\s*exist|object\s+not\s*found/i.test(combined) ||
    looksLikeJsonOnlyUrl;

  if (likelyMissing) {
    return `Missing template "${objectPath}" in Storage bucket "${bucket}". Upload it from your repo (e.g. html/General/consultants/architect/acceptance.html) or confirm the file name matches exactly.`;
  }

  if (nestedMsg) return nestedMsg;
  if (raw && !raw.startsWith("{")) return raw;

  return `Could not download "${objectPath}" from bucket "${bucket}". Check Storage policies and that the file exists.`;
}

const SHARED_CSS_STORAGE_PATH = "_shared/application-templates.css";

/**
 * When true, HTML/CSS is read from the repo `html/` folder before Storage.
 * Default: Supabase Storage bucket `Application_Templates` first; repo is fallback only.
 */
function preferLocalApplicationTemplates(): boolean {
  const local = process.env.USE_LOCAL_APPLICATION_TEMPLATES?.trim().toLowerCase();
  if (local === "1" || local === "true" || local === "yes" || local === "on") {
    return true;
  }
  // Legacy opt-out of Storage-first (local first when explicitly disabled).
  const legacy = process.env.USE_SUPABASE_APPLICATION_TEMPLATES?.trim().toLowerCase();
  if (legacy === "0" || legacy === "false" || legacy === "off") {
    return true;
  }
  return false;
}

/**
 * Read `html/<objectPath>` from the repo (committed on GitHub, deployed with the app).
 */
async function readRepoApplicationTemplateHtml(
  objectPath: string
): Promise<string | null> {
  const cached = readTemplateCache(`repo:${objectPath}`);
  if (cached !== undefined) return cached;
  const rawBase =
    process.env.APPLICATION_TEMPLATES_LOCAL_DIR?.trim() ||
    path.join("html");
  const base = path.isAbsolute(rawBase)
    ? path.resolve(rawBase)
    : path.resolve(process.cwd(), rawBase);
  const abs = path.resolve(base, objectPath);
  const rel = path.relative(base, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;

  try {
    const text = await readFile(abs, "utf8");
    if (process.env.NODE_ENV !== "development") {
      templateTextCache.set(`repo:${objectPath}`, text);
    }
    if (process.env.NODE_ENV === "development") {
      console.log("[application-preview-html] using repo template:", abs);
    }
    return text;
  } catch {
    return null;
  }
}

async function downloadStorageTemplateText(
  supabase: SupabaseClient,
  objectPath: string
): Promise<string | null> {
  const cached = readTemplateCache(`storage:${objectPath}`);
  if (cached !== undefined) return cached;
  const { data: file, error: downloadError } = await supabase.storage
    .from(TEMPLATE_BUCKET)
    .download(objectPath);

  if (downloadError) {
    throw new Error(
      describeStorageTemplateDownloadError(downloadError, objectPath, TEMPLATE_BUCKET)
    );
  }
  if (!file) return null;
  const text = await file.text();
  templateTextCache.set(`storage:${objectPath}`, text);
  return text;
}

/** Bundled shared CSS shipped with the app (letterhead, layout, typography). */
async function readBundledSharedApplicationCss(): Promise<string> {
  const cached = readTemplateCache("css:bundled");
  if (cached !== undefined) return cached;
  const rawBase =
    process.env.APPLICATION_TEMPLATES_LOCAL_DIR?.trim() ||
    path.join("html");
  const base = path.isAbsolute(rawBase)
    ? path.resolve(rawBase)
    : path.resolve(process.cwd(), rawBase);
  const abs = path.resolve(base, "_shared", "application-templates.css");
  const rel = path.relative(base, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return "";
  try {
    const text = await readFile(abs, "utf8");
    templateTextCache.set("css:bundled", text);
    return text;
  } catch {
    return "";
  }
}

/** Shared letter chrome — Storage `_shared/application-templates.css`, then repo fallback. */
async function loadSharedArchitectApplicationCss(
  supabase?: SupabaseClient,
  _opts?: { preferBundledCss?: boolean }
): Promise<string> {
  const bundled = await readBundledSharedApplicationCss();
  if (bundled.trim()) return bundled;

  if (supabase && !preferLocalApplicationTemplates()) {
    try {
      const fromStorage = await downloadStorageTemplateText(
        supabase,
        SHARED_CSS_STORAGE_PATH
      );
      if (fromStorage?.trim()) {
        if (process.env.NODE_ENV === "development") {
          console.log(
            "[application-preview-html] using Storage shared CSS:",
            SHARED_CSS_STORAGE_PATH
          );
        }
        return fromStorage;
      }
    } catch (error) {
      if (process.env.NODE_ENV === "development") {
        console.warn(
          "[application-preview-html] Storage shared CSS failed; using repo fallback.",
          error
        );
      }
    }
  }
  return readBundledSharedApplicationCss();
}

/** Insert shared CSS at top of `<head>` so `$project_*` tokens in that file are still replaced later. */
function injectSharedApplicationTemplateStyle(html: string, css: string): string {
  const trimmed = css.trim();
  if (!trimmed) return html;
  const block = `<style id="application-templates-shared">\n${trimmed}\n</style>`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (open) => `${open}\n${block}\n`);
  }
  return `<head>${block}</head>\n${html}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Stamp clickable anchors for Letter-field jump: `data-letter-token="NOCAS_C_DELAY"`
 * (bare name — not `{{…}}` — so later value substitution cannot overwrite the attr).
 */
function stampLetterTokenAnchorsInHtml(html: string): string {
  let out = html;
  out = out.replace(
    /<span(\s+[^>]*?\bclass=(["'])[^"']*\bvalue-bold\b[^"']*\2[^>]*)>\s*(\{\{([A-Za-z0-9_]+)\}\})\s*<\/span>/gi,
    (full, attrs: string, _q: string, token: string, bare: string) => {
      if (/\bdata-letter-token\s*=/i.test(attrs)) return full;
      return `<span data-letter-token="${bare}"${attrs}>${token}</span>`;
    }
  );
  out = out.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (token, bare: string, offset: number, whole: string) => {
    const before = whole.slice(Math.max(0, offset - 160), offset);
    if (/\bdata-letter-token\s*=\s*["'][A-Za-z0-9_]*$/i.test(before)) return token;
    if (/\bdata-letter-token\s*=\s*["'][^"']*["'][^>]*>\s*$/i.test(before)) return token;
    return `<span data-letter-token="${bare}" class="letter-token-hit">${token}</span>`;
  });
  return out;
}

/** Print typed witness name/address on separate lines; empty witnesses stay blank. */
function formatNocasA1WitnessBlocksInHtml(html: string): string {
  if (!/NOCAS_A1_W[12]/i.test(html)) return html;
  const blankLines = "<br><br><br>";
  const isBlankWitness = (inner: string) => {
    const text = inner
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/&nbsp;/gi, " ")
      .replace(/<[^>]+>/g, "")
      .trim();
    return !text || /^\{\{NOCAS_A1_W[12]\}\}$/i.test(text);
  };
  let out = html.replace(
    /<span\b([^>]*\bdata-letter-token\s*=\s*["'](NOCAS_A1_W[12])["'][^>]*)>([\s\S]*?)<\/span>/gi,
    (full, attrs: string, _bare: string, inner: string) => {
      if (isBlankWitness(inner)) return `<span${attrs}>${blankLines}</span>`;
      return `<span${attrs}>${inner.replace(/\r\n|\r|\n/g, "<br>")}</span>`;
    }
  );
  out = out.replace(/\{\{NOCAS_A1_W[12]\}\}/g, blankLines);
  return out;
}

function replaceTemplateTokens(
  html: string,
  fields: Record<string, string | undefined>
): string {
  const plotBelongs = plotBelongsToFromPreviewFields(fields);
  let out = stampLetterTokenAnchorsInHtml(
    prepareTemplateHtmlForAddressLines(
      normalizePlotTypeLabelsInTemplateHtml(html, plotBelongs)
    )
  );
  // Replace longer tokens first so `$foo` doesn't partially replace `$foo_bar`.
  const entries = Object.entries(fields)
    .filter(([key]) => key !== PLOT_BELONGS_TO_FIELD_KEY)
    .sort(([a], [b]) => b.length - a.length);
  for (const [key, raw] of entries) {
    const safeRaw = raw ?? "";
    const isMustache = key.startsWith("{{") && key.endsWith("}}");
    // Empty mustache overrides must not wipe {{TOKEN}} — left pane Field names
    // and preview should stay aligned (e.g. Partner org row 2).
    if (isMustache && !safeRaw.trim()) continue;
    const escaped = escapeHtml(safeRaw);
    const token = isMustache ? key : key.startsWith("$") ? key : `$${key}`;
    out = out.split(token).join(escaped);
    // Then replace whitespace-variant tokens often produced by Word HTML exports.
    const whitespaceTolerantTokenRegex = new RegExp(
      escapeRegex(token).replace(/\\ /g, "\\s+"),
      "g"
    );
    out = out.replace(whitespaceTolerantTokenRegex, escaped);
  }
  // Final safety: remove any leftover $project_* tokens so placeholders never leak.
  // Keep PROJECT_SAVED_PDF_QR_SENTINEL — replaced later with a QR <img> after DB lookup.
  out = out.replace(/\$project_[A-Za-z0-9_./-]+/g, (match) =>
    match === PROJECT_SAVED_PDF_QR_SENTINEL ? match : ""
  );
  // Empty letterhead token → `url('')` breaks Chromium/Paged background fetch (blank page).
  out = out.replace(/url\(\s*(['"]?)\s*\1\s*\)/gi, "none");
  // Keep unreplaced {{TOKEN}} visible so Letter fields (same token as Field label)
  // match the preview. Optional remarks slots stay blank when unset.
  // {{SAVED_PDF_QR}} is handled later.
  out = out.replace(/\{\{[A-Z0-9_]+_REMARKS\}\}/g, "");
  // C.C. / prose: collapse "Owner/Developer" to the roster label when resolved.
  const ownerOrDeveloper =
    fields["{{OWNER_OR_DEVELOPER}}"]?.trim() ||
    fields.OWNER_OR_DEVELOPER?.trim() ||
    "";
  if (ownerOrDeveloper) {
    out = out.replace(/Owner\s*\/\s*Developer/gi, ownerOrDeveloper);
  }
  return out;
}

function paragraphVisibleText(innerHtml: string): string {
  return innerHtml
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when visible text is only unreplaced mustache tokens (and punctuation/whitespace). */
function isOnlyUnreplacedMustache(visible: string): boolean {
  if (!visible) return false;
  const withoutTokens = visible
    .replace(/\{\{[A-Z0-9_]+\}\}/g, "")
    .replace(/[,:;./\-–—]/g, "")
    .replace(/\s+/g, "")
    .trim();
  return withoutTokens.length === 0 && /\{\{[A-Z0-9_]+\}\}/.test(visible);
}

/** Optional address-line placeholders only (not To: / promoter name lines). */
function isOptionalAddressLineMustacheOnly(visible: string): boolean {
  if (!isOnlyUnreplacedMustache(visible)) return false;
  const tokens = [...visible.matchAll(/\{\{([A-Z0-9_]+)\}\}/g)].map((m) => m[1]);
  if (!tokens.length) return false;
  return tokens.every((t) =>
    /^(?:OWNER_|ARCHITECT_|BP_|CONSULTANT_)?ADDRESS_LINE_[123]$/i.test(t)
  );
}

/** Removes empty address-line paragraphs after token substitution (e.g. unused line 3). */
function removeEmptyAddressParagraphs(html: string): string {
  return html.replace(/<p(\s[^>]*)?>([\s\S]*?)<\/p>/gi, (_full, _attrs, inner) => {
    const visible = paragraphVisibleText(inner);
    if (visible) {
      // Drop leftover "For ," when firm name token was empty.
      if (/^for\s*,?$/i.test(visible)) return "";
      // Only strip unused address line N placeholders — keep {{F1_PROMOTER_NAME_ADDRESS}} etc.
      if (isOptionalAddressLineMustacheOnly(visible)) return "";
      return _full;
    }
    // Fully empty after substitution — only drop optional address_line_* slots
    // (do not hide empty To: / promoter name value-bold lines).
    if (/ADDRESS_LINE_[123]/i.test(inner)) return "";
    return _full;
  });
}

/**
 * Places the saved-PDF QR beside the client/owner address on page 1.
 * Word letters usually look like: `<p>To,</p>` … address lines … `<p><b>Sub :</b>…`.
 * Fallback injection before `</body>` lands at the document end → last page after Paged.js.
 */
function insertSavedPdfQrBesideClientBlock(html: string, qrRightColumn: string): string | null {
  /* Non-greedy middle captures address lines; third group is first subject / body paragraph.
     Word often splits “Sub” and “:” across spans — allow markup between. */
  const subOrSubject =
    "(?:Sub[\\s\\S]{0,60}:|Subject[\\s\\S]{0,60}:|Letter\\s+of\\s+Appointment)";
  const letterPatterns: RegExp[] = [
    new RegExp(
      `(<p[^>]*>[\\s\\S]*?To\\s*,?\\s*<\\/p>)([\\s\\S]*?)(<p[^>]*>[\\s\\S]*?${subOrSubject})`,
      "i"
    ),
  ];
  for (const re of letterPatterns) {
    const m = html.match(re);
    if (m && typeof m.index === "number") {
      const full = m[0];
      const idx = m.index;
      const before = html.slice(0, idx);
      const after = html.slice(idx + full.length);
      const row = `<div class="app-saved-pdf-qr-row" style="display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;align-items:flex-start!important;justify-content:space-between!important;gap:16px!important;width:100%!important;max-width:100%!important;box-sizing:border-box!important;page-break-inside:avoid!important;margin:0!important;padding:0!important;"><div style="flex:1!important;min-width:0!important;max-width:none!important;">${m[1]}${m[2]}</div><div style="flex:none!important;flex-shrink:0!important;align-self:flex-start!important;width:auto!important;max-width:140px!important;">${qrRightColumn}</div></div>${m[3]}`;
      return before + row + after;
    }
  }
  return null;
}

function readApplicationUrlFromUrlsJson(
  raw: unknown,
  urlsKey: string
): string | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const v = (raw as Record<string, unknown>)[urlsKey];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

async function loadSavedPdfUrlForQr(
  supabase: SupabaseClient,
  projectId: string,
  urlsKey: string
): Promise<string | undefined> {
  const { data, error } = await supabase
    .from("projects")
    .select("application_urls")
    .eq("id", projectId)
    .maybeSingle();

  if (!error && data) {
    const fromRow = readApplicationUrlFromUrlsJson(data.application_urls, urlsKey);
    if (fromRow) return fromRow;
  }

  const { data: rpcData, error: rpcError } = await supabase.rpc("get_project_for_preview", {
    p_project_id: projectId,
  });

  if (!rpcError && rpcData && typeof rpcData === "object" && !Array.isArray(rpcData)) {
    return readApplicationUrlFromUrlsJson(
      (rpcData as { application_urls?: unknown }).application_urls,
      urlsKey
    );
  }

  return undefined;
}

const LETTERHEAD_FIELD_KEYS = ["project_Letterhead_Image_Url", "{{LETTERHEAD_URL}}"] as const;

function omitLetterheadTemplateFields(
  fields: Record<string, string | undefined>
): Record<string, string | undefined> {
  const next = { ...fields };
  for (const key of LETTERHEAD_FIELD_KEYS) {
    delete next[key];
  }
  return next;
}

function pickLetterheadUrlFromPreviewFields(
  fields: Record<string, string | undefined>
): string {
  for (const key of LETTERHEAD_FIELD_KEYS) {
    const value = fields[key]?.trim() || "";
    if (/^(https?:|data:image)/i.test(value) && !value.includes("$project_Letterhead")) {
      return value;
    }
  }
  return "";
}

function injectLetterheadBackgroundStyle(html: string, letterheadUrl: string): string {
  void letterheadUrl;
  // Letterhead is painted on `.pagedjs_page` / `.pagedjs_pagebox` in injectPaginatedStyles.
  // Do not put it on html/body or @page — Paged.js copies those onto every sheet.
  const block = `<style id="application-letterhead-bg">
html, body {
  background-color: #ffffff !important;
  background-image: none !important;
}
.page, .WordSection1, main.page {
  background-color: transparent !important;
  background-image: none !important;
}
</style>`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (open) => `${open}\n${block}\n`);
  }
  return `${block}\n${html}`;
}

function insertMarkupAfterBodyOpen(html: string, markup: string): string {
  if (/<body[^>]*>/i.test(html)) {
    return html.replace(/<body[^>]*>/i, (open) => `${open}${markup}`);
  }
  return `${markup}${html}`;
}

async function injectSavedPdfQrHtml(
  html: string,
  opts: {
    projectId?: string | null;
    templateType: TemplateType;
    authorizationToken: string | null;
    /** `projects.application_urls` key to encode in the QR (defaults to `templateType`). */
    applicationUrlsKey?: string;
    /** When set (e.g. predicted Storage public URL before first upload), skips DB lookup. */
    savedPdfUrlForQr?: string | null;
    /** Catalog `show_qrcode`. When false, strip QR sentinels and skip injection. */
    enabled?: boolean;
    /** When false, do not wrap To/Sub letter body around the QR (forms). */
    letterLayout?: boolean;
  }
): Promise<string> {
  const qrSentinels = [PROJECT_SAVED_PDF_QR_SENTINEL, CATALOG_SAVED_PDF_QR_SENTINEL];
  const stripSentinel = (s: string) =>
    qrSentinels.reduce((acc, token) => acc.split(token).join(""), s);

  if (opts.enabled === false) {
    return stripSentinel(html);
  }

  let pdfUrl: string | undefined =
    typeof opts.savedPdfUrlForQr === "string" && opts.savedPdfUrlForQr.trim()
      ? opts.savedPdfUrlForQr.trim()
      : undefined;
  // Only look up Storage when the client names an explicit urls key.
  // Falling back to templateType wrongly injects the Architect appointment QR
  // into Concession/IOD drafts (they map to templateType "Architect").
  const urlsKey =
    typeof opts.applicationUrlsKey === "string" && opts.applicationUrlsKey.trim()
      ? opts.applicationUrlsKey.trim()
      : undefined;

  if (!pdfUrl && urlsKey && opts.projectId?.trim() && opts.authorizationToken) {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: { Authorization: `Bearer ${opts.authorizationToken}` },
      },
    });

    pdfUrl = await loadSavedPdfUrlForQr(supabase, opts.projectId.trim(), urlsKey);
  }

  // Do not predict a Storage URL here — that shows a 404 QR in draft.
  // Save/preview clients pass `savedPdfUrlForQr` when the PDF exists or is being saved.
  const stripExistingQrBlocks = (s: string) =>
    s
      .replace(/<div[^>]*\bid\s*=\s*["']app-saved-pdf-qr["'][^>]*>\s*<\/div>/gi, "")
      .replace(
        /<div[^>]*class\s*=\s*["'][^"']*application-saved-pdf-qr-fallback[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
        ""
      );

  if (!pdfUrl) {
    // No saved PDF yet (e.g. draft) — strip sentinel and any existing QR chrome.
    return stripExistingQrBlocks(stripSentinel(html));
  }

  let qrDataUrl: string;
  try {
    qrDataUrl = await QRCode.toDataURL(pdfUrl, {
      width: 112,
      margin: 1,
      errorCorrectionLevel: "M",
    });
  } catch {
    return stripExistingQrBlocks(stripSentinel(html));
  }

  /* Word exports often use `img { width:100% !important }`. Use a fixed-size div +
     background-image so those rules never apply (see injectPaginatedStyles #app-saved-pdf-qr). */
  const qrBox = `<div id="app-saved-pdf-qr" class="application-saved-pdf-qr-pixel" role="img" aria-label="Scan to open saved application PDF" style='width:112px!important;height:112px!important;max-width:112px!important;max-height:112px!important;min-width:112px!important;min-height:112px!important;flex:none!important;flex-grow:0!important;flex-shrink:0!important;align-self:flex-start!important;box-sizing:border-box!important;display:inline-block!important;overflow:hidden!important;line-height:0!important;background-image:url(${JSON.stringify(qrDataUrl)})!important;background-size:contain!important;background-repeat:no-repeat!important;background-position:center!important;background-color:#ffffff!important;vertical-align:top!important;'></div>`;

  const qrRightColumn = `<div class="application-saved-pdf-qr-fallback" style="display:flex!important;flex-direction:column!important;align-items:flex-end!important;gap:4px!important;margin:0!important;padding:0!important;border:none!important;width:132px!important;max-width:132px!important;min-width:0!important;box-sizing:border-box!important;"><span style="font-size:11pt;color:#374151;">Saved application PDF</span>${qrBox}</div>`;

  const hadSentinel = qrSentinels.some((token) => html.includes(token));
  const cleaned = stripExistingQrBlocks(html);

  /* 1) Prefer the template slot (e.g. letter-header .qr-cell). New apps only need the
     sentinel in HTML — no per-application TypeScript. */
  if (hadSentinel) {
    return qrSentinels.reduce(
      (acc, token) => acc.split(token).join(qrBox),
      cleaned
    );
  }

  /* 2) Legacy Word letters with To,/Sub: but no sentinel. */
  if (opts.letterLayout !== false) {
    const beside = insertSavedPdfQrBesideClientBlock(cleaned, qrRightColumn);
    if (beside) return beside;
  }

  /* 3) Universal page-1 fallback for catalog forms without a sentinel. */
  const fallback = `<div class="application-saved-pdf-qr-fallback application-saved-pdf-qr-firstpage-wrap" style="display:flex!important;flex-direction:column!important;align-items:flex-end!important;gap:4px!important;margin:12px 0 10px auto!important;padding:0!important;border:none!important;width:132px!important;max-width:132px!important;min-width:0!important;box-sizing:border-box!important;"><span style="font-size:11pt;color:#374151;">Saved application PDF</span>${qrBox}</div>`;
  return insertMarkupAfterBodyOpen(cleaned, fallback);
}

/** Maps each template type to its acceptance HTML object path. */
const ACCEPTANCE_TEMPLATE_PATH_MAP: Partial<Record<TemplateType, string>> = {
  Architect: "General/consultants/architect/acceptance.html",
  "Licensed Surveyor": "General/consultants/licensed-surveyor/acceptance.html",
  "Fire Safety Consultant": "General/consultants/fire-safety-consultant/acceptance.html",
  "Landscape Consultant": "General/consultants/landscape-consultant/acceptance.html",
  "Geotechnical Consultant": "General/consultants/geotechnical-consultant/acceptance.html",
  "M&E Consultant": "General/consultants/me-consultant/acceptance.html",
  Plumber: "General/consultants/plumber/acceptance.html",
  "Town Planner": "General/consultants/town-planner/acceptance.html",
  "Structural Engineer": "General/consultants/structural-engineer/acceptance.html",
  "Environmental Consultant": "General/consultants/environmental-consultant/acceptance.html",
  "PMC / Project Manager": "General/consultants/pmc-project-manager/acceptance.html",
  "Site Supervisor": "General/consultants/site-supervisor/acceptance.html",
};

/** Maps template type to its `application_urls` acceptance key for QR injection. */
const ACCEPTANCE_APPLICATION_URL_KEY_MAP: Partial<Record<TemplateType, string>> = {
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

async function loadApplicationTemplateHtml(
  supabase: SupabaseClient,
  objectPath: string,
  _opts?: { templateType?: TemplateType; letterVariant?: "appointment" | "acceptance" }
): Promise<string | null> {
  const loadFromRepo = async (): Promise<string | null> =>
    readRepoApplicationTemplateHtml(objectPath);

  const loadFromStorage = async (): Promise<string | null> => {
    const text = await downloadStorageTemplateText(supabase, objectPath);
    if (text !== null && process.env.NODE_ENV === "development") {
      console.log(
        `[application-preview-html] using Storage template: ${TEMPLATE_BUCKET}/${objectPath}`
      );
    }
    return text;
  };

  const repoHtml = await loadFromRepo();
  if (repoHtml !== null) return repoHtml;
  try {
    return await loadFromStorage();
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.warn(
        `[application-preview-html] Storage failed for "${objectPath}"; repo template missing.`,
        error
      );
    }
    return null;
  }
}

function createTemplateSupabaseClient(authorizationToken?: string | null): SupabaseClient {
  return createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: authorizationToken
        ? { Authorization: `Bearer ${authorizationToken}` }
        : {},
    },
  });
}

async function downloadGlobalTemplateHtml(opts: {
  supabase: SupabaseClient;
  templateType: TemplateType;
  /** When `acceptance`, loads the type-specific `*_acceptance.html` template. */
  letterVariant?: "appointment" | "acceptance";
}): Promise<string | null> {
  let objectPath = TEMPLATE_PATH_MAP[opts.templateType]?.trim() || "";
  if (opts.letterVariant === "acceptance") {
    const acceptancePath = ACCEPTANCE_TEMPLATE_PATH_MAP[opts.templateType];
    if (acceptancePath) objectPath = acceptancePath;
  }
  if (!objectPath) return null;

  return loadApplicationTemplateHtml(opts.supabase, objectPath, {
    templateType: opts.templateType,
    letterVariant: opts.letterVariant,
  });
}

export async function POST(request: NextRequest) {
  try {
    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json(
        { error: "Supabase environment variables are missing on server." },
        { status: 500 }
      );
    }

    const body = (await request.json()) as {
      templateType?: TemplateType;
      applicationTitle?: string;
      fields?: Record<string, string | undefined>;
      owner_debug?: unknown;
      projectId?: string;
      /** Preferred variant field — works for all types with acceptance letters. */
      letterVariant?: "appointment" | "acceptance";
      /** @deprecated Back-compat alias for `letterVariant`. */
      architectHtmlVariant?: "appointment" | "acceptance";
      /** Catalog `application_documents.id` when the type has multiple HTML documents. */
      catalogDocumentId?: string;
      /**
       * `projects.application_urls` key for the saved-PDF QR.
       * Prefer this over deriving from templateType so multi-doc types (Concession, etc.)
       * do not share the Architect appointment key.
       */
      applicationUrlsKey?: string;
      /** Pre-known PDF URL for QR (e.g. deterministic Storage URL before first upload). */
      savedPdfUrlForQr?: string;
    };

    if (!body.templateType || !body.fields) {
      return NextResponse.json(
        { error: "templateType and fields are required." },
        { status: 400 }
      );
    }

    const authHeader = request.headers.get("Authorization");
    const token = authHeader?.replace("Bearer ", "").trim() || null;

    // Accept both `letterVariant` and the legacy `architectHtmlVariant`.
    const letterVariant: "appointment" | "acceptance" | undefined =
      body.letterVariant === "acceptance" || body.architectHtmlVariant === "acceptance"
        ? "acceptance"
        : undefined;

    const supabase = createTemplateSupabaseClient(token);

    const catalogDocument = await resolveCatalogDocumentForPreview({
      applicationTitle: body.applicationTitle,
      letterVariant: letterVariant === "acceptance" ? "acceptance" : "appointment",
      documentId: typeof body.catalogDocumentId === "string" ? body.catalogDocumentId : null,
      client: supabase,
    });
    const catalogHtmlPath = catalogDocument?.html ?? null;
    const showLetterhead = catalogDocumentShowsLetterhead(catalogDocument);
    const showQrcode = catalogDocumentShowsQrcode(catalogDocument);

    if (body.catalogDocumentId && !catalogHtmlPath) {
      return NextResponse.json(
        {
          error: `No HTML template found for catalog document "${body.catalogDocumentId}". Upload the file named in application_documents.html to Storage bucket "${TEMPLATE_BUCKET}".`,
        },
        { status: 400 }
      );
    }

    let htmlTemplate = catalogHtmlPath
      ? await loadApplicationTemplateHtml(supabase, catalogHtmlPath, {
          templateType: body.templateType,
          letterVariant,
        })
      : await downloadGlobalTemplateHtml({
          supabase,
          templateType: body.templateType,
          letterVariant,
        });

    const expectedPath =
      catalogHtmlPath ||
      (letterVariant === "acceptance"
        ? (ACCEPTANCE_TEMPLATE_PATH_MAP[body.templateType] ?? TEMPLATE_PATH_MAP[body.templateType])
        : TEMPLATE_PATH_MAP[body.templateType]);

    if (!htmlTemplate) {
      return NextResponse.json(
        {
          error: `No HTML template found for "${body.templateType}". Upload "${expectedPath ?? "(unknown)"}" to Storage bucket "${TEMPLATE_BUCKET}" (or add html/${expectedPath} locally for fallback).`,
        },
        { status: 400 }
      );
    }

    const isCleanAppointmentLetter =
      letterVariant !== "acceptance" &&
      CLEAN_APPOINTMENT_HTML_TYPES.has(body.templateType);

    if (
      isCleanAppointmentLetter &&
      isLegacySubAppointmentHtml(htmlTemplate) &&
      expectedPath
    ) {
      const repoHtml = await readRepoApplicationTemplateHtml(expectedPath);
      if (repoHtml?.includes("subject-reference-table")) {
        if (process.env.NODE_ENV === "development") {
          console.warn(
            `[application-preview-html] Replaced legacy Storage "${expectedPath}" with repo template.`
          );
        }
        htmlTemplate = repoHtml;
      }
    }

    // Shared appointment CSS (break-inside:avoid on every table) blanks large
    // building-permission forms. Only inject it for actual letters.
    const catalogIsLetter =
      catalogDocument?.letter_variant === "appointment" ||
      catalogDocument?.letter_variant === "acceptance";
    const needsSharedCss =
      catalogIsLetter ||
      isCleanAppointmentLetter ||
      (!catalogHtmlPath && body.templateType === "Architect") ||
      (letterVariant === "acceptance" &&
        !catalogHtmlPath &&
        body.templateType in ACCEPTANCE_TEMPLATE_PATH_MAP);
    let mergedHtml = htmlTemplate;
    if (needsSharedCss) {
      const sharedCss = await loadSharedArchitectApplicationCss(supabase, {
        preferBundledCss: isCleanAppointmentLetter,
      });
      mergedHtml = injectSharedApplicationTemplateStyle(htmlTemplate, sharedCss);
      if (!sharedCss.trim()) {
        console.error(
          `[application-preview-html] Missing shared CSS in Storage (${SHARED_CSS_STORAGE_PATH}) and repo html/_shared/ — letters will render unstyled.`
        );
      }
    }

    let fieldsForTemplate = body.fields;
    const catalogIsForm = Boolean(catalogDocument) && !catalogIsLetter;
    if (!catalogIsForm && letterVariant !== "acceptance" && body.projectId?.trim() && token) {
      fieldsForTemplate = await enrichConsultantAppointmentFields(body.fields, {
        projectId: body.projectId.trim(),
        token,
        templateType: body.templateType,
      });
    }
    // Building Details → height often missing from client fields (RLS / stale projectData).
    // Fill from projects.building_details with service role before token substitution.
    fieldsForTemplate = await fillBuildingHeightFieldsFromProject(
      fieldsForTemplate,
      body.projectId
    );
    // Fire CFO form — Architect email / tel from roster + auth metadata.
    fieldsForTemplate = await fillArchitectContactFieldsFromProject(
      fieldsForTemplate,
      body.projectId
    );
    fieldsForTemplate = await fillNocasSurveyorFields(
      fieldsForTemplate,
      body.projectId,
      mergedHtml
    );
    fieldsForTemplate = await fillNocasA1ArchitectAuthFields(
      fieldsForTemplate,
      body.projectId,
      mergedHtml
    );
    fieldsForTemplate = await fillSalutationFromApplicantMetadata(
      fieldsForTemplate,
      body.projectId,
      mergedHtml
    );
    fieldsForTemplate = await fillPersonalIdentificationDesignation(
      fieldsForTemplate,
      body.projectId,
      mergedHtml
    );
    if (!showLetterhead) {
      fieldsForTemplate = omitLetterheadTemplateFields(fieldsForTemplate);
    }

    // Expand / trim Partner-style repeatable token grids before substitution.
    mergedHtml = applyRepeatableTokenGridRowCountsFromPreviewFields(
      mergedHtml,
      fieldsForTemplate
    );
    const fieldsForReplace: Record<string, string | undefined> = {};
    for (const [key, value] of Object.entries(fieldsForTemplate)) {
      if (isTokenGridInternalDraftKey(key)) continue;
      fieldsForReplace[key] = value;
    }
    reapplyApplicantAddressLayoutOnFieldMap(fieldsForReplace);
    Object.assign(
      fieldsForReplace,
      await fillPersonalIdentificationFields(fieldsForReplace, body.projectId, mergedHtml)
    );
    Object.assign(fieldsForReplace, applyNocasElevationFields(fieldsForReplace, mergedHtml));
    applyEditableLetterFieldDefaults(fieldsForReplace, mergedHtml);

    let finalHtml = finalizeHtmlAddressLines(
      removeEmptyAddressParagraphs(
        mergeBuildingProposalOfficerZoneParagraphs(
          replaceTemplateTokens(mergedHtml, fieldsForReplace)
        )
      )
    );
    // Optional salutation: if the linked user's metadata has none, leave the space blank.
    if (mergedHtml.includes("{{SALUTATION}}") && !String(fieldsForReplace["{{SALUTATION}}"] ?? "").trim()) {
      finalHtml = finalHtml.replace(/\{\{SALUTATION\}\}\s*/g, "");
    }
    if (
      mergedHtml.includes("{{NOCAS_A1_AUTH_SALUTATION}}") &&
      !String(fieldsForReplace["{{NOCAS_A1_AUTH_SALUTATION}}"] ?? "").trim()
    ) {
      finalHtml = finalHtml.replace(/\{\{NOCAS_A1_AUTH_SALUTATION\}\}\s*/g, "");
    }
    if (
      mergedHtml.includes("{{SIGNATORY_DESIGNATION}}") &&
      !String(fieldsForReplace["{{SIGNATORY_DESIGNATION}}"] ?? "").trim()
    ) {
      finalHtml = finalHtml.replace(/\{\{SIGNATORY_DESIGNATION\}\},?\s*/g, "");
    }
    if (
      mergedHtml.includes("{{CONSULTANT_FIRM}}") &&
      !String(fieldsForReplace["{{CONSULTANT_FIRM}}"] ?? "").trim()
    ) {
      finalHtml = finalHtml
        .replace(
          /<p[^>]*>\s*For\s*<span[^>]*>\s*\{\{CONSULTANT_FIRM\}\}\s*<\/span>\s*,?\s*<\/p>/gi,
          ""
        )
        .replace(/<span[^>]*>\s*\{\{CONSULTANT_FIRM\}\}\s*<\/span>\s*<br\s*\/?>/gi, "")
        .replace(/\{\{CONSULTANT_FIRM\}\},?\s*/g, "");
    }
    finalHtml = spaceNocasCoordinatesInHtml(finalHtml);
    finalHtml = renderPersonalIdentificationFields(finalHtml, fieldsForReplace);
    finalHtml = await fillPersonalIdentificationPhoto(finalHtml, body.projectId);
    if (/\bdata-strike-group\s*=/.test(mergedHtml)) {
      let rosterRole: "Owner" | "Developer" = "Owner";
      const fieldRole = String(
        fieldsForReplace["{{OWNER_OR_DEVELOPER}}"] ??
          fieldsForReplace.OWNER_OR_DEVELOPER ??
          ""
      ).trim();
      if (/^developer$/i.test(fieldRole)) rosterRole = "Developer";
      if (body.projectId?.trim() && supabaseUrl && supabaseServiceRoleKey) {
        try {
          const admin = createClient(supabaseUrl, supabaseServiceRoleKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const roster = await fetchApplicantDetailsWithFallback(
            admin,
            body.projectId.trim()
          );
          rosterRole = primaryApplicantLabelFromRoster(
            (roster?.applicants ?? []) as ApplicantLike[]
          );
        } catch (err) {
          console.warn("[application-preview-html] strike roster fill failed:", err);
        }
      }
      finalHtml = applyCatalogStrikeGroupsToHtml(
        finalHtml,
        fieldsForReplace,
        rosterRole
      );
      finalHtml = blankUnusedCatalogStrikeFieldsInHtml(finalHtml, fieldsForReplace);
    }
    finalHtml = formatNocasA1WitnessBlocksInHtml(finalHtml);

    const letterheadUrl = showLetterhead
      ? pickLetterheadUrlFromPreviewFields(fieldsForTemplate)
      : "";
    // Always clear body/shared-CSS letterhead paint. When the assigned person has
    // no letterhead, token strip leaves `url('')` which hangs Paged.js (blank preview).
    // Real letterhead is applied later on `.pagedjs_pagebox` in injectPaginatedStyles.
    finalHtml = injectLetterheadBackgroundStyle(finalHtml, letterheadUrl);

    const acceptanceUrlsKey =
      letterVariant === "acceptance"
        ? ACCEPTANCE_APPLICATION_URL_KEY_MAP[body.templateType]
        : undefined;
    const clientUrlsKey =
      typeof body.applicationUrlsKey === "string" && body.applicationUrlsKey.trim()
        ? body.applicationUrlsKey.trim()
        : undefined;

    finalHtml = await injectSavedPdfQrHtml(finalHtml, {
      projectId: body.projectId,
      templateType: body.templateType,
      authorizationToken: token,
      // Client should pass catalog document id for multi-doc types; do not infer from
      // catalogDocumentId alone (dual-letter consultant catalog docs must keep templateType keys).
      applicationUrlsKey: clientUrlsKey ?? acceptanceUrlsKey,
      savedPdfUrlForQr: body.savedPdfUrlForQr,
      enabled: showQrcode,
      letterLayout: catalogDocument ? catalogIsLetter : true,
    });

    if (process.env.NODE_ENV === "development") {
      console.log("[application-preview-html] owner/company debug", {
        project_Client_Company_Name: body.fields["project_Client_Company_Name"] ?? "",
        project_Client_Name: body.fields["project_Client_Name"] ?? "",
        project_Name_Architect_LS: body.fields["project_Name_Architect/L.S"] ?? "",
        owner_debug: body.owner_debug ?? null,
      });
      if (body.templateType === "Fire Safety Consultant") {
        console.log("[application-preview-html] fire token debug", {
          project_Name_Fire_Safety: body.fields["project_Name_Fire_Safety."] ?? "",
          project_Address_line1_Fire_Safety:
            body.fields["project_Address_line1_Fire_Safety"] ?? "",
          project_Address_line2_Fire_Safety:
            body.fields["project_Address_line2_Fire_Safety"] ?? "",
          project_Address_line3_Fire_Safety:
            body.fields["project_Address_line3_Fire_Safety"] ?? "",
          project_Name_Architect: body.fields["project_Name_Architect."] ?? "",
          project_Address_line1_Architect:
            body.fields["project_Address_line1_Architect"] ?? "",
          project_Address_line2_Architect:
            body.fields["project_Address_line2_Architect"] ?? "",
          project_Address_line3Architect:
            body.fields["project_Address_line3Architect"] ?? "",
        });
      }
    }

    // Return the populated HTML; the client converts it to PDF using html2pdf.js
    // (no server-side Chromium / Puppeteer needed).
    return new NextResponse(finalHtml, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : "Failed to render HTML preview.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
