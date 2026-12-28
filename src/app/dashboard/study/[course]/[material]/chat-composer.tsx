"use client";

import { ArrowUp } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import plain from "@/components/plain.module.css";
import { isImeComposing } from "@/lib/ime";

/**
 * 메시지 입력 — 한글 IME 가드(isComposing) 포함.
 * Enter 전송, Shift+Enter 줄바꿈.
 */
export function ChatComposer({
  placeholder = "이 자료에 대해 물어보기…",
  disabled,
  onSubmit,
  initialText = "",
}: {
  placeholder?: string;
  disabled: boolean;
  initialText?: string;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState(initialText);
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  // A question that came with the panel is shown at its full height.
  useEffect(() => {
    const ta = taRef.current;
    if (ta && initialText) ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
  }, [initialText]);

  function submit() {
    const value = text.trim();
    if (!value || disabled) return;
    onSubmit(value);
    setText("");
    // 다음 tick에 height 초기화
    if (taRef.current) taRef.current.style.height = "auto";
  }

  function handleKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter") return;
    // 한글 IME 조합 중에는 Enter가 후보 확정. 전송 X.
    if (isImeComposing(e.nativeEvent)) return;
    if (e.shiftKey) return;
    e.preventDefault();
    submit();
  }

  return (
    <div className="px-4 pt-2 pb-3">
      <div className="flex items-end gap-2 rounded-[20px] bg-group py-2 pr-2 pl-4 focus-within:outline-2 focus-within:outline-accent">
        <textarea
          ref={taRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            // 자동 높이 — 최대 6줄
            const ta = e.currentTarget;
            ta.style.height = "auto";
            ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
          }}
          onKeyDown={handleKey}
          disabled={disabled}
          placeholder={placeholder}
          rows={1}
          maxLength={4000}
          className="min-h-[44px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[16px] leading-[1.5] text-[var(--color-apple-ink)] outline-none placeholder:text-[var(--color-apple-muted)]"
        />
        <button
          type="button"
          onClick={submit}
          disabled={disabled || !text.trim()}
          className={`${plain.main} w-11 shrink-0 !px-0`}
          aria-label="전송"
        >
          <ArrowUp size={18} aria-hidden />
        </button>
      </div>
      <p className="mt-1.5 px-1 text-[13px] wght-450 text-[var(--color-apple-muted)]">
        이 답은 학습 보조용이에요. 본인이 직접 확인하고 정리해야 진짜 본인 것이 돼요.
      </p>
    </div>
  );
}
