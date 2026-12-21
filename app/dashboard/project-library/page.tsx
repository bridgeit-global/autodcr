"use client";

import { useRef, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import {
  loadDraft,
  saveDraft,
  markPageSaved,
  isPageSaved,
  clearPageSaved,
} from "@/app/utils/draftStorage";
import { useProjectData } from "@/app/hooks/useProjectData";
import {
  deleteProjectLibraryFile,
  deleteExtraLibraryDoc,
  getProjectLibraryFile,
  getExtraLibraryDoc,
  reconcileFixedLibraryUploads,
  saveProjectLibraryFile,
  saveExtraLibraryDoc,
  clearAllExtraDpAttachments,
} from "@/app/utils/projectLibraryFiles";
import { useDashboardAlertModal } from "@/app/dashboard/context/DashboardAlertModalContext";
import { useSectionSaveSlot } from "@/app/dashboard/context/SectionSaveSlotContext";
import DocumentPreviewModal from "@/app/components/DocumentPreviewModal";
import {
  downloadProjectLibraryBlob,
  downloadProjectLibraryPreviewUrl,
  isDurableLibraryUrl,
  withDurableLibraryUrl,
} from "@/app/utils/projectLibraryStorageUrl";
import { supabase } from "@/app/utils/supabase";
import {
  DRAFT_PROJECT_LIBRARY_DP_ATTACHMENTS_KEY,
  DRAFT_PROJECT_LIBRARY_EXTRA_DOCS_KEY,
  DRAFT_PROJECT_LIBRARY_EXTRA_PR_KEY,
  PROJECT_LIBRARY_DOCUMENT_NAMES,
  PROJECT_LIBRARY_DP_MAP_LABEL,
  PROJECT_LIBRARY_DP_RL_LABEL,
  PROJECT_LIBRARY_EXTRA_PR_LABEL,
  PROJECT_LIBRARY_MAX_FILES,
  classifyProjectLibraryStoragePath,
  projectLibraryExtraRelativeStem,
  projectLibraryFixedRelativeStem,
} from "@/app/utils/projectSections";
import { applyProjectAutofillDrafts } from "@/app/lib/projectDocumentAutofill";
import { loadPlotCsCtsMapping } from "@/app/utils/plotCsCtsMapping";
import { normalizeExpiryDate } from "@/app/lib/projectDocumentAutofill/utils";
import { getFieldLabel } from "@/app/lib/documentValidation/fieldLabels";
import { useProjectLibraryExtraction } from "@/app/hooks/useProjectLibraryExtraction";
import { classifyDocumentFile } from "@/app/utils/validateDocumentApi";
import type { DocumentType } from "@/app/lib/documentValidation/registry";

type UploadRecord = {
  id: string;
  name: string;
  url: string;
  uploadedAt: string;
  path: string;
  expiryDate?: string;
};

type LibraryDocType =
  | "pr-card"
  | "dp-remarks"
  | "dp-remarks-map"
  | "dp-remarks-rl"
  | "crz-remarks"
  | "power-of-attorney"
  | "assessment-department"
  | "airport-authority-of-india"
  | "property-tax-bill";

type ExtraDocSlot = {
  id: string;
  type: LibraryDocType;
  upload?: UploadRecord;
};

type DpAttachments = {
  map?: UploadRecord;
  rl?: UploadRecord;
};

type LibrarySnapshot = {
  fixed: (UploadRecord | undefined)[];
  extraPr: ExtraDocSlot[];
  extraDocs: ExtraDocSlot[];
  dpAttachments: DpAttachments;
};

type StagingItem = {
  id: string;
  file: File;
  detectedType: LibraryDocType | null;
  overrideType: LibraryDocType | null;
  loading: boolean;
  error: string | null;
};

const DOCUMENT_NAMES = PROJECT_LIBRARY_DOCUMENT_NAMES;
const MAX_FILES = PROJECT_LIBRARY_MAX_FILES;
const ACCEPTED_TYPES = [".pdf"];
const FIXED_TYPE_TO_SLOT: Partial<Record<LibraryDocType, number>> = {
  "pr-card": 0,
  "dp-remarks": 1,
  "crz-remarks": 2,
  "power-of-attorney": 3,
  "assessment-department": 4,
  "airport-authority-of-india": 5,
  "property-tax-bill": 6,
};
const EXTRACTABLE_EXTRA_TYPES: LibraryDocType[] = [
  "pr-card",
  "dp-remarks",
  "crz-remarks",
  "power-of-attorney",
  "assessment-department",
  "airport-authority-of-india",
  "property-tax-bill",
];

/**
 * Edit Project loads upload metadata from the DB but not IndexedDB blobs.
 * Re-download missing files from Storage so Save re-extracts *all* attached
 * docs (not only newly staged uploads that already have local blobs).
 */
async function ensureLocalLibraryBlobsForExtraction(
  projectId: string | undefined,
  fixed: (UploadRecord | undefined)[],
  extras: ExtraDocSlot[]
): Promise<void> {
  if (!projectId?.trim()) return;

  for (let i = 0; i < fixed.length; i++) {
    const upload = fixed[i];
    const path = upload?.path?.trim();
    if (!upload || !path) continue;
    // eslint-disable-next-line no-await-in-loop
    const local = await getProjectLibraryFile(i);
    if (local?.blob && local.blob.size > 0) continue;
    // eslint-disable-next-line no-await-in-loop
    const blob = await downloadProjectLibraryBlob(projectId, path);
    if (!blob || blob.size <= 0) continue;
    const file = new File([blob], upload.name || `library-slot-${i}.pdf`, {
      type: blob.type || "application/pdf",
      lastModified: Date.now(),
    });
    // eslint-disable-next-line no-await-in-loop
    await saveProjectLibraryFile(i, file);
  }

  for (const slot of extras) {
    const path = slot.upload?.path?.trim();
    if (!slot.upload || !path) continue;
    if (!EXTRACTABLE_EXTRA_TYPES.includes(slot.type)) continue;
    // eslint-disable-next-line no-await-in-loop
    const local = await getExtraLibraryDoc(slot.id);
    if (local?.blob && local.blob.size > 0) continue;
    // eslint-disable-next-line no-await-in-loop
    const blob = await downloadProjectLibraryBlob(projectId, path);
    if (!blob || blob.size <= 0) continue;
    const file = new File([blob], slot.upload.name || `${slot.id}.pdf`, {
      type: blob.type || "application/pdf",
      lastModified: Date.now(),
    });
    // eslint-disable-next-line no-await-in-loop
    await saveExtraLibraryDoc(slot.id, file, slot.type);
  }
}

const LIBRARY_ALLOWED_TYPES: LibraryDocType[] = [
  "pr-card",
  "dp-remarks",
  "dp-remarks-map",
  "dp-remarks-rl",
  "crz-remarks",
  "power-of-attorney",
  "assessment-department",
  "airport-authority-of-india",
  "property-tax-bill",
];

const DP_TYPE_OPTIONS: LibraryDocType[] = [
  "dp-remarks",
  "dp-remarks-map",
  "dp-remarks-rl",
];

const LABEL_BY_TYPE: Record<LibraryDocType, string> = {
  "pr-card": DOCUMENT_NAMES[0],
  "dp-remarks": DOCUMENT_NAMES[1],
  "dp-remarks-map": PROJECT_LIBRARY_DP_MAP_LABEL,
  "dp-remarks-rl": PROJECT_LIBRARY_DP_RL_LABEL,
  "crz-remarks": DOCUMENT_NAMES[2],
  "power-of-attorney": DOCUMENT_NAMES[3],
  "assessment-department": DOCUMENT_NAMES[4],
  "airport-authority-of-india": DOCUMENT_NAMES[5],
  "property-tax-bill": DOCUMENT_NAMES[6],
};

const EXTRA_LABEL_BY_TYPE: Record<LibraryDocType, string> = {
  "pr-card": PROJECT_LIBRARY_EXTRA_PR_LABEL,
  "dp-remarks": `Additional ${DOCUMENT_NAMES[1]}`,
  "dp-remarks-map": PROJECT_LIBRARY_DP_MAP_LABEL,
  "dp-remarks-rl": PROJECT_LIBRARY_DP_RL_LABEL,
  "crz-remarks": `Additional ${DOCUMENT_NAMES[2]}`,
  "power-of-attorney": `Additional ${DOCUMENT_NAMES[3]}`,
  "assessment-department": `Additional ${DOCUMENT_NAMES[4]}`,
  "airport-authority-of-india": `Additional ${DOCUMENT_NAMES[5]}`,
  "property-tax-bill": `Additional ${DOCUMENT_NAMES[6]}`,
};

const createId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

const createExtraSlot = (
  type: LibraryDocType,
  upload?: UploadRecord
): ExtraDocSlot => ({
  id: createId(),
  type,
  upload,
});

function normalizeFixedUploads(saved: (UploadRecord | undefined)[]) {
  if (saved.length < MAX_FILES) {
    return [...saved, ...Array(MAX_FILES - saved.length).fill(undefined)];
  }
  if (saved.length > MAX_FILES) {
    return saved.slice(0, MAX_FILES);
  }
  return saved;
}

function splitServerUploads(uploadsData: UploadRecord[]) {
  const extraDocs: ExtraDocSlot[] = [];
  const fixed: (UploadRecord | undefined)[] = Array(MAX_FILES).fill(undefined);
  const leftoverFixed: UploadRecord[] = [];

  for (const upload of uploadsData.filter(Boolean)) {
    const kind = classifyProjectLibraryStoragePath(
      upload.path || upload.name || ""
    );
    if (!kind) {
      leftoverFixed.push(upload);
      continue;
    }
    if (kind.role === "extra") {
      extraDocs.push(createExtraSlot(kind.type, upload));
      continue;
    }
    if (!fixed[kind.slot]) {
      fixed[kind.slot] = upload;
    } else {
      const overflowType: LibraryDocType =
        kind.slot === 0
          ? "pr-card"
          : kind.slot === 1
            ? "dp-remarks"
            : kind.slot === 2
              ? "crz-remarks"
              : kind.slot === 3
                ? "power-of-attorney"
                : kind.slot === 4
                  ? "assessment-department"
                  : kind.slot === 5
                    ? "airport-authority-of-india"
                    : "property-tax-bill";
      extraDocs.push(createExtraSlot(overflowType, upload));
    }
  }

  for (const upload of leftoverFixed) {
    const emptySlot = fixed.findIndex((slot) => !slot);
    if (emptySlot === -1) {
      extraDocs.push(createExtraSlot("pr-card", upload));
    } else {
      fixed[emptySlot] = upload;
    }
  }

  return {
    fixed: normalizeFixedUploads(fixed),
    extraDocs,
  };
}

function loadExtraDocSlots(): ExtraDocSlot[] {
  const savedDocs = loadDraft<ExtraDocSlot[]>(
    DRAFT_PROJECT_LIBRARY_EXTRA_DOCS_KEY,
    []
  );
  if (Array.isArray(savedDocs) && savedDocs.length > 0) {
    return savedDocs
      .filter((slot) => slot?.type && isLibraryDocType(slot.type))
      .map((slot) => ({
        id: slot.id || createId(),
        type: slot.type,
        upload: slot.upload,
      }));
  }

  const extraPr = loadDraft<{ id?: string; upload?: UploadRecord }[]>(
    DRAFT_PROJECT_LIBRARY_EXTRA_PR_KEY,
    []
  );
  const dp = loadDraft<DpAttachments>(
    DRAFT_PROJECT_LIBRARY_DP_ATTACHMENTS_KEY,
    {}
  );
  const migrated: ExtraDocSlot[] = [];
  if (Array.isArray(extraPr)) {
    for (const slot of extraPr) {
      if (!slot?.upload) continue;
      migrated.push({
        id: slot.id || createId(),
        type: "pr-card",
        upload: slot.upload,
      });
    }
  }
  if (dp?.map) {
    migrated.push({
      id: "legacy-dp-map",
      type: "dp-remarks-map",
      upload: dp.map,
    });
  }
  if (dp?.rl) {
    migrated.push({
      id: "legacy-dp-rl",
      type: "dp-remarks-rl",
      upload: dp.rl,
    });
  }
  return migrated;
}

function extrasOfType(slots: ExtraDocSlot[], type: LibraryDocType): ExtraDocSlot[] {
  return slots.filter((slot) => slot.type === type && slot.upload);
}

function persistExtraDocs(slots: ExtraDocSlot[]) {
  saveDraft(DRAFT_PROJECT_LIBRARY_EXTRA_DOCS_KEY, slots);
  saveDraft(
    DRAFT_PROJECT_LIBRARY_EXTRA_PR_KEY,
    extrasOfType(slots, "pr-card")
  );
  const maps = extrasOfType(slots, "dp-remarks-map");
  const rls = extrasOfType(slots, "dp-remarks-rl");
  saveDraft(DRAFT_PROJECT_LIBRARY_DP_ATTACHMENTS_KEY, {
    ...(maps[0]?.upload ? { map: maps[0].upload } : {}),
    ...(rls[0]?.upload ? { rl: rls[0].upload } : {}),
  });
}

function isLibraryDocType(value: string): value is LibraryDocType {
  return (LIBRARY_ALLOWED_TYPES as string[]).includes(value);
}

function effectiveType(item: StagingItem): LibraryDocType | null {
  return item.overrideType ?? item.detectedType;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Normalize filename for duplicate checks (case-insensitive). */
function fileIdentityKey(name: string): string {
  return name.trim().toLowerCase();
}

function makeUploadRecord(file: File, pathStem: string): UploadRecord {
  const extension = file.name.split(".").pop() || "pdf";
  return {
    id: createId(),
    name: file.name,
    url: URL.createObjectURL(file),
    uploadedAt: new Date().toISOString(),
    path: `${pathStem}.${extension}`,
  };
}

type DocumentRowProps = {
  serial: string;
  label: string;
  upload?: UploadRecord;
  isReadOnlyMode: boolean;
  onPreview: () => void;
  onDelete?: () => void;
};

function AttachedSummaryRow({
  serial,
  label,
  upload,
  isReadOnlyMode,
  onPreview,
  onDelete,
}: DocumentRowProps) {
  if (!upload) return null;
  return (
    <li className="rounded-xl border border-gray-200 bg-white px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-gray-900">
            {upload.name}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Detected as {label}
            {serial ? ` · ${serial}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onPreview}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-brand-blue shadow-sm hover:bg-gray-50"
            aria-label="Preview document"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M5 4h9l5 5v11H5z" />
              <path d="M9 12h6" />
              <path d="M9 16h3" />
            </svg>
          </button>
          {!isReadOnlyMode && onDelete ? (
            <button
              type="button"
              onClick={onDelete}
              className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
              aria-label={`Delete ${upload.name}`}
            >
              Delete
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export default function ProjectLibraryPage() {
  const searchParams = useSearchParams();
  const isReadOnlyMode = searchParams.get("mode") === "readonly";
  const { isEditMode, isLoading, projectData } = useProjectData();
  const { showAlert } = useDashboardAlertModal();
  const { setSlot: setSectionSaveSlot } = useSectionSaveSlot();
  const { isExtracting, runExtraction } = useProjectLibraryExtraction();
  const [uploads, setUploads] = useState<(UploadRecord | undefined)[]>(() =>
    normalizeFixedUploads(
      loadDraft<(UploadRecord | undefined)[]>(
        "draft-project-library-uploads",
        Array(MAX_FILES).fill(undefined)
      )
    )
  );
  const [extraDocs, setExtraDocs] = useState<ExtraDocSlot[]>(() =>
    loadExtraDocSlots()
  );
  const [staging, setStaging] = useState<StagingItem[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string | undefined>(
    undefined
  );
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);

  const markLibraryDirty = () => {
    clearPageSaved("saved-project-library");
    clearPageSaved("saved-project-library-files");
    setIsSaved(false);
  };

  useEffect(() => {
    if (isLoading) return;

    let cancelled = false;

    void (async () => {
      if (isEditMode && projectData) {
        const projectId = projectData.id as string | undefined;
        const uploadsData = ((projectData.project_library || {}).uploads ||
          []) as UploadRecord[];
        if (uploadsData.length > 0) {
          const healed = uploadsData.map((u) =>
            withDurableLibraryUrl(projectId, u)
          );
          const { fixed, extraDocs: nextExtras } = splitServerUploads(healed);
          if (cancelled) return;
          setUploads(fixed);
          setExtraDocs(nextExtras);
          saveDraft("draft-project-library-uploads", fixed);
          persistExtraDocs(nextExtras);
          const attachedCount =
            fixed.filter(Boolean).length + nextExtras.filter((s) => s.upload).length;
          if (attachedCount >= 1) {
            markPageSaved("saved-project-library");
            saveDraft("saved-project-library-files", { count: attachedCount });
            setIsSaved(true);
          } else {
            markLibraryDirty();
          }
          // Persist URL heals in the background — don't block first paint.
          const needsHeal = healed.some(
            (u, i) => u.url !== (uploadsData[i]?.url || "")
          );
          if (needsHeal && projectId) {
            void supabase
              .from("projects")
              .update({ project_library: { uploads: healed } })
              .eq("id", projectId)
              .then(({ error: healError }) => {
                if (healError) {
                  console.error(
                    "Failed to heal project_library blob URLs:",
                    healError
                  );
                }
              });
          }
          return;
        }
      }

      const draft = loadDraft<(UploadRecord | undefined)[]>(
        "draft-project-library-uploads",
        Array(MAX_FILES).fill(undefined)
      );
      const reconciled = normalizeFixedUploads(
        await reconcileFixedLibraryUploads(draft, MAX_FILES)
      );
      if (cancelled) return;

      const attached = reconciled.filter(Boolean).length;
      const extras = loadExtraDocSlots();
      const extraAttached = extras.filter((s) => s.upload).length;
      const totalLocal = attached + extraAttached;
      const flagged = isPageSaved("saved-project-library");
      const verified = loadDraft<{ count?: number } | null>(
        "saved-project-library-files",
        null
      );
      const fullySaved =
        flagged && totalLocal >= 1 && typeof verified?.count === "number" && verified.count >= 1;

      // Drop unsaved leftover PDFs so preview/list don't show stale files.
      if (!fullySaved) {
        for (let i = 0; i < MAX_FILES; i++) {
          // eslint-disable-next-line no-await-in-loop
          await deleteProjectLibraryFile(i);
        }
        for (const slot of extras) {
          // eslint-disable-next-line no-await-in-loop
          await deleteExtraLibraryDoc(slot.id);
        }
        await clearAllExtraDpAttachments();
        if (cancelled) return;
        setUploads(normalizeFixedUploads([]));
        setExtraDocs([]);
        saveDraft("draft-project-library-uploads", normalizeFixedUploads([]));
        persistExtraDocs([]);
        markLibraryDirty();
        return;
      }

      setUploads(reconciled);
      setExtraDocs(extras);
      saveDraft("draft-project-library-uploads", reconciled);
      persistExtraDocs(extras);
      setIsSaved(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [isEditMode, isLoading, projectData]);

  const closePreview = () => {
    setPreviewOpen(false);
    if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    setPreviewBlobUrl(null);
    setPreviewUrl(null);
    setPreviewTitle(undefined);
  };

  const openPreview = async (
    title: string,
    loadBlob: () => Promise<{ blob: Blob } | null | undefined>,
    fallbackUrl?: string,
    libraryPath?: string
  ) => {
    setPreviewTitle(title);
    try {
      const local = await loadBlob();
      if (local?.blob && local.blob.size > 0) {
        if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
        const freshUrl = URL.createObjectURL(local.blob);
        setPreviewBlobUrl(freshUrl);
        setPreviewUrl(freshUrl);
        setPreviewOpen(true);
        return;
      }
    } catch (e) {
      console.error("Failed to load local file for preview:", e);
    }

    // Bucket is private — prefer signed/download via storage path over public URL.
    const projectId = projectData?.id as string | undefined;
    const path = libraryPath?.trim();
    if (projectId && path) {
      try {
        const resolved = await downloadProjectLibraryPreviewUrl(projectId, path);
        if (resolved) {
          if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
          if (resolved.startsWith("blob:")) {
            setPreviewBlobUrl(resolved);
          } else {
            setPreviewBlobUrl(null);
          }
          setPreviewUrl(resolved);
          setPreviewOpen(true);
          return;
        }
      } catch (e) {
        console.error("Failed to resolve library storage preview:", e);
      }
    }

    // Durable http(s) only; never reuse stale draft blob: URLs.
    if (isDurableLibraryUrl(fallbackUrl)) {
      setPreviewBlobUrl(null);
      setPreviewUrl(fallbackUrl!);
      setPreviewOpen(true);
      return;
    }

    showAlert({
      title: "Preview unavailable",
      message: "No document file is available to preview. Upload the PDFs again.",
    });
  };

  const applyAssignedFiles = async (
    items: Array<{ file: File; type: LibraryDocType }>
  ): Promise<{
    error: string | null;
    extraSlotIds: string[];
    fixedIndexes: number[];
    nextFixed: (UploadRecord | undefined)[];
    nextExtra: ExtraDocSlot[];
  }> => {
    const emptyAssign = {
      extraSlotIds: [] as string[],
      fixedIndexes: [] as number[],
      nextFixed: [] as (UploadRecord | undefined)[],
      nextExtra: [] as ExtraDocSlot[],
    };

    if (items.length < 1) {
      return { error: "Add at least one document to save.", ...emptyAssign };
    }

    const nextFixed = normalizeFixedUploads([...uploads]);
    const nextExtra = [...extraDocs];
    const newExtraSlotIds: string[] = [];
    const newFixedIndexes: number[] = [];
    const attachedNames = new Set<string>();
    for (const upload of nextFixed) {
      if (upload?.name) attachedNames.add(fileIdentityKey(upload.name));
    }
    for (const slot of nextExtra) {
      if (slot.upload?.name) {
        attachedNames.add(fileIdentityKey(slot.upload.name));
      }
    }

    let addedCount = 0;
    for (const { file, type } of items) {
      const nameKey = fileIdentityKey(file.name);
      if (attachedNames.has(nameKey)) {
        continue;
      }

      const slotIndex = FIXED_TYPE_TO_SLOT[type];
      if (slotIndex !== undefined && !nextFixed[slotIndex]) {
        // eslint-disable-next-line no-await-in-loop
        await saveProjectLibraryFile(slotIndex, file);
        nextFixed[slotIndex] = makeUploadRecord(
          file,
          projectLibraryFixedRelativeStem(slotIndex)
        );
        newFixedIndexes.push(slotIndex);
        attachedNames.add(nameKey);
        addedCount += 1;
        continue;
      }

      const slot = createExtraSlot(type);
      // eslint-disable-next-line no-await-in-loop
      await saveExtraLibraryDoc(slot.id, file, type);
      nextExtra.push({
        ...slot,
        upload: makeUploadRecord(
          file,
          projectLibraryExtraRelativeStem(type, slot.id.slice(0, 8))
        ),
      });
      newExtraSlotIds.push(slot.id);
      attachedNames.add(nameKey);
      addedCount += 1;
    }

    if (addedCount === 0) {
      return {
        error: "This document is already added. Choose a different file.",
        ...emptyAssign,
      };
    }

    setUploads(nextFixed);
    setExtraDocs(nextExtra);
    markLibraryDirty();
    return {
      error: null,
      extraSlotIds: newExtraSlotIds,
      fixedIndexes: newFixedIndexes,
      nextFixed,
      nextExtra,
    };
  };

  const detectAndAssign = async (
    items: StagingItem[]
  ): Promise<{
    ok: boolean;
    extraSlotIds: string[];
    fixedIndexes: number[];
    nextFixed: (UploadRecord | undefined)[];
    nextExtra: ExtraDocSlot[];
  }> => {
    const typed = items
      .map((item) => {
        const type = effectiveType(item);
        return type ? { file: item.file, type } : null;
      })
      .filter(Boolean) as Array<{ file: File; type: LibraryDocType }>;

    if (typed.length !== items.length) {
      setDetectError(
        "Could not detect every document. Set the type manually for unknown files, then try again."
      );
      return {
        ok: false,
        extraSlotIds: [],
        fixedIndexes: [],
        nextFixed: [],
        nextExtra: [],
      };
    }

    const { error, extraSlotIds, fixedIndexes, nextFixed, nextExtra } =
      await applyAssignedFiles(typed);
    if (error) {
      setDetectError(error);
      return {
        ok: false,
        extraSlotIds: [],
        fixedIndexes: [],
        nextFixed: [],
        nextExtra: [],
      };
    }
    setDetectError(null);
    return { ok: true, extraSlotIds, fixedIndexes, nextFixed, nextExtra };
  };

  const classifyStagingItems = async (
    items: StagingItem[]
  ): Promise<StagingItem[] | null> => {
    setIsDetecting(true);
    setDetectError(null);
    setStaging((prev) =>
      prev.map((item) =>
        items.some((i) => i.id === item.id)
          ? { ...item, loading: true, error: null }
          : item
      )
    );

    try {
      const outcomes = await Promise.all(
        items.map(async (item) => {
          if (item.overrideType) {
            return {
              id: item.id,
              detectedType: item.overrideType,
              error: null as string | null,
            };
          }
          try {
            const result = await classifyDocumentFile(
              item.file,
              LIBRARY_ALLOWED_TYPES as DocumentType[]
            );
            if (!isLibraryDocType(result.documentType)) {
              return {
                id: item.id,
                detectedType: null,
                error:
                  "Could not identify this document. Choose the type manually.",
              };
            }
            return {
              id: item.id,
              detectedType: result.documentType,
              error: null as string | null,
            };
          } catch (err) {
            return {
              id: item.id,
              detectedType: null as LibraryDocType | null,
              error:
                err instanceof Error ? err.message : "Classification failed.",
            };
          }
        })
      );

      const nextStaging = items.map((item) => {
        const outcome = outcomes.find((o) => o.id === item.id);
        if (!outcome) {
          return { ...item, loading: false, error: "Classification failed." };
        }
        return {
          ...item,
          loading: false,
          detectedType: outcome.detectedType ?? item.detectedType,
          error: outcome.error,
        };
      });
      setStaging(nextStaging);

      if (outcomes.some((o) => o.error)) {
        setDetectError(
          "Some documents could not be identified. Set the type manually, then try Save again."
        );
        return null;
      }

      return nextStaging;
    } finally {
      setIsDetecting(false);
    }
  };

  const addFiles = (fileList: FileList | File[]) => {
    if (isReadOnlyMode) return;
    const incoming = Array.from(fileList).filter((file) =>
      ACCEPTED_TYPES.some((type) => file.name.toLowerCase().endsWith(type))
    );

    if (incoming.length === 0) {
      showAlert({
        title: "Invalid file type",
        message: "Only PDF files are supported.",
      });
      return;
    }

    const existingKeys = new Set<string>();
    for (const upload of uploads) {
      if (upload?.name) existingKeys.add(fileIdentityKey(upload.name));
    }
    for (const slot of extraDocs) {
      if (slot.upload?.name) {
        existingKeys.add(fileIdentityKey(slot.upload.name));
      }
    }
    for (const item of staging) {
      existingKeys.add(fileIdentityKey(item.file.name));
    }

    const uniqueIncoming: File[] = [];
    const duplicateNames: string[] = [];

    for (const file of incoming) {
      const nameKey = fileIdentityKey(file.name);
      if (existingKeys.has(nameKey)) {
        duplicateNames.push(file.name);
        continue;
      }
      existingKeys.add(nameKey);
      uniqueIncoming.push(file);
    }

    if (duplicateNames.length > 0) {
      const uniqueDupes = [...new Set(duplicateNames)];
      showAlert({
        title: "Duplicate document",
        message:
          uniqueDupes.length === 1
            ? `"${uniqueDupes[0]}" is already added. Choose a different file.`
            : `These files are already added and were skipped: ${uniqueDupes.join(", ")}.`,
      });
    }

    if (uniqueIncoming.length === 0) return;

    const nextItems: StagingItem[] = uniqueIncoming.map((file) => ({
      id: createId(),
      file,
      detectedType: null,
      overrideType: null,
      loading: false,
      error: null,
    }));

    setStaging((prev) => [...prev, ...nextItems]);
    setDetectError(null);
    markLibraryDirty();
  };

  const handleTypeOverride = (id: string, nextType: LibraryDocType | "") => {
    setStaging((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              overrideType: nextType || null,
              error: null,
            }
          : item
      )
    );
    setDetectError(null);
  };

  const removeStagingItem = (id: string) => {
    setStaging((prev) => prev.filter((item) => item.id !== id));
    setDetectError(null);
    markLibraryDirty();
  };

  const removeFixedUpload = async (index: number) => {
    if (isReadOnlyMode) return;
    await deleteProjectLibraryFile(index);
    setUploads((prev) => {
      const next = [...prev];
      next[index] = undefined;
      const normalized = normalizeFixedUploads(next);
      saveDraft("draft-project-library-uploads", normalized);
      return normalized;
    });
    markLibraryDirty();
  };

  const removeExtraDoc = async (slotId: string) => {
    if (isReadOnlyMode) return;
    await deleteExtraLibraryDoc(slotId);
    setExtraDocs((prev) => {
      const next = prev.filter((slot) => slot.id !== slotId);
      persistExtraDocs(next);
      return next;
    });
    markLibraryDirty();
  };

  const attachedExtraCount = extraDocs.filter((s) => s.upload).length;
  const totalAttached = uploads.filter(Boolean).length + attachedExtraCount;
  const showSavedButton =
    isSaved &&
    isPageSaved("saved-project-library") &&
    staging.length === 0;

  const sectionSaveBusy = isExtracting || isDetecting;
  const sectionSaveLabel = isDetecting
    ? "Detecting…"
    : isExtracting
      ? "Saving & extracting…"
      : showSavedButton
        ? "Section saved"
        : "Save section";

  useEffect(() => {
    // If every attachment was removed after a non-empty save, mark dirty again.
    // Empty Go ahead (count 0) must stay saved.
    if (totalAttached >= 1 || !isSaved) return;
    const savedMeta = loadDraft("saved-project-library-files", {
      count: 0,
    }) as { count?: number };
    if ((savedMeta.count ?? 0) > 0) {
      markLibraryDirty();
    }
  }, [totalAttached, isSaved]);

  const handleSave = async () => {
    if (isReadOnlyMode || isExtracting || isDetecting) return;

    let working = staging;
    let savedFixed = uploads;
    let savedExtra = extraDocs;

    if (working.length > 0) {
      const needsClassify = working.some(
        (item) => !effectiveType(item) || item.error
      );
      if (needsClassify) {
        const classified = await classifyStagingItems(working);
        if (!classified) return;
        working = classified;
      }

      const assigned = await detectAndAssign(working);
      if (!assigned.ok) return;
      savedFixed = assigned.nextFixed;
      savedExtra = assigned.nextExtra;
      setStaging([]);
    }

    /*
     * Count from UI metadata (not IndexedDB alone). Edit Project hydrates uploads
     * from the DB without local blobs — after delete+Save the remaining cards still
     * have upload records but empty IndexedDB, which falsely tripped "upload at least one".
     */
    const attachedMetaCount =
      savedFixed.filter(Boolean).length +
      savedExtra.filter((s) => s.upload).length;
    if (attachedMetaCount < 1) {
      showAlert({
        title: "Project library",
        message:
          "Upload at least one document (PR / PRC card, D.P. Remarks letter / Map Plan / Road Line Plan, C.R.Z. Remarks, or Power of Attorney).",
      });
      return;
    }

    // Edit mode: pull missing IndexedDB blobs from Storage, then re-extract ALL remaining.
    const projectId = projectData?.id as string | undefined;
    await ensureLocalLibraryBlobsForExtraction(projectId, savedFixed, savedExtra);

    const fixedIndexesForExtraction = savedFixed
      .map((upload, index) => (upload ? index : -1))
      .filter((index) => index >= 0);
    const extraJobsForExtraction = savedExtra
      .filter(
        (s) =>
          s.upload && EXTRACTABLE_EXTRA_TYPES.includes(s.type)
      )
      .map((s) => ({ id: s.id, type: s.type }));

    const outcome = await runExtraction({
      fixedIndexes: fixedIndexesForExtraction,
      extraDocs: extraJobsForExtraction,
    });

    if (outcome.primaryPrFailed) {
      const failureLines = outcome.failures
        .filter((f) => f.label === "Primary PR / PRC" || f.error)
        .map((f) => {
          if (f.error) return `${f.label}: ${f.error}`;
          const fields = (f.missingFields ?? [])
            .map((field) => getFieldLabel(field))
            .join(", ");
          return `${f.label}: missing ${fields || "required fields"}`;
        });
      showAlert({
        title: "Extraction failed",
        message:
          failureLines.length > 0
            ? `Could not extract the primary PR / PRC card. Please review the document and try again.\n\n${failureLines.join("\n")}`
            : "Could not extract the primary PR / PRC card. Please review the document and try again.",
      });
      return;
    }

    // Reject save if any additional PR / PRC card failed validation.
    const prExtraFailures = outcome.failures.filter(
      (f) => f.label === "Additional PR / PRC"
    );
    if (prExtraFailures.length > 0) {
      const lines = prExtraFailures.map((f) => {
        if (f.error) return `${f.fileName}: ${f.error}`;
        const fields = (f.missingFields ?? [])
          .map((field) => getFieldLabel(field))
          .join(", ");
        return `${f.fileName}: missing ${fields || "required fields"}`;
      });
      showAlert({
        title: "PR / PRC validation failed",
        message: `One or more files detected as PR / PRC cards could not be verified. Remove or replace them, then try again.\n\n${lines.join("\n")}`,
      });
      return;
    }

    if (outcome.autofill) {
      await loadPlotCsCtsMapping();
      applyProjectAutofillDrafts(outcome.autofill);

      /*
       * Edit Project: persist library-owned Save Plot keys (CTS + DigiSatbara date)
       * immediately so Document Checklist {{DATE_OF_PRC}} / CTS resolve without a
       * separate Property Details save. Includes draft projects — checklist reads DB.
       */
      if (isEditMode && projectId) {
        const userId =
          typeof window !== "undefined"
            ? window.localStorage.getItem("consultantId")
            : null;
        const existingSavePlot =
          (projectData?.save_plot_details as Record<string, unknown> | undefined) ||
          {};
        const draftSavePlot =
          (loadDraft("draft-project-details-save-plot", {}) as Record<
            string,
            unknown
          >) || {};
        const mergedSavePlot = {
          ...existingSavePlot,
          ...draftSavePlot,
          ...(outcome.autofill.savePlot || {}),
        };
        if (userId) {
          try {
            const {
              data: { session },
            } = await supabase.auth.getSession();
            const headers: HeadersInit = { "Content-Type": "application/json" };
            if (session?.access_token) {
              headers.Authorization = `Bearer ${session.access_token}`;
            }
            const res = await fetch(`/api/projects/${projectId}`, {
              method: "PUT",
              headers,
              body: JSON.stringify({
                user_id: userId,
                save_plot_details: mergedSavePlot,
              }),
            });
            if (!res.ok) {
              console.error(
                "Failed to persist save_plot_details after library autofill:",
                await res.text()
              );
            }
          } catch (err) {
            console.error(
              "Failed to persist save_plot_details after library autofill:",
              err
            );
          }
        }
      }
    }

    // Attach Valid-up-to as expiryDate on Airport Authority of India upload objects.
    const aaiExtractions = outcome.extractions.filter(
      (e) => e.documentType === "airport-authority-of-india"
    );
    if (aaiExtractions.length > 0) {
      const nextFixed = [...savedFixed];
      let nextExtra = savedExtra.map((slot) => ({ ...slot }));
      for (const extraction of aaiExtractions) {
        const expiryDate = normalizeExpiryDate(extraction.extracted.validUpTo);
        if (!expiryDate) continue;
        if (
          typeof extraction.fixedIndex === "number" &&
          nextFixed[extraction.fixedIndex]
        ) {
          nextFixed[extraction.fixedIndex] = {
            ...nextFixed[extraction.fixedIndex]!,
            expiryDate,
          };
          continue;
        }
        if (extraction.extraSlotId) {
          nextExtra = nextExtra.map((slot) =>
            slot.id === extraction.extraSlotId && slot.upload
              ? { ...slot, upload: { ...slot.upload, expiryDate } }
              : slot
          );
        }
      }
      savedFixed = nextFixed;
      savedExtra = nextExtra;
      setUploads(normalizeFixedUploads(nextFixed));
      setExtraDocs(nextExtra);
      persistExtraDocs(nextExtra);
      saveDraft("draft-project-library-uploads", nextFixed);
    }

    const snapshot: LibrarySnapshot = {
      fixed: savedFixed,
      extraPr: extrasOfType(savedExtra, "pr-card"),
      extraDocs: savedExtra,
      dpAttachments: {
        ...(extrasOfType(savedExtra, "dp-remarks-map")[0]?.upload
          ? { map: extrasOfType(savedExtra, "dp-remarks-map")[0].upload }
          : {}),
        ...(extrasOfType(savedExtra, "dp-remarks-rl")[0]?.upload
          ? { rl: extrasOfType(savedExtra, "dp-remarks-rl")[0].upload }
          : {}),
      },
    };
    const finalCount =
      savedFixed.filter(Boolean).length +
      savedExtra.filter((s) => s.upload).length;
    markPageSaved("saved-project-library");
    saveDraft("saved-project-library-files", { count: finalCount });
    saveDraft("dirty-project-library", false);
    saveDraft("saved-project-library-snapshot", snapshot);
    setIsSaved(true);

    const optionalFailures = outcome.failures.filter(
      (f) =>
        f.label !== "Primary PR / PRC" && f.label !== "Additional PR / PRC"
    );
    const extraCount = savedExtra.filter((s) => s.upload).length;
    let message =
      "Documents saved. Area Details, Project Details, and Applicant pre-filled — please review.";
    if (extraCount > 0) {
      message = `Project library saved with ${extraCount} additional file${extraCount === 1 ? "" : "s"}. Area Details, Project Details, and Applicant pre-filled — please review.`;
    }
    if (optionalFailures.length > 0) {
      const lines = optionalFailures.map((f) => {
        if (f.error) return `${f.label}: ${f.error}`;
        const fields = (f.missingFields ?? [])
          .map((field) => getFieldLabel(field))
          .join(", ");
        return `${f.label}: partial extraction (${fields || "some fields missing"})`;
      });
      message = `${message}\n\nSome documents had extraction issues:\n${lines.join("\n")}`;
    }

    showAlert({
      title: "Project library",
      message,
    });
  };

  /** Mark Project Library complete without OpenRouter classify/extract/autofill. */
  const handleGoAhead = async () => {
    if (isReadOnlyMode || isExtracting || isDetecting) return;

    let savedFixed = uploads;
    let savedExtra = extraDocs;

    // Assign only staging files that already have a type; drop the rest (no AI).
    const typedStaging = staging.filter((item) => effectiveType(item));
    if (typedStaging.length > 0) {
      const cleared = typedStaging.map((item) => ({
        ...item,
        error: null as string | null,
        loading: false,
      }));
      const assigned = await detectAndAssign(cleared);
      if (assigned.ok) {
        savedFixed = assigned.nextFixed;
        savedExtra = assigned.nextExtra;
      }
    }
    setStaging([]);
    setDetectError(null);

    const snapshot: LibrarySnapshot = {
      fixed: savedFixed,
      extraPr: extrasOfType(savedExtra, "pr-card"),
      extraDocs: savedExtra,
      dpAttachments: {
        ...(extrasOfType(savedExtra, "dp-remarks-map")[0]?.upload
          ? { map: extrasOfType(savedExtra, "dp-remarks-map")[0].upload }
          : {}),
        ...(extrasOfType(savedExtra, "dp-remarks-rl")[0]?.upload
          ? { rl: extrasOfType(savedExtra, "dp-remarks-rl")[0].upload }
          : {}),
      },
    };
    const finalCount =
      savedFixed.filter(Boolean).length +
      savedExtra.filter((s) => s.upload).length;
    markPageSaved("saved-project-library");
    saveDraft("saved-project-library-files", { count: finalCount });
    saveDraft("dirty-project-library", false);
    saveDraft("saved-project-library-snapshot", snapshot);
    setIsSaved(true);

    showAlert({
      title: "Project library",
      message:
        "Continued without AI extraction. Area, Project, and Applicant details were not pre-filled — please enter them manually.",
    });
  };

  useEffect(() => {
    saveDraft("draft-project-library-uploads", uploads);
  }, [uploads]);

  useEffect(() => {
    persistExtraDocs(extraDocs);
  }, [extraDocs]);

  useEffect(() => {
    if (isReadOnlyMode) {
      setSectionSaveSlot(null);
      return;
    }
    setSectionSaveSlot({
      onSave: handleSave,
      label: sectionSaveLabel,
      saved: showSavedButton,
      disabled: sectionSaveBusy,
      onGoAhead: handleGoAhead,
      goAheadLabel: "Go ahead",
      goAheadDisabled: sectionSaveBusy,
    });
    return () => setSectionSaveSlot(null);
  }, [
    isReadOnlyMode,
    sectionSaveLabel,
    showSavedButton,
    sectionSaveBusy,
    setSectionSaveSlot,
    staging,
    uploads,
    extraDocs,
  ]);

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
    <div
      className={`pb-2 space-y-5 ${
        isReadOnlyMode
          ? "[&_input]:cursor-not-allowed [&_textarea]:cursor-not-allowed [&_select]:cursor-not-allowed"
          : ""
      }`}
    >
      <DocumentPreviewModal
        open={previewOpen && Boolean(previewUrl)}
        onClose={closePreview}
        fileUrl={previewUrl}
        title={previewTitle}
      />

      <div>
        <div className="mb-5">
          <p className="max-w-xl text-sm text-gray-500">
            Upload any documents you have — all types are optional. We’ll detect
            each type (PR / PRC, D.P. Remarks letter / Map Plan / Road Line Plan,
            C.R.Z. Remarks, Power of Attorney). You can add multiple files of
            each type.
          </p>
        </div>

        {!isReadOnlyMode && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files?.length) {
                addFiles(e.dataTransfer.files);
              }
            }}
            className={`mb-4 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
              dragOver
                ? "border-brand-blue bg-blue-50/60"
                : "border-gray-200 bg-gray-50/80 hover:border-gray-300"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES.join(",")}
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  addFiles(e.target.files);
                }
                e.target.value = "";
              }}
            />
            <p className="text-sm font-medium text-gray-800">
              Drop PDFs here, or{" "}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-brand-blue underline-offset-2 hover:underline"
              >
                browse
              </button>
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Add files one by one or several at once. Types are optional — upload
              what you have. Multiple files of each type are allowed.
              {staging.length > 0 ? ` (${staging.length} selected)` : ""}
            </p>
          </div>
        )}

        {(detectError || staging.some((s) => s.error)) && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {detectError ??
              "Could not identify this document. Choose the type manually."}
          </div>
        )}

        {totalAttached > 0 && (
          <ul className="mb-4 space-y-3">
            <AttachedSummaryRow
              serial="1"
              label={DOCUMENT_NAMES[0]}
              upload={uploads[0]}
              isReadOnlyMode={isReadOnlyMode}
              onPreview={() =>
                void openPreview(
                  DOCUMENT_NAMES[0] || uploads[0]?.name || "Document 1",
                  () => getProjectLibraryFile(0),
                  uploads[0]?.url,
                  uploads[0]?.path
                )
              }
              onDelete={() => void removeFixedUpload(0)}
            />
            {extrasOfType(extraDocs, "pr-card").map((slot, slotIndex) => (
              <AttachedSummaryRow
                key={slot.id}
                serial={`1.${slotIndex + 1}`}
                label={EXTRA_LABEL_BY_TYPE[slot.type]}
                upload={slot.upload}
                isReadOnlyMode={isReadOnlyMode}
                onPreview={() =>
                  void openPreview(
                    `${EXTRA_LABEL_BY_TYPE[slot.type]} ${slotIndex + 1}`,
                    () => getExtraLibraryDoc(slot.id),
                    slot.upload?.url,
                    slot.upload?.path
                  )
                }
                onDelete={() => void removeExtraDoc(slot.id)}
              />
            ))}
            <AttachedSummaryRow
              serial="2"
              label={DOCUMENT_NAMES[1]}
              upload={uploads[1]}
              isReadOnlyMode={isReadOnlyMode}
              onPreview={() =>
                void openPreview(
                  DOCUMENT_NAMES[1] || uploads[1]?.name || "Document 2",
                  () => getProjectLibraryFile(1),
                  uploads[1]?.url,
                  uploads[1]?.path
                )
              }
              onDelete={() => void removeFixedUpload(1)}
            />
            {(() => {
              const dpExtras = [
                ...extrasOfType(extraDocs, "dp-remarks"),
                ...extrasOfType(extraDocs, "dp-remarks-map"),
                ...extrasOfType(extraDocs, "dp-remarks-rl"),
              ];
              return dpExtras.map((slot, slotIndex) => (
                <AttachedSummaryRow
                  key={slot.id}
                  serial={`2.${slotIndex + 1}`}
                  label={EXTRA_LABEL_BY_TYPE[slot.type]}
                  upload={slot.upload}
                  isReadOnlyMode={isReadOnlyMode}
                  onPreview={() =>
                    void openPreview(
                      `${EXTRA_LABEL_BY_TYPE[slot.type]} ${slotIndex + 1}`,
                      () => getExtraLibraryDoc(slot.id),
                      slot.upload?.url,
                      slot.upload?.path
                    )
                  }
                  onDelete={() => void removeExtraDoc(slot.id)}
                />
              ));
            })()}
            {uploads[2] || extrasOfType(extraDocs, "crz-remarks").length > 0 ? (
              <>
                <AttachedSummaryRow
                  key="fixed-2"
                  serial="3"
                  label={DOCUMENT_NAMES[2]}
                  upload={uploads[2]}
                  isReadOnlyMode={isReadOnlyMode}
                  onPreview={() =>
                    void openPreview(
                      DOCUMENT_NAMES[2] || uploads[2]?.name || "Document 3",
                  () => getProjectLibraryFile(2),
                  uploads[2]?.url,
                  uploads[2]?.path
                )
                  }
                  onDelete={() => void removeFixedUpload(2)}
                />
                {extrasOfType(extraDocs, "crz-remarks").map((slot, slotIndex) => (
                  <AttachedSummaryRow
                    key={slot.id}
                    serial={`3.${slotIndex + 1}`}
                    label={EXTRA_LABEL_BY_TYPE[slot.type]}
                    upload={slot.upload}
                    isReadOnlyMode={isReadOnlyMode}
                    onPreview={() =>
                      void openPreview(
                        `${EXTRA_LABEL_BY_TYPE[slot.type]} ${slotIndex + 1}`,
                        () => getExtraLibraryDoc(slot.id),
                        slot.upload?.url,
                        slot.upload?.path
                      )
                    }
                    onDelete={() => void removeExtraDoc(slot.id)}
                  />
                ))}
              </>
            ) : null}
            {uploads[3] || extrasOfType(extraDocs, "power-of-attorney").length > 0 ? (
              <>
                <AttachedSummaryRow
                  key="fixed-3"
                  serial="4"
                  label={DOCUMENT_NAMES[3]}
                  upload={uploads[3]}
                  isReadOnlyMode={isReadOnlyMode}
                  onPreview={() =>
                    void openPreview(
                      DOCUMENT_NAMES[3] || uploads[3]?.name || "Document 4",
                  () => getProjectLibraryFile(3),
                  uploads[3]?.url,
                  uploads[3]?.path
                )
                  }
                  onDelete={() => void removeFixedUpload(3)}
                />
                {extrasOfType(extraDocs, "power-of-attorney").map((slot, slotIndex) => (
                  <AttachedSummaryRow
                    key={slot.id}
                    serial={`4.${slotIndex + 1}`}
                    label={EXTRA_LABEL_BY_TYPE[slot.type]}
                    upload={slot.upload}
                    isReadOnlyMode={isReadOnlyMode}
                    onPreview={() =>
                      void openPreview(
                        `${EXTRA_LABEL_BY_TYPE[slot.type]} ${slotIndex + 1}`,
                        () => getExtraLibraryDoc(slot.id),
                        slot.upload?.url,
                        slot.upload?.path
                      )
                    }
                    onDelete={() => void removeExtraDoc(slot.id)}
                  />
                ))}
              </>
            ) : null}
            {uploads[4] ||
            extrasOfType(extraDocs, "assessment-department").length > 0 ? (
              <>
                <AttachedSummaryRow
                  key="fixed-4"
                  serial="5"
                  label={DOCUMENT_NAMES[4]}
                  upload={uploads[4]}
                  isReadOnlyMode={isReadOnlyMode}
                  onPreview={() =>
                    void openPreview(
                      DOCUMENT_NAMES[4] || uploads[4]?.name || "Document 5",
                  () => getProjectLibraryFile(4),
                  uploads[4]?.url,
                  uploads[4]?.path
                )
                  }
                  onDelete={() => void removeFixedUpload(4)}
                />
                {extrasOfType(extraDocs, "assessment-department").map(
                  (slot, slotIndex) => (
                    <AttachedSummaryRow
                      key={slot.id}
                      serial={`5.${slotIndex + 1}`}
                      label={EXTRA_LABEL_BY_TYPE[slot.type]}
                      upload={slot.upload}
                      isReadOnlyMode={isReadOnlyMode}
                      onPreview={() =>
                        void openPreview(
                          `${EXTRA_LABEL_BY_TYPE[slot.type]} ${slotIndex + 1}`,
                          () => getExtraLibraryDoc(slot.id),
                          slot.upload?.url,
                          slot.upload?.path
                        )
                      }
                      onDelete={() => void removeExtraDoc(slot.id)}
                    />
                  )
                )}
              </>
            ) : null}
            {uploads[5] ||
            extrasOfType(extraDocs, "airport-authority-of-india").length > 0 ? (
              <>
                <AttachedSummaryRow
                  key="fixed-5"
                  serial="6"
                  label={DOCUMENT_NAMES[5]}
                  upload={uploads[5]}
                  isReadOnlyMode={isReadOnlyMode}
                  onPreview={() =>
                    void openPreview(
                      DOCUMENT_NAMES[5] || uploads[5]?.name || "Document 6",
                  () => getProjectLibraryFile(5),
                  uploads[5]?.url,
                  uploads[5]?.path
                )
                  }
                  onDelete={() => void removeFixedUpload(5)}
                />
                {extrasOfType(extraDocs, "airport-authority-of-india").map(
                  (slot, slotIndex) => (
                    <AttachedSummaryRow
                      key={slot.id}
                      serial={`6.${slotIndex + 1}`}
                      label={EXTRA_LABEL_BY_TYPE[slot.type]}
                      upload={slot.upload}
                      isReadOnlyMode={isReadOnlyMode}
                      onPreview={() =>
                        void openPreview(
                          `${EXTRA_LABEL_BY_TYPE[slot.type]} ${slotIndex + 1}`,
                          () => getExtraLibraryDoc(slot.id),
                          slot.upload?.url,
                          slot.upload?.path
                        )
                      }
                      onDelete={() => void removeExtraDoc(slot.id)}
                    />
                  )
                )}
              </>
            ) : null}
            {uploads[6] ||
            extrasOfType(extraDocs, "property-tax-bill").length > 0 ? (
              <>
                <AttachedSummaryRow
                  key="fixed-6"
                  serial="7"
                  label={DOCUMENT_NAMES[6]}
                  upload={uploads[6]}
                  isReadOnlyMode={isReadOnlyMode}
                  onPreview={() =>
                    void openPreview(
                      DOCUMENT_NAMES[6] || uploads[6]?.name || "Document 7",
                  () => getProjectLibraryFile(6),
                  uploads[6]?.url,
                  uploads[6]?.path
                )
                  }
                  onDelete={() => void removeFixedUpload(6)}
                />
                {extrasOfType(extraDocs, "property-tax-bill").map(
                  (slot, slotIndex) => (
                    <AttachedSummaryRow
                      key={slot.id}
                      serial={`7.${slotIndex + 1}`}
                      label={EXTRA_LABEL_BY_TYPE[slot.type]}
                      upload={slot.upload}
                      isReadOnlyMode={isReadOnlyMode}
                      onPreview={() =>
                        void openPreview(
                          `${EXTRA_LABEL_BY_TYPE[slot.type]} ${slotIndex + 1}`,
                          () => getExtraLibraryDoc(slot.id),
                          slot.upload?.url,
                          slot.upload?.path
                        )
                      }
                      onDelete={() => void removeExtraDoc(slot.id)}
                    />
                  )
                )}
              </>
            ) : null}
          </ul>
        )}

        {staging.length > 0 && (
          <ul className="mb-4 space-y-3">
            {[...staging]
              .sort((a, b) => Number(Boolean(b.error)) - Number(Boolean(a.error)))
              .map((item) => {
              const type = effectiveType(item);
              return (
                <li
                  key={item.id}
                  className={`rounded-xl border bg-white px-4 py-3 ${
                    item.error
                      ? "border-red-300 ring-1 ring-red-100"
                      : "border-gray-200"
                  }`}
                >
                  {item.error && (
                    <p className="mb-2 text-xs font-medium text-red-700">
                      {item.error}
                    </p>
                  )}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate text-sm font-medium text-gray-900">
                        {item.file.name}
                      </p>
                      <p className="text-xs text-gray-500">
                        {formatFileSize(item.file.size)}
                        {item.loading ? " · Detecting…" : ""}
                        {" · Pending save"}
                      </p>
                      {!item.loading && !item.error && type && (
                        <p className="text-xs text-green-700">
                          Detected as {LABEL_BY_TYPE[type]}
                          {item.overrideType ? " (manual)" : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <select
                        value={item.overrideType ?? item.detectedType ?? ""}
                        disabled={item.loading || isDetecting || isExtracting}
                        onChange={(e) => {
                          const value = e.target.value;
                          handleTypeOverride(
                            item.id,
                            isLibraryDocType(value) ? value : ""
                          );
                        }}
                        className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-900 outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/20"
                        aria-label={`Document type for ${item.file.name}`}
                      >
                        <option value="">
                          {item.loading ? "Detecting…" : "Set type…"}
                        </option>
                        <option value="pr-card">{LABEL_BY_TYPE["pr-card"]}</option>
                        <optgroup label="D.P. Remarks">
                          {DP_TYPE_OPTIONS.map((docType) => (
                            <option key={docType} value={docType}>
                              {LABEL_BY_TYPE[docType]}
                            </option>
                          ))}
                        </optgroup>
                        <option value="crz-remarks">
                          {LABEL_BY_TYPE["crz-remarks"]}
                        </option>
                        <option value="power-of-attorney">
                          {LABEL_BY_TYPE["power-of-attorney"]}
                        </option>
                        <option value="assessment-department">
                          {LABEL_BY_TYPE["assessment-department"]}
                        </option>
                        <option value="airport-authority-of-india">
                          {LABEL_BY_TYPE["airport-authority-of-india"]}
                        </option>
                        <option value="property-tax-bill">
                          {LABEL_BY_TYPE["property-tax-bill"]}
                        </option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          void openPreview(item.file.name, async () => ({
                            blob: item.file,
                          }))
                        }
                        className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-brand-blue hover:bg-gray-50"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStagingItem(item.id)}
                        disabled={item.loading || isDetecting || isExtracting}
                        className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="text-sm text-gray-700">
          {totalAttached > 0 && staging.length > 0
            ? `${totalAttached} attached · ${staging.length} selected`
            : staging.length > 0
              ? `${staging.length} file${staging.length === 1 ? "" : "s"} selected`
              : `${totalAttached} file${totalAttached === 1 ? "" : "s"} attached`}
          {attachedExtraCount > 0 && (
            <span className="text-gray-500">
              {" "}
              (including {attachedExtraCount} additional file
              {attachedExtraCount === 1 ? "" : "s"})
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
