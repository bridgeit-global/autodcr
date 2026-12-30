import { NextRequest, NextResponse } from "next/server";
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";
import { existsSync } from "node:fs";
import { access, mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** PDF + Paged.js can exceed the default 10s on Vercel Hobby; Pro allows up to 300. */
export const maxDuration = 60;

type PdfRenderItem = {
  html?: string;
  templateType?: string;
};

type RequestBody = {
  html?: string;
  templateType?: string;
  /** Render multiple letters in one browser session (faster than separate POSTs). */
  renders?: PdfRenderItem[];
  /** Launch Chromium once so the next save/sign is faster (no PDF returned). */
  warmup?: boolean;
};

const isLambdaLikeRuntime = Boolean(process.env.VERCEL || process.env.AWS_REGION);

/** Puppeteer default launch timeout (30s) is too low on slow Macs / cold starts. */
const BROWSER_LAUNCH_TIMEOUT_MS = 120_000;

function localChromeCandidates(): string[] {
  const fromEnv = process.env.PUPPETEER_EXECUTABLE_PATH?.trim();
  if (process.platform === "darwin") {
    return [
      fromEnv,
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    ].filter((value): value is string => Boolean(value));
  }
  return [
    fromEnv,
    "/usr/bin/google-chrome-stable",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter((value): value is string => Boolean(value));
}

/** Where @sparticuz/chromium keeps chromium.br (must ship with the serverless bundle). */
function resolveChromiumBinDir(): string {
  const candidates = [
    path.join(process.cwd(), "node_modules/@sparticuz/chromium/bin"),
    path.join(process.cwd(), ".next/server/node_modules/@sparticuz/chromium/bin"),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, "chromium.br"))) return dir;
  }
  throw new Error(
    `Chromium binaries not found (checked: ${candidates.join(", ")}). ` +
      "Ensure next.config outputFileTracingIncludes bundles @sparticuz/chromium and redeploy."
  );
}

/** One decompression at a time — parallel calls on a warm instance can cause spawn ETXTBSY. */
let serverChromiumPathPromise: Promise<string> | null = null;

async function resolveServerChromiumPath(): Promise<string> {
  if (!serverChromiumPathPromise) {
    serverChromiumPathPromise = (async () => {
      chromium.setGraphicsMode = false;
      return chromium.executablePath(resolveChromiumBinDir());
    })();
  }
  return serverChromiumPathPromise;
}

async function pickLocalExecutablePath(): Promise<string> {
  for (const candidate of localChromeCandidates()) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // try next local candidate
    }
  }

  throw new Error(
    "No Chrome/Chromium found for PDF generation. Install Google Chrome or set PUPPETEER_EXECUTABLE_PATH in .env.local to your browser executable."
  );
}

async function pickExecutablePath(): Promise<string> {
  if (isLambdaLikeRuntime) {
    return resolveServerChromiumPath();
  }
  return pickLocalExecutablePath();
}

function formatPdfRenderError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (/ENOSPC|no space left on device/i.test(msg)) {
    return "PDF generation failed: your disk is full. Free some space and try again.";
  }
  if (/Waiting for selector.*pagedjs_page/i.test(msg)) {
    return (
      "PDF layout timed out while preparing the letter pages. Try Save again; " +
      "if it persists, check your network (Paged.js loads from CDN) or refresh the page."
    );
  }
  if (/WS endpoint URL/i.test(msg)) {
    return (
      "PDF generation could not start the browser (timed out). " +
      "Install Google Chrome, set PUPPETEER_EXECUTABLE_PATH in .env.local if Chrome is non-standard, " +
      "and ensure you have free disk space."
    );
  }
  if (/No Chrome\/Chromium found/i.test(msg)) {
    return msg;
  }
  return msg;
}

/** Prefer workspace `.puppeteer-*` when OS temp is on a full volume. */
async function createBrowserUserDataDir(): Promise<string | undefined> {
  const bases = [
    path.join(process.cwd(), ".puppeteer-profiles"),
    os.tmpdir(),
  ];
  for (const base of bases) {
    try {
      await mkdir(base, { recursive: true });
      return await mkdtemp(path.join(base, "run-"));
    } catch {
      continue;
    }
  }
  return undefined;
}

function pickLaunchArgs(): string[] {
  if (isLambdaLikeRuntime) {
    return chromium.args;
  }
  return ["--no-sandbox", "--disable-setuid-sandbox"];
}

/** `networkidle0` often never settles (fonts/CDN keep-alives) → 30s “Navigation timeout”. */
const PDF_CONTENT_WAIT = { waitUntil: "load" as const, timeout: 120_000 };

/** Slim doc has no scripts — DOM ready is enough; fonts finish via `fonts.ready`. */
const PDF_SLIM_WAIT = { waitUntil: "domcontentloaded" as const, timeout: 120_000 };

async function waitFontsAndRasterSettle(page: import("puppeteer-core").Page): Promise<void> {
  const fontBudgetMs = isLambdaLikeRuntime ? 900 : 450;
  await page.evaluate(async (budgetMs) => {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise<void>((r) => setTimeout(() => r(), budgetMs)),
      ]);
    } catch {
      /* ignore */
    }
  }, fontBudgetMs);
  await new Promise<void>((r) => setTimeout(() => r(), isLambdaLikeRuntime ? 80 : 40));
}

/** Letterhead uses CSS background-image on `.pagedjs_page` — not in `document.images`; preload before print. */
async function waitCssBackgroundImagesLoaded(
  page: import("puppeteer-core").Page
): Promise<void> {
  const failures = await page.evaluate(async (assetTimeoutMs) => {
    type BgEntry = { src: string; isLetterhead: boolean };
    const entries: BgEntry[] = [];
    const seen = new Set<string>();

    document.querySelectorAll("*").forEach((el) => {
      const bg = getComputedStyle(el).backgroundImage;
      if (!bg || bg === "none") return;
      const m = bg.match(/url\(\s*["']?([^"')]+)["']?\s*\)/);
      const src = m?.[1]?.trim();
      if (!src || seen.has(src)) return;
      seen.add(src);
      const onPagebox =
        el.classList.contains("pagedjs_pagebox") ||
        Boolean(el.closest?.(".pagedjs_pagebox"));
      // Remote/data backgrounds on the first pagebox are the letterhead paint target.
      const isLetterhead = onPagebox && /^(https?:|data:image)/i.test(src);
      entries.push({ src, isLetterhead });
    });

    const failed: string[] = [];
    await Promise.all(
      entries.map(
        ({ src, isLetterhead }) =>
          new Promise<void>((resolve) => {
            let settled = false;
            const finish = (ok: boolean) => {
              if (settled) return;
              settled = true;
              if (!ok && isLetterhead) failed.push(src.slice(0, 120));
              resolve();
            };
            const img = new Image();
            const timer = window.setTimeout(() => finish(false), assetTimeoutMs);
            const succeed = () => {
              window.clearTimeout(timer);
              if (img.complete && img.naturalWidth > 0) {
                finish(true);
                return;
              }
              finish(false);
            };
            img.onload = () => {
              if (typeof img.decode === "function") {
                img.decode().then(succeed).catch(() => finish(false));
              } else {
                succeed();
              }
            };
            img.onerror = () => {
              window.clearTimeout(timer);
              finish(false);
            };
            img.src = src;
            if (img.complete && img.naturalWidth > 0) {
              if (typeof img.decode === "function") {
                img.decode().then(succeed).catch(() => finish(false));
              } else {
                succeed();
              }
            }
          })
      )
    );
    return failed;
  }, ASSET_LOAD_TIMEOUT_MS);

  if (failures.length > 0) {
    console.warn(
      "[application-preview-pdf] letterhead/background image not ready before PDF:",
      failures
    );
  }
  await new Promise<void>((r) => setTimeout(() => r(), isLambdaLikeRuntime ? 60 : 40));
}

async function waitImgElementsLoaded(page: import("puppeteer-core").Page): Promise<void> {
  await page.evaluate(async (assetTimeoutMs) => {
    await Promise.all(
      Array.from(document.images).map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete && img.naturalWidth > 0) {
              resolve();
              return;
            }
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
            window.setTimeout(() => resolve(), assetTimeoutMs);
          })
      )
    );
  }, ASSET_LOAD_TIMEOUT_MS);
}

async function waitNextPaintFrames(page: import("puppeteer-core").Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      })
  );
}

/** One browser launch at a time — parallel saves on a full/slow disk caused spawn failures. */
let pdfRenderChain: Promise<unknown> = Promise.resolve();

export async function POST(request: NextRequest) {
  return new Promise<NextResponse>((resolve) => {
    pdfRenderChain = pdfRenderChain
      .then(() => renderPreviewPdf(request))
      .then(resolve)
      .catch((error: unknown) => {
        const message = formatPdfRenderError(error);
        resolve(NextResponse.json({ error: message }, { status: 500 }));
      });
  });
}

/** Vercel caps function duration (often 60s Pro / 10s Hobby); keep Paged.js wait within budget. */
const PAGEDJS_LAYOUT_TIMEOUT_MS = isLambdaLikeRuntime ? 22_000 : 60_000;
const ASSET_LOAD_TIMEOUT_MS = isLambdaLikeRuntime ? 6_000 : 12_000;

async function waitForLetterLayoutReady(
  page: import("puppeteer-core").Page
): Promise<"pagedjs" | "preview-sheet" | "none"> {
  try {
    await page.waitForFunction(
      () =>
        document.querySelector(".pagedjs_page") !== null ||
        document.querySelector(".preview-sheet") !== null,
      { timeout: PAGEDJS_LAYOUT_TIMEOUT_MS }
    );
  } catch {
    return "none";
  }
  // Letterhead paint + footer CSS re-inject run after Paged.js preview(); wait so
  // slim-HTML extraction keeps the gold-bar background on the first pagebox.
  try {
    await page.waitForFunction(
      () =>
        document.querySelector(".preview-sheet") !== null ||
        document.documentElement.getAttribute("data-letterhead-ready") === "1",
      { timeout: Math.min(12_000, PAGEDJS_LAYOUT_TIMEOUT_MS) }
    );
  } catch {
    // Proceed with whatever layout exists — better a PDF than a hard failure.
  }
  const mode = await page.evaluate(() => {
    if (document.querySelector(".pagedjs_page")) return "pagedjs";
    if (document.querySelector(".preview-sheet")) return "preview-sheet";
    return "none";
  });
  return mode as "pagedjs" | "preview-sheet" | "none";
}

async function htmlToPdfBuffer(
  page: import("puppeteer-core").Page,
  html: string
): Promise<Uint8Array> {
  const pdfContentBase =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_URL?.trim() ? `https://${process.env.VERCEL_URL.trim()}` : "") ||
    "http://127.0.0.1:3000";
  await page.setContent(html, {
    ...PDF_CONTENT_WAIT,
    // Load /pagedjs/paged.polyfill.js from the running app instead of unpkg (saves 10–20s).
    url: pdfContentBase,
  } as Parameters<typeof page.setContent>[1]);

  const hasPagedScript = html.includes("paged.polyfill.js");
  if (hasPagedScript) {
    const layout = await waitForLetterLayoutReady(page);
    if (layout === "none") {
      console.warn(
        "[application-preview-pdf] Paged.js layout not ready in time; printing document as loaded."
      );
    } else if (layout === "preview-sheet") {
      // Plumber-style preview sheets — no .pagedjs_page to extract.
    } else {
    const slimHtml = await page.evaluate(() => {
      const pagesRoot = document.querySelector(".pagedjs_pages");
      if (!pagesRoot) return null;

      const headPieces: string[] = [];
      document.head.querySelectorAll('meta[charset], meta[name="viewport"]').forEach((n) => {
        headPieces.push(n.outerHTML);
      });
      document.head.querySelectorAll('link[rel="preconnect"]').forEach((n) => {
        headPieces.push(n.outerHTML);
      });
      document.head.querySelectorAll('link[rel="stylesheet"]').forEach((n) => {
        headPieces.push(n.outerHTML);
      });
      document.head.querySelectorAll("style").forEach((n) => {
        headPieces.push(n.outerHTML);
      });

      const headHtml = headPieces.join("");
      const pageTotal =
        document.documentElement.getAttribute("data-app-page-total") ||
        String(document.querySelectorAll(".pagedjs_page").length);
      return `<!DOCTYPE html><html data-app-page-total="${pageTotal}"><head><meta charset="utf-8">${headHtml}</head><body style="margin:0;padding:0;background:#ffffff">${pagesRoot.outerHTML}</body></html>`;
    });

    if (slimHtml) {
      await page.setContent(slimHtml, PDF_SLIM_WAIT);
      // Slim HTML is already paginated — skip a second full Paged.js wait (saves ~20s on Vercel).
      await waitFontsAndRasterSettle(page);
    } else {
      await page.evaluate(() => {
        const pagesRoot = document.querySelector(".pagedjs_pages");
        const body = document.body;
        if (!pagesRoot || !body) return;
        const keepTags = new Set(["SCRIPT", "STYLE", "LINK", "NOSCRIPT"]);
        Array.from(body.children).forEach((child) => {
          if (keepTags.has(child.tagName)) return;
          if (child === pagesRoot || child.contains(pagesRoot)) return;
          child.remove();
        });
        document.querySelectorAll(".WordSection1, main.page").forEach((el) => {
          if (!el.closest(".pagedjs_page")) el.remove();
        });
      });
    }
    }
  }

  await page.emulateMediaType("print");
  // Preview chrome is applied with inline !important (gap/padding/borders) and
  // otherwise spills into blank PDF pages. Clear it after print media is on.
  // Slim-HTML reload drops window helpers, so always strip via DOM here.
  await page.evaluate(() => {
    const pagesWrap = document.querySelector(".pagedjs_pages");
    if (pagesWrap instanceof HTMLElement) {
      pagesWrap.style.setProperty("display", "block", "important");
      pagesWrap.style.setProperty("flex-direction", "column", "important");
      pagesWrap.style.setProperty("align-items", "stretch", "important");
      pagesWrap.style.setProperty("gap", "0", "important");
      pagesWrap.style.setProperty("padding", "0", "important");
      pagesWrap.style.setProperty("margin", "0", "important");
      pagesWrap.style.setProperty("background-color", "#ffffff", "important");
      pagesWrap.style.setProperty("zoom", "1", "important");
    }
    document.querySelectorAll(".pagedjs_page").forEach((page) => {
      if (!(page instanceof HTMLElement)) return;
      page.style.setProperty("margin", "0", "important");
      page.style.setProperty("border", "none", "important");
      page.style.setProperty("border-radius", "0", "important");
      page.style.setProperty("box-shadow", "none", "important");
      page.style.setProperty("overflow", "hidden", "important");
      page.style.setProperty("outline", "none", "important");
    });
    document
      .querySelectorAll(".pagedjs_sheet, .pagedjs_pagebox, .pagedjs_area")
      .forEach((node) => {
        if (node instanceof HTMLElement) {
          node.style.setProperty("overflow", "hidden", "important");
        }
      });
    /* Page # lives in bottom margin boxes — do not clip them (overflow:hidden on
       pagebox/area was dropping “Page X of Y” from Chromium PDF). */
    document
      .querySelectorAll(
        [
          ".pagedjs_margin-bottom",
          ".pagedjs_margin-bottom-left",
          ".pagedjs_margin-bottom-center",
          ".pagedjs_margin-bottom-right",
          ".pagedjs_margin-bottom-left-corner",
          ".pagedjs_margin-bottom-right-corner",
          ".pagedjs_margin-bottom-left-corner-holder",
          ".pagedjs_margin-bottom-right-corner-holder",
        ].join(", ")
      )
      .forEach((node) => {
        if (node instanceof HTMLElement) {
          node.style.setProperty("overflow", "visible", "important");
        }
      });
    /* Slim reload drops CONDITIONAL_APPLICATION_PAGE_NUMBERS_FN — re-show when Y > 1. */
    const pageCount = document.querySelectorAll(".pagedjs_page").length;
    const attrTotal = Number(
      document.documentElement.getAttribute("data-app-page-total") || "0"
    );
    const total = Math.max(pageCount, attrTotal);
    document.documentElement.setAttribute("data-app-page-total", String(total));
    const formGrid = Boolean(document.querySelector(".form-grid"));
    const hide = total <= 1 && !formGrid;
    document
      .querySelectorAll(".pagedjs_margin-bottom-center, .pagedjs_margin-bottom-right")
      .forEach((box) => {
        if (!(box instanceof HTMLElement)) return;
        if (hide) {
          box.style.setProperty("display", "none", "important");
        } else {
          box.style.removeProperty("display");
        }
      });
  });
  await waitFontsAndRasterSettle(page);
  await waitCssBackgroundImagesLoaded(page);
  await waitImgElementsLoaded(page);
  await waitNextPaintFrames(page);

  const landscape = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const width = Number.parseFloat(root.getPropertyValue("--pagedjs-width"));
    const height = Number.parseFloat(root.getPropertyValue("--pagedjs-height"));
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return width > height;
    }
    return Boolean(document.querySelector(".page-landscape, .form-grid"));
  });
  const pdf = await page.pdf({
    format: "A4",
    landscape,
    printBackground: true,
    preferCSSPageSize: true,
    margin: { top: "0", right: "0", bottom: "0", left: "0" },
  });
  return new Uint8Array(pdf);
}

type LaunchedBrowser = Awaited<ReturnType<typeof puppeteer.launch>>;

/**
 * Reuse Chromium across warm invocations (local + Vercel Fluid).
 * Cold launch dominates Save/Re-save latency; closing every request forces a
 * multi-second relaunch on every document save.
 * `pdfRenderChain` serializes renders so one browser is safe under concurrency.
 */
let warmBrowser: LaunchedBrowser | null = null;
let warmUserDataDir: string | undefined;
let warmLaunchPromise: Promise<LaunchedBrowser> | null = null;
let warmIdleTimer: ReturnType<typeof setTimeout> | null = null;
/** Keep warm longer locally; free memory sooner on serverless. */
const WARM_IDLE_MS = isLambdaLikeRuntime ? 3 * 60_000 : 5 * 60_000;

function clearWarmIdleTimer() {
  if (warmIdleTimer) {
    clearTimeout(warmIdleTimer);
    warmIdleTimer = null;
  }
}

async function disposeWarmBrowser() {
  clearWarmIdleTimer();
  const browser = warmBrowser;
  const userDataDir = warmUserDataDir;
  warmBrowser = null;
  warmUserDataDir = undefined;
  warmLaunchPromise = null;
  if (browser) {
    await browser.close().catch(() => undefined);
  }
  if (userDataDir) {
    await rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

function scheduleWarmIdleDispose() {
  clearWarmIdleTimer();
  warmIdleTimer = setTimeout(() => {
    void disposeWarmBrowser();
  }, WARM_IDLE_MS);
  if (typeof warmIdleTimer === "object" && warmIdleTimer && "unref" in warmIdleTimer) {
    warmIdleTimer.unref();
  }
}

async function launchBrowserInstance(): Promise<{
  browser: LaunchedBrowser;
  userDataDir?: string;
}> {
  const executablePath = await pickExecutablePath();
  let userDataDir: string | undefined;
  if (!isLambdaLikeRuntime) {
    userDataDir = await createBrowserUserDataDir();
  }
  const launchArgs = [...pickLaunchArgs()];
  if (userDataDir) {
    launchArgs.push(`--user-data-dir=${userDataDir}`);
  }
  const browser = await puppeteer.launch({
    args: launchArgs,
    executablePath,
    timeout: BROWSER_LAUNCH_TIMEOUT_MS,
    headless: isLambdaLikeRuntime ? ("shell" as const) : true,
    ...(isLambdaLikeRuntime
      ? {
          defaultViewport: {
            width: 1240,
            height: 1754,
            deviceScaleFactor: 1,
          },
        }
      : {}),
  });
  return { browser, userDataDir };
}

async function getWarmBrowser(): Promise<LaunchedBrowser> {
  clearWarmIdleTimer();
  if (warmBrowser?.connected) {
    return warmBrowser;
  }
  if (warmLaunchPromise) {
    return warmLaunchPromise;
  }
  warmLaunchPromise = (async () => {
    if (warmBrowser) {
      await disposeWarmBrowser();
    }
    const { browser, userDataDir } = await launchBrowserInstance();
    warmBrowser = browser;
    warmUserDataDir = userDataDir;
    browser.on("disconnected", () => {
      if (warmBrowser === browser) {
        warmBrowser = null;
        warmUserDataDir = undefined;
        clearWarmIdleTimer();
      }
    });
    return browser;
  })();
  try {
    return await warmLaunchPromise;
  } finally {
    warmLaunchPromise = null;
  }
}

async function withBrowser<T>(fn: (browser: LaunchedBrowser) => Promise<T>): Promise<T> {
  const browser = await getWarmBrowser();
  try {
    return await fn(browser);
  } finally {
    scheduleWarmIdleDispose();
  }
}

async function renderPdfItemsInBrowser(
  items: { html: string }[]
): Promise<Uint8Array[]> {
  return withBrowser(async (browser) => {
    const buffers: Uint8Array[] = [];
    const renderOne = async (html: string) => {
      const page = await browser.newPage();
      try {
        await page.setDefaultNavigationTimeout(120_000);
        await page.setDefaultTimeout(120_000);
        await page.setViewport({ width: 1240, height: 1754 });
        return await htmlToPdfBuffer(page, html);
      } finally {
        await page.close().catch(() => undefined);
      }
    };

    if (isLambdaLikeRuntime) {
      // Sequential on Vercel: lower peak memory and fewer 504s vs parallel tabs.
      for (const item of items) {
        buffers.push(await renderOne(item.html));
      }
    } else {
      const parallel = await Promise.all(items.map((item) => renderOne(item.html)));
      buffers.push(...parallel);
    }
    return buffers;
  });
}

async function renderPreviewPdf(request: NextRequest): Promise<NextResponse> {
  try {
    const body = (await request.json()) as RequestBody;

    if (body.warmup === true) {
      await withBrowser(async (browser) => {
        const page = await browser.newPage();
        try {
          await page.setContent("<!DOCTYPE html><html><body></body></html>", {
            waitUntil: "domcontentloaded",
            timeout: 30_000,
          });
        } finally {
          await page.close().catch(() => undefined);
        }
      });
      return NextResponse.json({ ok: true });
    }

    if (Array.isArray(body.renders) && body.renders.length > 0) {
      const items = body.renders.map((item) => ({
        html: typeof item.html === "string" ? item.html : "",
      }));
      if (items.some((item) => !item.html.trim())) {
        return NextResponse.json({ error: "Each render item requires non-empty html." }, { status: 400 });
      }
      if (items.length > 4) {
        return NextResponse.json({ error: "At most 4 PDFs per batch request." }, { status: 400 });
      }

      const buffers = await renderPdfItemsInBrowser(items);

      return NextResponse.json({
        pdfs: buffers.map((buf) => Buffer.from(buf).toString("base64")),
      });
    }

    const html = typeof body.html === "string" ? body.html : "";
    if (!html.trim()) {
      return NextResponse.json({ error: "html is required." }, { status: 400 });
    }

    const [pdf] = await renderPdfItemsInBrowser([{ html }]);

    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = formatPdfRenderError(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
