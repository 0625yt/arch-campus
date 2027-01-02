"use client";

import { useCallback, useEffect, useState } from "react";
import { ask } from "@/components/ask";
import styles from "@/components/plain.module.css";
import {
  accountWritingCount,
  clearAllAccountDataOnDevice,
  offlineEnabledFor,
  setOfflineEnabled,
} from "@/lib/offline/device";
import { listOfflineItems } from "@/lib/offline/store";

type State = { on: boolean; summaries: number; quizzes: number; writing: number };

/**
 * Offline study on this device (owner decision 1/2): off until turned on here, summaries and
 * question sets only, removed on sign-out, another account's sign-in, or 30 days unused.
 */
export function OfflineSettings({ ownerId }: { ownerId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const items = await listOfflineItems().catch(() => []);
    const mine = items.filter((item) => item.ownerId === ownerId);
    setState({
      on: offlineEnabledFor(ownerId),
      summaries: mine.filter((item) => item.kind === "summary").length,
      quizzes: mine.filter((item) => item.kind === "quiz").length,
      writing: accountWritingCount(ownerId),
    });
  }, [ownerId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function toggle() {
    if (!state || busy) return;
    if (!state.on) {
      const yes = await ask({
        title: "이 기기에 요약과 문제를 저장할까요?",
        description:
          "내 휴대폰이나 노트북에서만 켜 주세요. 학교나 PC방 같은 함께 쓰는 컴퓨터에서는 다른 사람이 볼 수 있어요. 원본 파일, 녹음, AI 질문 기록은 저장하지 않아요.",
        confirmLabel: "이 기기에 저장",
      });
      if (!yes) return;
    }
    setBusy(true);
    await setOfflineEnabled(ownerId, !state.on);
    await refresh();
    setBusy(false);
  }

  async function clearWriting() {
    if (!state || busy) return;
    const yes = await ask({
      title: "이 기기에 남은 내 글을 지울까요?",
      description:
        "내 표현으로 다시 쓴 글과 과제 초안 중 이 기기에만 있는 것이 지워져요. 다른 곳에 옮겨 두지 않았다면 되살릴 수 없어요.",
      confirmLabel: "지우기",
      destructive: true,
    });
    if (!yes) return;
    setBusy(true);
    await clearAllAccountDataOnDevice(ownerId);
    await refresh();
    setBusy(false);
  }

  if (!state) return null;
  const saved = state.summaries + state.quizzes;
  return (
    <section className={`${styles.section} fade-up fade-up-3`} aria-labelledby="offline-title">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="offline-title" className={styles.title}>
            인터넷 없이 공부하기
          </h2>
          <p className={styles.lead}>
            이 기기에서 연 요약과 문제를 저장해 두고, 지하철이나 도서관처럼 인터넷이 없을 때 볼 수
            있어요.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={state.on}
          aria-label="이 기기에 요약과 문제 저장"
          disabled={busy}
          onClick={toggle}
          className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${
            state.on ? "bg-action" : "bg-fg/15"
          }`}
        >
          <span
            className={`absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.18)] transition-transform ${
              state.on ? "translate-x-5" : ""
            }`}
          />
        </button>
      </div>
      {state.on && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <a href="/offline-study.html" className={styles.button}>
            저장한 요약·문제 보기
          </a>
          <span className={styles.sub}>
            {saved === 0
              ? "아직 저장한 게 없어요. 요약이나 문제를 한 번 열면 저장돼요"
              : `요약 ${state.summaries}개, 문제 ${state.quizzes}세트 저장됨`}
          </span>
        </div>
      )}
      <p className={styles.note}>
        로그아웃하거나, 이 기기에서 다른 계정으로 로그인하거나, 30일 동안 열지 않으면 저장한 요약과
        문제는 지워져요. 끄면 바로 지워져요.
      </p>
      {state.writing > 0 && (
        <button
          type="button"
          onClick={clearWriting}
          disabled={busy}
          className={`${styles.plainButton} mt-3`}
        >
          이 기기에 남은 내 글 {state.writing}개 지우기
        </button>
      )}
    </section>
  );
}
