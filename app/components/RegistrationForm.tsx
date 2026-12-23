"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/app/utils/supabase";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import OTPVerificationModal from "./OTPVerificationModal";
import EmailOTPVerificationModal from "./EmailOTPVerificationModal";
import CustomSelect from "@/app/components/CustomSelect";
import RegistrationDocumentAutofillStep from "./RegistrationDocumentAutofillStep";
import {
  mergeAutofill,
  type AutofillFiles,
  type AutofillPatch,
} from "@/app/lib/documentValidation/registrationAutofill";
import {
  isPartialOwnerField,
  normalizePhone,
  OWNER_DOC_CHECKLIST,
  OWNER_LLP_AUTOFILL_ENTITY_DOC_IDS,
  OWNER_REGISTRATION_META_BY_TYPE,
  ownerMetadataToFormFields,
  ownerUsesEntityPan,
  isOwnerDocumentsSectionComplete,
} from "@/app/utils/ownerRegistrationShared";
import {
  entitySignerOptionsForType,
  isValidEntitySignerForType,
  ownerRequiresEntitySignerPicker,
} from "@/app/utils/applicantRecordFields";
import { isValidIndianPincode } from "@/app/utils/pincode";
import { SALUTATION_OPTIONS, isValidSalutation } from "@/app/utils/personSalutation";
import { getPhoneFromMetadata } from "@/app/utils/consultantRegistrationShared";
import LetterheadContentAreaOverlay from "@/app/components/LetterheadContentAreaOverlay";
import {
  DEFAULT_LETTERHEAD_CONTENT_INSET,
  letterheadInsetsEqual,
  type LetterheadContentInset,
} from "@/app/utils/letterheadContentInset";

type PrincipalLookupMatch = {
  status?: string;
  user_id?: string;
  email?: string;
  metadata?: Record<string, unknown>;
};

const DOCS_INCOMPLETE_ERRORS = new Set([
  "Upload all required documents to continue.",
  "Upload all required documents first.",
]);

/** True when lookup hit belongs to someone else (not this form's verified/self identity). */
function isForeignPrincipalMatch(
  match: PrincipalLookupMatch | null | undefined,
  opts: {
    verifiedUserId: string | null;
    email: string;
    phone: string;
  }
): boolean {
  const matchUserId = String(match?.user_id || "").trim();
  if (!matchUserId) return false;
  if (opts.verifiedUserId && matchUserId === opts.verifiedUserId) return false;

  const status = String(match?.status || "").toLowerCase();
  // Incomplete with same email/phone is the caller's own resume — not a conflict.
  if (status === "incomplete") {
    const matchEmail = String(match?.email || match?.metadata?.email || "")
      .trim()
      .toLowerCase();
    const formEmail = opts.email.trim().toLowerCase();
    if (formEmail && matchEmail && formEmail === matchEmail) return false;

    const matchPhone = getPhoneFromMetadata(match?.metadata || {});
    const formPhone = normalizePhone(opts.phone);
    if (formPhone.length === 10 && matchPhone === formPhone) return false;
  }

  return true;
}

const ENTITY_TYPES = [
  "Proprietorship",
  "Individual",
  "Partnership Firm",
  "Pvt. Ltd. / Ltd. Company",
  "LLP",
  "Trust / Society",
  "Govt. / PSU / Local Body",
];

interface RegistrationFormProps {
  title?: string;
  accountRole?: "Owner" | "Developer";
}

const RegistrationForm: React.FC<RegistrationFormProps> = ({
  title = "Registration",
  accountRole = "Owner",
}) => {
  const router = useRouter();
  const registrationKind = accountRole === "Developer" ? "developer" : "owner";
  const [formError, setFormError] = useState("");
  const [pendingDocsContinue, setPendingDocsContinue] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [hasScrolledDeclaration, setHasScrolledDeclaration] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("section-entity-type");
  
  // Letterhead modal state
  const [letterheadPreviewUrl, setLetterheadPreviewUrl] = useState<string | null>(null);
  const [isPDFModalOpen, setIsPDFModalOpen] = useState(false);
  const [hasViewedLetterhead, setHasViewedLetterhead] = useState(false);
  const [letterheadInset, setLetterheadInset] = useState<LetterheadContentInset>(
    DEFAULT_LETTERHEAD_CONTENT_INSET
  );
  const [letterheadInsetConfirmed, setLetterheadInsetConfirmed] =
    useState<LetterheadContentInset | null>(null);
  
  // Phone OTP verification state
  const [showPhoneOTPModal, setShowPhoneOTPModal] = useState(false);
  const [isPhoneVerified, setIsPhoneVerified] = useState(false);
  
  // Email OTP verification state
  const [showEmailOTPModal, setShowEmailOTPModal] = useState(false);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [verifiedUserId, setVerifiedUserId] = useState<string | null>(null);
  const [isResumingIncomplete, setIsResumingIncomplete] = useState(false);
  const [existingLetterheadUrl, setExistingLetterheadUrl] = useState<string | null>(
    null
  );
  const [resumePrompt, setResumePrompt] = useState<{
    user_id: string;
    email?: string;
    metadata: Record<string, unknown>;
  } | null>(null);
  
  // Password visibility state
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  
  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (letterheadPreviewUrl) {
        URL.revokeObjectURL(letterheadPreviewUrl);
      }
    };
  }, [letterheadPreviewUrl]);

  // Lock body scroll when letterhead modal is open
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isPDFModalOpen) {
      const scrollY = window.scrollY;
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.overflow = "hidden";

      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [isPDFModalOpen]);

  // Track active section using Intersection Observer
  useEffect(() => {
    const sections = [
      "section-entity-type",
      "section-documents",
      "section-basic-details",
      "section-registration",
      "section-letterhead",
      "section-login",
      "section-declaration",
    ];

    const observerOptions = {
      root: null,
      rootMargin: "-20% 0px -60% 0px", // Trigger when section is in the upper portion of viewport
      threshold: 0,
    };

    const observerCallback = (entries: IntersectionObserverEntry[]) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setActiveSection(entry.target.id);
        }
      });
    };

    const observer = new IntersectionObserver(observerCallback, observerOptions);

    sections.forEach((sectionId) => {
      const element = document.getElementById(sectionId);
      if (element) {
        observer.observe(element);
      }
    });

    return () => {
      sections.forEach((sectionId) => {
        const element = document.getElementById(sectionId);
        if (element) {
          observer.unobserve(element);
        }
      });
    };
  }, []);

  const declarationText = `I, the undersigned Developer/Promoter/Owner, hereby solemnly declare and confirm as follows:

Accuracy of Information & Documents:
I affirm that all details, documents, approvals, title papers, drawings, certificates, calculations, and project-related information submitted or uploaded on DraftDesk are true, correct, genuine, and updated to the best of our knowledge and belief.

Authority & Ownership:
I confirm that I am the lawful owner(s)/developer(s)/promoter(s) of the project or have valid authority/Power of Attorney/Development Agreement to undertake the proposed development activities and to upload related documents.

Compliance With Laws:
I agree that all project submissions made through the DraftDesk platform shall comply with:
• DCPR-2034, MMC Act, MR&TP Act, MOEF & CC guidelines
• Relevant notifications, circulars, orders issued by BMC/SRA/MMRDA/MHADA/Govt. of Maharashtra
• All applicable regulatory, environmental, fire, structural, and statutory requirements.

Responsibility of Developer/Promoter:
I understand that DraftDesk is a facilitation platform and does not verify, certify, scrutinize or approve our project. The correctness, legality, and validity of documents submitted through the platform remain solely my/our responsibility.

Engagement of Consultants:
I confirm that all Consultants, Architects, Engineers, and Technical Personnel engaged by us on the DraftDesk platform are duly qualified, registered, and authorized. Any documents generated by them shall be deemed to have been submitted with my/our consent.

No Misuse / No Unlawful Activities:
I undertake not to use DraftDesk for any fraudulent purpose, unauthorized documentation, manipulation of drawings/data, or misrepresentation before any authority.

Confidentiality & Data Use:
I understand that project documents uploaded by us may be processed for generating drafts, scrutiny reports, compliance sheets, and other application-related materials.
I take full responsibility for maintaining confidentiality and access control to our project dashboard.

Indemnity:
I hereby indemnify and keep DraftDesk, its owners, developers, partners, and employees harmless against any loss, liability, proceedings, damages, penalties, or claims arising due to any incorrect, incomplete, misleading, unauthorized, or illegal submissions made by me/us or on my/our behalf.

Digital Acceptance:
I acknowledge that acceptance of this declaration digitally shall be treated as valid and binding as if physically signed and executed.

Updates, Modifications & Terms of Use:
I agree to abide by any updated terms, policies, or guidelines issued by DraftDesk from time to time and shall ensure that our project information complies with the latest standards.

Voluntary Execution:
I am registering on DraftDesk voluntarily and fully understand the nature, scope, and implications of this declaration.

DECLARATION
I hereby declare that I have read, understood, and agree to comply with all the above terms and conditions as a Developer/Promoter/Owner on DraftDesk.`;

  const handleDeclarationScroll = (e: React.UIEvent<HTMLTextAreaElement>) => {
    const target = e.target as HTMLTextAreaElement;
    const isAtBottom = target.scrollHeight - target.scrollTop <= target.clientHeight + 10;
    if (isAtBottom) {
      setHasScrolledDeclaration(true);
    }
  };

  // Form state to preserve data across sections
  const [formData, setFormData] = useState({
    // Basic Details
    entityName: "",
    entityType: "",
    entitySigner: "",
    gstNo: "",
    
    // Personal Information
    firstName: "",
    middleName: "",
    lastName: "",
    email: "",
    
    // Common fields
    city: "",
    pincode: "",
    alternatePhone: "",
    pan: "",
    address: "",
    addressLine1: "",
    addressLine2: "",
    addressLine3: "",
    
    // Proprietorship
    fullNameProprietor: "",
    aadhaarNo: "",
    dateOfBirth: "",
    occupation: "",
    residentialAddressLine1: "",
    residentialAddressLine2: "",
    residentialAddressLine3: "",
    residentialAddress: "",
    proprietorshipRegistrationNo: "",
    proprietorshipRegistrationDate: "",
    
    // Partnership Firm
    firmRegistrationNo: "",
    partnershipRegistrationDate: "",
    numberOfPartners: "",
    partnershipDeedFile: null as File | null,
    firmRegistrationCertFile: null as File | null,
    
    // Pvt. Ltd. / Ltd. Company
    cin: "",
    rocRegistrationDate: "",
    moaAoaFile: null as File | null,
    boardResolutionFile: null as File | null,
    numberOfDirectors: "",
    
    // LLP
    llpin: "",
    llpIncorporationDate: "",
    numberOfDesignatedPartners: "",
    llpAgreementFile: null as File | null,
    llpResolutionFile: null as File | null,
    
    // Trust / Society
    trustRegistrationNo: "",
    trustRegistrationDate: "",
    trustDeedFile: null as File | null,
    trustRegistrationCertFile: null as File | null,
    trustResolutionFile: null as File | null,
    numberOfTrustees: "",
    
    // Govt. / PSU / Local Body
    departmentName: "",
    officeOrderRef: "",
    officeOrderFile: null as File | null,
    govtRegistrationNo: "",
    govtRegistrationDate: "",
    
    // Common documents
    authorizedSignatoryPhotoFile: null as File | null,
    authorizedSignatorySignatureFile: null as File | null,
    aadhaarCardFile: null as File | null,
    panCardFile: null as File | null,
    letterheadFile: null as File | null,
    
    // Entity Documents
    entityDocuments: {} as Record<string, File | null>,
    
    // Login
    userId: "",
    password: "",
    confirmPassword: "",
    acceptDeclaration: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const docsForEntity = OWNER_DOC_CHECKLIST[formData.entityType] || [];
  const docsForEntityDisplay =
    formData.entityType === "LLP"
      ? docsForEntity.filter((doc) => !OWNER_LLP_AUTOFILL_ENTITY_DOC_IDS.has(doc.id))
      : docsForEntity;

  const composeAddress = (line1: string, line2: string, line3: string): string =>
    [line1, line2, line3].map((v) => v.trim()).filter(Boolean).join("\n");

  const handleInputChange = (field: string, value: string | boolean) => {
    if (isResumingIncomplete && isPartialOwnerField(field)) {
      return;
    }
    const normalizedValue =
      field === "pan" && typeof value === "string" ? value.toUpperCase() : value;
    setFormData(prev => {
      const updated = {
        ...prev,
        [field]: normalizedValue
      };
      if (field === "addressLine1" || field === "addressLine2" || field === "addressLine3") {
        updated.address = composeAddress(
          String(updated.addressLine1 || ""),
          String(updated.addressLine2 || ""),
          String(updated.addressLine3 || "")
        );
      }
      validateField(field, normalizedValue, updated);
      if (field === "password") {
        validateField("confirmPassword", updated.confirmPassword, updated);
      }
      if (field === "confirmPassword") {
        validateField("password", updated.password, updated);
      }
      return updated;
    });
  };

  const handleEntityTypeChange = (newType: string) => {
    if (isResumingIncomplete) {
      return;
    }
    const shouldClearAddress =
      formData.entityType === "Individual" && newType !== "Individual";

    setFormData((prev) => {
      const prevDocIds = (OWNER_DOC_CHECKLIST[prev.entityType] || []).map((doc) => doc.id);
      const clearedEntityDocuments = { ...prev.entityDocuments };
      for (const id of prevDocIds) {
        delete clearedEntityDocuments[id];
      }

      const updated = {
        ...prev,
        entityType: newType,
        entitySigner: "",
        entityDocuments: clearedEntityDocuments,
        aadhaarCardFile: null,
        panCardFile: null,
        authorizedSignatoryPhotoFile: null,
        authorizedSignatorySignatureFile: null,
        ...(shouldClearAddress
          ? {
              addressLine1: "",
              addressLine2: "",
              addressLine3: "",
              city: "",
              pincode: "",
              address: "",
            }
          : {}),
      };
      validateField("entityType", newType, updated);
      return updated;
    });

    setErrors((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((key) => {
        if (
          key.startsWith("entityDocuments.") ||
          key === "aadhaarCardFile" ||
          key === "panCardFile" ||
          key === "authorizedSignatoryPhotoFile" ||
          key === "authorizedSignatorySignatureFile"
        ) {
          delete next[key];
        }
      });
      if (shouldClearAddress) {
        delete next.addressLine1;
        delete next.addressLine2;
        delete next.addressLine3;
        delete next.city;
        delete next.pincode;
      }
      delete next.entitySigner;
      return next;
    });

  };

  const handleFileChange = (field: string, file: File | null) => {
    if (isResumingIncomplete && isPartialOwnerField(field)) {
      return;
    }
    setFormData(prev => {
      const updated = {
        ...prev,
        [field]: file
      };
      validateField(field, file, updated);
      return updated;
    });
  };

  const applyRegistrationAutofill = (
    patch: AutofillPatch,
    files: AutofillFiles,
    _extractions?: unknown,
    options?: { overwriteKeys?: readonly string[] }
  ) => {
    setFormData((prev) => {
      const merged = mergeAutofill(prev, patch, options);
      if (patch.addressLine1 || patch.addressLine2 || patch.addressLine3) {
        merged.address = composeAddress(
          String(merged.addressLine1 || ""),
          String(merged.addressLine2 || ""),
          String(merged.addressLine3 || "")
        );
      }
      if ("aadhaarCardFile" in files) {
        merged.aadhaarCardFile = files.aadhaarCardFile ?? null;
      }
      if ("panCardFile" in files) {
        merged.panCardFile = files.panCardFile ?? null;
      }
      if ("authorizedSignatoryPhotoFile" in files) {
        merged.authorizedSignatoryPhotoFile =
          files.authorizedSignatoryPhotoFile ?? null;
      }
      if ("authorizedSignatorySignatureFile" in files) {
        merged.authorizedSignatorySignatureFile =
          files.authorizedSignatorySignatureFile ?? null;
      }
      if (files.entityDocuments) {
        const nextEntityDocuments = { ...prev.entityDocuments };
        for (const [docId, file] of Object.entries(files.entityDocuments)) {
          if (file !== undefined) {
            nextEntityDocuments[docId] = file;
          }
        }
        merged.entityDocuments = nextEntityDocuments;
      }
      return merged;
    });
    Object.entries(patch).forEach(([field, value]) => {
      if (typeof value === "string" && value.trim()) {
        validateField(field, value);
      }
    });
    if (files.entityDocuments) {
      Object.entries(files.entityDocuments).forEach(([docId, file]) => {
        if (file) {
          validateField(`entityDocuments.${docId}`, file);
        }
      });
    }
    if (files.authorizedSignatoryPhotoFile) {
      validateField(
        "authorizedSignatoryPhotoFile",
        files.authorizedSignatoryPhotoFile
      );
    }
    if (files.authorizedSignatorySignatureFile) {
      validateField(
        "authorizedSignatorySignatureFile",
        files.authorizedSignatorySignatureFile
      );
    }
  };

  const applyResumeFromMetadata = (
    userId: string,
    metadata: Record<string, unknown>,
    email?: string
  ) => {
    const fields = ownerMetadataToFormFields(metadata);
    setFormData((prev) => ({
      ...prev,
      ...fields,
      email: fields.email || email || prev.email,
      address: composeAddress(
        fields.addressLine1 || "",
        fields.addressLine2 || "",
        fields.addressLine3 || ""
      ),
    }));
    setVerifiedUserId(userId);
    setIsPhoneVerified(true);
    setIsEmailVerified(true);
    setIsResumingIncomplete(true);
    const existingLh = String(metadata.letterhead_url || "").trim();
    setExistingLetterheadUrl(existingLh || null);
    if (existingLh) {
      setHasViewedLetterhead(true);
      setErrors((prev) => {
        const next = { ...prev };
        delete next.letterheadFile;
        return next;
      });
    }
    setResumePrompt(null);
    setFormError("");
    setErrors((prev) => {
      const next = { ...prev };
      delete next.alternatePhone;
      delete next.email;
      return next;
    });
  };

  const lookupPhoneBeforeVerify = async (): Promise<boolean> => {
    const phone = normalizePhone(formData.alternatePhone);
    if (phone.length !== 10) {
      setErrors((prev) => ({
        ...prev,
        alternatePhone: "Please enter a valid 10-digit phone number",
      }));
      return false;
    }

    try {
      const res = await fetch("/api/owners/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, accountRole }),
      });
      const data = await res.json();

      if (data.status === "complete") {
        setErrors((prev) => ({
          ...prev,
          alternatePhone: "This phone number is already registered",
        }));
        setFormError("This phone number is already registered");
        return false;
      }

      if (data.status === "incomplete" && data.user_id) {
        setResumePrompt({
          user_id: data.user_id,
          email: data.email,
          metadata: data.metadata || {},
        });
        return false;
      }

      return true;
    } catch {
      setFormError("Failed to verify phone number uniqueness. Please try again.");
      return false;
    }
  };

  const lookupRegistrationUniqueness = async (regField?: string) => {
    const mapping = OWNER_REGISTRATION_META_BY_TYPE[formData.entityType];
    if (!mapping) return;
    if (regField && regField !== mapping.formField) return;

    const regNo = String(
      (formData as Record<string, unknown>)[mapping.formField] || ""
    ).trim();
    if (!regNo) return;

    try {
      const res = await fetch("/api/owners/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          registrationNumber: regNo,
          entityType: formData.entityType,
          accountRole,
        }),
      });
      const data = (await res.json()) as PrincipalLookupMatch;
      if (
        (data.status === "incomplete" || data.status === "complete") &&
        isForeignPrincipalMatch(data, {
          verifiedUserId,
          email: formData.email,
          phone: formData.alternatePhone,
        })
      ) {
        setErrors((prev) => ({
          ...prev,
          [mapping.formField]: "This registration number is already registered",
        }));
        setFormError("This registration number is already registered");
        return;
      }
      // Own incomplete row — keep going with that auth user id
      if (
        data.status === "incomplete" &&
        data.user_id &&
        (!verifiedUserId || verifiedUserId !== data.user_id)
      ) {
        setVerifiedUserId(data.user_id);
      }
      setErrors((prev) => {
        const next = { ...prev };
        delete next[mapping.formField];
        return next;
      });
      if (formError === "This registration number is already registered") {
        setFormError("");
      }
    } catch {
      // non-blocking on blur
    }
  };

  const handleEntityDocumentChange = (docId: string, file: File | null) => {
    setFormData(prev => {
      const updated = {
        ...prev,
        entityDocuments: {
          ...prev.entityDocuments,
          [docId]: file
        }
      };
      validateField(`entityDocuments.${docId}`, file, updated);
      return updated;
    });
  };

  // Handler for letterhead file change - creates preview URL and opens modal (image, A4 only)
  const handleLetterheadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) {
      return;
    }

    const file = files[0];

    // Validate it's an image (JPG, PNG)
    const validImageTypes = ["image/jpeg", "image/jpg", "image/png"];
    const validExtensions = [".jpg", ".jpeg", ".png"];
    const isValidImage =
      validImageTypes.includes(file.type) ||
      validExtensions.some((ext) => file.name.toLowerCase().endsWith(ext));

    if (!isValidImage) {
      setFormError("Please upload a JPG or PNG image file for letterhead");
      setErrors((prev) => ({
        ...prev,
        letterheadFile: "Please upload a JPG or PNG image file",
      }));
      return;
    }

    // Optimistically set file so UI updates immediately
    handleFileChange("letterheadFile", file);
    setErrors((prev) => ({ ...prev, letterheadFile: "" }));

    // Validate A4 size by checking image dimensions
    const img = document.createElement('img');
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      // A4 aspect ratio: 210mm x 297mm ≈ 0.707 (width/height)
      const aspectRatio = img.width / img.height;
      const a4Ratio = 210 / 297;
      const tolerance = 0.02; // ±2%

      if (aspectRatio < a4Ratio - tolerance || aspectRatio > a4Ratio + tolerance) {
        setFormError(
          "Letterhead image must be of A4 size (210mm x 297mm aspect ratio)"
        );
        setErrors((prev) => ({
          ...prev,
          letterheadFile: "Letterhead image must be of A4 size (210mm x 297mm aspect ratio)",
        }));
        // Remove file & preview if validation fails (without re-validating the field)
        setFormData((prev) => ({
          ...prev,
          letterheadFile: null,
        }));
        if (letterheadPreviewUrl) {
          URL.revokeObjectURL(letterheadPreviewUrl);
          setLetterheadPreviewUrl(null);
        }
        URL.revokeObjectURL(objectUrl);
        e.target.value = "";
        setHasViewedLetterhead(false);
        return;
      }

      // Validation passed - create preview URL
      if (letterheadPreviewUrl) {
        URL.revokeObjectURL(letterheadPreviewUrl);
      }
      setLetterheadPreviewUrl(objectUrl);

      // Reset viewed state / placement and open modal
      setLetterheadInset(DEFAULT_LETTERHEAD_CONTENT_INSET);
      setLetterheadInsetConfirmed(null);
      setHasViewedLetterhead(false);
      setIsPDFModalOpen(true);
    };

    img.onerror = () => {
      setFormError("Failed to load image. Please try again.");
      setErrors((prev) => ({
        ...prev,
        letterheadFile: "Failed to load image",
      }));
      handleFileChange("letterheadFile", null);
      if (letterheadPreviewUrl) {
        URL.revokeObjectURL(letterheadPreviewUrl);
        setLetterheadPreviewUrl(null);
      }
      URL.revokeObjectURL(objectUrl);
      e.target.value = "";
      setHasViewedLetterhead(false);
    };

    img.src = objectUrl;
  };

  // Remove letterhead handler
  const handleRemoveLetterhead = () => {
    handleFileChange("letterheadFile", null);
    if (letterheadPreviewUrl) {
      URL.revokeObjectURL(letterheadPreviewUrl);
      setLetterheadPreviewUrl(null);
    }
    setHasViewedLetterhead(false);
    setLetterheadInset(DEFAULT_LETTERHEAD_CONTENT_INSET);
    setLetterheadInsetConfirmed(null);
  };

  const dismissLetterheadModal = () => {
    setIsPDFModalOpen(false);
    setLetterheadInset(
      letterheadInsetConfirmed ?? DEFAULT_LETTERHEAD_CONTENT_INSET
    );
  };

  const confirmLetterheadPlacement = () => {
    if (letterheadPreviewUrl) {
      setLetterheadInsetConfirmed(letterheadInset);
      setHasViewedLetterhead(true);
    }
    setIsPDFModalOpen(false);
  };

  const letterheadPlacementDirty = !letterheadInsetsEqual(
    letterheadInset,
    letterheadInsetConfirmed ?? DEFAULT_LETTERHEAD_CONTENT_INSET
  );

  // Upload file to Supabase Storage using idempotent method (hash-based)
  // For letterhead and photos, use idempotent upload
  // For other documents, use timestamp-based (backward compatibility)
  const uploadFileToStorageWithPath = async (
    file: File, 
    userId: string, 
    fileType: string
  ): Promise<{ url: string; path: string } | null> => {
    try {
      // Use idempotent upload for letterhead and photos
      if (fileType === 'letterhead' || fileType === 'signatory_photo') {
        const { uploadFileIdempotent } = await import('@/app/utils/fileUtils');
        
        // Map fileType to the format expected by uploadFileIdempotent
        const uploadFileType = fileType === 'letterhead' ? 'letterhead' : 'photo';
        
        try {
          const result = await uploadFileIdempotent(file, userId, uploadFileType, supabase);
          
          if (result) {
            return {
              url: result.url,
              path: result.path
            };
          }
        } catch (err: any) {
          console.error(`Error in idempotent upload for ${fileType}:`, err);
          // Fall back to timestamp-based upload if idempotent fails
        }
        // If idempotent upload fails, continue to timestamp-based upload below
      }
      
      // For other files, use timestamp-based naming (backward compatibility)
      const fileExt = file.name.split('.').pop();
      const fileName = `${userId}/${fileType}_${Date.now()}.${fileExt}`;
      
      const { data, error } = await supabase.storage
        .from('consultant-documents')
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: false
        });

      if (error) {
        console.error(`Error uploading ${fileType}:`, error);
        return null;
      }

      // Get public URL
      const { data: urlData } = supabase.storage
        .from('consultant-documents')
        .getPublicUrl(data.path);

      return {
        url: urlData.publicUrl,
        path: data.path  // Store path for potential rollback
      };
    } catch (err) {
      console.error(`Unexpected error uploading ${fileType}:`, err);
      return null;
    }
  };

  const sections = [
    { id: "section-entity-type", label: "Entity Type" },
    { id: "section-documents", label: "Documents Upload" },
    { id: "section-basic-details", label: "Basic Details" },
    { id: "section-registration", label: "Registration Numbers" },
    { id: "section-letterhead", label: "Letterhead" },
    { id: "section-login", label: "Login Setup" },
    { id: "section-declaration", label: "Declaration" },
  ];

  const profileFields: readonly string[] = [
    "entityType",
    "email",
    "city",
    "pincode",
    "addressLine1",
    "gstNo",
    "alternatePhone",
  ];

  const credentialFields: readonly string[] = [
    "coaRegNo",
    "coaExpiryDate",
    "authorizedSignatoryPhotoFile",
    "authorizedSignatorySignatureFile",
    "coaCertificateFile",
  ];

  const loginFields: readonly string[] = ["userId", "password", "confirmPassword", "acceptDeclaration"];

  const requiredFields = [...profileFields, ...credentialFields, ...loginFields];

  const isEntityTypeSectionComplete = useMemo(() => {
    if (isResumingIncomplete) return true;
    if (!formData.entityType) return false;
    if (ownerRequiresEntitySignerPicker(formData.entityType)) {
      return isValidEntitySignerForType(
        formData.entityType,
        formData.entitySigner
      );
    }
    return true;
  }, [formData.entityType, formData.entitySigner, isResumingIncomplete]);

  const documentsSectionVisible =
    isEntityTypeSectionComplete || isResumingIncomplete;

  const entityTypeSectionJustCompletedRef = useRef(false);
  useEffect(() => {
    if (isResumingIncomplete) return;
    if (isEntityTypeSectionComplete && !entityTypeSectionJustCompletedRef.current) {
      entityTypeSectionJustCompletedRef.current = true;
      window.requestAnimationFrame(() => {
        const element = document.getElementById("section-documents");
        if (element) {
          setActiveSection("section-documents");
          element.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }
    if (!isEntityTypeSectionComplete) {
      entityTypeSectionJustCompletedRef.current = false;
    }
  }, [isEntityTypeSectionComplete, isResumingIncomplete]);

  const isDocumentsComplete = useMemo(
    () =>
      isResumingIncomplete ||
      isOwnerDocumentsSectionComplete(formData.entityType, formData),
    [
      isResumingIncomplete,
      formData.entityType,
      formData.aadhaarCardFile,
      formData.panCardFile,
      formData.authorizedSignatoryPhotoFile,
      formData.authorizedSignatorySignatureFile,
      formData.entityDocuments,
    ]
  );

  const otherSectionsUnlocked = isDocumentsComplete;

  const scrollToSection = (sectionId: string) => {
    if (sectionId !== "section-entity-type" && !documentsSectionVisible) {
      if (
        formData.entityType &&
        ownerRequiresEntitySignerPicker(formData.entityType) &&
        !isValidEntitySignerForType(
          formData.entityType,
          formData.entitySigner
        )
      ) {
        setFormError("Select an entity signer to continue.");
      } else {
        setFormError("Select an entity type first.");
      }
      scrollToSection("section-entity-type");
      return;
    }
    if (
      sectionId !== "section-entity-type" &&
      sectionId !== "section-documents" &&
      !otherSectionsUnlocked
    ) {
      setFormError("Upload all required documents first.");
      return;
    }
    const element = document.getElementById(sectionId);
    if (element) {
      setActiveSection(sectionId);
      element.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // The autofill step applies files and requests continue in the same batch, so
  // completeness can only be read after that state commits.
  useEffect(() => {
    if (isDocumentsComplete) {
      setFormError((prev) => (DOCS_INCOMPLETE_ERRORS.has(prev) ? "" : prev));
    }
    if (!pendingDocsContinue) return;
    setPendingDocsContinue(false);
    if (isDocumentsComplete) {
      scrollToSection("section-basic-details");
    } else {
      setFormError("Upload all required documents to continue.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDocsContinue, isDocumentsComplete]);

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

  const setFieldError = (field: string, error: string) => {
    setErrors((prev) => {
      if (error) {
        if (prev[field] === error) {
          return prev;
        }
        return { ...prev, [field]: error };
      }
      if (!(field in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const validateField = (
    field: string,
    value: unknown,
    data: typeof formData = formData
  ): boolean => {
    let error = "";

    switch (field) {
      case "entityType":
        if (!value) error = "Select an entity type";
        break;
      case "entitySigner":
        if (ownerRequiresEntitySignerPicker(data.entityType)) {
          if (!value) error = "Select an entity signer";
          else if (!isValidEntitySignerForType(data.entityType, String(value))) {
            error = "Select a valid entity signer";
          }
        }
        break;
      case "entityName":
        if (data.entityType !== "Individual" && !value) error = "Entity name is required";
        break;
      case "firstName":
        if (!value) error = "First name is required";
        break;
      case "lastName":
        if (!value) error = "Last name is required";
        break;
      case "middleName":
        // Middle name is optional, no validation needed
        break;
      case "email":
        if (!value) error = "Email is required";
        else if (!emailRegex.test(value as string)) error = "Enter a valid email address";
        break;
      case "city":
        if (!value) error = "City is required";
        break;
      case "alternatePhone":
        if (!value) {
          error = "Phone number is required";
        } else if (!/^\d{10}$/.test(value as string)) {
          error = "Phone number must be 10 digits";
        }
        break;
      case "pincode":
        if (!value) error = "Pincode is required";
        else if (!isValidIndianPincode(value as string))
          error = "Enter a 6-digit pincode";
        break;
      case "addressLine1":
        if (!value) error = "Address line 1 is required";
        break;
      case "addressLine2":
      case "addressLine3":
        break;
      case "gstNo":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "GSTIN No. is required";
        } else if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(value as string)) {
          error = "Enter valid GSTIN No. (e.g., 22AAAAA0000A1Z5)";
        }
        break;
      case "pan":
        // PAN is optional; validate only if user enters a value
        if (value && typeof value === "string" && value.trim() !== "") {
          if (!panRegex.test(value as string)) {
            error = "Enter valid PAN: first 5 letters, 4 digits, last letter";
          }
        }
        break;
      case "authorizedSignatoryPhotoFile":
        if (!value) error = "Include photograph in Documents Upload";
        break;
      case "authorizedSignatorySignatureFile":
        if (!value) error = "Include signature in Documents Upload";
        break;
      case "aadhaarCardFile":
        if (!value) error = "Upload Aadhaar Card in Documents Upload";
        break;
      case "panCardFile":
        if (!ownerUsesEntityPan(data.entityType) && !value) {
          error = "Upload PAN Card in Documents Upload";
        }
        break;
      case "letterheadFile":
        if (!value && !existingLetterheadUrl) error = "Upload Letterhead";
        break;
      case "coaRegNo":
        if (!value) {
          error = "COA registration number is required";
        } else {
          // COA format: CA/YYYY/XXXXX (e.g., CA/2020/12345 or CA/20/12345)
          const coaRegex = /^CA\/\d{2,4}\/\d{4,8}$/i;
          if (!coaRegex.test(value as string)) {
            error = "Enter valid COA format: CA/YYYY/XXXXX (e.g., CA/2020/12345)";
          }
        }
        break;
      case "coaExpiryDate":
        if (!value) {
          error = "Select expiry date";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected < today) {
            error = "Expiry date cannot be in the past";
          }
        }
        break;
      case "coaCertificateFile":
        if (!value) error = "Upload COA Certificate";
        break;
      // Structural Engineer
      case "structuralLicenseNo":
        if (!value) {
          error = "Structural Engineer License No is required";
        } else {
          // Structural License format: Alphanumeric, typically MCGM/XXXX or UDD/XXXX or similar
          const structuralRegex = /^[A-Z]{2,10}\/?[A-Z0-9]{4,15}$/i;
          if (!structuralRegex.test(value as string)) {
            error = "Enter valid license format (e.g., MCGM/12345 or UDD/2020/123)";
          }
        }
        break;
      case "structuralValidity":
        if (!value) {
          error = "Validity date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected < today) {
            error = "Validity date cannot be in the past";
          }
        }
        break;
      case "structuralLicenseFile":
        if (!value) error = "Upload Structural License";
        break;
      // Licensed Surveyor
      case "lbsLicenseNo":
        if (!value) {
          error = "LBS License Number is required";
        } else {
          // LBS License format: Alphanumeric, typically LBS/XXXX or just alphanumeric
          const lbsRegex = /^[A-Z0-9]{5,20}$/i;
          if (!lbsRegex.test(value as string)) {
            error = "Enter valid LBS License Number (5-20 alphanumeric characters)";
          }
        }
        break;
      case "competencyClass":
        if (!value) error = "Competency Class is required";
        break;
      case "lbsExpiryDate":
        if (!value) {
          error = "Expiry date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected < today) {
            error = "Expiry date cannot be in the past";
          }
        }
        break;
      case "lbsCertificateFile":
        if (!value) error = "Upload LBS Certificate";
        break;
      // MEP Consultant
      case "electricalLicenseNo":
        if (!value) {
          error = "Electrical License No is required";
        } else {
          // Electrical License format: Alphanumeric, typically EL/XXXX or similar
          const electricalRegex = /^[A-Z0-9\/\-]{5,25}$/i;
          if (!electricalRegex.test(value as string)) {
            error = "Enter valid Electrical License No (5-25 alphanumeric characters, / or - allowed)";
          }
        }
        break;
      case "mepExperienceFile":
        if (!value) error = "Upload MEP Experience Documents";
        break;
      // Plumber
      case "plumberLicenseNo":
        if (!value) {
          error = "Plumber License No is required";
        } else {
          // Plumber License format: Alphanumeric
          const plumberRegex = /^[A-Z0-9]{5,20}$/i;
          if (!plumberRegex.test(value as string)) {
            error = "Enter valid Plumber License No (5-20 alphanumeric characters)";
          }
        }
        break;
      case "pheAccreditationFile":
        if (!value) error = "Upload PHE Accreditation Certificate";
        break;
      // Fire Consultant
      case "fireLicenseNo":
        if (!value) {
          error = "Fire License / CFO Accreditation No is required";
        } else {
          // Fire License / CFO format: Alphanumeric, typically CFO/XXXX or similar
          const fireRegex = /^[A-Z0-9\/\-]{5,25}$/i;
          if (!fireRegex.test(value as string)) {
            error = "Enter valid Fire License / CFO Accreditation No (5-25 alphanumeric characters, / or - allowed)";
          }
        }
        break;
      case "fireValidityDate":
        if (!value) {
          error = "Validity date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected < today) {
            error = "Validity date cannot be in the past";
          }
        }
        break;
      case "pastNocFile":
        if (!value) error = "Upload Fire NOC / Accreditation";
        break;
      // Landscape Consultant
      case "landscapeLicenseNo":
        if (!value) {
          error = "Landscape License No is required";
        } else {
          // Landscape License format: Alphanumeric
          const landscapeRegex = /^[A-Z0-9]{5,25}$/i;
          if (!landscapeRegex.test(value as string)) {
            error = "Enter valid Landscape License No (5-25 alphanumeric characters)";
          }
        }
        break;
      case "landscapeExpiryDate":
        if (!value) {
          error = "Expiry date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected < today) {
            error = "Expiry date cannot be in the past";
          }
        }
        break;
      case "landscapeCertificateFile":
        if (!value) error = "Upload Landscape Certificate";
        break;
      // PMC / Project Manager
      case "pmcRegistrationNo":
        if (!value) {
          error = "PMC Registration No is required";
        } else {
          // PMC Registration format: Alphanumeric, typically PMC/XXXX or similar
          const pmcRegex = /^[A-Z0-9\/\-]{5,25}$/i;
          if (!pmcRegex.test(value as string)) {
            error = "Enter valid PMC Registration No (5-25 alphanumeric characters, / or - allowed)";
          }
        }
        break;
      case "pmcExpiryDate":
        if (!value) {
          error = "Expiry date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected < today) {
            error = "Expiry date cannot be in the past";
          }
        }
        break;
      case "pmcCertificateFile":
        if (!value) error = "Upload PMC Certificate";
        break;
      // Geotechnical Consultant
      case "nablAccreditationNo":
        if (!value) {
          error = "NABL Accreditation No is required";
        } else {
          // NABL format: Typically NABL/XXXX/XXXX or alphanumeric
          const nablRegex = /^NABL\/[A-Z0-9]{2,10}\/[A-Z0-9]{4,10}$|^[A-Z0-9]{8,25}$/i;
          if (!nablRegex.test(value as string)) {
            error = "Enter valid NABL Accreditation No (e.g., NABL/XXXX/XXXX or alphanumeric 8-25 chars)";
          }
        }
        break;
      case "labRegistrationFile":
        if (!value) error = "Upload Lab Registration Certificate";
        break;
      // Environmental Consultant
      case "envLicenseNo":
        if (!value) {
          error = "Environmental License No is required";
        } else {
          // Environmental License format: Alphanumeric
          const envRegex = /^[A-Z0-9\/\-]{5,25}$/i;
          if (!envRegex.test(value as string)) {
            error = "Enter valid Environmental License No (5-25 alphanumeric characters, / or - allowed)";
          }
        }
        break;
      case "envExpiryDate":
        if (!value) {
          error = "Expiry date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected < today) {
            error = "Expiry date cannot be in the past";
          }
        }
        break;
      case "envCertificateFile":
        if (!value) error = "Upload Environmental Certificate";
        break;
      // Town Planner
      case "townPlannerLicenseNo":
        if (!value) {
          error = "Town Planner License No is required";
        } else {
          // Town Planner License format: Alphanumeric
          const townPlannerRegex = /^[A-Z0-9\/\-]{5,25}$/i;
          if (!townPlannerRegex.test(value as string)) {
            error = "Enter valid Town Planner License No (5-25 alphanumeric characters, / or - allowed)";
          }
        }
        break;
      case "townPlannerExpiryDate":
        if (!value) {
          error = "Expiry date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected < today) {
            error = "Expiry date cannot be in the past";
          }
        }
        break;
      case "townPlannerCertificateFile":
        if (!value) error = "Upload Town Planner Certificate";
        break;
      case "userId":
        if (!value) error = "User ID is required";
        break;
      case "password":
        if (!value) error = "Password is required";
        else {
          const pwd = value as string;
          if (pwd.length < 8) error = "Password must be at least 8 characters";
          else if (!/[A-Z]/.test(pwd)) error = "Password must contain at least one uppercase letter";
          else if (!/[a-z]/.test(pwd)) error = "Password must contain at least one lowercase letter";
          else if (!/[0-9]/.test(pwd)) error = "Password must contain at least one number";
          else if (!/[!@#$%^&*(),.?":{}|<>]/.test(pwd)) error = "Password must contain at least one special character (!@#$%^&*...)";
        }
        break;
      case "confirmPassword":
        if (!value) error = "Confirm your password";
        else if (value !== data.password) error = "Passwords must match";
        break;
      case "acceptDeclaration":
        if (!value) error = "You must accept the declaration";
        break;
      case "firmRegistrationNo":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Firm Registration No. is required";
        }
        break;
      case "partnershipRegistrationDate":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Date of Registration is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected > today) {
            error = "Date cannot be in the future";
          }
        }
        break;
      case "numberOfPartners":
        if (!value) {
          error = "Number of partners is required";
        } else {
          const numValue = parseInt(value as string, 10);
          if (isNaN(numValue) || numValue < 2) {
            error = "Number of partners must be at least 2";
          }
        }
        break;
      case "numberOfDirectors":
        if (!value) {
          error = "Number of directors is required";
        } else {
          const numValue = parseInt(value as string, 10);
          if (isNaN(numValue) || numValue < 2) {
            error = "Number of directors must be at least 2";
          }
        }
        break;
      case "numberOfDesignatedPartners":
        if (!value) {
          error = "Number of designated partners is required";
        } else {
          const numValue = parseInt(value as string, 10);
          if (isNaN(numValue) || numValue < 2) {
            error = "Number of designated partners must be at least 2";
          }
        }
        break;
      case "numberOfTrustees":
        if (!value) {
          error = "Number of trustees is required";
        } else {
          const numValue = parseInt(value as string, 10);
          if (isNaN(numValue) || numValue < 2) {
            error = "Number of trustees must be at least 2";
          }
        }
        break;
      case "fullNameProprietor":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Full Name of Proprietor is required";
        }
        break;
      case "proprietorshipRegistrationNo":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Registration Number is required";
        }
        break;
      case "proprietorshipRegistrationDate":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Registration Date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected > today) {
            error = "Date cannot be in the future";
          }
        }
        break;
      case "cin":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "CIN is required";
        } else if (typeof value === "string") {
          const cinValue = value.trim().toUpperCase();
          // CIN format: L/U + 5 digits + 2 letters (state) + 4 digits (year) + 3 alphanumeric + 6 alphanumeric = 21 characters
          // Example: L12345MH2019ABC123456
          const cinRegex = /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z0-9]{3}[A-Z0-9]{6}$/;
          if (cinValue.length !== 21) {
            error = "Enter valid CIN (e.g., L12345MH2019ABC123456)";
          } else if (!cinRegex.test(cinValue)) {
            error = "Enter valid CIN (e.g., L12345MH2019ABC123456)";
          }
        }
        break;
      case "rocRegistrationDate":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "ROC Registration Date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected > today) {
            error = "Date cannot be in the future";
          }
        }
        break;
      case "llpin":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "LLPIN is required";
        } else {
          const llpinRegex = /^[A-Z]{3}-[A-Z0-9]{4}$/;
          if (!llpinRegex.test(value as string)) {
            error = "Enter valid LLPIN (format: AAA-XXXX, e.g., AAX-1234)";
          }
        }
        break;
      case "llpIncorporationDate":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Date of Registration is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected > today) {
            error = "Date cannot be in the future";
          }
        }
        break;
      case "trustRegistrationNo":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Trust Registration No. is required";
        }
        break;
      case "trustRegistrationDate":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Trust Registration Date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected > today) {
            error = "Date cannot be in the future";
          }
        }
        break;
      case "departmentName":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Department Name is required";
        }
        break;
      case "govtRegistrationNo":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Registration Number is required";
        }
        break;
      case "govtRegistrationDate":
        if (!value || (typeof value === "string" && value.trim() === "")) {
          error = "Registration Date is required";
        } else {
          const selected = new Date(value as string);
          selected.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (selected > today) {
            error = "Date cannot be in the future";
          }
        }
        break;
        break;
      default:
        // Handle entity document fields
        if (field.startsWith("entityDocuments.")) {
          const docId = field.replace("entityDocuments.", "");
          if (!value) {
            // Check if this document is required based on OWNER_DOC_CHECKLIST
            const docsForEntity = OWNER_DOC_CHECKLIST[formData.entityType] || [];
            const docRequirement = docsForEntity.find(doc => doc.id === docId);
            if (docRequirement?.required) {
              error = `Upload ${docRequirement.label}`;
            }
          }
        }
        break;
    }

    setFieldError(field, error);
    return !error;
  };

  // Check if userId already exists
  const checkUserIdUniqueness = async (userId: string): Promise<boolean> => {
    if (!userId || userId.trim() === "") {
      return false;
    }
    
    const trimmedUserId = userId.trim();
    
    try {
      const response = await fetch('/api/get-user-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ user_id: trimmedUserId }),
      });

      // If user exists (200), userId is not unique
      // If user doesn't exist (404), userId is unique
      if (response.ok) {
        return true; // User exists, userId is taken
      } else if (response.status === 404) {
        return false; // User doesn't exist, userId is available
      } else {
        // Other errors - allow registration (database will enforce uniqueness)
        // This prevents blocking valid registrations due to API issues
        console.warn('Error checking userId uniqueness, allowing registration:', response.status);
        return false;
      }
    } catch (error) {
      console.error('Error checking userId uniqueness:', error);
      // On network error, allow registration (database will enforce uniqueness)
      return false;
    }
  };

  const validateFields = (fields: readonly string[]) => {
    let valid = true;
    fields.forEach((field) => {
      let value: unknown;
      if (field.startsWith("entityDocuments.")) {
        // Handle entity document fields
        const docId = field.replace("entityDocuments.", "");
        value = formData.entityDocuments[docId] || null;
      } else {
        value = (formData as Record<string, unknown>)[field];
      }
      if (!validateField(field, value)) {
        console.log('Validation failed for field:', field);
        valid = false;
      }
    });
    return valid;
  };

  const handleSubmitForm = async () => {
    if (!documentsSectionVisible) {
      if (
        formData.entityType &&
        ownerRequiresEntitySignerPicker(formData.entityType) &&
        !isValidEntitySignerForType(
          formData.entityType,
          formData.entitySigner
        )
      ) {
        setFormError("Select an entity signer to continue.");
      } else {
        setFormError("Select an entity type first.");
      }
      scrollToSection("section-entity-type");
      return;
    }
    if (!otherSectionsUnlocked) {
      setFormError("Upload all required documents first.");
      scrollToSection("section-documents");
      return;
    }

    // Build dynamic required fields based on entity type
    const getDynamicRequiredFields = (): string[] => {
      const baseFields = [
        "entityType",
        ...(ownerRequiresEntitySignerPicker(formData.entityType)
          ? ["entitySigner"]
          : []),
        ...(formData.entityType !== "Individual" ? ["entityName"] : []),
        "firstName",
        "lastName",
        "email",
        "city",
        "pincode",
        "addressLine1",
        "alternatePhone",
        "pan",
        "gstNo",
        "authorizedSignatoryPhotoFile",
        "authorizedSignatorySignatureFile",
        "aadhaarCardFile",
        ...(ownerUsesEntityPan(formData.entityType) ? [] : ["panCardFile"]),
        ...(existingLetterheadUrl ? [] : ["letterheadFile"]),
        "userId",
        "password",
        "confirmPassword",
        "acceptDeclaration",
      ];

      const typeSpecificFields: Record<string, string[]> = {
        Proprietorship: [
          "fullNameProprietor",
          "proprietorshipRegistrationNo",
          "proprietorshipRegistrationDate",
          "entityDocuments.individualUtility",
        ],
        Individual: [
          "proprietorshipRegistrationNo",
          "proprietorshipRegistrationDate",
          "entityDocuments.individualUtility",
        ],
        "Partnership Firm": [
          "firmRegistrationNo",
          "partnershipRegistrationDate",
          "numberOfPartners",
          "entityDocuments.partnershipDeed",
          "entityDocuments.partnershipCert",
        ],
        "Pvt. Ltd. / Ltd. Company": [
          "cin",
          "rocRegistrationDate",
          "numberOfDirectors",
          "entityDocuments.companyIncorporationCert",
          "entityDocuments.companyMoaAoa",
          "entityDocuments.companyBoardResolution",
        ],
        "LLP": [
          "llpin",
          "llpIncorporationDate",
          "numberOfDesignatedPartners",
          "entityDocuments.llpCertificate",
          "entityDocuments.llpAgreementDoc",
          "entityDocuments.llpResolutionDoc",
          "entityDocuments.llpEntityPan",
          "entityDocuments.llpGstCertificate",
        ],
        "Trust / Society": [
          "trustRegistrationNo",
          "trustRegistrationDate",
          "numberOfTrustees",
          "entityDocuments.trustRegistrationCert",
          "entityDocuments.trustDeedDoc",
        ],
        "Govt. / PSU / Local Body": [
          "departmentName",
          "govtRegistrationNo",
          "govtRegistrationDate",
          "entityDocuments.govOrder",
        ],
      };

      const entityTypeFields = typeSpecificFields[formData.entityType] || [];
      return [...baseFields, ...entityTypeFields];
    };

    const dynamicRequiredFields = getDynamicRequiredFields();
    console.log('Validating fields for', formData.entityType, ':', dynamicRequiredFields);
    console.log('Form data:', formData);
    
    const isValid = validateFields(dynamicRequiredFields);
    
    // Check if email and phone are verified
    if (!isEmailVerified) {
      setFormError("Please verify your email address before submitting");
      scrollToSection("section-basic-details");
      return;
    }
    
    if (!isPhoneVerified) {
      setFormError("Please verify your phone number before submitting");
      scrollToSection("section-basic-details");
      return;
    }
    
    if (!isValid) {
      setFormError("Please fill all the necessary fields");
      
      // Scroll to first error field
      const errorFields = Object.keys(errors);
      const firstErrorField = errorFields[0];
      if (firstErrorField) {
        if (firstErrorField.includes('entityType')) {
          scrollToSection("section-entity-type");
        } else if (firstErrorField.includes('email') || firstErrorField.includes('city')) {
          scrollToSection("section-basic-details");
        } else if (
          firstErrorField === "aadhaarCardFile" ||
          firstErrorField === "panCardFile" ||
          firstErrorField.startsWith("entityDocuments.") ||
          firstErrorField.includes("Photo") ||
          firstErrorField.includes("Signature")
        ) {
          scrollToSection("section-documents");
        } else if (firstErrorField.includes('RegNo') || firstErrorField.includes('License') || firstErrorField.includes('Accreditation')) {
          scrollToSection("section-registration");
        } else if (firstErrorField.includes('File') || firstErrorField.includes('letterhead')) {
          if (firstErrorField.includes('letterhead')) {
            scrollToSection("section-letterhead");
          } else {
            scrollToSection("section-documents");
          }
        } else if (firstErrorField.includes('userId') || firstErrorField.includes('password')) {
          scrollToSection("section-login");
        } else if (firstErrorField.includes('Declaration')) {
          scrollToSection("section-declaration");
        }
      }
      return;
    }
    
    setFormError("");
    setIsSubmitting(true);

    try {
      const phoneLookupRes = await fetch("/api/owners/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: formData.alternatePhone,
          accountRole,
        }),
      });
      const phoneLookup = (await phoneLookupRes.json()) as PrincipalLookupMatch;
      if (
        (phoneLookup.status === "complete" || phoneLookup.status === "incomplete") &&
        isForeignPrincipalMatch(phoneLookup, {
          verifiedUserId,
          email: formData.email,
          phone: formData.alternatePhone,
        })
      ) {
        setFormError(
          phoneLookup.status === "complete"
            ? "This phone number is already registered"
            : "This phone number belongs to another incomplete registration"
        );
        setIsSubmitting(false);
        scrollToSection("section-basic-details");
        return;
      }
      if (
        phoneLookup.status === "incomplete" &&
        phoneLookup.user_id &&
        (!verifiedUserId || verifiedUserId !== phoneLookup.user_id)
      ) {
        setVerifiedUserId(phoneLookup.user_id);
      }

      const regMapping = OWNER_REGISTRATION_META_BY_TYPE[formData.entityType];
      let effectiveVerifiedUserId =
        (phoneLookup.status === "incomplete" && phoneLookup.user_id) ||
        verifiedUserId;
      if (regMapping) {
        const regNo = String(
          (formData as Record<string, unknown>)[regMapping.formField] || ""
        ).trim();
        if (regNo) {
          const regLookupRes = await fetch("/api/owners/lookup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              registrationNumber: regNo,
              entityType: formData.entityType,
              accountRole,
            }),
          });
          const regLookup = (await regLookupRes.json()) as PrincipalLookupMatch;
          if (
            (regLookup.status === "incomplete" || regLookup.status === "complete") &&
            isForeignPrincipalMatch(regLookup, {
              verifiedUserId: effectiveVerifiedUserId,
              email: formData.email,
              phone: formData.alternatePhone,
            })
          ) {
            setFormError("This registration number is already registered");
            setIsSubmitting(false);
            scrollToSection("section-registration");
            return;
          }
          if (
            regLookup.status === "incomplete" &&
            regLookup.user_id &&
            (!effectiveVerifiedUserId ||
              effectiveVerifiedUserId !== regLookup.user_id)
          ) {
            setVerifiedUserId(regLookup.user_id);
            effectiveVerifiedUserId = regLookup.user_id;
          }
        }
      }

      // Check if userId already exists before proceeding
      if (!formData.userId || formData.userId.trim() === "") {
        console.error('ERROR: userId is empty!');
        setFormError("User ID is required.");
        setIsSubmitting(false);
        return;
      }
      
      const userIdExists = await checkUserIdUniqueness(formData.userId);
      
      if (userIdExists) {
        setFormError("This User ID is already taken. Please choose a different one.");
        setFieldError("userId", "This User ID is already taken");
        setIsSubmitting(false);
        scrollToSection("section-login");
        return;
      }

      // User was created during email OTP verification - set their password
      if (!effectiveVerifiedUserId) {
        setFormError('Email verification is required. Please verify your email address first.');
        setIsSubmitting(false);
        scrollToSection("section-basic-details");
        return;
      }
      
      console.log('Using verified user ID from email OTP:', effectiveVerifiedUserId);
      const userId = effectiveVerifiedUserId;
      
      // Update the user's password using edge function
      const { data: updateData, error: updateError } = await supabase.functions.invoke('update-user-password', {
        body: {
          userId: effectiveVerifiedUserId,
          password: formData.password,
          metadata: {
            entity_type: formData.entityType,
            entity_name: formData.entityName,
            first_name: formData.firstName,
            middle_name: formData.middleName || null,
            last_name: formData.lastName,
            user_id: formData.userId,
            role: accountRole,
            status: 'pending'
          }
        }
      });
      
      if (updateError) {
        console.error('Failed to update user password:', updateError);
        setFormError('Failed to set password. Please try again.');
        setIsSubmitting(false);
        return;
      }
      console.log('Password set successfully for verified user');

      // Track uploaded file paths for rollback if needed
      const uploadedFilePaths: string[] = [];

      // Helper function to delete uploaded files on failure
      const rollbackUploadedFiles = async () => {
        if (uploadedFilePaths.length > 0) {
          console.log('Rolling back uploaded files:', uploadedFilePaths);
          const { error } = await supabase.storage
            .from('consultant-documents')
            .remove(uploadedFilePaths);
          if (error) {
            console.error('Error during rollback:', error);
          }
        }
      };

      // Helper function to delete auth user on failure (requires admin role, so just log)
      const rollbackAuthUser = async () => {
        console.log('Auth user created but registration failed. User ID:', userId);
      };

      // Step 2: Upload all files to Supabase Storage
      let authorizedSignatoryPhotoUrl: string | null = null;
      let authorizedSignatorySignatureUrl: string | null = null;
      let aadhaarCardUrl: string | null = null;
      let panCardUrl: string | null = null;
      let letterheadUrl: string | null = null;
      const entityDocumentUrls: Record<string, string> = {};

      try {
        // Upload Signatory Photo
        if (formData.authorizedSignatoryPhotoFile) {
          const result = await uploadFileToStorageWithPath(
            formData.authorizedSignatoryPhotoFile,
            userId,
            'signatory_photo'
          );
          if (!result) {
            throw new Error('Failed to upload Authorized Signatory Photograph');
          }
          authorizedSignatoryPhotoUrl = result.url;
          uploadedFilePaths.push(result.path);
        }

        // Upload Signatory Signature
        if (formData.authorizedSignatorySignatureFile) {
          const result = await uploadFileToStorageWithPath(
            formData.authorizedSignatorySignatureFile,
            userId,
            'signatory_signature'
          );
          if (!result) {
            throw new Error('Failed to upload Authorized Signatory Signature');
          }
          authorizedSignatorySignatureUrl = result.url;
          uploadedFilePaths.push(result.path);
        }

        // Upload identity documents collected in Documents Upload
        if (formData.aadhaarCardFile) {
          const result = await uploadFileToStorageWithPath(
            formData.aadhaarCardFile,
            userId,
            'aadhaar_card'
          );
          if (!result) {
            throw new Error('Failed to upload Aadhaar Card');
          }
          aadhaarCardUrl = result.url;
          uploadedFilePaths.push(result.path);
        }

        if (formData.panCardFile) {
          const result = await uploadFileToStorageWithPath(
            formData.panCardFile,
            userId,
            'pan_card'
          );
          if (!result) {
            throw new Error('Failed to upload PAN Card');
          }
          panCardUrl = result.url;
          uploadedFilePaths.push(result.path);
        }

        // Upload Letterhead
        if (formData.letterheadFile) {
          const result = await uploadFileToStorageWithPath(
            formData.letterheadFile,
            userId,
            'letterhead'
          );
          if (!result) {
            throw new Error('Failed to upload Letterhead');
          }
          letterheadUrl = result.url;
          uploadedFilePaths.push(result.path);
        } else if (existingLetterheadUrl) {
          letterheadUrl = existingLetterheadUrl;
        }

        // Upload entity-specific documents based on entity type
        const uploadEntityDocument = async (file: File | null, fileType: string, label: string) => {
          if (file && file instanceof File) {
            const result = await uploadFileToStorageWithPath(
              file,
              userId,
              fileType
            );
            if (!result) {
              throw new Error(`Failed to upload ${label}`);
            }
            entityDocumentUrls[fileType] = result.url;
            uploadedFilePaths.push(result.path);
          }
        };

        switch (formData.entityType) {
          case "Proprietorship":
            await uploadEntityDocument(
              formData.entityDocuments.individualUtility,
              'individualUtility',
              'Recent Utility Bill / Address Proof'
            );
            break;
          case "Individual":
            await uploadEntityDocument(
              formData.entityDocuments.individualUtility,
              'individualUtility',
              'Recent Utility Bill / Address Proof'
            );
            break;
          case "Partnership Firm":
            await uploadEntityDocument(
              formData.entityDocuments.partnershipDeed,
              'partnershipDeed',
              'Partnership Deed'
            );
            await uploadEntityDocument(
              formData.entityDocuments.partnershipCert,
              'partnershipCert',
              'Firm Registration Certificate'
            );
            break;
          case "Pvt. Ltd. / Ltd. Company":
            await uploadEntityDocument(
              formData.entityDocuments.companyIncorporationCert,
              'companyIncorporationCert',
              'Certificate of Incorporation'
            );
            await uploadEntityDocument(
              formData.entityDocuments.companyMoaAoa,
              'companyMoaAoa',
              'MoA & AoA'
            );
            await uploadEntityDocument(
              formData.entityDocuments.companyBoardResolution,
              'companyBoardResolution',
              'Board Resolution'
            );
            break;
          case "LLP":
            await uploadEntityDocument(
              formData.entityDocuments.llpCertificate,
              'llpCertificate',
              'LLPIN Allotment / Certificate of Incorporation'
            );
            await uploadEntityDocument(
              formData.entityDocuments.llpAgreementDoc,
              'llpAgreementDoc',
              'LLP Agreement'
            );
            await uploadEntityDocument(
              formData.entityDocuments.llpResolutionDoc,
              'llpResolutionDoc',
              'Resolution / LOA'
            );
            await uploadEntityDocument(
              formData.entityDocuments.llpEntityPan,
              'llpEntityPan',
              'Entity PAN Card'
            );
            await uploadEntityDocument(
              formData.entityDocuments.llpGstCertificate,
              'llpGstCertificate',
              'GST Registration Certificate'
            );
            if (!panCardUrl && entityDocumentUrls.llpEntityPan) {
              panCardUrl = entityDocumentUrls.llpEntityPan;
            }
            break;
          case "Trust / Society":
            await uploadEntityDocument(
              formData.entityDocuments.trustRegistrationCert,
              'trustRegistrationCert',
              'Registration Certificate'
            );
            await uploadEntityDocument(
              formData.entityDocuments.trustDeedDoc,
              'trustDeedDoc',
              'Trust Deed / Bye-laws'
            );
            break;
          case "Govt. / PSU / Local Body":
            await uploadEntityDocument(
              formData.entityDocuments.govOrder,
              'govOrder',
              'Government Order / Office Order'
            );
            break;
        }

      } catch (uploadError) {
        console.error('File upload failed:', uploadError);
        await rollbackUploadedFiles();
        await rollbackAuthUser();
        setFormError(`File upload failed: ${uploadError instanceof Error ? uploadError.message : 'Unknown error'}. Please try again.`);
        setIsSubmitting(false);
        return;
      }

      // Step 3: Build all form data to store in raw_user_meta_data
      const buildUserMetadata = () => {
        const fullAddress = composeAddress(
          formData.addressLine1,
          formData.addressLine2,
          formData.addressLine3
        );
        const baseData: any = {
            entity_type: formData.entityType,
            entity_name: formData.entityType !== "Individual" ? formData.entityName : null,
            first_name: formData.firstName,
            middle_name: formData.middleName || null,
            last_name: formData.lastName,
          user_id: formData.userId,
          role: accountRole,
            email: formData.email,
            city: formData.city,
            pincode: formData.pincode,
            address: fullAddress,
            address_line1: formData.addressLine1 || null,
            address_line2: formData.addressLine2 || null,
            address_line3: formData.addressLine3 || null,
          gst_no: formData.gstNo || null,
            alternate_phone: formData.alternatePhone || null,
            pan: formData.pan || null,
            aadhaar_no: formData.aadhaarNo || null,
            date_of_birth: formData.dateOfBirth || null,
            occupation: formData.occupation.trim() || null,
            residential_address_line1: formData.residentialAddressLine1.trim() || null,
            residential_address_line2: formData.residentialAddressLine2.trim() || null,
            residential_address_line3: formData.residentialAddressLine3.trim() || null,
            residential_address:
              [formData.residentialAddressLine1, formData.residentialAddressLine2, formData.residentialAddressLine3]
                .map((line) => line.trim())
                .filter(Boolean)
                .join("\n") ||
              formData.residentialAddress.trim() ||
              null,
            authorized_signatory_photo_url: authorizedSignatoryPhotoUrl,
            authorized_signatory_signature_url: authorizedSignatorySignatureUrl,
          aadhaar_card_url: aadhaarCardUrl,
          pan_card_url: panCardUrl,
          letterhead_url: letterheadUrl,
          ...(letterheadInsetConfirmed
            ? { letterhead_content_inset: letterheadInsetConfirmed }
            : {}),
            declaration_accepted: formData.acceptDeclaration,
            registration_status: 'complete',
            status: 'pending'
        };

        // Add entity-specific fields and document URLs
        switch (formData.entityType) {
          case "Proprietorship":
            baseData.full_name_proprietor = formData.fullNameProprietor;
            baseData.proprietorship_registration_no = formData.proprietorshipRegistrationNo;
            baseData.proprietorship_registration_date = formData.proprietorshipRegistrationDate;
            baseData.individual_utility_url = entityDocumentUrls.individualUtility || null;
            break;
          case "Individual":
            baseData.proprietorship_registration_no = formData.proprietorshipRegistrationNo;
            baseData.proprietorship_registration_date = formData.proprietorshipRegistrationDate;
            baseData.individual_utility_url = entityDocumentUrls.individualUtility || null;
            break;
          case "Partnership Firm":
            baseData.firm_registration_no = formData.firmRegistrationNo;
            baseData.partnership_registration_date = formData.partnershipRegistrationDate;
            baseData.number_of_partners = formData.numberOfPartners;
            baseData.partnership_deed_url = entityDocumentUrls.partnershipDeed || null;
            baseData.partnership_cert_url = entityDocumentUrls.partnershipCert || null;
            break;
          case "Pvt. Ltd. / Ltd. Company":
            baseData.cin = formData.cin;
            baseData.roc_registration_date = formData.rocRegistrationDate;
            baseData.number_of_directors = formData.numberOfDirectors;
            baseData.company_incorporation_cert_url = entityDocumentUrls.companyIncorporationCert || null;
            baseData.company_moa_aoa_url = entityDocumentUrls.companyMoaAoa || null;
            baseData.company_board_resolution_url = entityDocumentUrls.companyBoardResolution || null;
            break;
          case "LLP":
            baseData.llpin = formData.llpin;
            baseData.llp_incorporation_date = formData.llpIncorporationDate;
            baseData.number_of_designated_partners = formData.numberOfDesignatedPartners;
            baseData.llp_certificate_url = entityDocumentUrls.llpCertificate || null;
            baseData.llp_agreement_url = entityDocumentUrls.llpAgreementDoc || null;
            baseData.llp_resolution_url = entityDocumentUrls.llpResolutionDoc || null;
            baseData.llp_entity_pan_url = entityDocumentUrls.llpEntityPan || null;
            baseData.llp_gst_certificate_url = entityDocumentUrls.llpGstCertificate || null;
            break;
          case "Trust / Society":
            baseData.trust_registration_no = formData.trustRegistrationNo;
            baseData.trust_registration_date = formData.trustRegistrationDate;
            baseData.number_of_trustees = formData.numberOfTrustees;
            baseData.trust_registration_cert_url = entityDocumentUrls.trustRegistrationCert || null;
            baseData.trust_deed_url = entityDocumentUrls.trustDeedDoc || null;
            break;
          case "Govt. / PSU / Local Body":
            baseData.department_name = formData.departmentName;
            baseData.govt_registration_no = formData.govtRegistrationNo;
            baseData.govt_registration_date = formData.govtRegistrationDate;
            baseData.gov_order_url = entityDocumentUrls.govOrder || null;
            break;
        }

        if (
          ownerRequiresEntitySignerPicker(formData.entityType) &&
          formData.entitySigner.trim()
        ) {
          baseData.entity_signer = formData.entitySigner.trim();
        }

        return baseData;
      };

      // Step 4: Update user metadata and set role in a single API call
      const userMetadata = buildUserMetadata();
      
      const updateResponse = await fetch('/api/set-user-role', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          user_id: userId, 
          role: accountRole,
          metadata: userMetadata
        }),
      });

      if (!updateResponse.ok) {
        const errorData = await updateResponse.json();
        console.error('Update user metadata and role error:', errorData);
        await rollbackUploadedFiles();
        await rollbackAuthUser();
        setFormError(`Failed to save profile data: ${errorData.error || 'Unknown error'}. Please try again.`);
        setIsSubmitting(false);
        return;
      }

      console.log('Registration successful:', { userId: userId, metadata: userMetadata });
      setSubmitSuccess(true);
      
      // Clear OTP/session so /login is not bounced to the dashboard by middleware
      setTimeout(async () => {
        try {
          await supabase.auth.signOut({ scope: "local" });
        } catch (signOutError) {
          console.error("Post-registration sign out failed:", signOutError);
        }
        router.push("/login");
      }, 2000);

    } catch (err) {
      console.error('Unexpected error:', err);
      setFormError("An unexpected error occurred. Please try again.");
      setIsSubmitting(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderEntitySpecificFields = () => {
    switch (formData.entityType) {
      case "Proprietorship":
      case "Individual":
        return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">GSTIN No. <span className="text-red-600 font-bold">*</span></label>
                <input
                value={formData.gstNo}
                onChange={(e) => handleInputChange("gstNo", e.target.value.toUpperCase())}
                onBlur={(e) => validateField("gstNo", e.target.value.trim().toUpperCase() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="15-character GSTIN"
                  maxLength={15}
                />
              {errors.gstNo && <p className="text-red-600 text-sm mt-1">{errors.gstNo}</p>}
              </div>
              {formData.entityType === "Proprietorship" && (
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Full Name of Proprietor <span className="text-red-500">*</span>
                </label>
                <input
                value={formData.fullNameProprietor}
                onChange={(e) => handleInputChange("fullNameProprietor", e.target.value)}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="Name as per PAN / Aadhaar"
                />
                {errors.fullNameProprietor && (
                <p className="text-red-600 text-sm mt-1">{errors.fullNameProprietor}</p>
              )}
            </div>
              )}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Registration Number <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                value={formData.proprietorshipRegistrationNo}
                onChange={(e) => handleInputChange("proprietorshipRegistrationNo", e.target.value)}
                onBlur={(e) => validateField("proprietorshipRegistrationNo", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="Registration Number"
                />
                {errors.proprietorshipRegistrationNo && (
                <p className="text-red-600 text-sm mt-1">{errors.proprietorshipRegistrationNo}</p>
                )}
              </div>
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Registration Date <span className="text-red-600 font-bold">*</span>
              </label>
                <input
                  type="date"
                value={formData.proprietorshipRegistrationDate}
                onChange={(e) => {
                  const value = e.target.value;
                  handleInputChange("proprietorshipRegistrationDate", value);
                }}
                onBlur={(e) => validateField("proprietorshipRegistrationDate", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                />
                {errors.proprietorshipRegistrationDate && (
                <p className="text-red-600 text-sm mt-1">{errors.proprietorshipRegistrationDate}</p>
                )}
              </div>
          </div>
        );

      case "Partnership Firm":
        return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">GSTIN No. <span className="text-red-600 font-bold">*</span></label>
                <input
                value={formData.gstNo}
                onChange={(e) => handleInputChange("gstNo", e.target.value.toUpperCase())}
                onBlur={(e) => validateField("gstNo", e.target.value.trim().toUpperCase() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="15-character GSTIN"
                  maxLength={15}
                />
              {errors.gstNo && <p className="text-red-600 text-sm mt-1">{errors.gstNo}</p>}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Firm Registration No. <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                value={formData.firmRegistrationNo}
                onChange={(e) => handleInputChange("firmRegistrationNo", e.target.value)}
                onBlur={(e) => validateField("firmRegistrationNo", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="As per Registrar of Firms"
                />
                {errors.firmRegistrationNo && (
                <p className="text-red-600 text-sm mt-1">{errors.firmRegistrationNo}</p>
                )}
              </div>
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Date of Registration <span className="text-red-600 font-bold">*</span>
              </label>
                <input
                  type="date"
                value={formData.partnershipRegistrationDate}
                onChange={(e) => {
                  const value = e.target.value;
                  handleInputChange("partnershipRegistrationDate", value);
                }}
                onBlur={(e) => validateField("partnershipRegistrationDate", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                />
                {errors.partnershipRegistrationDate && (
                <p className="text-red-600 text-sm mt-1">{errors.partnershipRegistrationDate}</p>
                )}
              </div>
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Number of Partners <span className="text-red-600 font-bold">*</span>
              </label>
                <input
                  type="number"
                min="2"
                value={formData.numberOfPartners}
                onChange={(e) => {
                  const value = e.target.value;
                  // Allow empty value or any numeric input while typing
                  if (value === "" || !isNaN(Number(value))) {
                    handleInputChange("numberOfPartners", value);
                  }
                }}
                onBlur={(e) => validateField("numberOfPartners", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="Total partners"
                />
              {errors.numberOfPartners && (
                <p className="text-red-600 text-sm mt-1">{errors.numberOfPartners}</p>
              )}
            </div>
          </div>
        );

      case "Pvt. Ltd. / Ltd. Company":
        return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">GSTIN No. <span className="text-red-600 font-bold">*</span></label>
                <input
                value={formData.gstNo}
                onChange={(e) => handleInputChange("gstNo", e.target.value.toUpperCase())}
                onBlur={(e) => validateField("gstNo", e.target.value.trim().toUpperCase() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="15-character GSTIN"
                  maxLength={15}
                />
              {errors.gstNo && <p className="text-red-600 text-sm mt-1">{errors.gstNo}</p>}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  CIN (Corporate Identification Number) <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                value={formData.cin}
                onChange={(e) => handleInputChange("cin", e.target.value.toUpperCase().replace(/\s/g, ""))}
                onBlur={(e) => validateField("cin", e.target.value.trim().toUpperCase().replace(/\s/g, "") || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="L12345MH2019ABC123456"
                  maxLength={21}
                />
              {errors.cin && <p className="text-red-600 text-sm mt-1">{errors.cin}</p>}
              {!errors.cin && formData.cin && formData.cin.length > 0 && formData.cin.length !== 21 && (
                  <p className="text-xs text-red-600 mt-1">
                    Enter valid CIN (21 characters: L/U + 5 digits + 2 letters + 4 digits + 3 alphanumeric + 6 alphanumeric)
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  ROC Registration Date <span className="text-red-600 font-bold">*</span>
                </label>
                  <input
                    type="date"
                value={formData.rocRegistrationDate}
                onChange={(e) => {
                  const value = e.target.value;
                  handleInputChange("rocRegistrationDate", value);
                }}
                onBlur={(e) => validateField("rocRegistrationDate", e.target.value.trim() || "")}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  />
                  {errors.rocRegistrationDate && (
                <p className="text-red-600 text-sm mt-1">{errors.rocRegistrationDate}</p>
              )}
                </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Number of Directors <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                  type="number"
                min="2"
                value={formData.numberOfDirectors}
                onChange={(e) => {
                  const value = e.target.value;
                  // Allow empty value or any numeric input while typing
                  if (value === "" || !isNaN(Number(value))) {
                    handleInputChange("numberOfDirectors", value);
                  }
                }}
                onBlur={(e) => validateField("numberOfDirectors", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="Total directors"
                />
              {errors.numberOfDirectors && (
                <p className="text-red-600 text-sm mt-1">{errors.numberOfDirectors}</p>
              )}
            </div>
          </div>
        );

      case "LLP":
        return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">GSTIN No. <span className="text-red-600 font-bold">*</span></label>
                <input
                value={formData.gstNo}
                onChange={(e) => handleInputChange("gstNo", e.target.value.toUpperCase())}
                onBlur={(e) => validateField("gstNo", e.target.value.trim().toUpperCase() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="15-character GSTIN"
                  maxLength={15}
                />
              {errors.gstNo && <p className="text-red-600 text-sm mt-1">{errors.gstNo}</p>}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  LLPIN (LLP Identification No.) <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                value={formData.llpin}
                onChange={(e) => {
                  let value = e.target.value.toUpperCase();
                  // Allow only alphanumeric and hyphen, enforce format
                  value = value.replace(/[^A-Z0-9-]/g, '');
                  // Limit length to 8 characters (AAA-XXXX)
                  if (value.length > 8) value = value.slice(0, 8);
                  handleInputChange("llpin", value);
                }}
                onBlur={(e) => validateField("llpin", e.target.value.trim().toUpperCase() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="AAX-1234"
                  maxLength={8}
                />
                {errors.llpin && <p className="text-red-600 text-sm mt-1">{errors.llpin}</p>}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Date of Registration <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                  type="date"
                value={formData.llpIncorporationDate}
                onChange={(e) => {
                  const value = e.target.value;
                  handleInputChange("llpIncorporationDate", value);
                }}
                onBlur={(e) => validateField("llpIncorporationDate", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                />
                {errors.llpIncorporationDate && (
                <p className="text-red-600 text-sm mt-1">{errors.llpIncorporationDate}</p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Number of Designated Partners <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                  type="number"
                min="2"
                value={formData.numberOfDesignatedPartners}
                onChange={(e) => {
                  const value = e.target.value;
                  // Allow empty value or any numeric input while typing
                  if (value === "" || !isNaN(Number(value))) {
                    handleInputChange("numberOfDesignatedPartners", value);
                  }
                }}
                onBlur={(e) => validateField("numberOfDesignatedPartners", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="Total designated partners"
                />
                {errors.numberOfDesignatedPartners && (
                <p className="text-red-600 text-sm mt-1">{errors.numberOfDesignatedPartners}</p>
                )}
            </div>
          </div>
        );

      case "Trust / Society":
        return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">GSTIN No. <span className="text-red-600 font-bold">*</span></label>
                <input
                value={formData.gstNo}
                onChange={(e) => handleInputChange("gstNo", e.target.value.toUpperCase())}
                onBlur={(e) => validateField("gstNo", e.target.value.trim().toUpperCase() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="15-character GSTIN"
                  maxLength={15}
                />
              {errors.gstNo && <p className="text-red-600 text-sm mt-1">{errors.gstNo}</p>}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Registration No. <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                value={formData.trustRegistrationNo}
                onChange={(e) => handleInputChange("trustRegistrationNo", e.target.value)}
                onBlur={(e) => validateField("trustRegistrationNo", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="As per Charity Commissioner / Registrar"
                />
                {errors.trustRegistrationNo && (
                <p className="text-red-600 text-sm mt-1">{errors.trustRegistrationNo}</p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Date of Registration <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                  type="date"
                value={formData.trustRegistrationDate}
                onChange={(e) => {
                  const value = e.target.value;
                  handleInputChange("trustRegistrationDate", value);
                }}
                onBlur={(e) => validateField("trustRegistrationDate", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                />
                {errors.trustRegistrationDate && (
                <p className="text-red-600 text-sm mt-1">{errors.trustRegistrationDate}</p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Number of Trustees <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                  type="number"
                min="2"
                value={formData.numberOfTrustees}
                onChange={(e) => {
                  const value = e.target.value;
                  // Allow empty value or any numeric input while typing
                  if (value === "" || !isNaN(Number(value))) {
                    handleInputChange("numberOfTrustees", value);
                  }
                }}
                onBlur={(e) => validateField("numberOfTrustees", e.target.value.trim() || "")}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="Total trustees"
                />
              {errors.numberOfTrustees && (
                <p className="text-red-600 text-sm mt-1">{errors.numberOfTrustees}</p>
              )}
            </div>
          </div>
        );

      case "Govt. / PSU / Local Body":
        return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">GSTIN No. <span className="text-red-600 font-bold">*</span></label>
                <input
                value={formData.gstNo}
                onChange={(e) => handleInputChange("gstNo", e.target.value.toUpperCase())}
                onBlur={(e) => validateField("gstNo", e.target.value.trim().toUpperCase() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="15-character GSTIN"
                  maxLength={15}
                />
              {errors.gstNo && <p className="text-red-600 text-sm mt-1">{errors.gstNo}</p>}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Department / Undertaking Name <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                value={formData.departmentName}
                onChange={(e) => handleInputChange("departmentName", e.target.value)}
                onBlur={(e) => validateField("departmentName", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="e.g. MHADA / MMRDA / BMC / XYZ Dept."
                />
                {errors.departmentName && (
                <p className="text-red-600 text-sm mt-1">{errors.departmentName}</p>
              )}
            </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Registration Number <span className="text-red-600 font-bold">*</span>
                </label>
                <input
                value={formData.govtRegistrationNo}
                onChange={(e) => handleInputChange("govtRegistrationNo", e.target.value)}
                onBlur={(e) => validateField("govtRegistrationNo", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="Registration Number"
                />
                {errors.govtRegistrationNo && (
                <p className="text-red-600 text-sm mt-1">{errors.govtRegistrationNo}</p>
                )}
              </div>
              <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Registration Date <span className="text-red-600 font-bold">*</span>
              </label>
                <input
                  type="date"
                value={formData.govtRegistrationDate}
                onChange={(e) => {
                  const value = e.target.value;
                  handleInputChange("govtRegistrationDate", value);
                }}
                onBlur={(e) => validateField("govtRegistrationDate", e.target.value.trim() || "")}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                />
                {errors.govtRegistrationDate && (
                <p className="text-red-600 text-sm mt-1">{errors.govtRegistrationDate}</p>
                )}
              </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <>
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 md:px-6 lg:flex-row">
      {/* Sidebar Navigation */}
      <div className="lg:w-72 lg:flex-shrink-0">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm lg:sticky lg:top-24">
          <div className="mb-4">
            <h2 className="text-lg font-semibold tracking-tight text-brand-navy">{title}</h2>
            <p className="mt-1 text-xs text-gray-500">
              {otherSectionsUnlocked
                ? "Complete each section, then submit."
                : documentsSectionVisible
                  ? "Upload all required documents to continue."
                  : formData.entityType &&
                      ownerRequiresEntitySignerPicker(formData.entityType)
                    ? "Select an entity signer to continue."
                    : "Select an entity type to continue."}
            </p>
          </div>

          {/* Submit Button */}
          <button
            type="button"
            onClick={handleSubmitForm}
            disabled={isSubmitting || !otherSectionsUnlocked}
            className="mb-6 flex w-full items-center justify-center gap-2 rounded-lg bg-brand-blue py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-brand-blue-hover hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Submitting...
              </>
            ) : (
              'Submit Registration'
            )}
          </button>

          {/* Navigation Items */}
          <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1 lg:mx-0 lg:flex-col lg:space-y-1 lg:overflow-visible lg:pb-0">
          {sections.map((section) => {
            const isActive = activeSection === section.id;
              const sectionIcons: Record<string, React.ReactNode> = {
                "section-entity-type": (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                ),
                "section-documents": (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                ),
                "section-basic-details": (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                ),
                "section-registration": (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                ),
                "section-letterhead": (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
                  </svg>
                ),
                "section-login": (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                  </svg>
                ),
                "section-declaration": (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ),
              };

            return (
            <button
              key={section.id}
              type="button"
              disabled={
                (section.id !== "section-entity-type" && !documentsSectionVisible) ||
                (section.id !== "section-entity-type" &&
                  section.id !== "section-documents" &&
                  !otherSectionsUnlocked)
              }
              onClick={() => scrollToSection(section.id)}
                  className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-all duration-200 lg:w-full ${
                    (section.id !== "section-entity-type" && !documentsSectionVisible) ||
                    (section.id !== "section-entity-type" &&
                      section.id !== "section-documents" &&
                      !otherSectionsUnlocked)
                      ? "cursor-not-allowed text-gray-400 opacity-50"
                      : isActive
                        ? "bg-blue-50 font-medium text-brand-blue"
                        : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                  }`}
                >
                  <span className={isActive ? "text-brand-blue" : "text-gray-400"}>
                    {sectionIcons[section.id]}
                  </span>
                  <span className="whitespace-nowrap text-sm">{section.label}</span>
                  <svg className={`ml-auto hidden h-4 w-4 transition-transform lg:block ${isActive ? "text-brand-blue" : "text-gray-300"}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
            </button>
            );
          })}
          </nav>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        {/* Note Banner */}
        <div className="mb-6 rounded-xl border border-amber-100 bg-amber-50 p-4">
          <p className="text-sm text-gray-700">
            <span className="font-semibold text-brand-navy">Note:</span> Please fill all required fields marked with <span className="font-bold text-status-danger">*</span> before submitting.
          </p>
        </div>

        {formError && (
          <div className="mb-6 p-4 border border-red-200 bg-red-50 rounded-lg flex items-center gap-3">
            <svg className="w-5 h-5 text-red-600 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
            </svg>
            <span className="font-medium text-red-800">{formError}</span>
          </div>
        )}

        {resumePrompt && (
          <div className="mb-6 p-4 border border-amber-200 bg-amber-50 rounded-lg space-y-3">
            <p className="font-medium text-amber-900">
              This phone number is already registered with an incomplete profile. Continue with
              remaining login creation, documents, and declaration.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  applyResumeFromMetadata(
                    resumePrompt.user_id,
                    resumePrompt.metadata,
                    resumePrompt.email
                  )
                }
                className="bg-brand-blue text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-brand-blue-hover"
              >
                Continue Remaining Steps
              </button>
              <button
                type="button"
                onClick={() => setResumePrompt(null)}
                className="bg-white border border-amber-300 text-amber-900 px-4 py-2 rounded-lg text-sm font-medium hover:bg-amber-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {isResumingIncomplete && (
          <div className="mb-6 p-4 border border-sky-100 bg-sky-50/70 rounded-lg text-brand-navy text-sm">
            Resuming incomplete registration. Basic details, registration numbers
            {existingLetterheadUrl ? ", and letterhead" : ""} are read-only. Complete
            documents{existingLetterheadUrl ? "" : ", letterhead"}, login setup, and
            declaration, then submit.
          </div>
        )}

        <div className="space-y-6">
            {/* Entity Type */}
          <div id="section-entity-type" className={`scroll-mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white p-6 transition-all duration-300 ${activeSection === "section-entity-type" ? "shadow-md ring-2 ring-brand-blue/20" : "shadow-sm"}`}>
            <div
              className="flex items-center gap-3 mb-2 cursor-pointer hover:text-brand-blue transition-colors"
              onClick={() => scrollToSection("section-entity-type")}
            >
              <div className="w-8 h-8 flex items-center justify-center bg-blue-50 rounded-lg">
                <svg className="w-5 h-5 text-brand-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-brand-navy">Entity Type</h3>
            </div>
            <p className="text-sm text-gray-600 mb-4 ml-11">
              Select your entity type first — this determines which documents and registration fields you will need.
            </p>
            <div
              className={
                ownerRequiresEntitySignerPicker(formData.entityType)
                  ? "grid max-w-2xl grid-cols-1 gap-4 md:grid-cols-2"
                  : "max-w-md"
              }
            >
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-800">
                  Entity Type <span className="text-red-600 font-bold">*</span>
                </label>
                <CustomSelect
                  value={formData.entityType}
                  onChange={handleEntityTypeChange}
                  options={ENTITY_TYPES.map((type) => ({ value: type, label: type }))}
                  placeholder="Select Entity Type"
                  className="w-full"
                  disabled={isResumingIncomplete}
                />
                {errors.entityType && (
                  <p className="text-xs text-red-600 mt-1">{errors.entityType}</p>
                )}
              </div>
              {ownerRequiresEntitySignerPicker(formData.entityType) && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Entity Signer <span className="text-red-600 font-bold">*</span>
                  </label>
                  <CustomSelect
                    value={formData.entitySigner}
                    onChange={(val) => {
                      if (isResumingIncomplete) return;
                      setFormData((prev) => {
                        const updated = { ...prev, entitySigner: val };
                        validateField("entitySigner", val, updated);
                        return updated;
                      });
                    }}
                    options={entitySignerOptionsForType(formData.entityType)}
                    placeholder="Select Entity Signer"
                    className="w-full"
                    disabled={isResumingIncomplete}
                  />
                  {errors.entitySigner && (
                    <p className="text-xs text-red-600 mt-1">{errors.entitySigner}</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {documentsSectionVisible && (
            <div id="section-documents" className={`scroll-mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white p-6 transition-all duration-300 shadow-sm ${activeSection === "section-documents" ? "shadow-md ring-2 ring-brand-blue/20" : ""}`}>
              <div
                className="flex items-center gap-3 mb-2 cursor-pointer hover:text-brand-blue transition-colors"
                onClick={() => scrollToSection("section-documents")}
              >
                <div className="w-8 h-8 flex items-center justify-center bg-blue-50 rounded-lg">
                  <svg className="w-5 h-5 text-brand-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
                <h3 className="text-lg font-semibold text-brand-navy">Documents Upload</h3>
              </div>

              <div className="mb-6">
                <RegistrationDocumentAutofillStep
                  key={formData.entityType}
                  registrationKind={registrationKind}
                  entityType={formData.entityType}
                  onAutofill={applyRegistrationAutofill}
                  onContinue={() => setPendingDocsContinue(true)}
                />
              </div>

              {docsForEntityDisplay.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                {docsForEntityDisplay.map((doc) => {
                  const fieldName = `entityDocuments.${doc.id}`;
                  const fieldError = errors[fieldName];

                  return (
                    <div key={doc.id}>
                      <label className="mb-1.5 block text-sm font-medium text-gray-800">
                        {doc.label} {doc.required && <span className="text-red-600 font-bold">*</span>}
                      </label>
                      <input
                        type="file"
                        accept={doc.accept || ".pdf,.jpg,.jpeg,.png"}
                        onChange={(e) => handleEntityDocumentChange(doc.id, e.target.files?.[0] || null)}
                        className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                      />
                      {doc.accept === ".pdf" && (
                        <p className="text-xs text-gray-500 mt-1">Only .PDF</p>
                      )}
                      {formData.entityDocuments[doc.id] && (
                        <p className="text-xs text-green-600 mt-1">✓ {formData.entityDocuments[doc.id]?.name}</p>
                      )}
                      {fieldError && (
                        <p className="text-xs text-red-600 mt-1">{fieldError}</p>
                      )}
                    </div>
                  );
                })}
              </div>
              )}

              <p className="text-xs text-gray-500 mt-4">
                Max 10MB per file. PDF files preferred for certificates.
              </p>

              {!isDocumentsComplete && (
                <div className="mt-4 p-4 bg-sky-50/70 border border-sky-100 rounded-lg text-sky-800 text-sm">
                  Upload all required documents above to unlock Basic Details and the remaining sections.
                </div>
              )}
            </div>
          )}

          {otherSectionsUnlocked && (
          <>
            {/* Basic Details Section */}
          <div id="section-basic-details" className={`scroll-mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white p-6 transition-all duration-300 ${activeSection === "section-basic-details" ? "shadow-md ring-2 ring-brand-blue/20" : "shadow-sm"}`}>
            <div 
              className="flex items-center gap-3 mb-2 cursor-pointer hover:text-brand-blue transition-colors"
              onClick={() => scrollToSection("section-basic-details")}
            >
              <div className="w-8 h-8 flex items-center justify-center bg-blue-50 rounded-lg">
                <svg className="w-5 h-5 text-brand-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-brand-navy">
                Basic Details
              </h3>
            </div>
            <p className="text-sm text-gray-600 mb-4 ml-11">
              Tell us who you are
            </p>

          <fieldset
            disabled={isResumingIncomplete}
            className={`grid grid-cols-1 md:grid-cols-2 gap-4 border-0 p-0 m-0 min-w-0 ${
              isResumingIncomplete ? "cursor-not-allowed [&_*]:cursor-not-allowed" : ""
            }`}
          >
                {formData.entityType !== "Individual" && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Entity Name <span className="text-red-600 font-bold">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.entityName}
                    onChange={(e) => handleInputChange("entityName", e.target.value)}
                    className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                    placeholder="e.g. M/s. XYZ Developers LLP"
                  />
                  {errors.entityName && (
                    <p className="text-xs text-red-600 mt-1">{errors.entityName}</p>
                  )}
                </div>
                )}

                {/* Name Fields */}
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    First Name <span className="text-red-600 font-bold">*</span>
              </label>
              <input
                    type="text"
                    value={formData.firstName}
                    onChange={(e) => handleInputChange("firstName", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                    placeholder="Enter first name"
              />
                  {errors.firstName && (
                    <p className="text-xs text-red-600 mt-1">{errors.firstName}</p>
                  )}
    </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Middle Name
            </label>
            <input
                    type="text"
                    value={formData.middleName}
                    onChange={(e) => handleInputChange("middleName", e.target.value)}
              className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                    placeholder="Enter middle name"
            />
                  {errors.middleName && (
                    <p className="text-xs text-red-600 mt-1">{errors.middleName}</p>
                  )}
          </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Last Name <span className="text-red-600 font-bold">*</span>
              </label>
              <input
                    type="text"
                    value={formData.lastName}
                    onChange={(e) => handleInputChange("lastName", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                    placeholder="Enter last name"
              />
                  {errors.lastName && (
                    <p className="text-xs text-red-600 mt-1">{errors.lastName}</p>
                  )}
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Email <span className="text-red-600 font-bold">*</span>
              </label>
                  <div className="flex gap-2">
              <input
                type="email"
                      value={formData.email}
                      onChange={(e) => {
                        handleInputChange("email", e.target.value);
                        // Reset verification if email changes
                        if (isEmailVerified) setIsEmailVerified(false);
                      }}
                      className={`h-11 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20 ${isEmailVerified ? 'bg-green-50 border-green-300' : ''}`}
                      placeholder="Enter email address"
                      disabled={isEmailVerified}
                    />
                    {isEmailVerified ? (
                      <div className="flex items-center gap-2 px-4 py-2 bg-status-success text-white rounded-lg font-medium">
                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                        Verified
                      </div>
                    ) : (
                    <button
                      type="button"
                        onClick={() => {
                          if (!formData.email || formData.email.trim() === '') {
                            setErrors(prev => ({ ...prev, email: "Email is required" }));
                            return;
                          }
                          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                          if (emailRegex.test(formData.email)) {
                            setShowEmailOTPModal(true);
                          } else {
                            setErrors(prev => ({ ...prev, email: "Please enter a valid email address" }));
                          }
                        }}
                      className="bg-blue-50 border border-blue-200 text-brand-blue px-4 py-2 rounded-lg font-medium hover:bg-blue-100 transition whitespace-nowrap"
                    >
                      Verify
                    </button>
                    )}
                  </div>
                  {errors.email && (
                    <p className="text-xs text-red-600 mt-1">{errors.email}</p>
                  )}
                </div>

                {/* Row 3 */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    City <span className="text-red-600 font-bold">*</span>
                  </label>
                  <input
                    value={formData.city}
                    onChange={(e) => handleInputChange("city", e.target.value)}
                    className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                    placeholder="Enter City"
                  />
                  {errors.city && (
                    <p className="text-xs text-red-600 mt-1">{errors.city}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Phone Number <span className="text-red-600 font-bold">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={formData.alternatePhone}
                      onChange={(e) => {
                        handleInputChange("alternatePhone", e.target.value);
                        // Reset verification if phone number changes
                        if (isPhoneVerified) setIsPhoneVerified(false);
                        setErrors((prev) => {
                          if (!prev.alternatePhone) return prev;
                          const next = { ...prev };
                          delete next.alternatePhone;
                          return next;
                        });
                        if (formError === "This phone number is already registered") {
                          setFormError("");
                        }
                      }}
                      className={`h-11 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20 ${isPhoneVerified ? 'bg-green-50 border-green-300' : ''}`}
                      placeholder="Enter 10-digit phone number"
                      disabled={isPhoneVerified}
                    />
                    {isPhoneVerified ? (
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-2 px-4 py-2 bg-status-success text-white rounded-lg font-medium">
                          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                          </svg>
                          Verified
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIsPhoneVerified(false);
                            setErrors((prev) => {
                              const next = { ...prev };
                              delete next.alternatePhone;
                              return next;
                            });
                            if (formError === "This phone number is already registered") {
                              setFormError("");
                            }
                          }}
                          className="border border-gray-200 bg-white px-3 py-2 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition whitespace-nowrap"
                        >
                          Change
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!formData.alternatePhone || formData.alternatePhone.trim() === '') {
                            setErrors(prev => ({ ...prev, alternatePhone: "Phone number is required" }));
                            return;
                          }
                          if (formData.alternatePhone.length !== 10) {
                            setErrors(prev => ({ ...prev, alternatePhone: "Please enter a valid 10-digit phone number" }));
                            return;
                          }
                          const ok = await lookupPhoneBeforeVerify();
                          if (ok) {
                            setShowPhoneOTPModal(true);
                          }
                        }}
                        className="bg-blue-50 border border-blue-200 text-brand-blue px-4 py-2 rounded-lg font-medium hover:bg-blue-100 transition whitespace-nowrap"
                      >
                        Verify
                      </button>
                    )}
                  </div>
                  {errors.alternatePhone && (
                    <p className="text-xs text-red-600 mt-1">{errors.alternatePhone}</p>
                  )}
          </div>

                {/* Row 4 */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Pincode <span className="text-red-600 font-bold">*</span>
            </label>
                  <input
                    value={formData.pincode}
                    onChange={(e) => handleInputChange("pincode", e.target.value)}
                    className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                    placeholder="Enter Pincode"
                  />
                  {errors.pincode && (
                    <p className="text-xs text-red-600 mt-1">{errors.pincode}</p>
                  )}
          </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                PAN
              </label>
              <input
                value={formData.pan}
                onChange={(e) => handleInputChange("pan", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                placeholder="ABCDE1234F"
              />
                  {errors.pan && (
                    <p className="text-xs text-red-600 mt-1">{errors.pan}</p>
                  )}
        </div>

                {/* Row 5 */}
                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Office Address Line 1 <span className="text-red-600 font-bold">*</span>
                  </label>
                  <input
                    value={formData.addressLine1}
                    onChange={(e) => handleInputChange("addressLine1", e.target.value)}
                    className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                    placeholder="Building / Street / Area"
                  />
                  {errors.addressLine1 && (
                    <p className="text-xs text-red-600 mt-1">{errors.addressLine1}</p>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Office Address Line 2
                  </label>
                  <input
                    value={formData.addressLine2}
                    onChange={(e) => handleInputChange("addressLine2", e.target.value)}
                    className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                    placeholder="Landmark / Locality"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Office Address Line 3
                  </label>
                  <input
                    value={formData.addressLine3}
                    onChange={(e) => handleInputChange("addressLine3", e.target.value)}
                    className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                    placeholder="Additional details (optional)"
                  />
                </div>
      </fieldset>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Aadhaar Number
              </label>
              <input
                value={formData.aadhaarNo}
                onChange={(e) => handleInputChange("aadhaarNo", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                placeholder="XXXX XXXX XXXX"
              />
              {errors.aadhaarNo && (
                <p className="text-xs text-red-600 mt-1">{errors.aadhaarNo}</p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Date of Birth
              </label>
              <input
                type="date"
                value={formData.dateOfBirth}
                onChange={(e) => handleInputChange("dateOfBirth", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Occupation
              </label>
              <input
                value={formData.occupation}
                onChange={(e) => handleInputChange("occupation", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                placeholder="Enter Occupation"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Residential Address Line 1
              </label>
              <input
                value={formData.residentialAddressLine1}
                onChange={(e) => handleInputChange("residentialAddressLine1", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                placeholder="Building / Street / Area"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Residential Address Line 2
              </label>
              <input
                value={formData.residentialAddressLine2}
                onChange={(e) => handleInputChange("residentialAddressLine2", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                placeholder="Landmark / Locality"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Residential Address Line 3
              </label>
              <input
                value={formData.residentialAddressLine3}
                onChange={(e) => handleInputChange("residentialAddressLine3", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                placeholder="Additional details (optional)"
              />
            </div>
          </div>
    </div>

        {/* Registration Numbers Section - Dynamic based on Entity Type */}
            <div id="section-registration" className={`scroll-mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white p-6 transition-all duration-300 shadow-sm ${activeSection === "section-registration" ? "shadow-md ring-2 ring-brand-blue/20" : ""}`}>
              <div 
                className="flex items-center gap-3 mb-2 cursor-pointer hover:text-brand-blue transition-colors"
                onClick={() => scrollToSection("section-registration")}
              >
                <div className="w-8 h-8 flex items-center justify-center bg-blue-50 rounded-lg">
                  <svg className="w-5 h-5 text-brand-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
                <h3 className="text-lg font-semibold text-brand-navy">
                  Registration Numbers
                </h3>
              </div>
              <p className="text-sm text-gray-600 mb-4 ml-11">
                {formData.entityType ? `Enter credentials for ${formData.entityType}` : "Select a consultant type first"}
              </p>

              <fieldset
                disabled={isResumingIncomplete}
                className={`border-0 p-0 m-0 min-w-0 ${
                  isResumingIncomplete ? "cursor-not-allowed [&_*]:cursor-not-allowed" : ""
                }`}
              >
              {!formData.entityType && (
                <div className="p-4 bg-sky-50/70 border border-sky-100 rounded-lg text-sky-800 text-sm">
                  ⚠️ Please select an Entity Type first to see the required registration fields.
    </div>
              )}

              {formData.entityType && renderEntitySpecificFields()}
              </fieldset>
            </div>

            {/* Letterhead Upload Section */}
            <div id="section-letterhead" className={`scroll-mt-24 overflow-hidden rounded-2xl border border-gray-200 bg-white p-6 transition-shadow duration-300 ${activeSection === "section-letterhead" ? "shadow-md ring-2 ring-brand-blue/20" : ""}`}>
          <div 
            className="flex items-center gap-3 mb-2 cursor-pointer hover:text-brand-blue transition-colors"
                onClick={() => scrollToSection("section-letterhead")}
          >
            <div className="w-8 h-8 flex items-center justify-center bg-blue-50 rounded-lg">
              <svg className="w-5 h-5 text-brand-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-brand-navy">Letterhead</h3>
          </div>
          <p className="text-sm text-gray-600 mb-4 ml-11">
            {existingLetterheadUrl
              ? "Letterhead was already uploaded during partial registration and cannot be changed here."
              : "Upload your letterhead PDF file. After successful upload, you will see a preview showing where it will be placed."}
          </p>

          {existingLetterheadUrl ? (
            <div
              className={`border rounded-lg p-4 bg-gray-50 space-y-3 ${
                isResumingIncomplete
                  ? "cursor-not-allowed [&_*]:cursor-not-allowed"
                  : ""
              }`}
            >
              <p className="text-sm font-medium text-brand-navy">
                Letterhead already on file
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={existingLetterheadUrl}
                alt="Saved letterhead"
                className="max-h-64 mx-auto rounded border border-gray-200 bg-white object-contain"
              />
            </div>
          ) : (
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">Letterhead PDF <span className="text-red-600 font-bold">*</span></label>
              <div className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
                    errors.letterheadFile
                      ? 'border-red-300 bg-red-50'
                      : formData.letterheadFile 
                        ? hasViewedLetterhead 
                          ? 'border-green-300 bg-green-50' 
                          : 'border-blue-300 bg-blue-50'
                        : 'border-gray-300 hover:border-blue-400'
              }`}>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
              onChange={handleLetterheadChange}
              className="hidden"
              id="letterhead-upload"
            />
                <label htmlFor="letterhead-upload" className="cursor-pointer">
                  <div className="flex flex-col items-center gap-2">
                        <svg className={`w-10 h-10 ${
                          errors.letterheadFile 
                            ? 'text-red-500' 
                            : formData.letterheadFile 
                              ? 'text-green-500' 
                              : 'text-gray-400'
                        }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    <span className="text-sm text-gray-600">
                          {formData.letterheadFile ? (
                            <span className="text-green-600 font-medium">✓ {formData.letterheadFile.name}</span>
                      ) : (
                        <>
                          <span className="text-brand-blue font-medium">Click to upload</span> or drag and drop
                        </>
                      )}
                    </span>
                    <span className="text-xs text-gray-500">JPG, PNG only (max 10MB)</span>
                  </div>
                </label>
              </div>
            {errors.letterheadFile && (
                    <p className="text-xs text-red-600 mt-2">{errors.letterheadFile}</p>
            )}
            </div>

            {/* Preview and actions when file uploaded */}
                {formData.letterheadFile && (
              <div className="border rounded-lg p-4 bg-gray-50">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-medium text-black">Uploaded Letterhead</p>
                  {hasViewedLetterhead && (
                    <span className="text-xs text-green-600 flex items-center gap-1">
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                      </svg>
                      Preview viewed
                    </span>
                  )}
                </div>
                
                <div className="flex items-center gap-3 p-3 bg-white border rounded-lg">
                  <svg className="w-10 h-10 text-red-500 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm-1 2l5 5h-5V4zm-2.5 9.5L14 10l2 2.5V17H8v-4l2.5 3 1-3.5z"/>
                  </svg>
                  <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-black truncate">{formData.letterheadFile.name}</p>
                      <p className="text-xs text-gray-500">
                          {(formData.letterheadFile.size / 1024 / 1024).toFixed(2)} MB
                      </p>
                  </div>
                </div>

                <div className="flex gap-2 mt-3">
                  <button
                    type="button"
                        onClick={() => setIsPDFModalOpen(true)}
                    className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                    View Preview
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveLetterhead}
                    className="px-4 py-2 border border-red-300 text-red-600 rounded-lg text-sm font-medium hover:bg-red-50 transition-colors flex items-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Remove
                  </button>
                </div>

                {!hasViewedLetterhead && (
                  <p className="text-xs text-amber-600 mt-2 flex items-center gap-1">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Please view the preview to confirm letterhead placement
                  </p>
                )}
              </div>
            )}
          </div>
          )}
        </div>

            {/* Login Setup Section */}
            <div id="section-login" className={`scroll-mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white p-6 transition-all duration-300 shadow-sm ${activeSection === "section-login" ? "shadow-md ring-2 ring-brand-blue/20" : ""}`}>
          <div 
            className="flex items-center gap-3 mb-2 cursor-pointer hover:text-brand-blue transition-colors"
                onClick={() => scrollToSection("section-login")}
          >
            <div className="w-8 h-8 flex items-center justify-center bg-blue-50 rounded-lg">
              <svg className="w-5 h-5 text-brand-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-brand-navy">
              Login Setup
            </h3>
          </div>
          <p className="text-sm text-gray-600 mb-4 ml-11">
            Create your credentials
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                User ID <span className="text-red-600 font-bold">*</span>
              </label>
              <input
                    type="text"
                    value={formData.userId}
                    onChange={(e) => handleInputChange("userId", e.target.value)}
                className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                placeholder="Enter User ID"
              />
                  {errors.userId && (
                    <p className="text-xs text-red-600 mt-1">{errors.userId}</p>
                  )}
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-800">
                Password <span className="text-red-600 font-bold">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={formData.password}
                  onChange={(e) => handleInputChange("password", e.target.value)}
                  className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 pr-24 text-sm text-gray-900 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                  placeholder="Create a strong password"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-gray-500 hover:text-gray-700 focus:outline-none"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
              
              {/* Password Strength Indicator */}
                  {formData.password && (
                    <div className="mt-2">
                      {/* Strength Bar */}
                      <div className="flex gap-1 mb-2">
                        {[1, 2, 3, 4, 5].map((level) => {
                          const strength = [
                            formData.password.length >= 8,
                            /[A-Z]/.test(formData.password),
                            /[a-z]/.test(formData.password),
                            /[0-9]/.test(formData.password),
                            /[!@#$%^&*(),.?":{}|<>]/.test(formData.password),
                          ].filter(Boolean).length;
                          
                          const colors = ['bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-lime-500', 'bg-green-500'];
                          const isActive = level <= strength;
                          
                          return (
                            <div
                              key={level}
                              className={`h-1.5 flex-1 rounded-full transition-all ${
                                isActive ? colors[strength - 1] : 'bg-gray-200'
                              }`}
                            />
                          );
                        })}
                      </div>
                      
                      {/* Password Strength Label */}
                      <p className={`text-xs font-medium mb-2 ${
                        (() => {
                          const strength = [
                            formData.password.length >= 8,
                            /[A-Z]/.test(formData.password),
                            /[a-z]/.test(formData.password),
                            /[0-9]/.test(formData.password),
                            /[!@#$%^&*(),.?":{}|<>]/.test(formData.password),
                          ].filter(Boolean).length;
                          if (strength <= 1) return 'text-red-600';
                          if (strength <= 2) return 'text-orange-600';
                          if (strength <= 3) return 'text-yellow-600';
                          if (strength <= 4) return 'text-lime-600';
                          return 'text-green-600';
                        })()
                      }`}>
                        {(() => {
                          const strength = [
                            formData.password.length >= 8,
                            /[A-Z]/.test(formData.password),
                            /[a-z]/.test(formData.password),
                            /[0-9]/.test(formData.password),
                            /[!@#$%^&*(),.?":{}|<>]/.test(formData.password),
                          ].filter(Boolean).length;
                          const labels = ['Very Weak', 'Weak', 'Fair', 'Good', 'Strong'];
                          return labels[strength - 1] || 'Very Weak';
                        })()}
                      </p>
                      
                      {/* Requirements Checklist */}
                      <div className="grid grid-cols-1 gap-1 text-xs">
                        <div className={`flex items-center gap-1.5 ${formData.password.length >= 8 ? 'text-green-600' : 'text-gray-500'}`}>
                          {formData.password.length >= 8 ? (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                            </svg>
                          )}
                          <span>At least 8 characters</span>
            </div>
                        <div className={`flex items-center gap-1.5 ${/[A-Z]/.test(formData.password) ? 'text-green-600' : 'text-gray-500'}`}>
                          {/[A-Z]/.test(formData.password) ? (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                            </svg>
                          )}
                          <span>One uppercase letter (A-Z)</span>
                  </div>
                        <div className={`flex items-center gap-1.5 ${/[a-z]/.test(formData.password) ? 'text-green-600' : 'text-gray-500'}`}>
                          {/[a-z]/.test(formData.password) ? (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                            </svg>
                          )}
                          <span>One lowercase letter (a-z)</span>
            </div>
                        <div className={`flex items-center gap-1.5 ${/[0-9]/.test(formData.password) ? 'text-green-600' : 'text-gray-500'}`}>
                          {/[0-9]/.test(formData.password) ? (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                            </svg>
                          )}
                          <span>One number (0-9)</span>
      </div>
                        <div className={`flex items-center gap-1.5 ${/[!@#$%^&*(),.?":{}|<>]/.test(formData.password) ? 'text-green-600' : 'text-gray-500'}`}>
                          {/[!@#$%^&*(),.?":{}|<>]/.test(formData.password) ? (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                            </svg>
                          )}
                          <span>One special character (!@#$%^&*...)</span>
    </div>
                      </div>
                    </div>
                  )}
                  
                  {errors.password && (
                    <p className="text-xs text-red-600 mt-1">{errors.password}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-800">
                    Confirm Password <span className="text-red-600 font-bold">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      value={formData.confirmPassword}
                      onChange={(e) => handleInputChange("confirmPassword", e.target.value)}
                      onCopy={(e) => e.preventDefault()}
                      onPaste={(e) => e.preventDefault()}
                      onCut={(e) => e.preventDefault()}
                      onPasteCapture={(e) => e.preventDefault()}
                      onDrop={(e) => e.preventDefault()}
                      onBeforeInput={(e) => {
                        const n = e.nativeEvent;
                        if ("inputType" in n) {
                          const inputType = (n as InputEvent).inputType;
                          if (inputType === "insertFromPaste" || inputType === "insertFromDrop") {
                            e.preventDefault();
                          }
                        }
                      }}
                      className="h-11 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 pr-10 text-sm text-gray-900 outline-none transition-colors hover:border-gray-300 focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue/20"
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 focus:outline-none"
                      aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showConfirmPassword ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                  {formData.confirmPassword && formData.password === formData.confirmPassword && (
                    <p className="text-xs text-green-600 mt-1 flex items-center gap-1">
                      <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
                      Passwords match
                    </p>
                  )}
                  {errors.confirmPassword && (
                    <p className="text-xs text-red-600 mt-1">{errors.confirmPassword}</p>
                  )}
      </div>
        </div>
      </div>
        
        {/* Declaration Section */}
            <div id="section-declaration" className={`scroll-mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white p-6 transition-all duration-300 shadow-sm ${activeSection === "section-declaration" ? "shadow-md ring-2 ring-brand-blue/20" : ""}`}>
          <div 
            className="flex items-center gap-3 mb-4 cursor-pointer hover:text-brand-blue transition-colors"
                onClick={() => scrollToSection("section-declaration")}
          >
            <div className="w-8 h-8 flex items-center justify-center bg-blue-50 rounded-lg">
              <svg className="w-5 h-5 text-brand-blue" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-brand-navy">
                Declaration *
            </h3>
          </div>

          <div className="border rounded-lg p-4 bg-gray-50 mb-4">
            <textarea
              readOnly
              onScroll={handleDeclarationScroll}
              className="w-full h-64 p-3 bg-white border rounded-lg text-sm text-black resize-none focus:outline-none overflow-y-auto"
              value={declarationText}
            />
            {!hasScrolledDeclaration && (
              <p className="text-xs text-amber-600 mt-2 flex items-center gap-1">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                </svg>
                Please scroll to the bottom to read the complete declaration
              </p>
            )}
          </div>

          <div className="flex items-start gap-3 mb-4">
            <input
              type="checkbox"
                  checked={formData.acceptDeclaration}
                  onChange={(e) => handleInputChange("acceptDeclaration", e.target.checked)}
              disabled={!hasScrolledDeclaration}
              className={`mt-1 w-4 h-4 ${!hasScrolledDeclaration ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            />
            <label className={`text-sm ${!hasScrolledDeclaration ? 'text-gray-400' : 'text-black'}`}>
              I accept the declaration.
            </label>
          </div>
          {!hasScrolledDeclaration && (
            <p className="text-xs text-gray-500 mb-2">
              You must scroll through and read the entire declaration before accepting.
            </p>
          )}
          {errors.acceptDeclaration && (
                <p className="text-xs text-red-600">{errors.acceptDeclaration}</p>
          )}

          <p className="text-xs text-gray-500">
            By submitting, you consent to verification of credentials with issuing bodies (COA, IEI, MCGM Empanelment, etc.)
          </p>
        </div>
        
          {submitSuccess && (
            <div className="p-4 border border-green-200 bg-green-50 text-green-700 rounded-lg mb-4">
              <div className="flex items-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="font-medium">Registration successful!</span>
              </div>
              <p className="text-sm mt-1">Redirecting to home page...</p>
            </div>
          )}

          <div className="mt-8 flex justify-end border-t border-gray-100 pt-6">
          <button
              type="button"
              onClick={handleSubmitForm}
              disabled={isSubmitting || submitSuccess}
              className={`flex items-center gap-2 rounded-lg px-8 py-2.5 text-sm font-semibold shadow-sm transition-all
                ${isSubmitting || submitSuccess 
                  ? 'cursor-not-allowed bg-gray-300 text-white' 
                  : 'bg-brand-blue text-white hover:bg-brand-blue-hover hover:shadow-md'}`}
            >
              {isSubmitting ? (
                <>
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Submitting...
                </>
              ) : submitSuccess ? (
                'Submitted!'
              ) : (
                'Submit'
              )}
          </button>
        </div>
          </>
          )}
        </div>
      </div>
    </div>

  {/* Image Modal - rendered via portal, same positioning as previous PDF modal */}
      {typeof window !== "undefined" &&
        isPDFModalOpen &&
        letterheadPreviewUrl &&
        createPortal(
          <AnimatePresence>
            {isPDFModalOpen && (
              <motion.div
                className="fixed inset-0 z-[9999] flex justify-center items-start bg-black/50 backdrop-blur-sm p-4 pt-10"
                onClick={dismissLetterheadModal}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <motion.div
                  id="letterhead-modal"
                  className="bg-white w-full max-w-5xl rounded-xl shadow-2xl relative max-h-[90vh] flex flex-col overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                  initial={{ y: -40, opacity: 0, scale: 0.95 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: -40, opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.25 }}
                >
                  <div className="flex items-center justify-between border-b border-gray-100 bg-brand-navy px-6 py-4">
                    <div>
                      <h2 className="text-lg font-semibold text-white">
                        Letterhead Preview — Place Content Area
                      </h2>
                      <p className="mt-0.5 text-sm text-white/70">
                        Drag the blue box to where document content should appear.
                        Size is fixed; only position can change.
                      </p>
                    </div>
                    <button
                      onClick={dismissLetterheadModal}
                      className="text-2xl font-bold text-white/80 transition-colors hover:text-white"
                      aria-label="Close modal"
                    >
                      ×
                    </button>
                  </div>

                  <div className="flex-1 overflow-auto p-6 space-y-4">
                    <div
                      className="border rounded-lg bg-white flex items-center justify-center"
                      style={{ minHeight: "600px" }}
                    >
                      <div
                        className="relative w-full max-w-3xl mx-auto rounded-lg border-2 border-gray-300 bg-white shadow-sm overflow-hidden"
                        style={{ aspectRatio: "210 / 297" }}
                      >
                        {/* Letterhead image as background */}
                        <img
                          src={letterheadPreviewUrl}
                          alt="Letterhead Preview"
                          className="absolute inset-0 w-full h-full object-contain"
                        />
                        <LetterheadContentAreaOverlay
                          inset={letterheadInset}
                          onChange={setLetterheadInset}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="p-4 border-t flex justify-end">
                    <button
                      type="button"
                      onClick={confirmLetterheadPlacement}
                      disabled={!letterheadPlacementDirty}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Confirm Placement
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Phone OTP Verification Modal */}
      <OTPVerificationModal
        open={showPhoneOTPModal}
        onClose={() => setShowPhoneOTPModal(false)}
        onVerified={() => {
          setIsPhoneVerified(true);
          setShowPhoneOTPModal(false);
          // Scroll to Basic Details section after verification
          setTimeout(() => {
            const basicDetailsSection = document.getElementById('section-basic-details');
            if (basicDetailsSection) {
              basicDetailsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }, 100);
        }}
        phoneNumber={formData.alternatePhone}
        title="Verify Phone Number"
      />

      {/* Email OTP Verification Modal - Testing with phone code */}
      <EmailOTPVerificationModal
        open={showEmailOTPModal}
        onClose={() => setShowEmailOTPModal(false)}
        onVerified={(userId?: string) => {
          setIsEmailVerified(true);
          if (userId) setVerifiedUserId(userId);
          setShowEmailOTPModal(false);
        }}
        email={formData.email}
        title="Verify Email Address"
      />
    </>
  );
};

export default RegistrationForm;


