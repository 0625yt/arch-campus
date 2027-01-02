"use client";
import plain from "@/components/plain.module.css";

// §4 치팅 라인 — suggested prompt에 "답 알려줘"·"본문 써줘" 류 0개.
// 핵심 정리·헷갈리는 부분·시험 우선순위 위주로.
const SUGGESTED_PROMPTS = [
  "이 자료 핵심 3가지로 정리해줘",
  "내가 헷갈릴 만한 부분 짚어줘",
  "이 자료로 시험 본다면 뭘 먼저 봐야 해?",
];

const LECTURE_PROMPTS = [
  "교수님이 여러 번 강조한 게 뭐야?",
  "내가 헷갈릴 만한 부분 짚어줘",
  "이 수업에서 든 예시를 쉽게 풀어줘",
];

export function ChatEmptyState({
  onPickPrompt,
  lecture = false,
}: {
  onPickPrompt: (text: string) => void;
  lecture?: boolean;
}) {
  return (
    <div className="flex flex-col items-stretch gap-4 py-6">
      <div className="text-center">
        <p className="text-[18px] wght-620 text-[var(--color-apple-ink)]">
          {lecture ? "수업에서 놓친 게 있나요?" : "이 자료, 같이 볼까요?"}
        </p>
        <p className="mt-2 text-[16px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]">
          {lecture ? (
            "교수님 말씀 안에서만 답하고, 언제 하신 말씀인지 알려 드려요."
          ) : (
            <>
              자료 안에서만 답해요. 본문은 직접 쓰셔야 하지만,
              <br />
              핵심 잡기나 헷갈리는 부분 짚기는 같이 해요.
            </>
          )}
        </p>
      </div>

      <ul className="flex flex-col gap-2">
        {(lecture ? LECTURE_PROMPTS : SUGGESTED_PROMPTS).map((p) => (
          <li key={p}>
            <button
              type="button"
              onClick={() => onPickPrompt(p)}
              className={`${plain.button} w-full text-left`}
            >
              {p}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
