"use client";

import { ClipboardCheck, FileUp } from "lucide-react";
import { useId, useState } from "react";
import { SoftLoader } from "@/components/soft-loader";
import form from "@/components/tool-form.module.css";
import { downloadAssignment } from "@/lib/assignment-export";
import {
  MAX_SUBMISSION_CHARS,
  type SubmissionCheck,
  SubmissionCriteria,
} from "@/lib/assignment-submission";
import { assignmentResponse } from "@/lib/assignment-workspace-client";
import { clientErrorMessage } from "@/lib/client-error";
import { draftKeyFor, useSessionDraft } from "@/lib/hooks/use-session-draft";
import { kstDateKey, kstTimeLabel } from "@/lib/kst";

const labels = { met: "충족", missing: "빠짐", uncertain: "확인 필요" };
const labelStyle = {
  met: "text-success",
  missing: "text-urgent-strong",
  uncertain: "text-fg-muted",
};
const inputStyle = `${form.field} mt-2`;
type ReviewResult = { checks: SubmissionCheck[]; modelId: string; checkedAt: string };

export function SubmissionReviewForm({
  initialCriteria = "",
  title,
  draft,
  onEditSection,
  ownerId,
}: {
  initialCriteria?: string;
  title?: string;
  draft?: { text: string; sections: { id: number; heading: string }[] };
  onEditSection?: (id: number) => void;
  /** Set on the tool's own page only: keeps the pasted text over a reload. */
  ownerId?: string;
}) {
  const [criteria, setCriteria] = useState(initialCriteria);
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const resultId = useId();
  useSessionDraft(draftKeyFor(ownerId, "submission-review"), { criteria, body }, (saved) => {
    if (saved.criteria) setCriteria(saved.criteria);
    if (saved.body) setBody(saved.body);
  });
  const lines = [
    ...new Set(
      criteria
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ];
  const valid = SubmissionCriteria.safeParse(lines).success;
  const draftText = draft?.text ?? body;
  const canReview =
    !!file || (draftText.trim().length >= 20 && draftText.length <= MAX_SUBMISSION_CHARS);

  function changed() {
    setResult(null);
    setError("");
  }

  async function review() {
    if (busy || !valid || !canReview) return;
    setBusy(true);
    changed();
    try {
      const form = new FormData();
      for (const line of lines) form.append("criterion", line);
      if (file) form.set("document", file);
      else form.set("draft", draftText);
      if (draft) form.set("sections", JSON.stringify(draft.sections));
      const output = await assignmentResponse<ReviewResult>(
        await fetch("/api/wizards/assignment/submission-review", { method: "POST", body: form }),
      );
      setResult(output);
      requestAnimationFrame(() => document.getElementById(resultId)?.focus());
    } catch (cause) {
      setError(clientErrorMessage(cause, "잠시 후 다시 점검해 주세요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form
        className="space-y-7"
        onSubmit={(event) => {
          event.preventDefault();
          void review();
        }}
      >
        <fieldset disabled={busy} className="grid gap-7 md:grid-cols-2">
          <label className="block min-w-0 text-[16px] wght-620">
            교수님이 요구한 조건
            <textarea
              className={inputStyle}
              rows={6}
              maxLength={9500}
              value={criteria}
              placeholder="한 줄에 한 가지 조건을 적으세요. 예: 두 사례의 공통점과 차이점을 설명한다."
              onChange={(event) => {
                setCriteria(event.currentTarget.value);
                changed();
              }}
            />
            <span className="mt-1 block text-[14px] text-fg-muted">최대 22개, 조건당 420자</span>
          </label>
          {draft ? (
            <p className="self-start rounded-lg bg-surface p-3 text-[15px] text-fg-muted">
              지금 편집 중인 내용을 그대로 점검해요.
            </p>
          ) : (
            <div className="min-w-0">
              <label className="block text-[16px] wght-620">
                내가 쓴 문서
                <textarea
                  className={inputStyle}
                  disabled={!!file}
                  rows={6}
                  maxLength={MAX_SUBMISSION_CHARS}
                  value={body}
                  placeholder="수정한 본문을 붙여 넣으세요."
                  onChange={(event) => {
                    setBody(event.currentTarget.value);
                    changed();
                  }}
                />
              </label>
              <label className="mt-2 flex min-h-14 cursor-pointer items-center gap-2.5 rounded-[20px] bg-group px-5 wght-560 text-[15px] text-fg">
                <FileUp size={16} aria-hidden />
                <span className="min-w-0 break-words">
                  {file ? file.name : "내 문서 파일 올리기"}
                </span>
                <input
                  type="file"
                  aria-label="내 문서 파일 올리기"
                  accept=".pdf,.docx,.pptx,.txt"
                  className="sr-only"
                  onChange={(event) => {
                    const selected = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (!selected) return;
                    changed();
                    if (selected.size > 4_000_000) setError("첨부 파일은 4MB까지 읽을 수 있어요.");
                    else setFile(selected);
                  }}
                />
              </label>
              <p className="mt-1 text-[14px] text-fg-muted">PDF, DOCX, PPTX, TXT, 4MB 이하</p>
              {file && (
                <button
                  type="button"
                  className="min-h-11 rounded-lg px-2 text-[14px] text-accent hover:bg-surface"
                  onClick={() => {
                    setFile(null);
                    changed();
                  }}
                >
                  첨부 파일 제거
                </button>
              )}
            </div>
          )}
        </fieldset>
        {draft && !canReview && (
          <p className="text-[15px] text-fg-muted">본문을 20~36,000자 입력하면 점검할 수 있어요.</p>
        )}
        {criteria && !valid && (
          <p className="text-[15px] text-urgent-strong">조건은 한 줄에 2~420자, 최대 22개예요.</p>
        )}
        {error && (
          <p role="alert" className="text-[15px] text-urgent-strong">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !valid || !canReview}
          className={`${form.go} max-sm:w-full`}
        >
          {busy ? <SoftLoader size={16} /> : <ClipboardCheck size={16} aria-hidden />}
          {busy ? "조건과 본문 대조 중…" : "제출 전 점검"}
        </button>
      </form>
      {result && (
        <section className="pt-6" aria-labelledby={resultId}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id={resultId} tabIndex={-1} className="text-[24px] wght-700 tracking-[-0.04em]">
              점검 결과
            </h2>
            <button
              type="button"
              className="min-h-11 text-[14px] wght-560"
              onClick={() => {
                const report = [
                  title ?? "제출 전 내 초안 점검",
                  kstDateKey(result.checkedAt) +
                    " " +
                    kstTimeLabel(result.checkedAt) +
                    " (한국 시간)",
                  `도구: ${result.modelId}`,
                  "활용 목적: 학생이 작성한 문서와 과제 조건 대조",
                  ...result.checks.map((item) =>
                    [
                      `${labels[item.status]}: ${item.requirement}`,
                      item.page ? `문서 ${item.page}쪽` : "",
                      item.quote,
                      item.next,
                    ]
                      .filter(Boolean)
                      .join("\n"),
                  ),
                  "내가 검증하거나 수정한 내용",
                ].join("\n\n");
                downloadAssignment(
                  new Blob([report], { type: "text/plain;charset=utf-8" }),
                  "제출점검-AI-사용기록.txt",
                );
              }}
            >
              AI 사용 기록 내려받기
            </button>
          </div>
          <p className="mt-1 text-[15px] text-fg-muted">
            {Object.entries(labels)
              .map(
                ([status, label]) =>
                  label +
                  " " +
                  result.checks.filter((item) => item.status === status).length +
                  "개",
              )
              .join(", ")}
          </p>
          <ul className="mt-3 divide-y divide-line border-t border-line">
            {result.checks.map((item) => (
              <li key={item.requirement} className="space-y-2 py-3.5">
                <p className={`text-[14px] wght-700 ${labelStyle[item.status]}`}>
                  {labels[item.status]}
                </p>
                <h3 className="break-words text-[15px] wght-620">{item.requirement}</h3>
                {item.quote && (
                  <blockquote className="break-words rounded-[18px] bg-group px-4 py-3 text-[15px] leading-relaxed text-fg-muted">
                    <span className="mb-1 block text-[14px] wght-620">
                      {item.page ? `문서 ${item.page}쪽` : "문서에서 찾은 원문"}
                    </span>
                    {item.quote}
                  </blockquote>
                )}
                <p className="break-words text-[15px] leading-relaxed">{item.next}</p>
                {item.section && onEditSection && (
                  <button
                    type="button"
                    className="min-h-11 text-[15px] wght-620 text-accent hover:underline"
                    onClick={() => onEditSection(item.section ?? 0)}
                  >
                    {draft?.sections.find(({ id }) => id === item.section)?.heading ?? "해당 부분"}{" "}
                    수정하기
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
