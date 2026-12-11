"use client";

/** Renders PDF pages to JPEG in the browser with pdf.js, for the desktop app's local read. */
export type PdfPageRenderer = {
  pageCount: number;
  /** JPEG bytes of a 1-based page, scaled so its long side is `longSide` px. */
  render(page: number, longSide: number): Promise<Uint8Array>;
  destroy(): Promise<void>;
};

const JPEG_QUALITY = 0.8;

export async function openPdfRenderer(bytes: Uint8Array): Promise<PdfPageRenderer> {
  const pdfjs = await import("pdfjs-dist");
  // Same worker setup as the material viewer (pdf-canvas-viewer.tsx).
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const task = pdfjs.getDocument({ data: bytes });
  const doc = await task.promise.catch(async (error: unknown) => {
    await task.destroy().catch(() => {});
    throw error;
  });
  return {
    pageCount: doc.numPages,
    async render(pageNumber, longSide) {
      const page = await doc.getPage(pageNumber);
      const canvas = document.createElement("canvas");
      try {
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: longSide / Math.max(base.width, base.height),
        });
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        await page.render({ canvas, viewport, background: "#ffffff" }).promise;
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
        );
        if (!blob) throw new Error("render_failed");
        return new Uint8Array(await blob.arrayBuffer());
      } finally {
        // Free the bitmap right away; up to 60 pages are rendered in a row.
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
    },
    destroy: () => doc.destroy(),
  };
}
