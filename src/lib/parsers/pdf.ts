import path from "node:path";
import pLimit from "p-limit";
import { PDFDocument } from "pdf-lib";
import { extractText, getDocumentProxy } from "unpdf";
import { logServerError } from "@/lib/server-log";
import { generateWithFile, getModelIdFor, getModelVendor, MODELS } from "../claude";
import { ProviderBillingError } from "../llm-efficiency";
import { hasUnreadablePdfPages } from "./content";
import {
  ExtractionUsageError,
  type ParsedDocument,
  type ParseInput,
  ParserRejectedError,
  toUint8Array,
} from "./types";

/**
 * PDF 파서 — Gemini Flash Vision OCR 우선 + unpdf 텍스트 추출 안전망.
 *
 * 페이지 누락을 감지하고 원문을 보강한다:
 *   1. 페이지 청크 분할 (PAGES_PER_CHUNK) — 한 호출에 너무 많은 페이지가 들어가
 *      maxOutputTokens(32K)에 닿아 뒷페이지가 잘리는 함정 회피.
 *   2. 잘림 감지 시 자동 재시도 — 청크를 절반으로 쪼개 다시. 4단계까지 재귀.
 *   3. 가장 작은 청크(1페이지)도 잘리면 그 페이지만 unpdf 텍스트로 폴백 (빈 칸 X).
 *   4. OCR에 없는 원문 텍스트는 길이와 관계없이 보존한다.
 *
 * 왜 OCR 우선인가:
 *   - unpdf만 쓰면 스캔본·이미지 박힌 PDF·복잡한 레이아웃(2단·표·각주)에서 본문이 통째로 빠진다.
 *   - Gemini 2.5 Flash는 PDF를 native file input으로 받아 페이지 단위 OCR + 레이아웃 보존.
 *   - 단가 $0.30/$2.50/1M으로 Sonnet 대비 1/5 — 모든 PDF에 적용해도 자료 1건당 $0.005~0.02 수준.
 *
 * env 토글:
 *   - PDF_OCR_VENDOR=off/none → OCR 비활성 (unpdf만 사용).
 *   - OCR 환경 설정에 따라 지정 모델을 사용한다.
 */

const OCR_PROMPT = `이 PDF의 **모든 페이지·모든 내용**을 빠짐없이 본문으로 옮겨 적어요.

## 필수 규칙

**1. 페이지 헤더**: 페이지마다 첫 줄에 \`=== Page N ===\` (N=1,2,3...). 빈 페이지도 헤더는 박고 \`(빈 페이지)\`.

**2. 글자는 한 글자도 빼지 말 것**: 머리말·꼬리말·페이지 번호·각주·캡션·표 안 글자·말풍선·라벨·도장 안의 글자 전부.

**3. 표**: 마크다운 표(\`| 셀 | 셀 |\`)로. 행/열 위치 보존. 표에서 반복되는 제목과 서로 다른 단위는 그대로 보존하고, 빈 칸을 옆 셀의 값으로 채우지 않는다.

**4. 수식**: 보이는 그대로 (LaTeX 변환 X). 예: "x² + y² = r²"

**5. 다단 레이아웃**: 왼쪽 단 위→아래 먼저, 그 다음 오른쪽 단.

**6. 정말 못 읽는 글자만**: 가려지거나 훼손돼 글자 모양이 보이지 않는 자리에만 \`[unreadable]\`, 추측 X. 손글씨도 알아볼 수 있으면 옮긴다. 스캔 잡티와 뒷장에서 비쳐 보이는 글자는 이 쪽의 내용이 아니니 표시하지 않는다. 이 쪽에 인쇄된 글자는 모두 옮긴다.

## ★ 그림·사진·도표 처리 — 매우 중요

**그림을 보고 그 안의 내용을 본문으로 옮겨야 한다.** "[그림]" 한 줄만 적고 넘기지 마라. Vision 모델인 너는 그림을 직접 볼 수 있으니, 그림에서 얻을 수 있는 정보를 **자료 본문의 일부**로 다음 형식에 맞춰 적는다:

\`\`\`
[그림 설명]
- 무엇이 보이는가: (구체적으로 — 예: "통밀빵·당근·계란이 담긴 샐러드 그릇", "공원에서 명상하는 남자", "헬스장 트레드밀 위에서 뛰는 사람")
- 그림 안의 글자/라벨: (있으면 그대로. 예: "POWER WALKING / How to Walk Faster", "SLEEP IN!", "1906 삼육대학교")
- 의미: (이 그림이 어떤 개념·어휘·예시를 보여주는지. 예: "'cook healthy food'의 시각 예시", "'relax'를 의미하는 명상 장면")
\`\`\`

특히 강의 슬라이드·교재의 그림은 **본문 텍스트만큼 중요한 학습 자료**다. 그림 안 글자(라벨·차트 숫자·말풍선·도표 안 단어·인포그래픽)는 반드시 본문에 옮겨라.

## 금지

- 자료 요약·해석·"이 PDF는 ...에 관한 내용입니다" 같은 메타 문장 X.
- 자료에 없는 내용 추측·추가 X.
- 페이지 건너뛰기 X. 빈 페이지도 헤더 박기.`;

/** 한 청크당 OCR 호출에 들어가는 페이지 수. 빽빽한 한국어 페이지 기준 ~10K 토큰 출력. */
const PAGES_PER_CHUNK = 4;
const SCAN_PAGES_PER_CHUNK = 2;
const OCR_TIMEOUT_MS = 260_000;
/** Gemini Flash 출력 한도 풀로 — 잘림 최소화. */
const OCR_MAX_TOKENS = 32_768;
/** 청크가 잘리면 절반으로 재시도. 최대 N단계까지 (4→2→1). 1페이지도 잘리면 unpdf 폴백. */
const MAX_SPLIT_DEPTH = 4;

/** The desktop transcript cannot be used; the caller reads the PDF without it. */
export class LocalTranscriptRejectedError extends Error {}

export async function parsePdf(input: ParseInput): Promise<ParsedDocument> {
  // Leave time to persist an actionable failure before the 300s function limit.
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(
        new ParserRejectedError(
          "PDF 문자 인식 시간이 오래 걸려 중단했어요. 원본은 보관되어 있어요. 파일을 몇 개의 짧은 PDF로 나누어 다시 올려주세요.",
          "extraction-failed",
        ),
      );
    }, OCR_TIMEOUT_MS);
  });
  try {
    return await Promise.race([parsePdfWithinDeadline(input, controller.signal), deadline]);
  } finally {
    clearTimeout(timeout!);
    controller.abort();
  }
}

async function parsePdfWithinDeadline(
  input: ParseInput,
  signal: AbortSignal,
): Promise<ParsedDocument> {
  const startedAt = Date.now();
  const sourceBytes = toUint8Array(input.bytes);
  if (sourceBytes.byteLength === 0) {
    throw new ParserRejectedError("빈 파일이에요", "empty");
  }

  // unpdf/pdfjs는 worker로 ArrayBuffer를 transfer하면서 전달받은 Uint8Array를
  // detach할 수 있다. 같은 바이트를 뒤이어 OCR에 넘기면 0바이트 PDF가 되는 실제
  // 장애가 있었으므로, 두 소비자에게 소유권이 완전히 분리된 복사본을 준다.
  // Uint8Array.from은 Buffer가 들어온 테스트/스크립트 환경에서도 진짜 Uint8Array를 만든다.
  const unpdfBytes = Uint8Array.from(sourceBytes);
  const ocrBytes = Uint8Array.from(sourceBytes);

  // 1) unpdf로 항상 먼저 — pageCount 메타와 OCR 폴백/비교용
  const unpdfResult = await extractWithUnpdf(unpdfBytes);

  // 2) A transcription from the student's own AI (desktop app) replaces server OCR
  //    only when it covers every page. Otherwise parseDocument reads the file without it.
  const local =
    input.localTranscript === undefined
      ? null
      : acceptLocalTranscript(input.localTranscript, unpdfResult.pageCount);
  if (local && !local.ok) throw new LocalTranscriptRejectedError(local.reason);

  let ocr: ChunkedOcrResult;
  let stillMarked: number[] = [];
  if (local?.ok) {
    ocr = { ok: true, text: local.text, partialPages: [] };
  } else {
    // 3) OCR 시도 여부 판단
    if (!shouldUseOcr()) {
      return finalize(unpdfResult, input, []);
    }

    // 4) Gemini Flash OCR — 페이지 청크 분할로 잘림 회피
    ocr = await ocrPdfChunked(ocrBytes, unpdfResult, signal, input.onUsage);
    if (!ocr.ok) {
      logServerError("[pdf.ocr] fallback to native text:", ocr.reason);
      return finalize(unpdfResult, input, [
        "글자 인식(OCR)을 하지 못해 PDF에 담긴 텍스트만 읽었어요.",
      ]);
    }
    const reread = await rereadMarkedPages(
      ocr.text,
      Uint8Array.from(sourceBytes),
      unpdfResult.pageTexts,
      signal,
      startedAt + OCR_TIMEOUT_MS - REREAD_MARGIN_MS - Date.now(),
      input.onUsage,
    );
    const fixed = new Set(reread.fixed);
    ocr = {
      ...ocr,
      text: reread.text,
      partialPages: ocr.partialPages.filter((page) => !fixed.has(page)),
    };
    stillMarked = reread.stillMarked;
  }

  // A longer OCR response can still omit a short definition or numeric condition.
  // Retain the native text unless its entire normalized content is already present.
  const text = ocr.text.replace(
    /(^=== Page (\d+) ===\n)([\s\S]*?)(?=^=== Page \d+ ===$|(?![\s\S]))/gm,
    (_all, header, page, body) => {
      const plain = unpdfResult.pageTexts[Number(page) - 1]?.trim() ?? "";
      // Preserve both sources when OCR is shorter: text length cannot prove visual completeness.
      return (
        header +
        body.trim() +
        (plain && !nativeTextCovered(body, plain, Boolean(local?.ok))
          ? `\n[원문 텍스트 보강]\n${plain}`
          : "") +
        "\n\n"
      );
    },
  );

  // Page labels and failure markers are not document content. Never send them to AI
  // as if extraction succeeded: preserve the original and leave a retryable failure.
  if (hasUnreadablePdfPages(text)) {
    throw new ParserRejectedError(
      "PDF 일부 페이지를 읽지 못했어요. 원본은 보관되어 있어요. 잠시 후 요약을 다시 시도해주세요.",
      "extraction-failed",
    );
  }

  const warnings: string[] = [];
  if (stillMarked.length > 0) {
    warnings.push(
      `${stillMarked.slice(0, 8).join(", ")}${stillMarked.length > 8 ? "..." : ""}쪽에 알아볼 수 없는 글자 표시가 남아 있어요. 원본과 비교해 확인해 주세요.`,
    );
  }
  if (text.trim().length < 40) {
    warnings.push("텍스트가 매우 짧아요. 자료에 글자가 거의 없는지 확인해주세요.");
  }
  if (ocr.partialPages.length > 0) {
    warnings.push(
      `${ocr.partialPages.length}개 페이지(${ocr.partialPages.slice(0, 8).join(", ")}${ocr.partialPages.length > 8 ? "..." : ""})는 OCR 대신 원문 텍스트로 대체했어요.`,
    );
  }

  return {
    text,
    pageCount: unpdfResult.pageCount,
    mimeType: input.mimeType ?? "application/pdf",
    source: "pdf",
    warnings,
  };
}

interface UnpdfResult {
  text: string;
  pageCount: number;
  /** 페이지별 텍스트 — 청크 OCR 잘림 시 fallback에 사용. */
  pageTexts: string[];
}

async function extractWithUnpdf(bytes: Uint8Array): Promise<UnpdfResult> {
  try {
    // unpdf's CJS build/bundlers cannot always resolve import.meta.resolve defaults.
    // Explicit local CMaps also avoid sending document content to a remote font host.
    const pdf = await getDocumentProxy(bytes, {
      cMapUrl: path.join(process.cwd(), "node_modules/pdfjs-dist/cmaps/"),
      cMapPacked: true,
      useWorkerFetch: false,
    });
    let result: Awaited<ReturnType<typeof extractText>>;
    try {
      result = await extractText(pdf, { mergePages: false });
    } finally {
      await pdf.loadingTask.destroy();
    }
    const { text, totalPages } = result;
    const pageTexts = Array.isArray(text) ? text : [String(text)];
    return {
      text: pageTexts.map((text, i) => `=== Page ${i + 1} ===\n${text}`).join("\n\n"),
      pageCount: totalPages,
      pageTexts,
    };
  } catch (e) {
    console.warn("[pdf.unpdf] extract 실패:", e instanceof Error ? e.message : e);
    return { text: "", pageCount: 0, pageTexts: [] };
  }
}

function shouldUseOcr(): boolean {
  const raw = process.env.PDF_OCR_VENDOR?.trim().toLowerCase();
  if (raw === "off" || raw === "none") return false;
  return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.ANTHROPIC_API_KEY);
}

const PAGE_HEADER = /^=== Page (\d+) ===[ \t]*$/gm;

type LocalTranscriptCheck = { ok: true; text: string } | { ok: false; reason: string };

/**
 * Accepts a desktop-made transcription only if it has exactly pages 1..pageCount,
 * in order, each with content, and no unreadable-page markers. Text before the
 * first page header (a model preamble) is dropped.
 */
export function acceptLocalTranscript(raw: string, pageCount: number): LocalTranscriptCheck {
  if (!Number.isInteger(pageCount) || pageCount <= 0) {
    return { ok: false, reason: "page count unknown" };
  }
  const text = raw.replace(/\r\n?/g, "\n");
  const headers = [...text.matchAll(PAGE_HEADER)];
  if (headers.length !== pageCount) {
    return { ok: false, reason: `pages ${headers.length}/${pageCount}` };
  }
  const pages: string[] = [];
  for (let i = 0; i < headers.length; i += 1) {
    const header = headers[i]!;
    if (Number(header[1]) !== i + 1) return { ok: false, reason: `page order at ${i + 1}` };
    const start = header.index! + header[0].length;
    const end = i + 1 < headers.length ? headers[i + 1]!.index! : text.length;
    const body = text.slice(start, end).trim();
    if (!body) return { ok: false, reason: `empty page ${i + 1}` };
    pages.push(`=== Page ${i + 1} ===\n${body}`);
  }
  const joined = `${pages.join("\n\n")}\n`;
  if (hasUnreadablePdfPages(joined) || MODEL_UNREADABLE.test(joined)) {
    return { ok: false, reason: "unreadable marker" };
  }
  // A lecture PDF never holds key material; if a transcript does, something read a
  // file it should not have. Drop it and let the server read the PDF.
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----|\bssh-(?:rsa|ed25519) AAAA/.test(joined)) {
    return { ok: false, reason: "secret-like content" };
  }
  return { ok: true, text: joined };
}

interface ChunkedOcrSuccess {
  ok: true;
  text: string;
  /** 끝까지 잘려서 unpdf로 대체된 페이지 번호들 (1-based). */
  partialPages: number[];
}
type ChunkedOcrResult = ChunkedOcrSuccess | { ok: false; reason: string };

/**
 * 페이지 단위 OCR — N페이지씩 잘라 Gemini 호출, 결과를 페이지 순서대로 concat.
 * 청크가 잘리면 절반으로 재시도, 1페이지도 잘리면 unpdf 텍스트로 폴백.
 */
/** A transcription-level `[unreadable]` the model wrote itself (not our page-failure labels). */
const MODEL_UNREADABLE = /\[unreadable\]/i;
/** Re-reads per marked page with the routed model before one cross-vendor try. */
const MARKED_PAGE_REREADS = 2;
/** Bounds the extra calls a badly scanned file can trigger. */
const MAX_MARKED_PAGES = 12;
/** Re-reads must end this long before the OCR deadline so a finished read is still saved. */
const REREAD_MARGIN_MS = 20_000;
/** Below this much time, re-reading is skipped and the marked pages are reported. */
const MIN_REREAD_MS = 30_000;
/** A re-read must keep this share of the first read's text, so a short answer cannot erase a page. */
const MIN_REREAD_LENGTH_RATIO = 0.7;
/** Haiku 5.5 reads single pages cleanly and cheaply (~1원) where Flash-Lite keeps a marker. */
const MARKED_PAGE_LAST_MODEL = MODELS.haiku55;

/**
 * Flash-Lite sometimes appends `[unreadable]` to a page it read in full (2026-12-11:
 * 2 of 40 textbook pages, clean print; scan show-through suspected). The mark is
 * random: re-reading that page alone came back clean every time. So each marked
 * page is read again on its own, up to MARKED_PAGE_REREADS times, then once by a
 * different vendor. A page that still carries the mark keeps its best text and is
 * reported, never dropped silently.
 */
async function rereadMarkedPages(
  text: string,
  bytes: Uint8Array,
  nativePages: string[],
  signal: AbortSignal,
  budgetMs: number,
  onUsage?: ParseInput["onUsage"],
): Promise<{ text: string; stillMarked: number[]; fixed: number[] }> {
  const pageCount = nativePages.length;
  const sections = [...text.matchAll(/^=== Page (\d+) ===[ \t]*$/gm)];
  const marked = sections
    .map((m, i) => {
      const end = i + 1 < sections.length ? sections[i + 1].index : text.length;
      return { page: Number(m[1]), start: m.index, end, body: text.slice(m.index, end) };
    })
    .filter(
      (s) =>
        MODEL_UNREADABLE.test(s.body) &&
        s.page >= 1 &&
        s.page <= pageCount &&
        // The document itself prints "[unreadable]": that is content, not a failed read.
        !MODEL_UNREADABLE.test(nativePages[s.page - 1] ?? ""),
    );
  const all = marked.map((s) => s.page);
  if (marked.length === 0) return { text, stillMarked: [], fixed: [] };
  if (budgetMs < MIN_REREAD_MS) return { text, stillMarked: all, fixed: [] };

  let source: PDFDocument | null = null;
  if (pageCount > 1) {
    try {
      source = await PDFDocument.load(bytes, { ignoreEncryption: true });
    } catch {
      console.warn("[pdf.reread] pdf-lib load failed; keeping the first read");
      return { text, stillMarked: all, fixed: [] };
    }
  }

  // Its own deadline: running out of time here keeps the first read, it never fails the file.
  const rereadSignal = AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]);
  const routed = getModelIdFor("pdf-ocr");
  // The last try uses the other vendor: Haiku after Gemini, Gemini after a routed Claude model.
  const lastModel =
    getModelVendor(routed) === "anthropic"
      ? OCR_FALLBACK_MODEL
      : process.env.ANTHROPIC_API_KEY
        ? MARKED_PAGE_LAST_MODEL
        : null;
  const models = [
    ...Array<string>(MARKED_PAGE_REREADS).fill(routed),
    ...(lastModel ? [lastModel] : []),
  ];
  // A failed usage record stops every extra read; a spent provider balance stops only that vendor.
  let stop = false;
  const spentVendors = new Set<string>();
  const limit = pLimit(3);
  const replacements = await Promise.all(
    marked.slice(0, MAX_MARKED_PAGES).map((section) =>
      limit(async () => {
        if (stop || rereadSignal.aborted) return null;
        const pageBytes = source
          ? await extractPageRange(source, section.page, section.page)
          : bytes;
        if (!pageBytes) return null;
        const firstLength = section.body
          .replace(/^=== Page \d+ ===[ \t]*$/m, "")
          .replace(MODEL_UNREADABLE, "")
          .trim().length;
        for (const modelId of models) {
          if (stop || rereadSignal.aborted) return null;
          if (spentVendors.has(getModelVendor(modelId))) continue;
          let result: SinglePassOutcome;
          try {
            result = await ocrOnce(pageBytes, 1, rereadSignal, onUsage, modelId);
          } catch (e) {
            // An unrecorded cost stops the file, as it does for the first read.
            if (e instanceof ExtractionUsageError) {
              stop = true;
              throw e;
            }
            // The first read stays when an extra read meets a spent balance.
            if (e instanceof ProviderBillingError) {
              spentVendors.add(getModelVendor(modelId));
              continue;
            }
            if (rereadSignal.aborted) return null;
            throw e;
          }
          if (!result.ok || result.truncated) continue;
          const body = singlePageBody(result.text);
          if (body === null || MODEL_UNREADABLE.test(body)) continue;
          // A much shorter answer may have dropped content; keep the first read then.
          if (body.length < firstLength * MIN_REREAD_LENGTH_RATIO) continue;
          return { section, text: `=== Page ${section.page} ===\n${body}\n\n` };
        }
        return null;
      }),
    ),
  );
  signal.throwIfAborted();

  let out = text;
  const fixed = new Set<number>();
  for (const r of replacements
    .filter((r) => r !== null)
    .sort((a, b) => b.section.start - a.section.start)) {
    out = out.slice(0, r.section.start) + r.text + out.slice(r.section.end);
    fixed.add(r.section.page);
  }
  return { text: out, stillMarked: all.filter((p) => !fixed.has(p)), fixed: [...fixed] };
}

/** Body of a one-page answer, or null unless it is exactly one `=== Page 1 ===` page. */
function singlePageBody(raw: string): string | null {
  const text = raw.replace(/\r\n?/g, "\n").trim();
  const headers = [...text.matchAll(/^=== Page (\d+) ===[ \t]*$/gm)];
  if (headers.length > 1 || (headers.length === 1 && headers[0][1] !== "1")) return null;
  const body = (
    headers.length === 1 ? text.slice(headers[0].index + headers[0][0].length) : text
  ).trim();
  return body.length > 0 ? body : null;
}

async function ocrPdfChunked(
  bytes: Uint8Array,
  unpdf: UnpdfResult,
  signal: AbortSignal,
  onUsage?: ParseInput["onUsage"],
): Promise<ChunkedOcrResult> {
  const pageCount = unpdf.pageCount;

  // 페이지 수를 모르면 (unpdf 실패) 단일 호출로 시도 — 폴백 없음
  if (pageCount === 0) {
    const r = await ocrSinglePass(bytes, undefined, signal, onUsage);
    if (!r.ok) return r;
    return { ok: true, text: r.text, partialPages: r.truncated ? [-1] : [] };
  }

  // Shorter batches keep slow, image-heavy responses from holding up the whole scan.
  const scannedPages = unpdf.pageTexts.filter((text) => !text.trim()).length;
  const scanHeavy = scannedPages > pageCount / 2;
  const pagesPerChunk = scanHeavy ? SCAN_PAGES_PER_CHUNK : PAGES_PER_CHUNK;
  if (pageCount <= pagesPerChunk) {
    return await ocrWithFallback(bytes, 1, pageCount, unpdf, signal, onUsage);
  }

  // pdf-lib로 source 로드 — 한 번만, 각 청크가 페이지 복사해 새 PDF 생성
  let source: PDFDocument;
  try {
    source = await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch (e) {
    console.warn("[pdf.chunk] pdf-lib load 실패 → 단일 호출 폴백:", e);
    const r = await ocrSinglePass(bytes, undefined, signal, onUsage);
    if (!r.ok) return r;
    return { ok: true, text: r.text, partialPages: r.truncated ? [-1] : [] };
  }

  const limit = pLimit(scanHeavy ? 6 : 3);
  const ranges = Array.from(
    { length: Math.ceil(pageCount / pagesPerChunk) },
    (_, i) => i * pagesPerChunk + 1,
  );
  const chunks = await Promise.all(
    ranges.map((start) =>
      limit(async () => {
        signal.throwIfAborted();
        const end = Math.min(start + pagesPerChunk - 1, pageCount);
        const chunkBytes = await extractPageRange(source, start, end);
        if (!chunkBytes) {
          return {
            text: fallbackPages(unpdf, start, end),
            partialPages: Array.from({ length: end - start + 1 }, (_, i) => start + i),
          };
        }
        const chunkResult = await ocrWithFallback(
          chunkBytes,
          start,
          end,
          unpdf,
          signal,
          onUsage,
          0,
        );
        if (chunkResult.ok) return chunkResult;
        return {
          text: fallbackPages(unpdf, start, end),
          partialPages: Array.from({ length: end - start + 1 }, (_, i) => start + i),
        };
      }),
    ),
  );

  const partialPages = chunks.flatMap((chunk) => chunk.partialPages);
  const text = chunks
    .map((chunk) => chunk.text)
    .join("\n\n")
    .trim();
  if (text.length === 0) {
    return { ok: false, reason: "모든 청크 OCR 실패" };
  }
  return { ok: true, text, partialPages };
}

/**
 * 페이지 범위 [start, end]를 새 PDF 바이트로 추출. (1-based 페이지 번호)
 */
async function extractPageRange(
  source: PDFDocument,
  start: number,
  end: number,
): Promise<Uint8Array | null> {
  try {
    const dst = await PDFDocument.create();
    const indices: number[] = [];
    for (let i = start; i <= end; i++) indices.push(i - 1); // pdf-lib는 0-based
    const pages = await dst.copyPages(source, indices);
    for (const p of pages) dst.addPage(p);
    return await dst.save();
  } catch (e) {
    console.warn(`[pdf.chunk] 페이지 ${start}-${end} 추출 실패:`, e);
    return null;
  }
}

/**
 * 한 청크 OCR — 잘림 감지 시 절반으로 재귀 분할. 1페이지에서 잘리면 unpdf 폴백.
 */
async function ocrWithFallback(
  chunkBytes: Uint8Array,
  pageStart: number,
  pageEnd: number,
  unpdf: UnpdfResult,
  signal: AbortSignal,
  onUsage?: ParseInput["onUsage"],
  depth = 0,
): Promise<ChunkedOcrSuccess | { ok: false; reason: string }> {
  signal.throwIfAborted();
  const result = await ocrSinglePass(chunkBytes, pageEnd - pageStart + 1, signal, onUsage);
  if (!result.ok) {
    return {
      ok: true,
      text: fallbackPages(unpdf, pageStart, pageEnd),
      partialPages: Array.from({ length: pageEnd - pageStart + 1 }, (_, i) => pageStart + i),
    };
  }
  const span = pageEnd - pageStart + 1;
  const markers = [...result.text.matchAll(/^=== Page (\d+) ===$/gm)];
  const complete = markers.length === span && markers.every((m, i) => Number(m[1]) === i + 1);
  if (complete) {
    result.text = result.text.replace(
      /^=== Page (\d+) ===$/gm,
      (_, n) => `=== Page ${pageStart + Number(n) - 1} ===`,
    );
  } else {
    result.truncated = true;
  }

  // 잘리지 않았으면 그대로 반환
  if (!result.truncated) {
    return { ok: true, text: result.text, partialPages: [] };
  }

  const pageSpan = pageEnd - pageStart + 1;

  // 1페이지에서도 잘렸으면 더 분할 불가 — 부분 OCR 텍스트 + unpdf 텍스트 합쳐 반환
  if (pageSpan <= 1 || depth >= MAX_SPLIT_DEPTH) {
    const unpdfText = unpdf.pageTexts[pageStart - 1]?.trim() ?? "";
    // Unverified/partial OCR is never presented as a complete page.
    const combined = `=== Page ${pageStart} ===\n${unpdfText || "[unreadable: 페이지 내용을 추출하지 못함]"}`;
    return {
      ok: true,
      text: combined,
      partialPages: [pageStart],
    };
  }

  // 절반으로 분할 — pdf-lib으로 새 source 로드 (chunkBytes에서)
  let source: PDFDocument;
  try {
    source = await PDFDocument.load(chunkBytes, { ignoreEncryption: true });
  } catch {
    return {
      ok: true,
      text: fallbackPages(unpdf, pageStart, pageEnd),
      partialPages: Array.from({ length: span }, (_, i) => pageStart + i),
    };
  }

  const mid = pageStart + Math.floor(pageSpan / 2) - 1;
  const firstHalf = await extractPageRange(
    source,
    1, // 청크 내부 인덱스
    mid - pageStart + 1,
  );
  const secondHalf = await extractPageRange(source, mid - pageStart + 2, pageSpan);
  if (!firstHalf || !secondHalf) {
    return {
      ok: true,
      text: fallbackPages(unpdf, pageStart, pageEnd),
      partialPages: Array.from({ length: span }, (_, i) => pageStart + i),
    };
  }

  // Split retries stay sequential within each limited top-level chunk, so a
  // truncated 100-page file cannot fan out into unbounded provider requests.
  const a = await ocrWithFallback(firstHalf, pageStart, mid, unpdf, signal, onUsage, depth + 1);
  const b = await ocrWithFallback(secondHalf, mid + 1, pageEnd, unpdf, signal, onUsage, depth + 1);

  const partial: number[] = [];
  const parts: string[] = [];
  if (a.ok) {
    parts.push(a.text);
    partial.push(...a.partialPages);
  }
  if (b.ok) {
    parts.push(b.text);
    partial.push(...b.partialPages);
  }
  if (parts.length === 0) {
    return { ok: false, reason: "분할 청크 모두 실패" };
  }
  return { ok: true, text: parts.join("\n\n"), partialPages: partial };
}

interface SinglePassResult {
  ok: true;
  text: string;
  truncated: boolean;
}
type SinglePassOutcome = SinglePassResult | { ok: false; reason: string };

/**
 * Server OCR reads with the routed model (Gemini 3.5 Flash-Lite by default). If an
 * Anthropic model is routed instead (PDF_OCR_MODEL_ID) and its read fails, comes
 * back empty or is refused, the same pages are read once more by Gemini Flash-Lite.
 * Haiku 5.5 was measured on 2026-12-11 (scripts/measure-pdf-ocr.mjs, 5 Discrete Math
 * PDFs): about half the cost, but lower similarity on 3 of 5 PDFs and misread
 * numbering, so it stays off by default.
 */
const OCR_FALLBACK_MODEL = MODELS.geminiFlashLite;

async function ocrSinglePass(
  chunkBytes: Uint8Array,
  expectedPages: number | undefined,
  signal: AbortSignal,
  onUsage?: ParseInput["onUsage"],
): Promise<SinglePassOutcome> {
  const primary = getModelIdFor("pdf-ocr");
  if (getModelVendor(primary) !== "anthropic") {
    return await ocrOnce(chunkBytes, expectedPages, signal, onUsage, primary);
  }
  try {
    const first = await ocrOnce(chunkBytes, expectedPages, signal, onUsage, primary);
    if (first.ok) return first;
  } catch (e) {
    // An exhausted Anthropic balance should not stop OCR while Gemini can still read.
    if (!(e instanceof ProviderBillingError)) throw e;
  }
  console.warn("[pdf.ocr] primary model failed; retrying with the fallback model");
  return await ocrOnce(chunkBytes, expectedPages, signal, onUsage, OCR_FALLBACK_MODEL);
}

async function ocrOnce(
  chunkBytes: Uint8Array,
  expectedPages: number | undefined,
  signal: AbortSignal,
  onUsage: ParseInput["onUsage"] | undefined,
  modelId: string,
): Promise<SinglePassOutcome> {
  try {
    const result = await generateWithFile({
      tool: "pdf-ocr",
      modelId,
      effort: "low",
      abortSignal: signal,
      rulePrompt: OCR_PROMPT,
      dynamicContext: "",
      fileBytes: chunkBytes,
      mediaType: "application/pdf",
      userText: `이 파일${expectedPages ? `의 ${expectedPages}페이지 전체` : "의 전체 페이지"}를 규칙에 따라 원문으로 옮기세요. 각 페이지 앞에 === Page N ===를 별도 줄로 적고 N은 1부터 순서대로 쓰세요. JSON이나 코드 블록 없이 페이지 헤더와 본문만 출력하세요. 비슷한 페이지도 생략하거나 합치지 마세요.`,
      maxTokens: OCR_MAX_TOKENS,
      temperature: 0,
    });
    await onUsage?.(result);
    const text = result.text.trim();
    if (text.length === 0) {
      return { ok: false, reason: "모델이 빈 응답을 반환" };
    }
    if (result.finishReason === "content-filter") {
      return { ok: false, reason: "모델이 응답을 거절" };
    }
    return {
      ok: true,
      text,
      truncated: result.finishReason === "length" || result.finishReason === "error",
    };
  } catch (e) {
    signal.throwIfAborted();
    if (e instanceof ExtractionUsageError || e instanceof ProviderBillingError) throw e;
    const msg = e instanceof Error ? e.message : String(e);
    console.warn("[pdf.ocr] PDF 문자 인식 실패:", msg);
    return { ok: false, reason: msg };
  }
}

function finalize(unpdf: UnpdfResult, input: ParseInput, extraWarnings: string[]): ParsedDocument {
  if (!unpdf.pageTexts.some((text) => text.trim())) {
    throw new ParserRejectedError(
      "PDF 본문을 읽지 못했어요. 스캔 PDF의 문자 인식이 일시적으로 불가능하거나 파일이 손상되었을 수 있어요. 원본은 보관되어 있으니 잠시 후 다시 시도해주세요.",
      "extraction-failed",
    );
  }
  const warnings = [...extraWarnings];
  if (unpdf.text.trim().length < 40) {
    warnings.push(
      "텍스트가 매우 짧아요. 스캔 PDF면 OCR 환경변수(GOOGLE_GENERATIVE_AI_API_KEY)를 확인해주세요.",
    );
  }
  return {
    text: unpdf.text,
    pageCount: unpdf.pageCount,
    mimeType: input.mimeType ?? "application/pdf",
    source: "pdf",
    warnings,
  };
}

function fallbackPages(unpdf: UnpdfResult, start: number, end: number): string {
  return Array.from({ length: end - start + 1 }, (_, i) => {
    const page = start + i;
    return `=== Page ${page} ===\n${unpdf.pageTexts[page - 1]?.trim() || "[unreadable: 페이지 추출 실패]"}`;
  }).join("\n\n");
}

/** Share of native words a local transcript must hold to skip the native-text append. */
const LOCAL_NATIVE_COVERAGE = 0.9;

/**
 * Server OCR must contain the page's whole native text. A local transcript is told
 * to drop repeated headers, footers and page numbers, so for it most native words
 * being present is enough; otherwise nearly every page would get a duplicate copy.
 */
export function nativeTextCovered(body: string, plain: string, local: boolean): boolean {
  const compactBody = compactText(body);
  if (compactBody.includes(compactText(plain))) return true;
  if (!local) return false;
  const words = plain
    .normalize("NFKC")
    .split(/\s+/)
    .filter((word) => word.length >= 2);
  // Only single characters ("x = 1"): nothing to judge by, so keep the native text too.
  if (words.length === 0) return false;
  const present = words.filter((word) => compactBody.includes(word)).length;
  return present / words.length >= LOCAL_NATIVE_COVERAGE;
}

function compactText(text: string): string {
  return text.normalize("NFKC").replace(/\s+/g, "");
}
