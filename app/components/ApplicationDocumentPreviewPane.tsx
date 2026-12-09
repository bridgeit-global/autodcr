"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type RefObject,
} from "react";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { useHtmlPreviewFrame } from "@/app/components/useHtmlPreviewFrame";

const ApplicationStoredPdfViewer = dynamic(() => import("./ApplicationStoredPdfViewer"), {
  ssr: false,
}) as React.ComponentType<{ fileUrl: string; expand?: boolean }>;

const IMAGE_URL_PATTERN = /\.(png|jpe?g|webp|gif|bmp)(\?|#|$)/i;

export type ApplicationDocumentPreviewPaneHandle = {
  /** Scroll the preview so the given Sr No row is visible. */
  scrollToSrNo: (srNo: number) => boolean;
};

type ApplicationDocumentPreviewPaneProps = {
  title?: string;
  htmlContent?: string | null;
  fileUrl?: string | null;
  isLoading?: boolean;
  loadError?: string | null;
  notice?: string | null;
  scrollParentRef?: RefObject<HTMLElement | null>;
  /** Click a stamped preview value (`data-letter-token`) → jump to Letter field. */
  onLetterTokenClick?: (token: string) => void;
};

function parseSrText(raw: string | null | undefined): number | null {
  const n = Number.parseInt(String(raw || "").replace(/\s+/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function stampFormGridSrAnchors(doc: Document) {
  doc.querySelectorAll("td.sr").forEach((node) => {
    const td = node as HTMLElement;
    const n = parseSrText(td.getAttribute("data-sr-no") || td.textContent);
    if (n != null) td.setAttribute("data-sr-no", String(n));
  });
}

function isUsableAnchor(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 && rect.height < 1) return false;
  // Prefer anchors that live on a rendered paged.js sheet.
  if (el.closest?.(".pagedjs_page")) return true;
  // Before paged.js finishes, allow plain form-grid cells.
  return Boolean(el.closest?.(".form-grid, .page, body"));
}

function findSrAnchor(doc: Document, srNo: number): HTMLElement | null {
  stampFormGridSrAnchors(doc);
  const scopes: ParentNode[] = [];
  const pages = doc.querySelector(".pagedjs_pages");
  if (pages) scopes.push(pages);
  scopes.push(doc);

  for (const scope of scopes) {
    const matches = Array.from(
      scope.querySelectorAll(`[data-sr-no="${srNo}"]`)
    ).filter((n): n is HTMLElement => n instanceof HTMLElement && isUsableAnchor(n));
    if (matches.length) return matches[matches.length - 1] ?? null;

    for (const node of Array.from(scope.querySelectorAll("td.sr"))) {
      if (!(node instanceof HTMLElement)) continue;
      if (parseSrText(node.textContent) !== srNo) continue;
      if (!isUsableAnchor(node)) continue;
      return node;
    }
  }
  return null;
}

const ApplicationDocumentPreviewPane = forwardRef<
  ApplicationDocumentPreviewPaneHandle,
  ApplicationDocumentPreviewPaneProps
>(function ApplicationDocumentPreviewPane(
  {
    title,
    htmlContent,
    fileUrl,
    isLoading = false,
    loadError = null,
    notice = null,
    onLetterTokenClick,
  },
  ref
) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const onLetterTokenClickRef = useRef(onLetterTokenClick);
  onLetterTokenClickRef.current = onLetterTokenClick;
  const showHtml = Boolean(htmlContent) && !fileUrl;
  useHtmlPreviewFrame(iframeRef, htmlContent, showHtml);

  useImperativeHandle(ref, () => ({
    scrollToSrNo(srNo: number) {
      if (!Number.isFinite(srNo) || srNo <= 0) return false;

      const run = (): boolean => {
        const frame = iframeRef.current;
        const doc = frame?.contentDocument;
        const win = frame?.contentWindow;
        if (!frame || !doc || !win) return false;

        // Preview iframe is viewport-sized and scrolls internally for every HTML letter.
        try {
          win.postMessage({ type: "app-scroll-to-sr", srNo }, "*");
        } catch {
          /* ignore */
        }
        const target = findSrAnchor(doc, srNo);
        if (!target) return false;
        try {
          target.scrollIntoView({
            behavior: "smooth",
            block: "start",
            inline: "nearest",
          });
        } catch {
          const page = target.closest(".pagedjs_page") as HTMLElement | null;
          const y = page?.offsetTop ?? target.offsetTop;
          win.scrollTo({ top: Math.max(0, y - 12), behavior: "smooth" });
        }
        return true;
      };

      if (run()) return true;
      window.setTimeout(() => {
        run();
      }, 150);
      window.setTimeout(() => {
        run();
      }, 400);
      return false;
    },
  }));

  useEffect(() => {
    if (!showHtml) return;
    const frame = iframeRef.current;
    if (!frame) return;

    let observer: ResizeObserver | null = null;
    frame.style.height = "";
    const syncHeight = () => {
      const doc = frame.contentDocument;
      if (!doc?.documentElement) return;
      stampFormGridSrAnchors(doc);

      const pages = doc.querySelector(".pagedjs_pages") as HTMLElement | null;
      const page = doc.querySelector(".pagedjs_page") as HTMLElement | null;

      // Fit sheet width into the pane (landscape CFO is ~297mm — without this it looks huge).
      let zoomFactor = 1;
      if (pages && page) {
        const available = Math.max(0, frame.clientWidth - 24);
        // offsetWidth stays the unscaled sheet width, so don't divide by the current zoom.
        const natural = page.offsetWidth;
        const next =
          available > 40 && natural > available + 1 ? available / natural : 1;
        const applied = pages.style.zoom || "1";
        const nextZoom = next === 1 ? "" : String(next);
        if (applied !== nextZoom && Math.abs(Number(applied || "1") - next) > 0.01) {
          pages.style.zoom = nextZoom;
        }
        zoomFactor = Number(pages.style.zoom || "1") || 1;
      }

      // All HTML previews: viewport-sized iframe + scroll inside the document.
      // Expanding the iframe to full content height with an overflow-hidden parent
      // left letters (prerequisites, fee letters, etc.) unable to scroll.
      frame.style.height = "100%";
      frame.style.minHeight = "32rem";
      doc.documentElement.style.setProperty("overflow-x", "hidden", "important");
      doc.documentElement.style.setProperty("overflow-y", "auto", "important");
      doc.documentElement.style.setProperty("height", "auto", "important");
      doc.documentElement.style.setProperty("max-height", "none", "important");
      if (doc.body) {
        doc.body.style.setProperty("overflow-x", "hidden", "important");
        doc.body.style.setProperty("overflow-y", "auto", "important");
        doc.body.style.setProperty("height", "auto", "important");
        doc.body.style.setProperty("max-height", "none", "important");
        /*
         * Chrome CSS zoom shrinks scrollHeight below the painted sheet, so the
         * letterhead footer on 1-page docs sits past max scroll (2-page docs still
         * show page-1 footer between sheets). Pad by the unscaled remainder.
         */
        if (pages && zoomFactor > 0 && zoomFactor < 0.999) {
          const pad = Math.ceil(pages.offsetHeight * (1 - zoomFactor)) + 32;
          doc.body.style.setProperty("padding-bottom", `${pad}px`, "important");
        } else {
          doc.body.style.removeProperty("padding-bottom");
        }
      }
      if (pages && observer) {
        try {
          observer.observe(pages);
        } catch {
          /* already observing */
        }
      }
    };
    const onPreviewClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const hit = target.closest("[data-letter-token]");
      if (!hit) return;
      const bare = (hit.getAttribute("data-letter-token") || "").trim();
      if (!bare) return;
      event.preventDefault();
      const token = bare.startsWith("{{") ? bare : `{{${bare}}}`;
      onLetterTokenClickRef.current?.(token);
    };
    const injectBridgeScript = (doc: Document) => {
      if (doc.getElementById("app-letter-token-click-bridge")) return;
      const script = doc.createElement("script");
      script.id = "app-letter-token-click-bridge";
      script.text = `(function(){
  if (window.__appLetterTokenClickBound) return;
  window.__appLetterTokenClickBound = true;
  function notify(event){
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
        window.parent.postMessage({ type: "app-letter-token-click", token: token }, "*");
      }
    } catch (err) {}
  }
  document.addEventListener("click", notify, true);
  document.addEventListener("pointerdown", notify, true);
})();`;
      (doc.head || doc.documentElement).appendChild(script);
    };
    const bindTokenClicks = (doc: Document) => {
      doc.removeEventListener("click", onPreviewClick, true);
      doc.removeEventListener("pointerdown", onPreviewClick, true);
      doc.addEventListener("click", onPreviewClick, true);
      doc.addEventListener("pointerdown", onPreviewClick, true);
      injectBridgeScript(doc);
    };
    const onParentMessage = (event: MessageEvent) => {
      if (event.data?.type === "paged-preview-ready") {
        if (event.source !== frame.contentWindow) return;
        syncHeight();
        const doc = frame.contentDocument;
        if (doc) bindTokenClicks(doc);
        return;
      }
      // Injected preview script posts this (survives paged.js better than host-only binds).
      // Do not require event.source === iframe (blob URLs are flaky across browsers).
      if (event.data?.type === "app-letter-token-click") {
        const raw = String(event.data.token || "").trim();
        if (!raw) return;
        const token = raw.startsWith("{{") ? raw : `{{${raw}}}`;
        onLetterTokenClickRef.current?.(token);
      }
    };
    const onLoad = () => {
      syncHeight();
      observer?.disconnect();
      const doc = frame.contentDocument;
      if (!doc?.documentElement) return;
      bindTokenClicks(doc);
      observer = new ResizeObserver(() => syncHeight());
      observer.observe(doc.documentElement);
      if (doc.body) observer.observe(doc.body);
      const pages = doc.querySelector(".pagedjs_pages");
      if (pages) observer.observe(pages);
    };

    window.addEventListener("message", onParentMessage);
    frame.addEventListener("load", onLoad);
    if (frame.contentDocument?.readyState === "complete" && frame.src && frame.src !== "about:blank") {
      onLoad();
    }
    return () => {
      window.removeEventListener("message", onParentMessage);
      frame.removeEventListener("load", onLoad);
      try {
        frame.contentDocument?.removeEventListener("click", onPreviewClick, true);
        frame.contentDocument?.removeEventListener("pointerdown", onPreviewClick, true);
      } catch {
        /* iframe torn down */
      }
      observer?.disconnect();
    };
  }, [showHtml, htmlContent]);

  const hasContent = Boolean(fileUrl) || Boolean(htmlContent);
  const isImagePreview = Boolean(fileUrl) && IMAGE_URL_PATTERN.test(fileUrl ?? "");

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col rounded-xl border border-gray-200 bg-gray-50">
      <div className="shrink-0 border-b border-gray-200 bg-white px-4 py-2.5">
        <h3 className="text-sm font-semibold text-gray-900">Document preview</h3>
        {title ? <p className="mt-0.5 truncate text-xs text-gray-500">{title}</p> : null}
      </div>
      <div
        ref={contentScrollRef}
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      >
        {loadError && !hasContent ? (
          <div className="flex h-full min-h-48 items-center justify-center px-6 text-center text-sm text-status-danger">
            {loadError}
          </div>
        ) : notice && !hasContent ? (
          <div className="flex h-full min-h-48 items-center justify-center px-6 text-center text-sm text-gray-500">
            {notice}
          </div>
        ) : showHtml ? (
          <iframe
            ref={iframeRef}
            title={title || "Document preview"}
            src="about:blank"
            className="block h-full min-h-[32rem] w-full min-w-0 flex-1 border-0 bg-white"
          />
        ) : fileUrl && isImagePreview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={fileUrl}
            alt={title || "Document preview"}
            className="block h-auto w-full bg-white"
          />
        ) : fileUrl ? (
          <ApplicationStoredPdfViewer fileUrl={fileUrl} expand />
        ) : !isLoading ? (
          <div className="flex h-full min-h-48 items-center justify-center px-6 text-center text-sm text-gray-500">
            Preview will appear here.
          </div>
        ) : null}
        {isLoading ? (
          <div
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-white/70"
            role="status"
            aria-live="polite"
            aria-busy="true"
          >
            <Loader2 className="h-6 w-6 animate-spin text-brand-blue" aria-hidden />
            <p className="text-sm text-gray-600">Loading preview…</p>
          </div>
        ) : null}
        {loadError && hasContent ? (
          <p className="absolute inset-x-0 bottom-0 bg-white/95 px-3 py-2 text-sm text-status-danger">
            {loadError}
          </p>
        ) : null}
      </div>
    </div>
  );
});

export default ApplicationDocumentPreviewPane;
