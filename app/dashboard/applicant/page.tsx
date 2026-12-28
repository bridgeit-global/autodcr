"use client";

import { useState, useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { motion, AnimatePresence } from "framer-motion";
import { useSearchParams } from "next/navigation";
import { loadDraft, saveDraft, markPageSaved, isPageSaved } from "@/app/utils/draftStorage";
import { useUserMetadata } from "@/app/contexts/UserContext";
import { supabase } from "@/app/utils/supabase";
import { useProjectData } from "@/app/hooks/useProjectData";
import { useDashboardAlertModal } from "@/app/dashboard/context/DashboardAlertModalContext";
import { useSectionSaveSlot } from "@/app/dashboard/context/SectionSaveSlotContext";
import CustomSelect from "@/app/components/CustomSelect";
import {
  addressLinesFromResidential,
  formatCityPincode,
  personalIdentificationStorageFieldsFromRecord,
  pickEntityNameFromUserMeta,
  resolveAddressLinesWithCityPincode,
  serializeApplicantRosterForStorage,
} from "@/app/utils/applicantRecordFields";
import {
  applicantRosterHasOwner,
  canCreateProjectAsArchitect,
  ensureArchitectInApplicantRoster,
  ensureOwnerInApplicantRoster,
  isOwnerApplicantType,
  primaryApplicantLabelFromRoster,
  readSessionUserMetaFromStorage,
  resolveOwnerUserIdFromApplicants,
  sameUserId,
  validateOwnerForArchitectProject,
  type OwnerApplicantMeta,
  type PrincipalApplicantLabel,
} from "@/app/utils/projectAccess";
import { ensureProjectOwnerOnRoster } from "@/app/utils/ownerApplicantRoster";
import ConsultantPartialRegistrationModal from "@/app/components/ConsultantPartialRegistrationModal";
import OwnerPartialRegistrationModal from "@/app/components/OwnerPartialRegistrationModal";
import { NEW_USER_SENTINEL } from "@/app/utils/consultantRegistrationShared";
import { getOwnerRegistrationNumberFromMetadata } from "@/app/utils/ownerRegistrationShared";

type ApplicantFormData = {
  applicantType: string;
  plumbingConsultant?: string;
  name: string;
  residentialAddress: string;
  contactNumber: string;
  emailAddress: string;
  registrationNumber: string;
  panNo: string;
  licenseIssueDate: string;
};

type ApplicantRow = {
  id: number;
  user_id?: string; // Supabase auth user id (owner / consultant)
  applicantType: string;
  name: string;
  contactNumber: string;
  email: string;
  registrationNo: string;
  panNo?: string;
  licenseIssueDate: string;
  residentialAddress: string;
  officeAddress: string;
  address_line1?: string;
  address_line2?: string;
  address_line3?: string;
  city?: string;
  pincode?: string;
  entity_type?: string;
  entity_name?: string;
  first_name?: string;
  middle_name?: string;
  last_name?: string;
  salutation?: string;
  aadhaar_no?: string;
  date_of_birth?: string;
  occupation?: string;
  residential_address_line1?: string;
  residential_address_line2?: string;
  residential_address_line3?: string;
  residential_address?: string;
};

type ConsultantDirectoryEntry = {
  id: string;
  fullName: string;
  email: string;
  contactNumber: string;
  pan: string;
  address: string;
  address_line1?: string;
  address_line2?: string;
  address_line3?: string;
  city?: string;
  pincode?: string;
  registrationNumber: string;
  licenseIssueDate: string;
  entity_name?: string;
  entity_type?: string;
  letterhead_url?: string;
  first_name?: string;
  middle_name?: string;
  last_name?: string;
  aadhaar_no?: string;
  date_of_birth?: string;
  occupation?: string;
  residential_address_line1?: string;
  residential_address_line2?: string;
  residential_address_line3?: string;
  residential_address?: string;
};

const APPLICANT_TYPE_OPTIONS = [
  "Architect",
  "Structural Engineer",
  "Site Supervisor",
  "Licensed Surveyor",
  "Licensed Surveyor - NOCAS",
  "MEP Consultant",
  "Plumber",
  "Fire Consultant",
  "Landscape Consultant",
  "PMC / Project Manager",
  "Geotechnical Consultant",
  "Environmental Consultant",
  "Town Planner",
];

const ENTITY_TYPES = [
  "Proprietorship",
  "Individual",
  "Partnership Firm",
  "Pvt. Ltd. / Ltd. Company",
  "LLP",
  "Trust / Society",
  "Govt. / PSU / Local Body",
];

type ApplicantDirectoryEntry = {
  id: string;
  name: string;
  contactNumber: string;
  emailAddress: string;
  registrationNumber: string;
  licenseIssueDate: string;
  licenseExpiryDate: string;
  residentialAddress: string;
  officeAddress: string;
};

const LICENSED_SITE_SUPERVISORS: ApplicantDirectoryEntry[] = [
  {
    id: "site-1",
    name: "Adani Electricity Mumbai Ltd.",
    contactNumber: "9967180886",
    emailAddress: "enquiry@dadamiya.com",
    registrationNumber: "REG/MCGM/TEMP",
    licenseIssueDate: "2023-01-15",
    licenseExpiryDate: "2026-01-15",
    residentialAddress:
      "CTS 407/A (New), 408 Old Village Eksar Devidas Lane, Off SVP Road, Borivali (W), Mumbai 400103.",
    officeAddress:
      "CTS 407/A (New), 408 Old Village Eksar Devidas Lane, Off SVP Road, Borivali (W), Mumbai 400103.",
  },
  {
    id: "site-2",
    name: "Metro Construction Supervisors",
    contactNumber: "9822334455",
    emailAddress: "info@metrositesupervisors.in",
    registrationNumber: "REG/SUP/2023/012",
    licenseIssueDate: "2023-02-01",
    licenseExpiryDate: "2026-02-01",
    residentialAddress: "A-12, Skyline Residency, Mulund East, Mumbai 400081",
    officeAddress: "Unit 210, Corporate Plaza, Mulund West, Mumbai 400080",
  },
];

const PLUMBERS: ApplicantDirectoryEntry[] = [
  {
    id: "plumber-1",
    name: "Mumbai Plumbing Services Pvt. Ltd.",
    contactNumber: "9876543210",
    emailAddress: "info@mumbaiplumbing.com",
    registrationNumber: "REG/PLUMB/2023/001",
    licenseIssueDate: "2023-03-20",
    licenseExpiryDate: "2026-03-20",
    residentialAddress: "Flat 501, Building A, Andheri East, Mumbai 400069",
    officeAddress: "Shop No. 12, Commercial Complex, Andheri West, Mumbai 400053",
  },
  {
    id: "plumber-2",
    name: "Expert Plumbing Solutions",
    contactNumber: "9123456789",
    emailAddress: "contact@expertplumbing.in",
    registrationNumber: "REG/PLUMB/2023/002",
    licenseIssueDate: "2023-04-15",
    licenseExpiryDate: "2026-04-15",
    residentialAddress: "B-302, Green Heights, Bandra West, Mumbai 400050",
    officeAddress: "Office No. 205, Business Plaza, Bandra East, Mumbai 400051",
  },
  {
    id: "plumber-3",
    name: "Professional Plumbing Works",
    contactNumber: "9988776655",
    emailAddress: "info@professionalplumbing.com",
    registrationNumber: "REG/PLUMB/2023/003",
    licenseIssueDate: "2023-02-10",
    licenseExpiryDate: "2026-02-10",
    residentialAddress: "C-15, Sunrise Apartments, Goregaon West, Mumbai 400104",
    officeAddress: "Unit 401, Industrial Estate, Goregaon East, Mumbai 400063",
  },
  {
    id: "plumber-4",
    name: "Reliable Plumbing Services",
    contactNumber: "9876543211",
    emailAddress: "support@reliableplumbing.in",
    registrationNumber: "REG/PLUMB/2023/004",
    licenseIssueDate: "2023-05-01",
    licenseExpiryDate: "2026-05-01",
    residentialAddress: "D-204, Ocean View Apartments, Juhu, Mumbai 400049",
    officeAddress: "Shop No. 5, Market Complex, Juhu, Mumbai 400049",
  },
];

const CONSULTANTS: ApplicantDirectoryEntry[] = [
  {
    id: "consult-1",
    name: "Clearance Consultants India",
    contactNumber: "9123456789",
    emailAddress: "contact@clearanceconsultants.in",
    registrationNumber: "REG/CONSULT/2022/045",
    licenseIssueDate: "2022-06-10",
    licenseExpiryDate: "2025-06-10",
    residentialAddress: "B-204, Green Valley Apartments, Powai, Mumbai 400076",
    officeAddress: "Office No. 305, Business Tower, Powai, Mumbai 400076",
  },
  {
    id: "consult-2",
    name: "Urban Clearance Partners",
    contactNumber: "9001234567",
    emailAddress: "support@urbanpartners.co.in",
    registrationNumber: "REG/CONSULT/2023/012",
    licenseIssueDate: "2023-01-05",
    licenseExpiryDate: "2026-01-05",
    residentialAddress: "B-804, Central Park, Kanjurmarg East, Mumbai 400042",
    officeAddress: "Level 9, Skyline Towers, Kanjurmarg West, Mumbai 400078",
  },
];

// Legacy static directories retained for reference but no longer used for the Name dropdown
const FIRE_AGENCIES: ApplicantDirectoryEntry[] = [];

const pickText = (...values: Array<unknown>): string => {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
};

/** Collapse newlines into one comma-separated line (avoids multi-line textarea scroll). */
const normalizeAddressSingleLine = (value: string): string => {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed
    .split(/\n+/)
    .flatMap((line) =>
      line
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)
    )
    .join(", ");
};

const composeAddress = (
  line1?: string,
  line2?: string,
  line3?: string,
  fallback?: string,
  city?: string,
  pincode?: string
): string => {
  const l1 = typeof line1 === "string" ? line1.trim() : "";
  const l2 = typeof line2 === "string" ? line2.trim() : "";
  const l3 = typeof line3 === "string" ? line3.trim() : "";
  const suffix = formatCityPincode(city, pincode);
  let raw: string;
  if (l1 || l2 || l3) {
    const resolved = resolveAddressLinesWithCityPincode(l1, l2, l3, city, pincode);
    raw = [resolved.line1, resolved.line2, resolved.line3].filter(Boolean).join(", ");
  } else {
    const fb = typeof fallback === "string" ? fallback.trim() : "";
    if (suffix && fb && !fb.includes(suffix)) {
      raw = `${fb.replace(/[,.\s]+$/, "")}, ${suffix}`;
    } else if (suffix && !fb) {
      raw = suffix;
    } else {
      raw = fb;
    }
  }
  return normalizeAddressSingleLine(raw);
};

const isPrincipalApplicantType = (type: string): boolean =>
  isOwnerApplicantType(type);

/** Principal (Owner/Developer) row is always first; display ids are renumbered 1..n. */
const sortApplicantsOwnerFirst = (rows: ApplicantRow[]): ApplicantRow[] => {
  if (rows.length <= 1) return rows.map((row, index) => ({ ...row, id: index + 1 }));

  const sorted = [...rows].sort((a, b) => {
    const aOwner = isPrincipalApplicantType(a.applicantType);
    const bOwner = isPrincipalApplicantType(b.applicantType);
    if (aOwner && !bOwner) return -1;
    if (!aOwner && bOwner) return 1;
    return a.id - b.id;
  });

  return sorted.map((row, index) => ({ ...row, id: index + 1 }));
};

const mapStoredApplicantsToRows = (applicantsList: unknown[]): ApplicantRow[] =>
  applicantsList.map((app: any, index: number) => ({
    id: app.id || index + 1,
    user_id: app.user_id || app.userId || undefined,
    applicantType: app.applicantType || app.applicant_type || "",
    name: app.name || "",
    contactNumber: app.contactNumber || app.contact_number || "",
    email: app.email || app.emailAddress || app.email_address || "",
    registrationNo: app.registrationNumber || app.registration_number || app.registrationNo || "",
    panNo: app.panNo || app.pan_no || app.pan || "",
    licenseIssueDate: app.licenseIssueDate || app.license_issue_date || "",
    residentialAddress: composeAddress(
      pickText(app.address_line1, app.addressLine1),
      pickText(app.address_line2, app.addressLine2),
      pickText(app.address_line3, app.addressLine3),
      pickText(app.residentialAddress, app.residential_address),
      pickText(app.city),
      pickText(app.pincode, app.pin_code, app.zip)
    ),
    officeAddress: app.officeAddress || app.office_address || "",
    address_line1: pickText(app.address_line1, app.addressLine1),
    address_line2: pickText(app.address_line2, app.addressLine2),
    address_line3: pickText(app.address_line3, app.addressLine3),
    city: pickText(app.city) || undefined,
    pincode: pickText(app.pincode, app.pin_code, app.zip) || undefined,
    entity_type: pickText(app.entity_type, app.entityType),
    entity_name: pickText(
      app.entity_name,
      app.entityName,
      app.firm_name,
      app.company_name,
      app.companyName
    ) || undefined,
    first_name: pickText(app.first_name, app.firstName) || undefined,
    middle_name: pickText(app.middle_name, app.middleName) || undefined,
    last_name: pickText(app.last_name, app.lastName) || undefined,
    ...personalIdentificationStorageFieldsFromRecord(app as Record<string, unknown>),
  }));

const mapRosterJsonToApplicantRows = (rows: unknown[]): ApplicantRow[] =>
  sortApplicantsOwnerFirst(
    rows.map((app, index) => {
      const row = app as Record<string, unknown>;
      return {
        id: typeof row.id === "number" ? row.id : index + 1,
        user_id: pickText(row.user_id, row.userId) || undefined,
        applicantType: pickText(row.applicantType, row.applicant_type),
        name: pickText(row.name) || "-",
        contactNumber: pickText(row.contactNumber, row.contact_number) || "-",
        email: pickText(row.email, row.emailAddress, row.email_address) || "-",
        registrationNo:
          pickText(row.registrationNo, row.registrationNumber, row.registration_number) || "-",
        panNo: pickText(row.panNo, row.pan_no, row.pan) || "-",
        licenseIssueDate: pickText(row.licenseIssueDate, row.license_issue_date) || "-",
        residentialAddress:
          composeAddress(
            pickText(row.address_line1, row.addressLine1),
            pickText(row.address_line2, row.addressLine2),
            pickText(row.address_line3, row.addressLine3),
            pickText(row.residentialAddress, row.residential_address, row.address),
            pickText(row.city),
            pickText(row.pincode, row.pin_code, row.zip)
          ) || "-",
        officeAddress: pickText(row.officeAddress, row.office_address, row.address) || "-",
        address_line1: pickText(row.address_line1, row.addressLine1) || undefined,
        address_line2: pickText(row.address_line2, row.addressLine2) || undefined,
        address_line3: pickText(row.address_line3, row.addressLine3) || undefined,
        city: pickText(row.city) || undefined,
        pincode: pickText(row.pincode, row.pin_code, row.zip) || undefined,
        entity_type: pickText(row.entity_type, row.entityType) || undefined,
        entity_name:
          pickText(
            row.entity_name,
            row.entityName,
            row.firm_name,
            row.company_name,
            row.companyName
          ) || undefined,
        first_name: pickText(row.first_name, row.firstName) || undefined,
        middle_name: pickText(row.middle_name, row.middleName) || undefined,
        last_name: pickText(row.last_name, row.lastName) || undefined,
        ...personalIdentificationStorageFieldsFromRecord(row),
      };
    })
  );

const APPLICANT_FORM_DEFAULTS: ApplicantFormData = {
  applicantType: "",
  plumbingConsultant: "",
  name: "",
  residentialAddress: "",
  contactNumber: "",
  emailAddress: "",
  registrationNumber: "",
  panNo: "",
  licenseIssueDate: "",
};

export default function ApplicantDetailsPage() {
  const { userMetadata } = useUserMetadata();
  const { showAlert } = useDashboardAlertModal();
  const { isEditMode, isLoading, projectData } = useProjectData();
  const searchParams = useSearchParams();
  const projectIdFromUrl = searchParams.get("projectId");
  const [storedProjectId, setStoredProjectId] = useState<string | null>(null);

  useEffect(() => {
    if (projectIdFromUrl) {
      setStoredProjectId(null);
      return;
    }
    if (typeof window === "undefined") return;
    const fromSession = window.sessionStorage.getItem("lastProjectId")?.trim();
    if (fromSession) setStoredProjectId(fromSession);
  }, [projectIdFromUrl]);

  const projectId = projectIdFromUrl || storedProjectId;
  const isReadOnlyMode = searchParams.get("mode") === "readonly";
  const [authUserId, setAuthUserId] = useState<string | null>(null);

  const [applicants, setApplicants] = useState<ApplicantRow[]>(() =>
    sortApplicantsOwnerFirst(loadDraft<ApplicantRow[]>("draft-applicant-details-applicants", []))
  );
  const [directoryOptions, setDirectoryOptions] = useState<ConsultantDirectoryEntry[]>([]);
  const [directoryRefreshKey, setDirectoryRefreshKey] = useState(0);
  const previousApplicantTypeRef = useRef<string | undefined>(undefined);
  const [showNewUserModal, setShowNewUserModal] = useState(false);
  const [isSaved, setIsSaved] = useState(() => isPageSaved("saved-applicant-details"));
  const [isFormAutofilled, setIsFormAutofilled] = useState(false);
  const { setSlot: setSectionSaveSlot } = useSectionSaveSlot();
  const formRef = useRef<HTMLFormElement>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<{ open: boolean; applicantId: number | null; applicantName: string; applicantType: string }>({
    open: false,
    applicantId: null,
    applicantName: "",
    applicantType: "",
  });
  /** After Owner is removed from roster, skip re-seeding from projects.user_id until a new Owner is saved. */
  const [ownerAwaitingReplacement, setOwnerAwaitingReplacement] = useState(false);
  /** Architect is picking a replacement Owner while the current Owner row still shows. */
  const [changingOwner, setChangingOwner] = useState(false);
  /** Local mirror of projects.user_id so Change Owner can update without a full project reload. */
  const [projectOwnerUserId, setProjectOwnerUserId] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    clearErrors,
    formState: { errors },
    reset,
  } = useForm<ApplicantFormData>({
    defaultValues: (() => {
      const loaded = loadDraft<ApplicantFormData>("draft-applicant-details-form", APPLICANT_FORM_DEFAULTS);
      return {
        ...loaded,
        residentialAddress: normalizeAddressSingleLine(loaded.residentialAddress || ""),
      };
    })(),
  });

  const inputClasses =
    "h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500";
  const textareaClasses =
    "w-full resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20";
  const labelClasses = "mb-1.5 block text-sm font-medium text-brand-navy";
  const requiredMark = <span className="text-brand-navy">*</span>;
  const disabledClasses = "cursor-not-allowed bg-gray-100 text-gray-500";

  const selectedApplicantType = watch("applicantType");
  const selectedDirectoryId = watch("plumbingConsultant");
  const isValidDirectorySelection =
    Boolean(selectedDirectoryId) && selectedDirectoryId !== NEW_USER_SENTINEL;
  // In this flow, users should not type manually; values come only from directory selection.
  // Show the directory dropdown as soon as applicant type is selected.
  const showDirectoryDropdown = !!selectedApplicantType;
  const canManageProjectOwner = canCreateProjectAsArchitect(userMetadata);
  const isPrincipalApplicantSelection =
    selectedApplicantType === "Owner" || selectedApplicantType === "Developer";
  const canAddNewConsultant =
    !!selectedApplicantType && !isPrincipalApplicantSelection;
  const canAddNewOwner =
    isPrincipalApplicantSelection && canManageProjectOwner;
  const canAddNewUser = canAddNewConsultant || canAddNewOwner;
  const principalLabelOnRoster = primaryApplicantLabelFromRoster(applicants);
  const isLocked = showDirectoryDropdown && isValidDirectorySelection;

  // Capture logged-in Supabase auth user id (used to store `user_id` in applicant rows)
  useEffect(() => {
    const loadAuthUser = async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) {
        console.error("Error fetching auth user:", error);
        return;
      }
      setAuthUserId(data.user?.id ?? null);
    };
    loadAuthUser();
  }, []);

  // Fetch and populate data when in edit mode
  useEffect(() => {
    if (isEditMode && projectData && !isLoading) {
      console.log("[Applicant Details] Loading project data:", projectData);
      const applicantDetails = projectData.applicant_details || {};
      const applicantsList = applicantDetails.applicants || [];
      setProjectOwnerUserId(
        typeof projectData.user_id === "string" ? projectData.user_id.trim() || null : null
      );
      
      console.log("[Applicant Details] Applicants list from backend:", applicantsList);
      
      if (applicantsList.length > 0) {
        const projectOwnerId =
          typeof projectData.user_id === "string" ? projectData.user_id.trim() : "";
        const orderedApplicants = sortApplicantsOwnerFirst(
          mapStoredApplicantsToRows(applicantsList).map((row) => {
            if (!isPrincipalApplicantType(row.applicantType)) return row;
            if (row.user_id?.trim()) return row;
            if (!projectOwnerId) return row;
            return { ...row, user_id: projectOwnerId };
          })
        );
        console.log("[Applicant Details] Mapped applicants:", orderedApplicants);
        setApplicants(orderedApplicants);
        saveDraft("draft-applicant-details-applicants", orderedApplicants);
        markPageSaved("saved-applicant-details");
        setIsSaved(true);
        const savedHasOwner = applicantRosterHasOwner(orderedApplicants);
        setOwnerAwaitingReplacement(!savedHasOwner);
        setChangingOwner(false);
      } else {
        console.log("[Applicant Details] No applicants found in project data");
        setOwnerAwaitingReplacement(false);
      }
    }
  }, [isEditMode, projectData, isLoading]);

  // Architect-created projects: seed projects.user_id as Owner when the saved roster is empty.
  // Do not re-add after the architect removed/replaced the Owner on the roster.
  useEffect(() => {
    if (userMetadata?.role !== "Consultant") return;
    const ownerUserId = (projectOwnerUserId || projectData?.user_id || "").trim();
    if (!ownerUserId || isLoading) return;
    if (applicantRosterHasOwner(applicants)) return;
    if (ownerAwaitingReplacement || changingOwner) return;

    const savedApplicants = Array.isArray(projectData?.applicant_details?.applicants)
      ? projectData.applicant_details.applicants
      : [];
    const savedHasRows = savedApplicants.length > 0;
    const savedHasOwner = applicantRosterHasOwner(
      mapStoredApplicantsToRows(savedApplicants)
    );
    if (isEditMode && savedHasRows && !savedHasOwner) {
      setOwnerAwaitingReplacement(true);
      return;
    }

    let cancelled = false;
    const syncOwner = async () => {
      const roster = await ensureProjectOwnerOnRoster({ applicants }, ownerUserId, {
        sessionUserId: authUserId,
      });
      if (cancelled) return;
      const nextApplicants = mapRosterJsonToApplicantRows(roster.applicants);
      setApplicants(nextApplicants);
      saveDraft("draft-applicant-details-applicants", nextApplicants);
    };

    void syncOwner();
    return () => {
      cancelled = true;
    };
  }, [
    userMetadata?.role,
    projectOwnerUserId,
    projectData?.user_id,
    projectData?.applicant_details,
    isLoading,
    isEditMode,
    applicants,
    authUserId,
    ownerAwaitingReplacement,
    changingOwner,
  ]);

  // If the form was previously saved (green button) and the user starts editing/adding
  // another applicant, move the button back to blue "Save"
  useEffect(() => {
    const subscription = watch(() => {
      if (isSaved) {
        setIsSaved(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [watch, isSaved]);

  // Load applicants (consultants or owners) for the selected type from Supabase auth via RPC
  useEffect(() => {
    const loadDirectoryOptions = async () => {
      if (!selectedApplicantType) {
        setDirectoryOptions([]);
        return;
      }

      // For Owner/Developer type, use get_owners(p_role) to fetch principals
      // For other types, use the standard get_consultants_by_type function
      let data, error;
      
      if (selectedApplicantType === "Owner" || selectedApplicantType === "Developer") {
        const result = await supabase.rpc("get_owners", {
          p_role: selectedApplicantType.toLowerCase(),
        });
        data = result.data;
        error = result.error;
      } else {
        // Use dedicated function for consultants (single parameter to avoid PostgREST schema cache issues)
        const result = await supabase.rpc("get_consultants_by_type", {
          p_type: selectedApplicantType,
        });
        data = result.data;
        error = result.error;
      }

      if (error) {
        console.error("Error loading applicants by type:", error);
        setDirectoryOptions([]);
        return;
      }

      const mapped: ConsultantDirectoryEntry[] =
        data?.map((row: any) => {
          const city = pickText(row.city, row.user_metadata?.city);
          const pincode = pickText(
            row.pincode,
            row.pin_code,
            row.user_metadata?.pincode,
            row.user_metadata?.pin_code
          );
          const personName = [row.first_name, row.middle_name, row.last_name]
            .filter(Boolean)
            .join(" ");
          const entityName =
            pickText(
              row.entity_name,
              row.entityName,
              row.firm_name,
              row.company_name,
              row.user_metadata?.entity_name,
              row.user_metadata?.entityName,
              row.user_metadata?.firm_name,
              row.user_metadata?.company_name
            ) || undefined;
          const isPrincipal =
            selectedApplicantType === "Owner" ||
            selectedApplicantType === "Developer";
          return {
          id: row.user_id,
          fullName: (isPrincipal && entityName) || personName,
          email: row.email || "",
          contactNumber: row.contact_number || "",
          pan: row.pan || "",
          address_line1: pickText(row.address_line1, row.addressLine1, row.user_metadata?.address_line1),
          address_line2: pickText(row.address_line2, row.addressLine2, row.user_metadata?.address_line2),
          address_line3: pickText(row.address_line3, row.addressLine3, row.user_metadata?.address_line3),
          city: city || undefined,
          pincode: pincode || undefined,
          address: composeAddress(
            pickText(row.address_line1, row.addressLine1, row.user_metadata?.address_line1),
            pickText(row.address_line2, row.addressLine2, row.user_metadata?.address_line2),
            pickText(row.address_line3, row.addressLine3, row.user_metadata?.address_line3),
            pickText(row.address, row.user_metadata?.address),
            city,
            pincode
          ),
          registrationNumber: row.registration_number || "",
          licenseIssueDate: row.license_issue_date || "",
          entity_name: entityName,
          entity_type:
            pickText(
              row.entity_type,
              row.entityType,
              row.user_metadata?.entity_type
            ) || undefined,
          letterhead_url:
            pickText(
              row.letterhead_url,
              row.user_metadata?.letterhead_url
            ) || undefined,
          ...(row.user_metadata?.letterhead_content_inset ||
          row.letterhead_content_inset
            ? {
                letterhead_content_inset:
                  row.user_metadata?.letterhead_content_inset ||
                  row.letterhead_content_inset,
              }
            : {}),
          first_name:
            pickText(row.first_name, row.user_metadata?.first_name) || undefined,
          middle_name:
            pickText(row.middle_name, row.user_metadata?.middle_name) || undefined,
          last_name:
            pickText(row.last_name, row.user_metadata?.last_name) || undefined,
          ...personalIdentificationStorageFieldsFromRecord({
            ...(row.user_metadata && typeof row.user_metadata === "object"
              ? (row.user_metadata as Record<string, unknown>)
              : {}),
            ...row,
          }),
        };
        }) ?? [];

      // get_owners / get_consultants_by_type may omit city/pincode/address_line*/entity_name
      // and (until SQL migration) registration fields for split entity types.
      const needsEnrichment = mapped.filter(
        (entry) =>
          entry.id &&
          (!entry.city ||
            !entry.pincode ||
            !entry.address_line1 ||
            !entry.entity_name ||
            !entry.registrationNumber ||
            !entry.licenseIssueDate ||
            !entry.aadhaar_no ||
            !entry.date_of_birth ||
            !entry.occupation ||
            !entry.residential_address_line1)
      );
      if (needsEnrichment.length > 0) {
        try {
          const res = await fetch("/api/directory-address-fields", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              user_ids: needsEnrichment.map((entry) => entry.id),
            }),
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              profiles?: Record<
                string,
                {
                  address_line1?: string;
                  address_line2?: string;
                  address_line3?: string;
                  city?: string;
                  pincode?: string;
                  address?: string;
                  entity_name?: string;
                  registration_number?: string;
                  license_issue_date?: string;
                  aadhaar_no?: string;
                  date_of_birth?: string;
                  occupation?: string;
                  residential_address_line1?: string;
                  residential_address_line2?: string;
                  residential_address_line3?: string;
                }
              >;
            };
            const profiles = payload.profiles || {};
            for (const entry of mapped) {
              const profile = profiles[entry.id];
              if (!profile) continue;
              const line1 = pickText(entry.address_line1, profile.address_line1);
              const line2 = pickText(entry.address_line2, profile.address_line2);
              const line3 = pickText(entry.address_line3, profile.address_line3);
              const city = pickText(entry.city, profile.city);
              const pincode = pickText(entry.pincode, profile.pincode);
              entry.address_line1 = line1 || undefined;
              entry.address_line2 = line2 || undefined;
              entry.address_line3 = line3 || undefined;
              entry.city = city || undefined;
              entry.pincode = pincode || undefined;
              entry.entity_name =
                pickText(entry.entity_name, profile.entity_name) || undefined;
              entry.registrationNumber =
                pickText(entry.registrationNumber, profile.registration_number) ||
                entry.registrationNumber;
              entry.licenseIssueDate =
                pickText(entry.licenseIssueDate, profile.license_issue_date) ||
                entry.licenseIssueDate;
              Object.assign(
                entry,
                personalIdentificationStorageFieldsFromRecord(profile),
                personalIdentificationStorageFieldsFromRecord(entry)
              );
              entry.address = composeAddress(
                line1,
                line2,
                line3,
                pickText(entry.address, profile.address),
                city,
                pincode
              );
            }
          }
        } catch (enrichErr) {
          console.error("Error enriching directory address fields:", enrichErr);
        }
      }

      // Keep any locally added entries (e.g. just-created partial users) until RPC includes them,
      // but replace entirely when the applicant type changes.
      // Prefer non-empty registration/license values from the previous local entry when RPC is blank.
      const typeChanged = previousApplicantTypeRef.current !== selectedApplicantType;
      previousApplicantTypeRef.current = selectedApplicantType;
      if (typeChanged) {
        setDirectoryOptions(mapped);
      } else {
        setDirectoryOptions((prev) => {
          const prevById = new Map(prev.map((entry) => [entry.id, entry]));
          const byId = new Map(
            mapped.map((entry) => {
              const previous = prevById.get(entry.id);
              if (!previous) return [entry.id, entry] as const;
              return [
                entry.id,
                {
                  ...entry,
                  registrationNumber:
                    pickText(entry.registrationNumber, previous.registrationNumber) ||
                    entry.registrationNumber,
                  licenseIssueDate:
                    pickText(entry.licenseIssueDate, previous.licenseIssueDate) ||
                    entry.licenseIssueDate,
                  entity_name:
                    pickText(entry.entity_name, previous.entity_name) || undefined,
                  address_line1:
                    pickText(entry.address_line1, previous.address_line1) || undefined,
                  address_line2:
                    pickText(entry.address_line2, previous.address_line2) || undefined,
                  address_line3:
                    pickText(entry.address_line3, previous.address_line3) || undefined,
                  city: pickText(entry.city, previous.city) || undefined,
                  pincode: pickText(entry.pincode, previous.pincode) || undefined,
                  ...personalIdentificationStorageFieldsFromRecord({
                    ...previous,
                    ...entry,
                  }),
                  address:
                    pickText(entry.address, previous.address) || entry.address,
                },
              ] as const;
            })
          );
          for (const entry of prev) {
            if (entry.id && !byId.has(entry.id)) {
              byId.set(entry.id, entry);
            }
          }
          return Array.from(byId.values());
        });
      }
    };

    loadDirectoryOptions();
  }, [selectedApplicantType, directoryRefreshKey]);

  // Owner/Developer-created projects: logged-in principal is always the first applicant row.
  // Consultants: logged-in consultant type is added when missing.
  useEffect(() => {
    if (!userMetadata) return;

    const isConsultant = userMetadata.role === "Consultant";
    const sessionPrincipalLabel: PrincipalApplicantLabel =
      userMetadata.role === "Developer" ? "Developer" : "Owner";
    // Wait for auth id so the default principal row gets projects.user_id / applicant user_id.
    if (!isConsultant && !authUserId) return;

    if (isEditMode && projectData && applicantRosterHasOwner(applicants)) return;

    setApplicants((prev) => {
      const applicantType = isConsultant
        ? userMetadata.consultant_type || ""
        : sessionPrincipalLabel;

      if (!isConsultant) {
        const ownerIndex = prev.findIndex((a) => isPrincipalApplicantType(a.applicantType));
        if (ownerIndex >= 0) {
          const existing = prev[ownerIndex];
          const ownerEntityType =
            existing.entity_type?.trim() || userMetadata.entity_type?.trim() || "";
          if (!existing.user_id?.trim() && authUserId) {
            const updated = prev.map((row, idx) =>
              idx === ownerIndex
                ? {
                    ...row,
                    user_id: authUserId,
                    applicantType: sessionPrincipalLabel,
                    ...(ownerEntityType ? { entity_type: ownerEntityType } : {}),
                  }
                : row
            );
            return sortApplicantsOwnerFirst(updated);
          }
          if (!existing.entity_type?.trim() && ownerEntityType) {
            const updated = prev.map((row, idx) =>
              idx === ownerIndex ? { ...row, entity_type: ownerEntityType } : row
            );
            return sortApplicantsOwnerFirst(updated);
          }
          return prev;
        }
      } else if (prev.some((a) => a.applicantType === applicantType)) {
        const entityNameFromMeta = pickEntityNameFromUserMeta(
          userMetadata as Record<string, unknown>
        );
        if (!entityNameFromMeta) return prev;
        let changed = false;
        const updated = prev.map((row) => {
          if (row.applicantType !== applicantType) return row;
          if (pickText(row.entity_name)) return row;
          changed = true;
          return { ...row, entity_name: entityNameFromMeta };
        });
        return changed ? sortApplicantsOwnerFirst(updated) : prev;
      }

      const userName =
        (userMetadata.first_name || "") +
        (userMetadata.middle_name ? " " + userMetadata.middle_name : "") +
        (userMetadata.last_name ? " " + userMetadata.last_name : "") ||
        "-";

      const userContact = userMetadata.alternate_phone || userMetadata.mobile || "-";
      const userEmail = userMetadata.email || "-";
      const userAddress = userMetadata.address || "-";
      const userAddressLine1 = pickText(userMetadata.address_line1, userMetadata.addressLine1);
      const userAddressLine2 = pickText(userMetadata.address_line2, userMetadata.addressLine2);
      const userAddressLine3 = pickText(userMetadata.address_line3, userMetadata.addressLine3);
      const userCity = pickText(userMetadata.city);
      const userPincode = pickText(userMetadata.pincode, userMetadata.pin_code, userMetadata.zip);
      const userPanNo = userMetadata.pan_no || userMetadata.pan || "-";

      let registrationNo = "";
      let licenseIssueDate = "";

      if (isConsultant) {
        // Derive registration number and date based on consultant_type (same logic as RPC function)
        const consultantType = userMetadata.consultant_type;
        switch (consultantType) {
          case "Architect":
            registrationNo = userMetadata.coa_reg_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Structural Engineer":
            registrationNo = userMetadata.structural_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Site Supervisor":
            registrationNo = userMetadata.site_supervisor_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Licensed Surveyor":
            registrationNo = userMetadata.lbs_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Licensed Surveyor - NOCAS":
            registrationNo = userMetadata.nocas_surveyor_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "MEP Consultant":
            registrationNo = userMetadata.electrical_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Plumber":
            registrationNo = userMetadata.plumber_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Fire Consultant":
            registrationNo = userMetadata.fire_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Landscape Consultant":
            registrationNo = userMetadata.landscape_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "PMC / Project Manager":
            registrationNo = userMetadata.pmc_registration_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Geotechnical Consultant":
            registrationNo = userMetadata.nabl_accreditation_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Environmental Consultant":
            registrationNo = userMetadata.env_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          case "Town Planner":
            registrationNo = userMetadata.town_planner_license_no || "";
            licenseIssueDate = userMetadata.registration_date || "";
            break;
          default:
            registrationNo = "";
            licenseIssueDate = "";
        }
      } else {
        // Derive registration number and date based on entity_type (same logic as ProfileModal / RegistrationForm)
        const entityType = userMetadata.entity_type;
        if (entityType === "Proprietorship") {
          registrationNo = userMetadata.proprietorship_registration_no || "";
          licenseIssueDate = userMetadata.proprietorship_registration_date || "";
        } else if (entityType === "Individual") {
          registrationNo = userMetadata.proprietorship_registration_no || "";
          licenseIssueDate = userMetadata.proprietorship_registration_date || "";
        } else if (entityType === "Pvt. Ltd. / Ltd. Company") {
          registrationNo = userMetadata.cin || "";
          licenseIssueDate = userMetadata.roc_registration_date || "";
        } else if (entityType === "LLP") {
          registrationNo = userMetadata.llpin || "";
          licenseIssueDate = userMetadata.llp_incorporation_date || "";
        } else if (entityType === "Partnership Firm") {
          registrationNo = userMetadata.firm_registration_no || "";
          licenseIssueDate = userMetadata.partnership_registration_date || "";
        } else if (entityType === "Trust / Society") {
          registrationNo = userMetadata.trust_registration_no || "";
          licenseIssueDate = userMetadata.trust_registration_date || "";
        } else if (entityType === "Govt. / PSU / Local Body") {
          registrationNo = userMetadata.govt_registration_no || "";
          licenseIssueDate = userMetadata.govt_registration_date || "";
        }
      }

      const userRow: ApplicantRow = {
        id: 1,
        user_id: authUserId ?? undefined,
        applicantType: applicantType,
        name: userName,
        contactNumber: userContact,
        email: userEmail,
        registrationNo: registrationNo,
        panNo: userPanNo,
        licenseIssueDate: licenseIssueDate || "-",
        residentialAddress:
          composeAddress(
            userAddressLine1,
            userAddressLine2,
            userAddressLine3,
            userAddress,
            userCity,
            userPincode
          ) || "-",
        officeAddress: userAddress,
        address_line1: userAddressLine1 || undefined,
        address_line2: userAddressLine2 || undefined,
        address_line3: userAddressLine3 || undefined,
        city: userCity || undefined,
        pincode: userPincode || undefined,
        ...(!isConsultant && userMetadata.entity_type?.trim()
          ? { entity_type: userMetadata.entity_type.trim() }
          : {}),
        ...(pickEntityNameFromUserMeta(userMetadata as Record<string, unknown>)
          ? {
              entity_name: pickEntityNameFromUserMeta(
                userMetadata as Record<string, unknown>
              ),
            }
          : {}),
        ...personalIdentificationStorageFieldsFromRecord(
          userMetadata as Record<string, unknown>
        ),
      };

      const reindexed = prev.map((a, idx) => ({ ...a, id: idx + 2 }));
      return sortApplicantsOwnerFirst([userRow, ...reindexed]);
    });
  }, [userMetadata, authUserId, isEditMode, projectData, applicants.length]);

  const resetApplicantFields = () => {
    const fieldsToClear: (keyof ApplicantFormData)[] = [
      "name",
      "residentialAddress",
      "contactNumber",
      "emailAddress",
      "registrationNumber",
      "panNo",
      "licenseIssueDate",
    ];
    fieldsToClear.forEach((field) => setValue(field, ""));
    clearErrors(fieldsToClear);
  };

  useEffect(() => {
    if (!selectedApplicantType) {
      return;
    }
    setValue("plumbingConsultant", "");
    resetApplicantFields();
    setIsFormAutofilled(false);
  }, [selectedApplicantType, setValue]);

  // Reset directory selection and fields when applicant type changes to Owner/Developer
  useEffect(() => {
    if (selectedApplicantType === "Owner" || selectedApplicantType === "Developer") {
      setValue("plumbingConsultant", "");
      resetApplicantFields();
      setIsFormAutofilled(false);
    }
  }, [selectedApplicantType, setValue]);

  // When a consultant or owner is selected from the dropdown, auto-fill all form fields
  useEffect(() => {
    if (!isValidDirectorySelection || !showDirectoryDropdown) {
      setIsFormAutofilled(false);
      return;
    }

    const selectedEntry = directoryOptions.find((entry) => entry.id === selectedDirectoryId);
    if (selectedEntry) {
      const opts = { shouldValidate: true, shouldDirty: true, shouldTouch: true } as const;
      const selectedAddressLine1 = pickText(selectedEntry.address_line1);
      const selectedAddressLine2 = pickText(selectedEntry.address_line2);
      const selectedAddressLine3 = pickText(selectedEntry.address_line3);
      const selectedCity = pickText(selectedEntry.city);
      const selectedPincode = pickText(selectedEntry.pincode);
      setValue("name", selectedEntry.fullName, opts);
      setValue("contactNumber", selectedEntry.contactNumber, opts);
      setValue("emailAddress", selectedEntry.email, opts);
      setValue(
        "residentialAddress",
        composeAddress(
          selectedAddressLine1,
          selectedAddressLine2,
          selectedAddressLine3,
          selectedEntry.address,
          selectedCity,
          selectedPincode
        ),
        opts
      );
      setValue("registrationNumber", selectedEntry.registrationNumber, opts);
      setValue("panNo", selectedEntry.pan, opts);
      setValue("licenseIssueDate", selectedEntry.licenseIssueDate, opts);
      clearErrors([
        "name",
        "contactNumber",
        "emailAddress",
        "residentialAddress",
        "registrationNumber",
        "panNo",
        "licenseIssueDate",
      ]);
      setIsFormAutofilled(true);
    } else {
      setIsFormAutofilled(false);
    }
  }, [
    selectedDirectoryId,
    isValidDirectorySelection,
    directoryOptions,
    showDirectoryDropdown,
    setValue,
    clearErrors,
  ]);

  const handleNewUserSuccess = async (result: {
    user_id: string;
    email?: string;
    metadata?: Record<string, unknown>;
  }) => {
    setShowNewUserModal(false);

    const meta = result.metadata || {};
    const fullName = [meta.first_name, meta.middle_name, meta.last_name]
      .filter(Boolean)
      .join(" ")
      .trim();
    const addressLine1 = String(meta.address_line1 || "");
    const addressLine2 = String(meta.address_line2 || "");
    const addressLine3 = String(meta.address_line3 || "");
    const city = String(meta.city || "").trim();
    const pincode = String(meta.pincode || meta.pin_code || "").trim();

    let registrationNumber = "";
    let licenseIssueDate = String(meta.registration_date || "");
    const consultantType = String(meta.consultant_type || "");
    const entityType = String(meta.entity_type || "");
    const isOwnerOrDeveloper =
      selectedApplicantType === "Owner" || selectedApplicantType === "Developer";

    if (isOwnerOrDeveloper) {
      registrationNumber = getOwnerRegistrationNumberFromMetadata(meta, entityType);
      switch (entityType) {
        case "Proprietorship":
          licenseIssueDate = String(meta.proprietorship_registration_date || licenseIssueDate);
          break;
        case "Individual":
          licenseIssueDate = String(meta.proprietorship_registration_date || licenseIssueDate);
          break;
        case "Partnership Firm":
          licenseIssueDate = String(meta.partnership_registration_date || licenseIssueDate);
          break;
        case "Pvt. Ltd. / Ltd. Company":
          licenseIssueDate = String(meta.roc_registration_date || licenseIssueDate);
          break;
        case "LLP":
          licenseIssueDate = String(meta.llp_incorporation_date || licenseIssueDate);
          break;
        case "Trust / Society":
          licenseIssueDate = String(meta.trust_registration_date || licenseIssueDate);
          break;
        case "Govt. / PSU / Local Body":
          licenseIssueDate = String(meta.govt_registration_date || licenseIssueDate);
          break;
        default:
          break;
      }
    } else {
      switch (consultantType || selectedApplicantType || "") {
        case "Architect":
          registrationNumber = String(meta.coa_reg_no || "");
          break;
        case "Structural Engineer":
          registrationNumber = String(meta.structural_license_no || "");
          break;
        case "Site Supervisor":
          registrationNumber = String(meta.site_supervisor_license_no || "");
          break;
        case "Licensed Surveyor":
          registrationNumber = String(meta.lbs_license_no || "");
          break;
        case "Licensed Surveyor - NOCAS":
          registrationNumber = String(meta.nocas_surveyor_license_no || "");
          break;
        case "MEP Consultant":
          registrationNumber = String(meta.electrical_license_no || "");
          break;
        case "Plumber":
          registrationNumber = String(meta.plumber_license_no || "");
          break;
        case "Fire Consultant":
          registrationNumber = String(meta.fire_license_no || "");
          break;
        case "Landscape Consultant":
          registrationNumber = String(meta.landscape_license_no || "");
          break;
        case "PMC / Project Manager":
          registrationNumber = String(meta.pmc_registration_no || "");
          break;
        case "Geotechnical Consultant":
          registrationNumber = String(meta.nabl_accreditation_no || "");
          break;
        case "Environmental Consultant":
          registrationNumber = String(meta.env_license_no || "");
          break;
        case "Town Planner":
          registrationNumber = String(meta.town_planner_license_no || "");
          break;
        default:
          break;
      }
    }

    const entityName =
      pickText(
        meta.entity_name,
        meta.entityName,
        meta.firm_name,
        meta.company_name,
        meta.companyName
      ) || undefined;
    const displayName =
      isOwnerOrDeveloper && entityName
        ? entityName
        : fullName || result.email || "New User";

    if (Object.keys(meta).length > 0) {
      const entry: ConsultantDirectoryEntry = {
        id: result.user_id,
        fullName: displayName,
        email: String(meta.email || result.email || ""),
        contactNumber: String(meta.alternate_phone || meta.mobile || ""),
        pan: String(meta.pan || ""),
        address_line1: addressLine1,
        address_line2: addressLine2,
        address_line3: addressLine3,
        city: city || undefined,
        pincode: pincode || undefined,
        address: composeAddress(
          addressLine1,
          addressLine2,
          addressLine3,
          String(meta.address || ""),
          city,
          pincode
        ),
        registrationNumber,
        licenseIssueDate,
        entity_name: entityName,
        entity_type: entityType || undefined,
        letterhead_url:
          pickText(meta.letterhead_url, meta.letterheadUrl) || undefined,
        ...(meta.letterhead_content_inset
          ? { letterhead_content_inset: meta.letterhead_content_inset }
          : {}),
        first_name: pickText(meta.first_name) || undefined,
        middle_name: pickText(meta.middle_name) || undefined,
        last_name: pickText(meta.last_name) || undefined,
        ...personalIdentificationStorageFieldsFromRecord(meta),
      };
      setDirectoryOptions((prev) => {
        if (prev.some((e) => e.id === entry.id)) {
          return prev.map((e) => (e.id === entry.id ? entry : e));
        }
        return [entry, ...prev];
      });
    }

    setDirectoryRefreshKey((k) => k + 1);
    setValue("plumbingConsultant", result.user_id, {
      shouldValidate: true,
      shouldDirty: true,
      shouldTouch: true,
    });
  };

  // Get applicant types that are already added
  const addedApplicantTypes = applicants.map((applicant) => applicant.applicantType);
  
  // Check if Architect or Licensed Surveyor is already added
  const hasArchitect = addedApplicantTypes.includes("Architect");
  const hasLicensedSurveyor = addedApplicantTypes.includes("Licensed Surveyor");
  const hasOwner = addedApplicantTypes.includes("Owner");
  const hasDeveloper = addedApplicantTypes.includes("Developer");
  
  // Filter out already added applicant types from dropdown options
  // Also enforce mutual exclusivity: if Architect is added, exclude Licensed Surveyor and vice versa
  let availableApplicantTypes = APPLICANT_TYPE_OPTIONS.filter((type) => {
    // Don't show if already added
    if (addedApplicantTypes.includes(type)) {
      return false;
    }
    
    // Mutual exclusivity: if Architect is added, don't show Licensed Surveyor
    if (hasArchitect && type === "Licensed Surveyor") {
      return false;
    }
    
    // Mutual exclusivity: if Licensed Surveyor is added, don't show Architect
    if (hasLicensedSurveyor && type === "Architect") {
      return false;
    }
    
    return true;
  });

  // If logged-in user is a consultant, add Owner/Developer options with mutual exclusivity
  const isConsultant = userMetadata?.role === "Consultant";
  if (isConsultant) {
    const allowPrincipalSwap = changingOwner || ownerAwaitingReplacement;
    const principalOptions: PrincipalApplicantLabel[] = [];
    if (allowPrincipalSwap || (!hasOwner && !hasDeveloper)) {
      principalOptions.push("Owner", "Developer");
    }
    if (principalOptions.length > 0) {
      availableApplicantTypes = [
        ...principalOptions,
        ...availableApplicantTypes.filter(
          (t) => t !== "Owner" && t !== "Developer"
        ),
      ];
    }
  }

  const isLoggedInApplicantRow = (applicant: ApplicantRow): boolean =>
    authUserId != null &&
    Boolean(applicant.user_id) &&
    String(applicant.user_id) === String(authUserId);

  const persistApplicantsToProject = async (
    roster: ApplicantRow[],
    options?: { syncProjectOwner?: boolean }
  ): Promise<boolean> => {
    if (!projectId) return true;

    const userId =
      typeof window !== "undefined" ? window.localStorage.getItem("consultantId") : null;
    if (!userId) {
      showAlert({
        title: "Could not save applicants",
        message: "User session not found. Please log in again.",
      });
      return false;
    }

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const authToken = session?.access_token;
    const headers: HeadersInit = { "Content-Type": "application/json" };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const meta = readSessionUserMetaFromStorage();
    let rosterForSave: { applicants: unknown[] } = { applicants: roster };

    if (canCreateProjectAsArchitect(meta)) {
      rosterForSave = ensureArchitectInApplicantRoster(
        rosterForSave,
        authUserId ?? userId,
        meta
      );
      // Do not force projects.user_id back onto the roster — architect may be changing Owner.
    } else if (authUserId && !applicantRosterHasOwner(roster)) {
      rosterForSave = ensureOwnerInApplicantRoster(
        rosterForSave,
        authUserId,
        userMetadata as OwnerApplicantMeta
      );
    }

    // Backfill firm + person names from auth profile for rows that were saved before
    // those fields existed on applicant_details.
    const rowsNeedingProfile = (rosterForSave.applicants as ApplicantRow[]).filter(
      (row) =>
        Boolean(row.user_id?.trim()) &&
        (!pickText(row.entity_name) ||
          !pickText(row.first_name) ||
          !pickText(row.last_name) ||
          ((row.applicantType === "Owner" || row.applicantType === "Developer") &&
            (!pickText(row.aadhaar_no) ||
              !pickText(row.date_of_birth) ||
              !pickText(row.occupation) ||
              !pickText(row.residential_address_line1))))
    );
    if (rowsNeedingProfile.length > 0) {
      try {
        const res = await fetch("/api/directory-address-fields", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_ids: rowsNeedingProfile.map((row) => row.user_id),
          }),
        });
        if (res.ok) {
          const payload = (await res.json()) as {
            profiles?: Record<
              string,
              {
                entity_name?: string;
                first_name?: string;
                middle_name?: string;
                last_name?: string;
                aadhaar_no?: string;
                date_of_birth?: string;
                occupation?: string;
                residential_address_line1?: string;
                residential_address_line2?: string;
                residential_address_line3?: string;
              }
            >;
          };
          const profiles = payload.profiles || {};
          rosterForSave = {
            applicants: (rosterForSave.applicants as ApplicantRow[]).map((row) => {
              if (!row.user_id) return row;
              const profile = profiles[row.user_id];
              if (!profile) return row;
              return {
                ...row,
                entity_name: pickText(row.entity_name) || pickText(profile.entity_name) || row.entity_name,
                first_name: pickText(row.first_name) || pickText(profile.first_name) || row.first_name,
                middle_name:
                  pickText(row.middle_name) || pickText(profile.middle_name) || row.middle_name,
                last_name: pickText(row.last_name) || pickText(profile.last_name) || row.last_name,
                ...personalIdentificationStorageFieldsFromRecord(profile),
                ...personalIdentificationStorageFieldsFromRecord(row),
              };
            }),
          };
        }
      } catch (enrichErr) {
        console.error("Error enriching applicant profile names before save:", enrichErr);
      }
    }

    const serialized = serializeApplicantRosterForStorage(rosterForSave.applicants);
    if (serialized.applicants.length === 0) {
      showAlert({
        title: "Could not save applicants",
        message:
          "Select each applicant from the directory dropdown so they are linked to an account (Owner must be chosen from the list).",
      });
      return false;
    }

    const rosterOwnerId = resolveOwnerUserIdFromApplicants(
      rosterForSave.applicants as ApplicantRow[]
    );
    const shouldSyncOwner =
      Boolean(options?.syncProjectOwner) &&
      canCreateProjectAsArchitect(meta) &&
      Boolean(rosterOwnerId);

    if (shouldSyncOwner && rosterOwnerId) {
      const ownerCheck = validateOwnerForArchitectProject(
        rosterForSave.applicants as ApplicantRow[],
        authUserId ?? userId
      );
      if (!ownerCheck.ok) {
        showAlert({ title: "Invalid Owner", message: ownerCheck.message });
        return false;
      }
    }

    const ownerRow = (rosterForSave.applicants as ApplicantRow[]).find((row) =>
      isPrincipalApplicantType(String(row.applicantType || ""))
    );
    const payload: Record<string, unknown> = {
      user_id: userId,
      applicant_details: serialized,
    };
    if (shouldSyncOwner && rosterOwnerId) {
      payload.project_owner_user_id = rosterOwnerId;
      if (projectData?.project_info && typeof projectData.project_info === "object") {
        payload.project_info = {
          ...(projectData.project_info as Record<string, unknown>),
          fullNameOfApplicant: ownerRow?.name && ownerRow.name !== "-" ? ownerRow.name : "",
        };
      }
    }

    const response = await fetch(`/api/projects/${projectId}`, {
      method: "PUT",
      headers,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      showAlert({
        title: "Could not save applicants",
        message: (error as { error?: string }).error || "Failed to save applicant roster.",
      });
      return false;
    }

    if (shouldSyncOwner && rosterOwnerId) {
      setProjectOwnerUserId(rosterOwnerId);
      setOwnerAwaitingReplacement(false);
      setChangingOwner(false);
    }
    return true;
  };

  const onSubmit = async (data: ApplicantFormData) => {
    if (isReadOnlyMode) return;
    const nextId = applicants.length ? Math.max(...applicants.map((item) => item.id)) + 1 : 1;
    // All entries come from directory dropdown (consultants or owners), use their auth user id
    const userId =
      showDirectoryDropdown && isValidDirectorySelection
        ? selectedDirectoryId
        : undefined;

    const selectedDirectoryEntry =
      showDirectoryDropdown && isValidDirectorySelection
        ? directoryOptions.find((entry) => entry.id === selectedDirectoryId)
        : undefined;
    let addressLine1 = pickText(selectedDirectoryEntry?.address_line1);
    let addressLine2 = pickText(selectedDirectoryEntry?.address_line2);
    let addressLine3 = pickText(selectedDirectoryEntry?.address_line3);
    const city = pickText(selectedDirectoryEntry?.city);
    const pincode = pickText(selectedDirectoryEntry?.pincode);
    if (!addressLine1 && !addressLine2 && !addressLine3 && data.residentialAddress?.trim()) {
      const split = addressLinesFromResidential(data.residentialAddress);
      addressLine1 = split.line1;
      addressLine2 = split.line2;
      addressLine3 = split.line3;
    }
    const entityNameFromDirectory = pickText(selectedDirectoryEntry?.entity_name);
    const entityTypeFromDirectory = pickText(selectedDirectoryEntry?.entity_type);
    const newApplicant: ApplicantRow = {
      id: nextId,
      user_id: userId,
      applicantType: data.applicantType,
      name: data.name || "-",
      contactNumber: data.contactNumber || "-",
      email: data.emailAddress || "-",
      registrationNo: data.registrationNumber || "-",
      panNo: data.panNo || "-",
      licenseIssueDate: data.licenseIssueDate || "-",
      residentialAddress:
        composeAddress(
          addressLine1,
          addressLine2,
          addressLine3,
          data.residentialAddress,
          city,
          pincode
        ) || "-",
      officeAddress: "-",
      address_line1: addressLine1 || undefined,
      address_line2: addressLine2 || undefined,
      address_line3: addressLine3 || undefined,
      city: city || undefined,
      pincode: pincode || undefined,
      ...(entityNameFromDirectory ? { entity_name: entityNameFromDirectory } : {}),
      ...(entityTypeFromDirectory ? { entity_type: entityTypeFromDirectory } : {}),
      ...(pickText(selectedDirectoryEntry?.first_name)
        ? { first_name: pickText(selectedDirectoryEntry?.first_name) }
        : {}),
      ...(pickText(selectedDirectoryEntry?.middle_name)
        ? { middle_name: pickText(selectedDirectoryEntry?.middle_name) }
        : {}),
      ...(pickText(selectedDirectoryEntry?.last_name)
        ? { last_name: pickText(selectedDirectoryEntry?.last_name) }
        : {}),
      ...personalIdentificationStorageFieldsFromRecord(
        selectedDirectoryEntry as Record<string, unknown> | undefined
      ),
    };

    const isAddingOwner = isPrincipalApplicantType(data.applicantType);
    const principalLabel = (data.applicantType === "Developer"
      ? "Developer"
      : "Owner") as PrincipalApplicantLabel;
    if (isAddingOwner && canManageProjectOwner) {
      if (!userId) {
        showAlert({
          title: `${principalLabel} required`,
          message: `Select a ${principalLabel} from the directory so they are linked to an account.`,
        });
        return;
      }
      if (authUserId && sameUserId(userId, authUserId)) {
        showAlert({
          title: `Invalid ${principalLabel}`,
          message: `The project ${principalLabel} must be a different account than the architect.`,
        });
        return;
      }
    }

    const baseRoster =
      isAddingOwner && (changingOwner || ownerAwaitingReplacement || applicantRosterHasOwner(applicants))
        ? applicants.filter((row) => !isPrincipalApplicantType(row.applicantType))
        : applicants;
    const nextApplicants = sortApplicantsOwnerFirst([...baseRoster, newApplicant]);

    if (
      !(await persistApplicantsToProject(nextApplicants, {
        syncProjectOwner: isAddingOwner && canManageProjectOwner,
      }))
    ) {
      return;
    }

    setApplicants(nextApplicants);
    if (isAddingOwner && canManageProjectOwner) {
      setOwnerAwaitingReplacement(false);
      setChangingOwner(false);
    }

    reset(APPLICANT_FORM_DEFAULTS);
    setIsFormAutofilled(false);
    saveDraft("draft-applicant-details-form", APPLICANT_FORM_DEFAULTS);
    markPageSaved("saved-applicant-details");
    saveDraft("dirty-applicant-details", false);
    saveDraft("saved-applicant-details-snapshot", {
      applicants: nextApplicants,
      form: APPLICANT_FORM_DEFAULTS,
    });
    setIsSaved(true);
    showAlert({
      title: "Applicant details",
      message: isAddingOwner && canManageProjectOwner
        ? `${principalLabel} updated and saved to the project.`
        : "Applicant details saved successfully!",
    });
  };

  useEffect(() => {
    if (isReadOnlyMode) {
      setSectionSaveSlot(null);
      return;
    }
    setSectionSaveSlot({
      onSave: () => {
        formRef.current?.requestSubmit();
      },
      label: isSaved ? "Section saved" : "Save section",
      saved: isSaved,
    });
    return () => setSectionSaveSlot(null);
  }, [isReadOnlyMode, isSaved, setSectionSaveSlot]);

  // Persist draft as user types
  useEffect(() => {
    const subscription = watch((value) => {
      saveDraft("draft-applicant-details-form", value as ApplicantFormData);
    });
    return () => subscription.unsubscribe();
  }, [watch]);

  // Persist applicants array whenever it changes
  useEffect(() => {
    saveDraft("draft-applicant-details-applicants", applicants);
  }, [applicants]);

  const handleDeleteClick = (id: number, name: string, applicantType: string) => {
    if (isReadOnlyMode) return;
    const applicantToRemove = applicants.find((applicant) => applicant.id === id);
    if (!applicantToRemove) return;

    if (isLoggedInApplicantRow(applicantToRemove)) {
      return;
    }

    setDeleteConfirmation({
      open: true,
      applicantId: id,
      applicantName: name,
      applicantType: applicantType,
    });
  };

  const handleConfirmDelete = () => {
    if (deleteConfirmation.applicantId !== null) {
      void handleRemoveApplicant(deleteConfirmation.applicantId);
      setDeleteConfirmation({ open: false, applicantId: null, applicantName: "", applicantType: "" });
    }
  };

  const handleCancelDelete = () => {
    setDeleteConfirmation({ open: false, applicantId: null, applicantName: "", applicantType: "" });
  };

  const handleChangeOwnerClick = (applicant: ApplicantRow) => {
    if (isReadOnlyMode || !canManageProjectOwner) return;
    if (!isPrincipalApplicantType(applicant.applicantType)) return;
    setChangingOwner(true);
    setOwnerAwaitingReplacement(false);
    setValue(
      "applicantType",
      applicant.applicantType === "Developer" ? "Developer" : "Owner"
    );
    setValue("plumbingConsultant", "");
    setIsSaved(false);
  };

  const handleRemoveApplicant = async (id: number) => {
    if (isReadOnlyMode) return;
    const applicantToRemove = applicants.find((applicant) => applicant.id === id);
    if (!applicantToRemove) return;

    if (isLoggedInApplicantRow(applicantToRemove)) {
      return;
    }

    const removingOwner = isPrincipalApplicantType(applicantToRemove.applicantType);
    const removedLabel =
      applicantToRemove.applicantType === "Developer" ? "Developer" : "Owner";
    if (removingOwner && canManageProjectOwner) {
      setOwnerAwaitingReplacement(true);
      setChangingOwner(false);
    }

    const updatedApplicants = sortApplicantsOwnerFirst(
      applicants.filter((applicant) => applicant.id !== id)
    );
    setApplicants(updatedApplicants);
    saveDraft("draft-applicant-details-applicants", updatedApplicants);

    if (!projectId) return;

    // Persist roster without principal; keep projects.user_id until a new principal is saved.
    const ok = await persistApplicantsToProject(updatedApplicants, { syncProjectOwner: false });
    if (!ok) {
      setApplicants(applicants);
      saveDraft("draft-applicant-details-applicants", applicants);
      if (removingOwner && canManageProjectOwner) {
        setOwnerAwaitingReplacement(false);
      }
      return;
    }

    if (removingOwner && canManageProjectOwner) {
      setValue("applicantType", removedLabel);
      setIsSaved(false);
      showAlert({
        title: `${removedLabel} removed`,
        message: `Select a new Owner or Developer from the directory and Save to update the project. Update Project stays blocked until a principal is saved.`,
      });
    }
  };

  const isArchitectCreatingProject =
    canCreateProjectAsArchitect(userMetadata) && !isEditMode && !isReadOnlyMode;

  if (isLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center py-10">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-gray-200 border-t-brand-blue" />
          <p className="text-sm text-gray-500">Loading project data…</p>
        </div>
      </div>
    );
  }

  return (
    <>
    <div className="space-y-8 pb-2">
        <div>
          {(isArchitectCreatingProject ||
            (canManageProjectOwner && (ownerAwaitingReplacement || changingOwner))) && (
            <div className="mb-4 space-y-3">
              {isArchitectCreatingProject && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  Add a project Owner or Developer from the directory before submitting the project.
                  They will sign applications in In Process; you can manage everything else.
                </p>
              )}
              {canManageProjectOwner && (ownerAwaitingReplacement || changingOwner) && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  {changingOwner
                    ? `Select a new ${principalLabelOnRoster === "Developer" ? "Developer" : "Owner or Developer"} from the directory below and Save. That updates the applicants roster and projects.user_id together.`
                    : "Owner or Developer removed from the roster. Select a new Owner or Developer from the directory and Save to set the project principal. Update Project stays blocked until then."}
                </p>
              )}
            </div>
          )}
          <div className="overflow-x-auto rounded-xl border border-gray-100">
              <table className="min-w-full text-sm text-gray-900 border-collapse">
                <thead className="bg-white uppercase text-xs">
                  <tr>
                    <th className="border-r border-b border-gray-200 px-4 py-3 text-left bg-white">#</th>
                    <th className="border-r border-b border-gray-200 px-4 py-3 text-left bg-white">Applicant</th>
                    <th className="border-r border-b border-gray-200 px-4 py-3 text-left bg-white">Name / Contact No.</th>
                    <th className="border-r border-b border-gray-200 px-4 py-3 text-left bg-white">Registration No.</th>
                    <th className="border-r border-b border-gray-200 px-4 py-3 text-left bg-white">License Issue Date</th>
                    <th className="border-r border-b border-gray-200 px-4 py-3 text-left bg-white">PAN No.</th>
                    <th className="border-r border-b border-gray-200 px-4 py-3 text-left bg-white">Address</th>
                    <th className="border-b border-gray-200 px-4 py-3 text-left bg-white">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {applicants.map((applicant, index) => (
                    <tr key={applicant.id}>
                      <td className={`border-r ${index !== applicants.length - 1 ? "border-b" : ""} border-gray-200 px-4 py-3 text-center`}>{applicant.id}</td>
                      <td className={`border-r ${index !== applicants.length - 1 ? "border-b" : ""} border-gray-200 px-4 py-3`}>{applicant.applicantType}</td>
                      <td className={`border-r ${index !== applicants.length - 1 ? "border-b" : ""} border-gray-200 px-4 py-3`}>
                        {(() => {
                          const personName = [
                            applicant.first_name,
                            applicant.middle_name,
                            applicant.last_name,
                          ]
                            .filter((part) => Boolean(part && String(part).trim()))
                            .join(" ")
                            .trim();
                          const firmName = (applicant.entity_name || "").trim();
                          const headline = personName || applicant.name;
                          const showFirm =
                            Boolean(firmName) &&
                            firmName.toLowerCase() !== headline.toLowerCase();
                          return (
                            <>
                              <p className="font-semibold text-gray-900">{headline}</p>
                              {showFirm ? (
                                <p className="text-xs text-gray-700">{firmName}</p>
                              ) : null}
                              <p className="text-xs text-gray-600">Ph: {applicant.contactNumber}</p>
                              <p className="text-xs text-gray-600">Email: {applicant.email}</p>
                            </>
                          );
                        })()}
                      </td>
                      <td className={`border-r ${index !== applicants.length - 1 ? "border-b" : ""} border-gray-200 px-4 py-3`}>{applicant.registrationNo}</td>
                      <td className={`border-r ${index !== applicants.length - 1 ? "border-b" : ""} border-gray-200 px-4 py-3`}>{applicant.licenseIssueDate || "-"}</td>
                      <td className={`border-r ${index !== applicants.length - 1 ? "border-b" : ""} border-gray-200 px-4 py-3`}>{applicant.panNo || "-"}</td>
                      <td className={`border-r ${index !== applicants.length - 1 ? "border-b" : ""} border-gray-200 px-4 py-3`}>{applicant.residentialAddress}</td>
                      <td className={`${index !== applicants.length - 1 ? "border-b" : ""} border-gray-200 px-4 py-3`}>
                        {(() => {
                          const isOwnerRow = isPrincipalApplicantType(applicant.applicantType);
                          const isLoggedInUserEntry = isLoggedInApplicantRow(applicant);
                          const deleteDisabled =
                            isReadOnlyMode || isLoggedInUserEntry;
                          const showChangeOwner =
                            canManageProjectOwner && isOwnerRow && !isReadOnlyMode && !changingOwner;

                          return (
                            <div className="flex flex-col items-start gap-1">
                              {showChangeOwner && (
                                <button
                                  type="button"
                                  className="text-sm text-brand-blue hover:underline"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleChangeOwnerClick(applicant);
                                  }}
                                >
                                  Change
                                </button>
                              )}
                              <button
                                type="button"
                                className={`text-sm ${
                                  deleteDisabled
                                    ? "text-gray-400 cursor-not-allowed pointer-events-none"
                                    : "text-red-600 hover:underline"
                                }`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  if (deleteDisabled) {
                                    return;
                                  }
                                  handleDeleteClick(applicant.id, applicant.name, applicant.applicantType);
                                }}
                                disabled={deleteDisabled}
                                aria-disabled={deleteDisabled}
                              >
                                Delete
                              </button>
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
        </div>

          {!isReadOnlyMode && (
          <form ref={formRef} onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div>
              <h2 className="text-base font-bold text-brand-navy">Applicant / Authorized Person Details</h2>
            </div>

            <fieldset
              disabled={isReadOnlyMode}
              className={
                isReadOnlyMode
                  ? "space-y-5 [&_input]:cursor-not-allowed [&_textarea]:cursor-not-allowed [&_select]:cursor-not-allowed [&_button]:cursor-not-allowed [&_[role='button']]:cursor-not-allowed"
                  : "space-y-5"
              }
            >
            {isLocked && (
              <div className="flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-brand-navy">
                <svg
                  className="h-4 w-4 text-brand-blue"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 11c1.657 0 3-1.343 3-3S13.657 5 12 5 9 6.343 9 8s1.343 3 3 3zm6 10H6a2 2 0 01-2-2v-5a4 4 0 014-4h8a4 4 0 014 4v5a2 2 0 01-2 2z"
                  />
                </svg>
                <span>Fields are locked because this applicant was selected from the directory.</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
              <div>
                <label className={labelClasses}>
                  Applicant / Authorized Person {requiredMark}
                </label>
                <input
                  type="hidden"
                  {...register("applicantType", { required: "This field is required" })}
                />
                <CustomSelect
                  value={watch("applicantType") || ""}
                  onChange={(val) => setValue("applicantType", val, { shouldValidate: true })}
                  options={availableApplicantTypes.map((type) => ({ value: type, label: type }))}
                  placeholder="Select"
                />
                {errors.applicantType && <p className="text-red-600 text-sm mt-1">{errors.applicantType.message}</p>}
              </div>


                <div>
                  <label className={labelClasses}>
                  Name {requiredMark}
                  </label>
                  <input
                    type="hidden"
                    {...register("plumbingConsultant", {
                      required: `Please select a ${selectedApplicantType?.toLowerCase() || "record"}`,
                    })}
                  />
                  <CustomSelect
                    value={
                      watch("plumbingConsultant") === NEW_USER_SENTINEL
                        ? ""
                        : watch("plumbingConsultant") || ""
                    }
                    onChange={(val) => {
                      if (val === NEW_USER_SENTINEL) {
                        setShowNewUserModal(true);
                        setValue("plumbingConsultant", "", { shouldValidate: false });
                        resetApplicantFields();
                        setIsFormAutofilled(false);
                        return;
                      }
                      setValue("plumbingConsultant", val, { shouldValidate: true });
                    }}
                    options={[
                      ...(canAddNewUser
                        ? [{ value: NEW_USER_SENTINEL, label: "+ New User" }]
                        : []),
                      ...directoryOptions.map((entry) => ({
                        value: entry.id,
                        label: entry.fullName,
                      })),
                    ]}
                    placeholder={
                      directoryOptions.length === 0
                        ? canAddNewUser
                          ? `No ${selectedApplicantType} found — add new`
                          : `No ${selectedApplicantType} found`
                        : `Select ${selectedApplicantType}`
                    }
                    disabled={!selectedApplicantType}
                  />
                  {errors.plumbingConsultant && (
                    <p className="text-red-600 text-sm mt-1">{errors.plumbingConsultant.message}</p>
                  )}
              </div>
              </div>

              <div>
                <label className={labelClasses}>
                  Residential Address {requiredMark}
                </label>
                <textarea
                  {...register("residentialAddress", { required: "Residential address is required" })}
                className={`${textareaClasses} h-10 overflow-x-auto overflow-y-hidden whitespace-nowrap ${disabledClasses}`}
                placeholder={selectedDirectoryId ? "" : "Select from directory to auto-fill"}
                readOnly={true}
                />
                {errors.residentialAddress && (
                  <p className="text-red-600 text-sm mt-1">{errors.residentialAddress.message}</p>
                )}
            </div>

            <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
              <div>
                <label className={labelClasses}>
                  Contact Number {requiredMark}
                </label>
                <input
                  {...register("contactNumber", {
                    required: "Contact number is required",
                    pattern: {
                      value: /^[0-9]{10}$/,
                      message: "Enter a valid 10-digit number",
                    },
                  })}
                  className={`${inputClasses} ${disabledClasses}`}
                  placeholder={selectedDirectoryId ? "" : "Select from directory to auto-fill"}
                  readOnly={true}
                />
                {errors.contactNumber && <p className="text-red-600 text-sm mt-1">{errors.contactNumber.message}</p>}
              </div>

              <div>
                <label className={labelClasses}>
                  Email Address {requiredMark}
                </label>
                <input
                  {...register("emailAddress", {
                    required: "Email address is required",
                    pattern: {
                      value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                      message: "Enter a valid email",
                    },
                  })}
                  className={`${inputClasses} ${disabledClasses}`}
                  placeholder={selectedDirectoryId ? "" : "Select from directory to auto-fill"}
                  readOnly={true}
                />
                {errors.emailAddress && <p className="text-red-600 text-sm mt-1">{errors.emailAddress.message}</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
              <div>
                <label className={labelClasses}>
                  Registration Number
                </label>
                <input
                  {...register("registrationNumber")}
                  className={`${inputClasses} ${disabledClasses}`}
                  placeholder={selectedDirectoryId ? "" : "Select from directory to auto-fill"}
                  readOnly={true}
                />
                {errors.registrationNumber && (
                  <p className="text-red-600 text-sm mt-1">{errors.registrationNumber.message}</p>
                )}
              </div>

              <div>
                <label className={labelClasses}>
                  PAN No.
                </label>
                <input
                  {...register("panNo", { 
                    pattern: {
                      value: /^$|^[A-Z]{5}[0-9]{4}[A-Z]{1}$/,
                      message: "Enter a valid PAN (e.g., ABCDE1234F)",
                    },
                  })}
                  className={`${inputClasses} ${disabledClasses}`}
                  placeholder={selectedDirectoryId ? "" : "Select from directory to auto-fill"}
                  readOnly={true}
                  style={{ textTransform: "uppercase" }}
                />
                {errors.panNo && (
                  <p className="text-red-600 text-sm mt-1">{errors.panNo.message}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2">
              <div>
                <label className={labelClasses}>
                  License Issue Date
                </label>
                <input
                  type="date"
                  {...register("licenseIssueDate", {
                    validate: (value) => {
                      if (!value || value.trim() === "") {
                        return true;
                      }
                      const selected = new Date(value);
                      selected.setHours(0, 0, 0, 0);
                      const today = new Date();
                      today.setHours(0, 0, 0, 0);
                      if (selected > today) {
                        return "License issue date cannot be in the future";
                      }
                      return true;
                    },
                  })}
                  className={`${inputClasses} ${disabledClasses}`}
                  readOnly={true}
                />
                {errors.licenseIssueDate && (
                  <p className="text-red-600 text-sm mt-1">{errors.licenseIssueDate.message}</p>
                )}
              </div>
            </div>
            </fieldset>
          </form>
          )}
    </div>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirmation.open && (
          <motion.div
            className="fixed inset-0 z-[10000] flex justify-center items-center bg-black/50 backdrop-blur-sm p-4"
            onClick={handleCancelDelete}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className="bg-white w-full max-w-md rounded-xl shadow-2xl p-6 relative"
              onClick={(e) => e.stopPropagation()}
              initial={{ y: -40, opacity: 0, scale: 0.95 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -40, opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.25 }}
            >
              {/* Close Button */}
              <button
                onClick={handleCancelDelete}
                className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 transition-colors"
                aria-label="Close modal"
              >
                <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              {/* Icon */}
              <div className="flex justify-center mb-4">
                <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center">
                  <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </div>
              </div>

              {/* Title */}
              <h3 className="text-xl font-bold text-gray-900 text-center mb-2">
                Confirm Deletion
              </h3>

              {/* Message */}
              <p className="text-gray-700 text-center mb-6">
                {isPrincipalApplicantType(deleteConfirmation.applicantType) && canManageProjectOwner ? (
                  <>
                    Remove <span className="font-semibold text-gray-900">{deleteConfirmation.applicantName}</span> from
                    the applicants roster? You must select a new Owner or Developer and Save before Update Project. The project
                    principal id stays unchanged until you save the replacement.
                  </>
                ) : (
                  <>
                    Are you sure you want to delete{" "}
                    <span className="font-semibold text-gray-900">{deleteConfirmation.applicantName}</span> (
                    {deleteConfirmation.applicantType})? This action cannot be undone.
                  </>
                )}
              </p>

              {/* Buttons */}
              <div className="flex justify-end gap-3">
                <button
                  onClick={handleCancelDelete}
                  className="px-6 py-2.5 bg-white text-gray-700 border border-gray-300 rounded-lg font-medium hover:bg-gray-50 transition-colors shadow-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmDelete}
                  className="px-6 py-2.5 bg-red-600 text-white rounded-lg font-medium shadow hover:bg-red-700 transition-colors"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConsultantPartialRegistrationModal
        open={showNewUserModal && canAddNewConsultant}
        consultantType={selectedApplicantType || ""}
        onClose={() => setShowNewUserModal(false)}
        onSuccess={handleNewUserSuccess}
      />
      <OwnerPartialRegistrationModal
        open={showNewUserModal && canAddNewOwner}
        accountRole={
          selectedApplicantType === "Developer" ? "Developer" : "Owner"
        }
        onClose={() => setShowNewUserModal(false)}
        onSuccess={handleNewUserSuccess}
      />
    </>
  );
}
