import { NextResponse } from "next/server";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { ASSIGNMENT_PDF_MAX_BYTES, ASSIGNMENT_SOURCE_MAX_CHARS } from "@/lib/assignment-workspace";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { assertDocumentContent } from "@/lib/parsers/content";
import { guardRateLimit } from "@/lib/ratelimit";
import { extractAssignmentPdf } from "@/lib/services/assignment-pdf";
import { storeMaterialFile } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (error) {
    if (error instanceof UnauthorizedError)
      return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
    throw error;
  }

  if (Number(request.headers.get("content-length")) > ASSIGNMENT_PDF_MAX_BYTES + 16_000)
    return NextResponse.json({ error: "한 번에 읽을 수 있는 PDF는 4MB까지예요." }, { status: 413 });

  const file = await request
    .formData()
    .then((form) => form.get("pdf"))
    .catch(() => null);
  if (!(file instanceof File) || file.size === 0 || !/\.pdf$/i.test(file.name))
    return NextResponse.json({ error: "내용이 있는 PDF를 첨부해 주세요." }, { status: 400 });
  if (file.size > ASSIGNMENT_PDF_MAX_BYTES)
    return NextResponse.json({ error: "한 번에 읽을 수 있는 PDF는 4MB까지예요." }, { status: 413 });
  if (!(await file.slice(0, 1024).text()).includes("%PDF-"))
    return NextResponse.json({ error: "PDF 형식이 올바르지 않아요." }, { status: 400 });

  const uploadBlock = await guardRateLimit("upload", ownerId);
  if (uploadBlock) return uploadBlock;
  try {
    const parsed = await extractAssignmentPdf({
      ownerId,
      bytes: new Uint8Array(await file.arrayBuffer()),
      filename: file.name,
      allowOcr: () => guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.wizard }),
    });
    if (!parsed.ok) return parsed.response;
    assertDocumentContent({ text: parsed.text, source: "pdf" });
    if (parsed.text.length > ASSIGNMENT_SOURCE_MAX_CHARS)
      return NextResponse.json(
        {
          error:
            "PDF 본문이 길어요. 읽기 범위만 담은 PDF를 올리거나 학습 자료에 등록한 후 연결해 주세요.",
        },
        { status: 422 },
      );
    const id = crypto.randomUUID();
    const saved = await storeMaterialFile({
      ownerId,
      materialId: `assignment-${id}`,
      file,
      filename: file.name,
      mimeType: "application/pdf",
    }).then(
      () => true,
      () => false,
    );
    return NextResponse.json({
      source: {
        id,
        ...(saved ? { originalPdf: true } : {}),
        title: file.name.slice(0, 180),
        fullText: parsed.text,
      },
      pageCount: parsed.pageCount ?? null,
      needsReview: parsed.needsReview,
    });
  } catch (error) {
    if (error instanceof ProviderBillingError)
      return NextResponse.json({ error: error.message }, { status: 502 });
    return NextResponse.json(
      {
        error:
          "PDF에서 읽을 수 있는 본문을 추출하지 못했어요. 더 선명한 파일을 올리거나 과제 안내를 붙여 넣어 주세요.",
      },
      { status: 422 },
    );
  }
}
