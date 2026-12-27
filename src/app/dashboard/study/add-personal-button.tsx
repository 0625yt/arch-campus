"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "@/components/modal";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import { clientErrorMessage } from "@/lib/client-error";
import { isImeComposing } from "@/lib/ime";

/**
 * 개인 공부 주제 (자격증, 시험, 개인 공부) 직접 생성 트리거.
 *
 * 의도: 정규 강의는 시간표 한 번 올리면 자동 등록되니까 이 버튼이 필요 없고,
 * 학생이 자기 의지로 추가하는 건 정보처리기사·토익·공무원처럼 시간표에
 * 없는 주제뿐이다. 그래서 "주제 추가" 라벨로 통일.
 */
export function AddPersonalButton({ variant = "primary" }: { variant?: "primary" | "ghost" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/courses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), category: "personal" }),
      });
      const json = (await res.json()) as
        | { ok: true; course: { id: string; name: string } }
        | { ok: false; error: string };
      if (!json.ok) {
        setError(json.error);
        return;
      }
      setOpen(false);
      setName("");
      // 사이드바·페이지 새로고침
      router.refresh();
      router.push(`/dashboard/study/${json.course.id}`);
    } catch (e) {
      setError(clientErrorMessage(e, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."));
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit = name.trim().length > 0 && !submitting;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          variant === "primary"
            ? "inline-flex min-h-11 items-center gap-1 rounded-[16px] bg-action px-4 text-sm wght-560 text-on-action transition-opacity hover:opacity-90"
            : "inline-flex min-h-11 items-center gap-1.5 rounded-[16px] text-[13px] text-fg-muted transition-colors hover:text-fg"
        }
      >
        <Plus size={15} aria-hidden />
        주제 추가
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="개인 공부 주제 추가"
        description="시간표에 없는 자격증, 시험, 개인 공부 주제를 따로 관리해요. 자료 업로드, 문제 점검, 오답 복습은 정규 강의와 똑같이 동작합니다."
      >
        <label className="flex flex-col gap-2">
          <span className="text-[15px] wght-560 text-[var(--color-apple-muted)]">주제 이름</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: 정보처리기사 / TOEIC / 개인 사이드 프로젝트"
            maxLength={60}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isImeComposing(e.nativeEvent) && canSubmit) handleCreate();
            }}
            className={form.field}
          />
        </label>

        {error && <p className={`${plain.alert} mt-3`}>{error}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-11 rounded-[16px] px-4 text-[16px] wght-450 text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]"
          >
            취소
          </button>
          <button type="button" onClick={handleCreate} disabled={!canSubmit} className={plain.main}>
            {submitting ? "만드는 중…" : "주제 만들기"}
          </button>
        </div>
      </Modal>
    </>
  );
}
