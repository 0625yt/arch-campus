"use client";

/** Renders PDF pages to JPEG in the browser with pdf.js, for the desktop app's local read. */
export type PdfPageRenderer = {
  pageCount: number;
  /**
   * JPEG bytes of a 1-based page, scaled so its long side is `longSide` px, with
   * blank margins cropped off (fewer pixels means fewer image tokens).
   */
  render(page: number, longSide: number): Promise<Uint8Array>;
  /** The page's own text layer (free, no AI). Empty for scanned pages. */
  text(page: number): Promise<string>;
  destroy(): Promise<void>;
};

/** Decoder for JPEG 2000 scans, copied from pdfjs-dist/wasm. Without it those images draw blank. */
export const PDF_WASM_URL = "/pdfjs/";

const JPEG_QUALITY = 0.8;
/** A pixel darker than this (0-255 luminance) counts as content when cropping. */
const INK_THRESHOLD = 240;
const CROP_PADDING_PX = 8;
const MIN_CROP_PX = 64;

/** Bounding box of non-blank pixels, or null when the page is blank. */
export function contentBox(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): { x: number; y: number; width: number; height: number } | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const luminance = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (luminance < INK_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const x = Math.max(0, minX - CROP_PADDING_PX);
  const y = Math.max(0, minY - CROP_PADDING_PX);
  return {
    x,
    y,
    width: Math.min(width, maxX + CROP_PADDING_PX + 1) - x,
    height: Math.min(height, maxY + CROP_PADDING_PX + 1) - y,
  };
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
}

function release(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

export async function openPdfRenderer(bytes: Uint8Array): Promise<PdfPageRenderer> {
  const pdfjs = await import("pdfjs-dist");
  // Same worker setup as the material viewer (pdf-canvas-viewer.tsx).
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const task = pdfjs.getDocument({ data: bytes, wasmUrl: PDF_WASM_URL });
  const doc = await task.promise.catch(async (error: unknown) => {
    await task.destroy().catch(() => {});
    throw error;
  });
  return {
    pageCount: doc.numPages,
    async render(pageNumber, longSide) {
      const page = await doc.getPage(pageNumber);
      const full = document.createElement("canvas");
      const cropped = document.createElement("canvas");
      try {
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: longSide / Math.max(base.width, base.height),
        });
        full.width = Math.max(1, Math.round(viewport.width));
        full.height = Math.max(1, Math.round(viewport.height));
        await page.render({ canvas: full, viewport, background: "#ffffff" }).promise;
        const context = full.getContext("2d", { willReadFrequently: true });
        const box = context
          ? contentBox(
              context.getImageData(0, 0, full.width, full.height).data,
              full.width,
              full.height,
            )
          : null;
        // pdf.js skips a picture it cannot decode. Never pass that off as an empty page.
        if (!box) {
          const { fnArray } = await page.getOperatorList();
          const { paintImageXObject, paintInlineImageXObject, paintImageMaskXObject } = pdfjs.OPS;
          const pictures = [paintImageXObject, paintInlineImageXObject, paintImageMaskXObject];
          if (fnArray.some((op) => pictures.includes(op))) throw new Error("blank_picture");
        }
        // Crop without rescaling: text keeps its size and the image only gets smaller.
        let target = full;
        // Skip tiny boxes (a stray dot): the page is as good as blank.
        const worthCropping =
          box !== null &&
          box.width >= MIN_CROP_PX &&
          box.height >= MIN_CROP_PX &&
          box.width * box.height < full.width * full.height * 0.95;
        if (box && worthCropping) {
          cropped.width = box.width;
          cropped.height = box.height;
          cropped
            .getContext("2d")
            ?.drawImage(full, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height);
          target = cropped;
        }
        const blob = await toJpeg(target);
        if (!blob) throw new Error("render_failed");
        return new Uint8Array(await blob.arrayBuffer());
      } finally {
        // Free the bitmaps right away; up to 60 pages are rendered in a row.
        release(full);
        release(cropped);
        page.cleanup();
      }
    },
    async text(pageNumber) {
      const page = await doc.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        return content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
      } finally {
        page.cleanup();
      }
    },
    destroy: () => doc.destroy(),
  };
}
