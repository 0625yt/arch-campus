import { useEffect, useRef, useState } from "react";
import { WATERMARK } from "@/lib/watermark";
import { AI_DRAFT_NOTICE } from "@/lib/wizard-limits";

/**
 * 위저드 결과 화면 공통 푸터.
 *
 * AI가 만든 모든 결과물(요약·문제·발표·벼락치기·과제·자기소개서…) 끝에 일관되게 박힌다.
 *
 * 정책:
 *  - 모델 출력의 watermark가 schemas.WATERMARK("이 자료는 학습 보조용이며")를
 *    포함하면 그대로 표시.
 *  - 안 포함하거나 비어있으면 코드 상수로 fallback — 학칙·치팅 라인 보호 (CLAUDE.md §4).
 */
export function WizardWatermark({ modelText }: { modelText?: string | null }) {
  const safe = modelText?.includes(WATERMARK)
    ? modelText
    : `${WATERMARK} 본인이 다시 검토·수정해야 학습이 완성돼요.`;
  return (
    <p
      className="mt-2 text-[11px] wght-450 italic leading-[1.55] text-[var(--color-apple-muted)]"
      style={{ letterSpacing: "-0.012em" }}
    >
      {safe}
    </p>
  );
}

/**
 * Bold AI-draft warning for body-writing wizards (CLAUDE.md §4 guard 1). Always the fixed
 * code constant, never model text, and placed at both the head and the tail of a result.
 */
export function AiDraftNotice({ className = "" }: { className?: string }) {
  return (
    <p
      role="note"
      className={`rounded-[12px] bg-[var(--color-urgent-soft)] px-4 py-3 text-[13px] leading-[1.55] wght-560 text-[var(--color-urgent-strong)] ${className}`}
      style={{ letterSpacing: "-0.012em" }}
    >
      <span aria-hidden="true">⚠️ </span>
      {AI_DRAFT_NOTICE.lead} <strong className="wght-700">{AI_DRAFT_NOTICE.warning}</strong>{" "}
      {AI_DRAFT_NOTICE.responsibility}
    </p>
  );
}

/**
 * The first-class "rewrite in my own words" action (CLAUDE.md §4 guard 3): the largest
 * button on a body-draft result.
 */
export function RewriteInOwnWordsButton({
  onClick,
  disabled,
  busyLabel,
}: {
  onClick: () => void;
  disabled?: boolean;
  busyLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="min-h-12 rounded-full bg-action px-6 text-[15px] wght-620 text-on-action transition-all hover:-translate-y-px hover:shadow-[0_8px_20px_-6px_rgba(0,0,0,0.3)] active:translate-y-0 disabled:cursor-not-allowed disabled:bg-[var(--color-apple-hairline)] disabled:text-[var(--color-apple-muted)] disabled:hover:translate-y-0 disabled:hover:shadow-none"
      style={{ letterSpacing: "-0.012em" }}
    >
      {disabled && busyLabel ? busyLabel : "내 표현으로 다시 쓰기"}
    </button>
  );
}

const isShown = (element: Element) => element.getClientRects().length > 0;

/**
 * Tab state for a result card whose editor tab is where the student rewrites the draft.
 * `openEditor` switches to that tab and puts the cursor in its first text field. While saved
 * edits load, focus waits on the editor area itself; the request is dropped if the student
 * moves focus elsewhere or the result is hidden, so it never pulls focus back later.
 */
export function useRewriteInEditor(editorTab: number) {
  const [tab, setTab] = useState(0);
  // Each activation is a new request, so pressing the button again always moves the cursor.
  const [request, setRequest] = useState(0);
  const editorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!request) return;
    const cancel = () => setRequest(0);
    // The student moved to another tab before the editor was ready: drop the request.
    if (tab !== editorTab) {
      cancel();
      return;
    }
    const root = editorRef.current;
    if (!root) return;
    if (!isShown(root)) {
      cancel();
      return;
    }
    root.scrollIntoView({ block: "start" });
    const tryFocus = () => {
      if (!isShown(root)) {
        cancel();
        return true;
      }
      const field = [
        ...root.querySelectorAll<HTMLTextAreaElement>("textarea:not([disabled])"),
      ].find(isShown);
      if (!field) return false;
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: "center" });
      cancel();
      return true;
    };
    if (tryFocus()) return;
    // Saved edits are still loading with the fields disabled: hold focus on the editor area
    // and wait for an enabled field, unless the student goes somewhere else first.
    if (!root.hasAttribute("tabindex")) root.tabIndex = -1;
    root.focus({ preventScroll: true });
    const observer = new MutationObserver(() => {
      if (tryFocus()) observer.disconnect();
    });
    const onFocusIn = (event: FocusEvent) => {
      if (event.target !== root) {
        observer.disconnect();
        cancel();
      }
    };
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["disabled", "class", "hidden"],
    });
    document.addEventListener("focusin", onFocusIn);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [request, tab, editorTab]);
  return {
    tab,
    setTab,
    editorRef,
    openEditor: () => {
      setTab(editorTab);
      setRequest((count) => count + 1);
    },
  };
}

/**
 * 위저드 결과 화면을 묶는 공통 컨테이너.
 * 안에 자유 마크업 + 결과 카드들 + (선택) 공용 워터마크.
 */
export function WizardResultShell({
  title,
  subtitle,
  children,
  watermark,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  /** 모델이 만든 워터마크. 없거나 형식 위반이면 안전 fallback. */
  watermark?: string | null;
}) {
  return (
    <section className="flex flex-col gap-6 fade-up">
      <header className="rounded-[18px] bg-white p-7 sm:p-9">
        <p className="text-[12px] wght-560 text-[var(--color-apple-action)]">결과</p>
        <h2
          className="mt-3 text-[24px] leading-[1.2] wght-620 text-[var(--color-apple-ink)] sm:text-[28px]"
          style={{ letterSpacing: "-0.012em" }}
        >
          {title}
        </h2>
        {subtitle && (
          <p
            className="mt-2 text-[13.5px] wght-450 leading-[1.55] text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {subtitle}
          </p>
        )}
      </header>

      {children}

      <WizardWatermark modelText={watermark} />
    </section>
  );
}
