"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/modal";
import { SoftLoader } from "@/components/soft-loader";
import { clientErrorMessage } from "@/lib/client-error";
import { lecturePageStart } from "@/lib/lecture-material";
import { lecturePlace, useFromLecture } from "./lecture-source";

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

interface Source {
  materialId: string;
  title: string;
  /** Set when the question came from a class: the page of that moment. */
  lecture?: { href: string; at: number };
}

/** After an answer was checked: read the page it came from, or ask about it, without leaving. */
export function QuizSourceActions({
  quizId,
  questionId,
  page,
  question,
}: {
  quizId: string;
  questionId: number;
  page: number | null;
  /** What the chat box starts with. The student sends it. */
  question: string;
}) {
  const router = useRouter();
  const fromLecture = useFromLecture();
  const [openPage, setOpenPage] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A quiz can be made from several materials, so the server says which one this question is from.
  async function withSource(open: (source: Source) => void) {
    if (source) return open(source);
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/quiz/${quizId}/source?question=${questionId}`);
      const body = (await response.json()) as { ok: boolean; error?: string } & Source;
      if (!body.ok) return setError(body.error ?? "자료를 열지 못했어요. 다시 눌러 주세요.");
      const found = { materialId: body.materialId, title: body.title, lecture: body.lecture };
      setSource(found);
      open(found);
    } catch (e) {
      setError(clientErrorMessage(e, "자료를 열지 못했어요. 연결을 확인해 주세요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap gap-2 print:hidden">
      {page !== null && (
        <button
          type="button"
          className={BUTTON}
          disabled={busy}
          onClick={() =>
            withSource((found) =>
              found.lecture ? router.push(found.lecture.href) : setOpenPage(page),
            )
          }
        >
          {fromLecture ? "수업에서 나온 곳 보기" : `자료 ${page}쪽 보기`}
        </button>
      )}
      <button
        type="button"
        className={BUTTON}
        disabled={busy}
        onClick={() => withSource(() => setAsking(true))}
      >
        AI에게 물어보기
      </button>
      {error && (
        <p role="alert" className="w-full text-[14px] text-sub">
          {error}
        </p>
      )}
      {/* At <body>: an ancestor's finished fade-up transform would hold fixed children. */}
      {asking &&
        source &&
        createPortal(
          <ChatPanel
            open
            onClose={() => setAsking(false)}
            materialId={source.materialId}
            materialTitle={source.title}
            onJumpPage={(cited) =>
              source.lecture
                ? router.push(source.lecture.href.replace(/t=\d+$/, `t=${lecturePageStart(cited)}`))
                : setOpenPage(cited)
            }
            pageLabel={source.lecture ? lecturePlace : undefined}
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
        {openPage !== null && source && (
          <SourcePage materialId={source.materialId} page={openPage} />
        )}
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
