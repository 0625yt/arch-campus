"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/modal";
import { SoftLoader } from "@/components/soft-loader";
import { clientErrorMessage } from "@/lib/client-error";

// Both load only when asked for: the PDF reader and the chat are heavy.
const PdfCanvasViewer = dynamic(
  () => import("../../study/[course]/[material]/pdf-canvas-viewer").then((m) => m.PdfCanvasViewer),
  { ssr: false, loading: () => <SoftLoader label="자료를 여는 중…" /> },
);
const ChatPanel = dynamic(
  () => import("../../study/[course]/[material]/chat-panel").then((m) => m.ChatPanel),
  { ssr: false },
);

const BUTTON =
  "inline-flex min-h-11 items-center rounded-[16px] bg-bg px-4 text-[14px] wght-560 text-fg";

/** After an answer was checked: read the page it came from, or ask about it, without leaving. */
export function QuizSourceActions({
  materialId,
  title,
  page,
  question,
}: {
  materialId: string;
  title: string;
  page: number | null;
  /** What the chat box starts with. The student sends it. */
  question: string;
}) {
  const [openPage, setOpenPage] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  return (
    <div className="mt-3 flex flex-wrap gap-2 print:hidden">
      {page !== null && (
        <button type="button" className={BUTTON} onClick={() => setOpenPage(page)}>
          자료 {page}쪽 보기
        </button>
      )}
      <button type="button" className={BUTTON} onClick={() => setAsking(true)}>
        AI에게 물어보기
      </button>
      {/* At <body>: an ancestor's finished fade-up transform would hold fixed children. */}
      {asking &&
        createPortal(
          <ChatPanel
            open
            onClose={() => setAsking(false)}
            materialId={materialId}
            materialTitle={title}
            onJumpPage={setOpenPage}
            initialText={question}
          />,
          document.body,
        )}
      <Modal
        open={openPage !== null}
        onClose={() => setOpenPage(null)}
        title={`자료 ${openPage ?? ""}쪽`}
        size="lg"
        initialFocus="dialog"
      >
        {openPage !== null && <SourcePage materialId={materialId} page={openPage} />}
      </Modal>
    </div>
  );
}

function SourcePage({ materialId, page }: { materialId: string; page: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/materials/${materialId}/original-url?as=pdf`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json()) as { ok: boolean; url?: string; error?: string };
        if (body.ok && body.url) setUrl(body.url);
        else setError(body.error ?? "자료를 열지 못했어요. 잠시 후 다시 시도해 주세요.");
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(clientErrorMessage(e, "자료를 열지 못했어요. 연결을 확인해 주세요."));
      });
    return () => controller.abort();
  }, [materialId]);
  return (
    <div className="h-[70dvh]">
      {error ? (
        <p role="alert" className="py-10 text-center text-[16px] text-sub">
          {error}
        </p>
      ) : url ? (
        <PdfCanvasViewer src={url} page={page} requestNonce={0} />
      ) : (
        <SoftLoader label="자료를 여는 중…" />
      )}
    </div>
  );
}
