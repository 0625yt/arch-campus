"use client";

import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { PDF_WASM_URL } from "@/lib/desktop-pdf-render";
import { PdfLoading } from "./pdf-loading";

// Turbopack에서 same-origin 200으로 emit됨이 스텝 0에서 검증된 패턴 — 모듈 스코프 1회.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

/** Stable object: react-pdf reloads the file whenever it changes. */
const PDF_OPTIONS = { wasmUrl: PDF_WASM_URL };

/**
 * 강의자료 PDF를 react-pdf 캔버스로 렌더. iframe PdfViewer 대체 (스텝 1).
 *
 * - 이 컴포넌트가 스크롤 컨테이너 — 루트가 overflow-auto h-full. 이제 우리가 스크롤 소유.
 * - 모든 페이지를 세로 스택으로 렌더(전체 렌더). 페이지 많은 PDF의 성능은
 *   스텝 4에서 가상화로 다룬다 — 지금은 단순 전체 렌더.
 * - width: 컨테이너 px 너비를 ResizeObserver로 측정해 FitH 대응(컬럼 가로에 맞춤).
 * - 점프: page/requestNonce가 바뀌면 해당 페이지 wrapper 위치로 PDF 패널만 스크롤.
 *
 * requestNonce는 같은 페이지를 다시 요청한 경우도 점프를 재실행하기 위한 값.
 */
export function PdfCanvasViewer({
  src,
  page,
  requestNonce,
}: {
  src: string;
  page: number;
  requestNonce: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLElement>>(new Map());
  const debounceRef = useRef<number | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [width, setWidth] = useState(0);
  /** Height ÷ width of page 1. Holds each page's place so a jump lands right before it renders. */
  const [pageRatio, setPageRatio] = useState(0);
  const jumpRef = useRef({ request: "", until: 0 });
  const [hasError, setHasError] = useState(false);

  // 컨테이너 px 너비 측정 — 초기 ref 측정값, 변경 시 약 120ms 디바운스로 재렌더.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (!next) return;
      if (debounceRef.current != null) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        setWidth(next);
      }, 120);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (debounceRef.current != null) window.clearTimeout(debounceRef.current);
    };
  }, []);

  // 점프 — PDF 내부 컨테이너만 이동한다.
  // scrollIntoView는 스크롤 가능한 모든 조상을 함께 움직여 자료 상세의 제목까지
  // 화면 밖으로 밀어냈다. 컨테이너 기준 좌표를 계산해 PDF 패널에만 적용한다.
  // 숨겨져 있던 패널이 열리면 폭이 뒤늦게 정해지므로, 요청 직후 1초 동안은 폭이 바뀔 때 다시 맞춘다.
  useEffect(() => {
    if (numPages === 0 || width === 0) return;
    const request = `${page}:${requestNonce}`;
    const isNew = jumpRef.current.request !== request;
    if (isNew) jumpRef.current = { request, until: Date.now() + 1000 };
    else if (Date.now() > jumpRef.current.until) return;
    const container = containerRef.current;
    const target = pageRefs.current.get(page);
    if (!container || !target) return;

    const containerTop = container.getBoundingClientRect().top;
    const targetTop = target.getBoundingClientRect().top;
    container.scrollTo({
      top: container.scrollTop + targetTop - containerTop,
      behavior:
        !isNew || page === 1 || window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
    });
  }, [page, requestNonce, numPages, width]);

  // 사용자가 직접 움직이기 시작하면 위 보정을 멈춘다.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const stop = () => {
      jumpRef.current.until = 0;
    };
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const name of events) el.addEventListener(name, stop, { passive: true });
    return () => {
      for (const name of events) el.removeEventListener(name, stop);
    };
  }, []);

  if (hasError) {
    return (
      <div className="flex h-full w-full items-center justify-center px-6 text-center text-[16px] wght-560 text-[var(--color-apple-muted)]">
        PDF를 불러오지 못했습니다.
      </div>
    );
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: the ref and the viewer expect a div.
    <div
      ref={containerRef}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users scroll the PDF from here.
      tabIndex={0}
      role="region"
      aria-label="PDF 원문"
      className="h-full w-full overflow-auto"
      style={{ WebkitOverflowScrolling: "touch" }}
    >
      <Document
        file={src}
        options={PDF_OPTIONS}
        loading={<PdfLoading />}
        error={null}
        onLoadSuccess={async (doc) => {
          try {
            const { width: w, height: h } = (await doc.getPage(1)).getViewport({ scale: 1 });
            setPageRatio(h / w);
          } catch {
            // Without a ratio the pages just take their height as they render.
          }
          setNumPages(doc.numPages);
        }}
        onLoadError={(err) => {
          // version mismatch 등 — console에 원인 남기고 사용자에게 한 줄.
          console.error("[pdf-canvas-viewer] PDF load failed:", err);
          setHasError(true);
        }}
      >
        {width > 0 &&
          Array.from({ length: numPages }, (_, i) => i + 1).map((n) => (
            <PageSlot
              key={n}
              pageNumber={n}
              width={width}
              estimatedHeight={width * pageRatio}
              slotRef={(el) => {
                if (el) pageRefs.current.set(n, el);
                else pageRefs.current.delete(n);
              }}
            />
          ))}
      </Document>
    </div>
  );
}

/** Keeps the page's place with page 1's shape until it renders, then takes its own height. */
function PageSlot({
  pageNumber,
  width,
  estimatedHeight,
  slotRef,
}: {
  pageNumber: number;
  width: number;
  estimatedHeight: number;
  slotRef: (el: HTMLDivElement | null) => void;
}) {
  const [rendered, setRendered] = useState(false);
  return (
    <div ref={slotRef} style={rendered ? undefined : { minHeight: estimatedHeight }}>
      <Page pageNumber={pageNumber} width={width} onRenderSuccess={() => setRendered(true)} />
    </div>
  );
}
