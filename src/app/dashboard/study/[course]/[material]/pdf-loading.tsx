/** Quiet placeholder while the PDF viewer chunk and the document load. */
export function PdfLoading() {
  return (
    <div role="status" className="flex h-full w-full flex-col items-center gap-3 p-4">
      <div
        aria-hidden
        className="aspect-[1/1.414] max-h-[80%] w-full animate-pulse rounded-[8px] bg-[var(--color-apple-pearl)] motion-reduce:animate-none"
      />
      <p className="text-[13px] wght-450 text-[var(--color-apple-muted)]">PDF 불러오는 중…</p>
    </div>
  );
}
