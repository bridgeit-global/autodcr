"use client";

import React, { useEffect, useRef, useState } from "react";
import { useHtmlPreviewFrame } from "@/app/components/useHtmlPreviewFrame";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import CustomSelect from "@/app/components/CustomSelect";
import { BTN_PRIMARY } from "@/app/utils/buttonClasses";

const ApplicationStoredPdfViewer = dynamic(() => import("./ApplicationStoredPdfViewer"), {
  ssr: false,
}) as React.ComponentType<{ fileUrl: string }>;

const IMAGE_URL_PATTERN = /\.(png|jpe?g|webp|gif|bmp)(\?|#|$)/i;

/** Open the system print dialog for a generated PDF. Returns false if print cannot start. */
function printPdfBlobUrl(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(failTimer);
      window.setTimeout(() => iframe.remove(), 60_000);
      resolve(ok);
    };
    iframe.onload = () => {
      window.setTimeout(() => {
        try {
          const frameWindow = iframe.contentWindow;
          if (!frameWindow) {
            finish(false);
            return;
          }
          frameWindow.focus();
          frameWindow.print();
          finish(true);
        } catch {
          finish(false);
        }
      }, 400);
    };
    iframe.onerror = () => finish(false);
    const failTimer = window.setTimeout(() => finish(false), 15_000);
    iframe.src = url;
    document.body.appendChild(iframe);
  });
}

type DocumentPreviewModalProps = {
  open: boolean;
  onClose: () => void;
  /** When provided, renders a PDF preview via ApplicationStoredPdfViewer. */
  fileUrl?: string | null;
  /**
   * When provided (and `fileUrl` is not), renders the HTML directly in an
   * iframe — gives crisp native text and instant load. Use this for templates
   * that have a clean HTML source (e.g. the Architect appointment letter).
   */
  htmlContent?: string | null;
  /** Optional debug: token -> resolved value map used for replacement. */
  fieldMapping?: Record<string, string | undefined> | null;
  title?: string;
  /** HTML preview only: persist generated PDF (e.g. upload + DB update). */
  onSave?: () => void | Promise<void>;
  isSaving?: boolean;
  saveDisabled?: boolean;
  /** After a successful save for this preview — shows “Saved” instead of Save. */
  saveCompleted?: boolean;
  /** When PDF is saved to storage but preview is still HTML, download from this URL. */
  storedPdfDownloadUrl?: string | null;
  /** Shown inside the modal so save errors/success are visible over the backdrop. */
  saveFeedbackError?: string | null;
  saveFeedbackSuccess?: string | null;
  /** Hide the Save / Saved toolbar control (e.g. preview-only flows). */
  hideSaveButton?: boolean;
  /** Show a loading state in the preview body while HTML/PDF is being prepared. */
  isLoading?: boolean;
  /** Error to show inside the modal when preview content could not be loaded. */
  loadError?: string | null;
  /** Neutral (non-error) message shown in place of content, e.g. “License not available.” */
  notice?: string | null;
  /** When true with `showMockSignButton`, iframe loads then mock sign + `onMockSignComplete` run once (sidebar “Sign application”). */
  autoMockSignAfterOpen?: boolean;
  /** `owner_only` = owner signature only; `owner_and_architect` = owner + second signer columns. */
  mockSignMode?: "owner_only" | "owner_and_architect";
  /** Cursive label for the second signature column (e.g. Plumber, Architect). */
  mockSecondSignLabel?: string;
  /** Cursive label for the principal signature column (Owner or Developer). */
  mockPrincipalSignLabel?: string;
  /** Show a mock “Sign” control that injects principal + a dummy signature into the HTML iframe (first client signature column). */
  showMockSignButton?: boolean;
  /** After mock sign is injected (and fonts settle), parent can persist PDF / update workflow. */
  onMockSignComplete?: () => void | Promise<void>;
  /** While parent is saving after mock sign (e.g. generating/uploading PDF). */
  mockSignBusy?: boolean;
  /** Show the Appointment / Acceptance / License document selector in the toolbar. */
  showLetterVariantSelector?: boolean;
  /** Dual-letter applications only: include the Acceptance option. */
  showAcceptanceOption?: boolean;
  /** Catalog document rows (category labels). Falls back to Appointment / Acceptance / License. */
  documentOptions?: Array<{ value: string; label: string }>;
  letterVariant?: string;
  onLetterVariantChange?: (variant: string) => void;
  letterVariantDisabled?: boolean;
};

export default function DocumentPreviewModal({
  open,
  onClose,
  fileUrl,
  htmlContent,
  fieldMapping,
  title,
  onSave,
  isSaving,
  saveDisabled,
  saveCompleted,
  storedPdfDownloadUrl,
  saveFeedbackError,
  saveFeedbackSuccess,
  hideSaveButton = false,
  isLoading = false,
  loadError = null,
  notice = null,
  autoMockSignAfterOpen = false,
  mockSignMode = "owner_only",
  mockSecondSignLabel = "Architect",
  mockPrincipalSignLabel = "Owner",
  showMockSignButton = false,
  onMockSignComplete,
  mockSignBusy = false,
  showLetterVariantSelector = false,
  showAcceptanceOption = true,
  documentOptions,
  letterVariant = "appointment",
  onLetterVariantChange,
  letterVariantDisabled = false,
}: DocumentPreviewModalProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const injectMockOwnerSignatureRef = useRef<() => Promise<void>>(async () => Promise.resolve());
  const showHtmlPreview = Boolean(open && htmlContent && !fileUrl);
  useHtmlPreviewFrame(iframeRef, htmlContent, showHtmlPreview);
  /** Sidebar auto-sign: afterInject / onMockSignComplete ran successfully once for this open+html. */
  const sidebarAutoCommitDoneRef = useRef(false);
  /** Prevents parallel afterInject when load + timer both fire. */
  const sidebarAutoAfterInjectLockRef = useRef(false);
  const [mockSignApplied, setMockSignApplied] = useState(false);
  /** Mock Sign: covers inject + fonts + parent upload until the pipeline finishes. */
  const [signPipelineBusy, setSignPipelineBusy] = useState(false);
  const [printBusy, setPrintBusy] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);

  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    else document.body.style.overflow = "auto";
    return () => {
      document.body.style.overflow = "auto";
    };
  }, [open]);

  // Grow the HTML iframe to full paged content so the modal body (overflow-auto) can scroll.
  useEffect(() => {
    if (!showHtmlPreview) return;
    const frame = iframeRef.current;
    if (!frame) return;

    let observer: ResizeObserver | null = null;
    frame.style.height = "";
    const syncHeight = () => {
      const doc = frame.contentDocument;
      if (!doc?.documentElement) return;
      const pages = doc.querySelector(".pagedjs_pages") as HTMLElement | null;
      const page = doc.querySelector(".pagedjs_page") as HTMLElement | null;
      if (pages && page) {
        const available = frame.clientWidth;
        const natural = page.offsetWidth;
        const next =
          available > 40 && natural > available + 1 ? available / natural : 1;
        const applied = pages.style.zoom || "1";
        const nextZoom = next === 1 ? "" : String(next);
        if (applied !== nextZoom && Math.abs(Number(applied || "1") - next) > 0.01) {
          pages.style.zoom = nextZoom;
        }
      }
      frame.style.height = "0px";
      const pagesLayoutH = pages
        ? Math.ceil(pages.offsetTop + pages.offsetHeight + 8)
        : 0;
      const pagesRectH = pages ? Math.ceil(pages.getBoundingClientRect().height + 8) : 0;
      const height = Math.max(
        pagesLayoutH,
        pagesRectH,
        doc.documentElement.scrollHeight,
        doc.body?.scrollHeight ?? 0,
        600
      );
      frame.style.height = `${height}px`;
      if (pages && observer) {
        try {
          observer.observe(pages);
        } catch {
          /* already observing */
        }
      }
    };
    const onPagedReady = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      if (event.data?.type !== "paged-preview-ready") return;
      syncHeight();
    };
    const onLoad = () => {
      syncHeight();
      observer?.disconnect();
      const doc = frame.contentDocument;
      if (!doc?.documentElement) return;
      observer = new ResizeObserver(() => syncHeight());
      observer.observe(doc.documentElement);
      if (doc.body) observer.observe(doc.body);
      const pages = doc.querySelector(".pagedjs_pages");
      if (pages) observer.observe(pages);
    };

    window.addEventListener("message", onPagedReady);
    frame.addEventListener("load", onLoad);
    if (
      frame.contentDocument?.readyState === "complete" &&
      frame.src &&
      frame.src !== "about:blank"
    ) {
      onLoad();
    }
    return () => {
      window.removeEventListener("message", onPagedReady);
      frame.removeEventListener("load", onLoad);
      observer?.disconnect();
    };
  }, [showHtmlPreview, htmlContent]);

  useEffect(() => {
    if (!open) {
      setMockSignApplied(false);
      setSignPipelineBusy(false);
      sidebarAutoCommitDoneRef.current = false;
      sidebarAutoAfterInjectLockRef.current = false;
      return;
    }
    if (autoMockSignAfterOpen) {
      sidebarAutoCommitDoneRef.current = false;
    }
  }, [open, htmlContent, autoMockSignAfterOpen]);

  const injectMockOwnerSignature = async () => {
    setSignPipelineBusy(true);
    try {
      const tryInject = (): boolean | "already" => {
        const doc = iframeRef.current?.contentDocument;
        if (!doc) return false;
        const fontLinkId = "preview-owner-signature-font-link";
        if (!doc.getElementById(fontLinkId)) {
          const link = doc.createElement("link");
          link.id = fontLinkId;
          link.rel = "stylesheet";
          link.href =
            "https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap";
          doc.head.appendChild(link);
        }

        const injectColumn = (
          cell: Element,
          wrapId: string,
          label: string,
          rotateDeg: string
        ): boolean | "already" => {
          if (cell.querySelector(`#${wrapId}`)) return "already";
          const signatureLine = cell.querySelector(".signature-line");
          if (!signatureLine) return false;
          const wrap = doc.createElement("div");
          wrap.id = wrapId;
          wrap.setAttribute(
            "style",
            "margin-bottom:10px;padding-bottom:2px;display:inline-block;"
          );
          wrap.innerHTML = `
        <span style="
          font-family:'Great Vibes','Segoe Script','Brush Script MT',cursive;
          font-size:clamp(28px,4.2vw,36px);
          font-weight:400;
          line-height:1.15;
          color:#0f172a;
          letter-spacing:0.02em;
          display:inline-block;
          transform:rotate(${rotateDeg});
          text-shadow:0 1px 0 rgba(255,255,255,0.6);
        ">${label}</span>
      `;
          cell.insertBefore(wrap, signatureLine);
          (signatureLine as HTMLElement).style.marginTop = "4px";
          return true;
        };

        const needOwner =
          mockSignMode === "owner_only" || mockSignMode === "owner_and_architect";
        const needSecondSigner = mockSignMode === "owner_and_architect";

        const ownerSignatureBlock = doc.querySelector(".owner-signature");
        if (ownerSignatureBlock && needOwner) {
          if (ownerSignatureBlock.querySelector("#preview-dummy-owner-sign")) {
            if (!needSecondSigner) return "already";
          } else {
            const details = ownerSignatureBlock.querySelector(
              ".owner-signature-details"
            ) as HTMLElement | null;
            if (details) {
              details.style.width = "auto";
              details.style.textAlign = "right";
            }
            (ownerSignatureBlock as HTMLElement).style.marginLeft = "auto";
            (ownerSignatureBlock as HTMLElement).style.display = "flex";
            (ownerSignatureBlock as HTMLElement).style.flexDirection = "column";
            (ownerSignatureBlock as HTMLElement).style.alignItems = "flex-end";
            const wrap = doc.createElement("div");
            wrap.id = "preview-dummy-owner-sign";
            wrap.setAttribute(
              "style",
              "display:block;text-align:right;align-self:flex-end;margin:0 0 6px;padding-bottom:2px;"
            );
            wrap.innerHTML = `
        <span style="
          font-family:'Great Vibes','Segoe Script','Brush Script MT',cursive;
          font-size:clamp(28px,4.2vw,36px);
          font-weight:400;
          line-height:1.15;
          color:#0f172a;
          letter-spacing:0.02em;
          display:inline-block;
          transform:rotate(-2deg);
          text-shadow:0 1px 0 rgba(255,255,255,0.6);
        ">${mockPrincipalSignLabel}</span>`;
            if (details) {
              ownerSignatureBlock.insertBefore(wrap, details);
            } else {
              ownerSignatureBlock.insertBefore(wrap, ownerSignatureBlock.firstChild);
            }
          }
          if (!needSecondSigner) return true;
        }

        const cells = doc.querySelectorAll(".signature-table tr td");
        const firstCell = cells[0];
        if (!firstCell && !ownerSignatureBlock) return false;

        let ownerResult: boolean | "already" = "already";
        if (needOwner && firstCell) {
          ownerResult = injectColumn(
            firstCell,
            "preview-dummy-owner-sign",
            mockPrincipalSignLabel,
            "-2deg"
          );
          if (ownerResult === false) return false;
        }

        if (needSecondSigner) {
          const secondCell = cells[1];
          if (!secondCell) return false;
          const secondResult = injectColumn(
            secondCell,
            "preview-dummy-consultant-sign",
            mockSecondSignLabel,
            "1.5deg"
          );
          if (secondResult === false) return false;
          if (secondResult === true) return true;
        }

        if (ownerResult === true) return true;
        if (
          needSecondSigner &&
          cells[1]?.querySelector("#preview-dummy-consultant-sign") &&
          (ownerResult === "already" || !needOwner)
        ) {
          return "already";
        }
        return ownerResult === "already" ? "already" : false;
      };

      const afterInject = async () => {
        if (autoMockSignAfterOpen) {
          if (sidebarAutoCommitDoneRef.current || sidebarAutoAfterInjectLockRef.current) {
            return;
          }
          sidebarAutoAfterInjectLockRef.current = true;
        }
        try {
          setMockSignApplied(true);
          const doc = iframeRef.current?.contentDocument;
          if (doc?.fonts?.ready) {
            try {
              await doc.fonts.ready;
            } catch {
              /* ignore */
            }
          }
          await new Promise<void>((r) => window.setTimeout(() => r(), 250));
          if (onMockSignComplete) {
            await onMockSignComplete();
          }
          if (autoMockSignAfterOpen) {
            sidebarAutoCommitDoneRef.current = true;
          }
        } finally {
          if (autoMockSignAfterOpen) {
            sidebarAutoAfterInjectLockRef.current = false;
          }
        }
      };

      const injected = tryInject();
      if (injected === true) {
        await afterInject();
        return;
      }
      if (injected === "already") {
        // First inject may have run from another handler; sidebar auto-sign must still persist PDF + DB.
        if (autoMockSignAfterOpen) {
          await afterInject();
        }
        return;
      }
      await new Promise<void>((resolve, reject) => {
        window.setTimeout(() => {
          void (async () => {
            try {
              const r = tryInject();
              if (r === true) await afterInject();
              else if (r === "already" && autoMockSignAfterOpen) await afterInject();
              resolve();
            } catch (e) {
              reject(e instanceof Error ? e : new Error(String(e)));
            }
          })();
        }, 400);
      });
    } finally {
      setSignPipelineBusy(false);
    }
  };

  injectMockOwnerSignatureRef.current = injectMockOwnerSignature;

  /** Sidebar “Sign application”: after iframe loads, inject mock owner + parent pipeline (no toolbar Sign). */
  useEffect(() => {
    if (
      !open ||
      !htmlContent ||
      fileUrl ||
      !showMockSignButton ||
      !autoMockSignAfterOpen ||
      mockSignApplied
    ) {
      return;
    }
    const frame = iframeRef.current;
    if (!frame) return;

    let cancelled = false;
    let fired = false;
    const runOnce = () => {
      if (cancelled || fired) return;
      fired = true;
      void injectMockOwnerSignatureRef.current();
    };

    const onLoad = () => window.setTimeout(runOnce, 80);
    frame.addEventListener("load", onLoad, { once: true });
    const fallback = window.setTimeout(runOnce, 900);

    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
      frame.removeEventListener("load", onLoad);
    };
  }, [open, htmlContent, fileUrl, showMockSignButton, autoMockSignAfterOpen, mockSignApplied]);

  const hasContent = Boolean(fileUrl) || Boolean(htmlContent);
  if (!open || (!hasContent && !isLoading && !loadError && !notice)) return null;
  if (typeof window === "undefined") return null;

  const isHtmlPreview = Boolean(htmlContent) && !fileUrl;
  const isStoredPdfPreview = Boolean(fileUrl) && !htmlContent;
  /** Licenses may be uploaded as images; pdf.js cannot render those. */
  const isImagePreview = Boolean(fileUrl) && IMAGE_URL_PATTERN.test(fileUrl ?? "");
  // Live HTML preview: Download must use the stored URL for the selected letter only.
  // Preferring `fileUrl` here re-downloads a leftover appointment blob after switching
  // the Document dropdown to Acceptance (or the reverse).
  const downloadPdfUrl = htmlContent
    ? storedPdfDownloadUrl ?? null
    : fileUrl ?? storedPdfDownloadUrl ?? null;
  const showDownloadPdf = Boolean(downloadPdfUrl);
  // Compact (w-fit) only when real preview content is present. Loading/error
  // without content must use the full modal width or the dialog collapses to a thin strip.
  const useCompactPreviewLayout =
    hasContent && (isHtmlPreview || isStoredPdfPreview);
  const saveUiBusy = Boolean(isSaving);
  const previewReloadBusy = Boolean(isLoading && hasContent);

  const handleCloseAll = () => {
    if (saveUiBusy) return;
    onClose();
  };

  const handlePrint = () => {
    const html = htmlContent?.trim();
    if (!html || printBusy) return;
    setPrintBusy(true);
    setPrintError(null);
    void (async () => {
      try {
        // Browser iframe print defaults to portrait and places A4 landscape
        // sheets on the top of the page. Chromium PDF keeps the CSS page size.
        const response = await fetch("/api/application-preview-pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ html }),
        });
        const contentType = response.headers.get("content-type") || "";
        if (!response.ok || !contentType.includes("application/pdf")) {
          throw new Error("PDF print failed");
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        // Print the Chromium PDF so page size stays A4 landscape. Printing the
        // HTML iframe lets the browser dialog rewrite those pages onto portrait.
        const printed = await printPdfBlobUrl(url);
        if (!printed) {
          const base = (title || "document").replace(/\s*Preview\s*$/i, "").trim() || "document";
          const slug = base.replace(/[^\w\s-]/g, "").replace(/\s+/g, "_") || "document";
          const link = document.createElement("a");
          link.href = url;
          link.download = `${slug}.pdf`;
          document.body.appendChild(link);
          link.click();
          link.remove();
        }
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch {
        setPrintError("Could not prepare the print PDF. Try Print / Save as PDF again.");
      } finally {
        setPrintBusy(false);
      }
    })();
  };

  const deriveStoredPdfDownloadName = (): string => {
    const url = downloadPdfUrl;
    const fallbackExt = isImagePreview ? "" : ".pdf";
    if (url) {
      try {
        const pathname = new URL(url).pathname;
        const base = pathname.split("/").pop();
        const lower = base?.toLowerCase() ?? "";
        if (lower.endsWith(".pdf") || IMAGE_URL_PATTERN.test(lower)) {
          return base?.split("?")[0] ?? `document${fallbackExt}`;
        }
      } catch {
        /* ignore */
      }
    }
    if (title?.trim()) {
      const slug = title
        .trim()
        .replace(/[^\w\s-]/g, "")
        .replace(/\s+/g, "_");
      if (slug) return `${slug}${fallbackExt}`;
    }
    return `document${fallbackExt}`;
  };

  /** Download the stored PDF bytes — preserves DSC signatures (print/save-as-PDF does not). */
  const handleDownloadStoredPdf = async () => {
    if (!downloadPdfUrl) return;
    try {
      const res = await fetch(downloadPdfUrl);
      if (!res.ok) throw new Error("Could not load the saved PDF.");
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = blobUrl;
      anchor.download = deriveStoredPdfDownloadName();
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 0);
    } catch {
      window.open(downloadPdfUrl, "_blank", "noopener,noreferrer");
    }
  };

  const modalContent = (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[9999] flex justify-center items-start bg-black/50 p-4 pt-10"
          onClick={handleCloseAll}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className={
              useCompactPreviewLayout
                ? "bg-white w-fit max-w-[calc(100vw-2rem)] rounded-2xl shadow-2xl relative max-h-[90vh] flex flex-col overflow-hidden border border-gray-200"
                : "bg-white w-full max-w-5xl rounded-2xl shadow-2xl relative max-h-[90vh] flex flex-col overflow-hidden border border-gray-200"
            }
            onClick={(e) => e.stopPropagation()}
            initial={{ y: -20, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -20, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2 }}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200 bg-white">
              <div className="text-sm font-semibold text-gray-900 truncate">
                {title || "Document Preview"}
              </div>
              <div className="flex items-center gap-2">
                {showLetterVariantSelector && onLetterVariantChange && (
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <span className="whitespace-nowrap">Document</span>
                    <div className="min-w-[11rem] w-[min(24rem,calc(100vw-8rem))]">
                      <CustomSelect
                        value={letterVariant}
                        onChange={onLetterVariantChange}
                        disabled={letterVariantDisabled || saveUiBusy}
                        aria-label="Document type"
                        options={
                          documentOptions && documentOptions.length > 0
                            ? documentOptions
                            : [
                                { value: "appointment", label: "Appointment" },
                                ...(showAcceptanceOption
                                  ? [{ value: "acceptance", label: "Acceptance" }]
                                  : []),
                                { value: "license", label: "License" },
                              ]
                        }
                      />
                    </div>
                  </label>
                )}
                {showDownloadPdf && (
                  <button
                    onClick={() => void handleDownloadStoredPdf()}
                    disabled={saveUiBusy}
                    className={`h-9 px-3 rounded-lg text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50 disabled:pointer-events-none ${BTN_PRIMARY}`}
                    aria-label={
                      isImagePreview ? "Download document" : "Download saved PDF"
                    }
                    type="button"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    {isImagePreview ? "Download" : "Download PDF"}
                  </button>
                )}
                {htmlContent && !fileUrl && !showDownloadPdf && (
                  <button
                    onClick={handlePrint}
                    disabled={saveUiBusy || printBusy}
                    className={`h-9 px-3 rounded-lg text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50 disabled:pointer-events-none ${BTN_PRIMARY}`}
                    aria-label="Print or save as PDF"
                    type="button"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="6 9 6 2 18 2 18 9" />
                      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                      <rect x="6" y="14" width="12" height="8" />
                    </svg>
                    {printBusy ? "Preparing PDF…" : "Print / Save as PDF"}
                  </button>
                )}
                {printError && (
                  <span className="text-xs text-red-600 max-w-[220px] leading-snug">{printError}</span>
                )}
                {htmlContent && !fileUrl && onSave && !hideSaveButton && (
                  <button
                    onClick={() => {
                      if (saveCompleted || isSaving || saveDisabled) return;
                      void onSave();
                    }}
                    disabled={saveDisabled || isSaving || Boolean(saveCompleted) || signPipelineBusy}
                    className={
                      saveCompleted && !isSaving
                        ? "h-9 px-3 rounded-lg border border-emerald-500 bg-emerald-50 text-emerald-800 text-sm font-semibold flex items-center gap-1.5 cursor-default"
                        : "h-9 px-3 rounded-lg border border-blue-600 bg-white hover:bg-blue-50 text-blue-700 text-sm font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:pointer-events-none"
                    }
                    aria-label={
                      saveCompleted && !isSaving
                        ? "Application PDF saved to project"
                        : "Save PDF to project"
                    }
                    type="button"
                  >
                    {isSaving ? (
                      "Saving…"
                    ) : saveCompleted ? (
                      <>
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        Saved
                      </>
                    ) : (
                      <>
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                          <polyline points="17 21 17 13 7 13 7 21" />
                          <polyline points="7 3 7 8 15 8" />
                        </svg>
                        Save
                      </>
                    )}
                  </button>
                )}
                <button
                  onClick={handleCloseAll}
                  disabled={saveUiBusy}
                  className="h-9 w-9 rounded-lg hover:bg-gray-100 text-gray-700 transition-colors flex items-center justify-center disabled:opacity-40 disabled:pointer-events-none"
                  aria-label="Close preview"
                  type="button"
                >
                  <span className="text-2xl leading-none">×</span>
                </button>
              </div>
            </div>
            {(saveFeedbackError || saveFeedbackSuccess) && (
              <div className="px-5 py-2 border-b border-gray-200 bg-white shrink-0">
                {saveFeedbackError ? (
                  <p className="text-sm text-red-600">{saveFeedbackError}</p>
                ) : (
                  <p className="text-sm text-emerald-700">{saveFeedbackSuccess}</p>
                )}
              </div>
            )}

            <div className="flex-1 overflow-auto p-3 bg-gray-50">
              {isLoading && !hasContent ? (
                <div className="flex min-h-[600px] w-full items-center justify-center text-sm text-gray-500">
                  Loading preview…
                </div>
              ) : loadError ? (
                <div className="flex min-h-[600px] w-full items-center justify-center px-6 text-center text-sm text-red-600">
                  {loadError}
                </div>
              ) : notice && !hasContent ? (
                <div className="flex min-h-[600px] w-full items-center justify-center px-6 text-center text-sm text-gray-500">
                  {notice}
                </div>
              ) : htmlContent && !fileUrl ? (
                <div className="flex justify-center">
                  <div
                    className="rounded-xl bg-white border border-gray-200 overflow-hidden"
                    style={{
                      width:
                        htmlContent.includes("page-landscape") ||
                        htmlContent.includes("form-grid")
                          ? "min(1120px, calc(100vw - 2rem))"
                          : "min(800px, calc(100vw - 2rem))",
                      minHeight: "600px",
                    }}
                  >
                    <iframe
                      ref={iframeRef}
                      title={title || "Document Preview"}
                      src="about:blank"
                      className="block w-full bg-white border-0"
                      style={{ height: "600px", minHeight: "600px" }}
                    />
                  </div>
                </div>
              ) : fileUrl ? (
                <div className="flex justify-center">
                  <div
                    className="rounded-xl bg-white border border-gray-200 overflow-hidden"
                    style={{ width: "min(800px, calc(100vw - 2rem))", minHeight: "600px" }}
                  >
                    {isImagePreview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={fileUrl}
                        alt={title || "Document Preview"}
                        className="block h-auto w-full"
                      />
                    ) : (
                      <ApplicationStoredPdfViewer fileUrl={fileUrl} />
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            {(saveUiBusy || previewReloadBusy) && (
              <div
                className="absolute inset-0 z-[70] flex flex-col items-center justify-center rounded-2xl bg-white/90"
                role="status"
                aria-live="polite"
                aria-busy="true"
              >
                <div
                  className="h-10 w-10 rounded-full border-[3px] border-blue-600 border-t-transparent animate-spin"
                  aria-hidden
                />
                <p className="mt-4 text-sm font-semibold text-gray-900">
                  {saveUiBusy
                    ? isSaving
                      ? "Saving PDF…"
                      : "Preparing signature…"
                    : "Loading preview…"}
                </p>
                <p className="mt-1 max-w-[240px] text-center text-xs text-gray-500">
                  {saveUiBusy
                    ? "Generating and uploading — this can take a moment"
                    : "Switching letter type"}
                </p>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      {createPortal(modalContent, document.body)}
    </>
  );
}
