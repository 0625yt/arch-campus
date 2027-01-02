"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AiSourceToggle } from "@/components/ai-source-toggle";
import { AllowanceNote, refreshAllowance } from "@/components/allowance-note";
import { readChatResponse } from "@/lib/chat-client";
import { clientErrorMessage } from "@/lib/client-error";
import {
  cancelOwnAiTask,
  dismissOwnAiTask,
  ownAiStageLabel,
  ownAiTasks,
  startOwnAiTask,
} from "@/lib/own-ai/tasks";
import { useOwnAi, useOwnAiTasks } from "@/lib/own-ai/use-own-ai";
import { ChatComposer } from "./chat-composer";
import { ChatEmptyState } from "./chat-empty-state";
import { type ChatBubble, ChatMessageList } from "./chat-message-list";
import { ChatThreadMenu, type ChatThreadSummary } from "./chat-thread-menu";

/**
 * 자료 상세 페이지의 우측 사이드 챗 패널.
 *
 * 데스크탑(md+): fixed right slide-in, 380px.
 * 모바일(<md): fixed inset-0 풀스크린 모달.
 *
 * 상태 책임:
 *   - 현재 thread (없으면 첫 메시지 전송 시 자동 생성)
 *   - 메시지 목록 (서버 fetch + stream 누적)
 *   - composer 입력
 *
 * 인용 chip 클릭 → 부모(`MaterialView`)의 page state 변경 (onJumpPage prop).
 *
 * 스트리밍: 공용 reader로 AI SDK SSE를 파싱하고 첫 토큰부터 표시.
 */
export function ChatPanel({
  open,
  onClose,
  materialId,
  materialTitle,
  onJumpPage,
  initialText,
  pageLabel,
}: {
  open: boolean;
  onClose: () => void;
  materialId: string;
  materialTitle: string;
  onJumpPage: (page: number) => void;
  /** Fills the box, in a new conversation. The student reads it and sends it. */
  initialText?: string;
  /** Set for a class: a cited page is a moment in the recording. */
  pageLabel?: (page: number) => string;
}) {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [messages, setMessages] = useState<ChatBubble[]>([]);
  const [pendingAssistant, setPendingAssistant] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const ownAi = useOwnAi();
  const [error, setError] = useState<string | null>(null);
  // hydrated unlocks the composer after the first list attempt, even a failed one.
  const [hydrated, setHydrated] = useState(false);
  // listLoaded stays false after a failure so the next open retries the list.
  const [listLoaded, setListLoaded] = useState(false);
  // Mirrors for async callbacks: a retry must not replace a conversation started meanwhile.
  const threadIdRef = useRef<string | null>(null);
  const busyRef = useRef(false);
  useEffect(() => {
    threadIdRef.current = threadId;
    busyRef.current = busy;
  }, [threadId, busy]);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  // 특정 thread의 메시지 로드 — 선택 변경 시 재사용
  const loadMessagesFor = useCallback(async (id: string) => {
    const history = await fetchMessages(id);
    if (history) setMessages(history);
  }, []);

  // open 시점에 기존 thread 목록 fetch → 가장 최근 하나 자동 선택.
  // After a failed load the student may already be chatting, so a retry only adds the
  // missing threads and opens the most recent one if nothing else is open or sending.
  useEffect(() => {
    if (!open || listLoaded) return;
    let cancelled = false;
    const failWith = (message: string) => {
      setError(message);
      setHydrated(true);
    };
    (async () => {
      try {
        const res = await fetch(`/api/chat/threads?materialId=${materialId}`);
        const body = (await res.json()) as {
          ok: boolean;
          threads?: ChatThreadSummary[];
          error?: string;
        };
        if (cancelled) return;
        if (!body.ok) {
          failWith(body.error ?? "대화 목록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.");
          return;
        }
        const list = body.threads ?? [];
        setThreads((prev) => [
          ...prev.filter((local) => !list.some((t) => t.id === local.id)),
          ...list,
        ]);
        // A question the student's own AI is still answering comes first after they return.
        const answering = ownAiTasks().find(
          (task) =>
            task.kind === "chat" && task.materialId === materialId && task.status === "active",
        );
        const recent = list.find((thread) => thread.id === answering?.threadId) ?? list[0];
        if (recent && !initialText && threadIdRef.current === null && !busyRef.current) {
          const history = await fetchMessages(recent.id);
          if (cancelled) return;
          if (threadIdRef.current === null && !busyRef.current) {
            setThreadId(recent.id);
            setMessages(history ?? []);
          }
        }
        setError(null);
        setListLoaded(true);
        setHydrated(true);
      } catch (e) {
        if (cancelled) return;
        failWith(
          clientErrorMessage(e, "대화 목록을 불러오지 못했어요. 연결을 확인하고 다시 열어 주세요."),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, materialId, listLoaded, initialText]);

  // The panel that asked may be gone: when its answer is saved, load it into this one.
  const activeQuestions = useOwnAiTasks().filter(
    (task) => task.kind === "chat" && task.materialId === materialId && task.status === "active",
  );
  const answeringThreads = activeQuestions.map((task) => task.threadId).join(",");
  const lastAnsweringRef = useRef("");
  useEffect(() => {
    const before = lastAnsweringRef.current.split(",");
    lastAnsweringRef.current = answeringThreads;
    const current = threadIdRef.current;
    if (!current || busyRef.current || !before.includes(current)) return;
    if (!answeringThreads.split(",").includes(current)) void loadMessagesFor(current);
  }, [answeringThreads, loadMessagesFor]);
  const ownTask = activeQuestions.find((task) => task.threadId === threadId);
  // A second question must wait: it would be asked without the answer still being written.
  const answering = busy || ownTask !== undefined;

  // thread 선택 — 다른 대화로 전환
  const selectThread = useCallback(
    async (id: string) => {
      if (id === threadId) return;
      setThreadId(id);
      setMessages([]);
      setPendingAssistant("");
      setError(null);
      await loadMessagesFor(id);
    },
    [threadId, loadMessagesFor],
  );

  // 새 대화 시작 — thread 없는 상태로 reset. 첫 메시지 보낼 때 POST /threads로 생성됨.
  const startNewThread = useCallback(() => {
    setThreadId(null);
    setMessages([]);
    setPendingAssistant("");
    setError(null);
  }, []);

  const renameThread = useCallback(async (id: string, nextTitle: string) => {
    try {
      const res = await fetch(`/api/chat/threads/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: nextTitle }),
      });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (!body.ok) {
        setError(body.error ?? "이름 변경 실패");
        return;
      }
      setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, title: nextTitle } : t)));
    } catch (e) {
      setError(clientErrorMessage(e, "연결이 잠시 끊겼어요. 다시 시도해 주세요."));
    }
  }, []);

  const deleteThread = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/chat/threads/${id}`, { method: "DELETE" });
        const body = (await res.json()) as { ok: boolean; error?: string };
        if (!body.ok) {
          setError(body.error ?? "삭제 실패");
          return;
        }
        setThreads((prev) => prev.filter((t) => t.id !== id));
        // 지금 보고 있던 thread가 삭제됐으면 다른 thread로 이동 또는 빈 상태
        if (id === threadId) {
          const next = threads.find((t) => t.id !== id);
          if (next) {
            setThreadId(next.id);
            await loadMessagesFor(next.id);
          } else {
            setThreadId(null);
            setMessages([]);
          }
        }
      } catch (e) {
        setError(clientErrorMessage(e, "연결이 잠시 끊겼어요. 다시 시도해 주세요."));
      }
    },
    [threadId, threads, loadMessagesFor],
  );

  // 새 메시지 들어올 때마다 스크롤 내림
  useEffect(() => {
    if (!messages.length && !pendingAssistant) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, pendingAssistant]);

  const send = useCallback(
    async (text: string) => {
      if (answering || ownAi.checking || !hydrated) return;
      setError(null);
      setBusy(true);

      // thread가 없으면 먼저 생성
      let useThreadId = threadId;
      if (!useThreadId) {
        try {
          const res = await fetch("/api/chat/threads", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ materialId }),
          });
          const body = (await res.json()) as {
            ok: boolean;
            threadId?: string;
            title?: string;
            error?: string;
          };
          if (!body.ok || !body.threadId) {
            setError(body.error ?? "대화를 시작하지 못했어요");
            setBusy(false);
            return;
          }
          useThreadId = body.threadId;
          setThreadId(useThreadId);
          // 목록 맨 앞에 새 thread 박음 — 메뉴 즉시 반영
          setThreads((prev) => [
            {
              id: body.threadId!,
              title: body.title ?? "새 대화",
              last_message_at: null,
              created_at: new Date().toISOString(),
            },
            ...prev,
          ]);
        } catch (e) {
          setError(clientErrorMessage(e, "연결이 잠시 끊겼어요. 다시 시도해 주세요."));
          setBusy(false);
          return;
        }
      }

      // 즉시 화면에 user bubble 추가 (optimistic)
      const optimisticUser: ChatBubble = {
        id: `tmp-user-${Date.now()}`,
        role: "user",
        content: text,
        citations: [],
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);
      setPendingAssistant("");
      let accumulated = "";

      if (ownAi.active) {
        const task = await startOwnAiTask({
          kind: "chat",
          materialId,
          title: "질문",
          body: { threadId: useThreadId, message: text },
        });
        const { result } = task;
        // Saved on the server either way; show it only if this conversation is still open.
        if (result && "body" in result && threadIdRef.current === useThreadId)
          setMessages((prev) => [
            ...prev,
            {
              id: `tmp-asst-${task.id}`,
              role: "assistant",
              content: result.body,
              citations: result.citations,
              created_at: new Date().toISOString(),
            },
          ]);
        else if (task.status === "error") {
          // The question was not saved, so take it back out of the conversation.
          setMessages((prev) => prev.filter((message) => message.id !== optimisticUser.id));
          setError(task.error ?? "답변을 취소했어요.");
        }
        if (task.status === "done") dismissOwnAiTask(task.id);
        setBusy(false);
        return;
      }

      try {
        const res = await fetch(`/api/chat/threads/${useThreadId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: text }),
        });

        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? "답변을 받지 못했어요. 다시 시도해 주세요.");
        }

        accumulated = await readChatResponse(res, (snapshot) => {
          accumulated = snapshot;
          setPendingAssistant(snapshot);
        });

        // stream 완료 — 인용 토큰 파싱
        setMessages((prev) => [...prev, createAssistantBubble(accumulated)]);
      } catch (e) {
        if (accumulated) {
          setMessages((prev) => [...prev, createAssistantBubble(accumulated)]);
        }
        setError(clientErrorMessage(e, "연결이 잠시 끊겼어요. 다시 시도해 주세요."));
      } finally {
        setPendingAssistant("");
        setBusy(false);
        refreshAllowance();
      }
    },
    [answering, hydrated, materialId, threadId, ownAi.active, ownAi.checking],
  );

  if (!open) return null;

  return (
    <>
      {/* 모바일 backdrop (md 미만에서만 표시) */}
      <button
        type="button"
        aria-label="자료 챗 닫기"
        className="fixed inset-0 z-40 bg-black/30 dark-dim backdrop-blur-sm md:hidden print:hidden"
        onClick={onClose}
      />

      {/* 패널 본체.
          모바일: inset-0이지만 키보드가 올라오면 100vh 기준으로 하단이 가려진다.
          dvh(visualViewport 반영)로 입력창이 항상 보이게.
          데스크탑(md↑)에선 sidebar fixed라 무관. */}
      <aside
        className="fixed inset-x-0 top-0 z-50 flex h-dvh flex-col bg-white md:inset-y-0 md:right-0 md:left-auto md:h-auto md:w-[380px] md:border-l md:border-[var(--color-apple-hairline)] md:shadow-xl print:hidden"
        data-elevated
        aria-label="자료 챗"
      >
        <header className="border-b border-line px-5 py-3.5">
          <div className="flex items-start justify-between">
            <div className="min-w-0">
              <p className="text-[16px] wght-560 text-[var(--color-apple-muted)]">
                {pageLabel ? "이 수업에 질문하기" : "이 자료 같이 보기"}
              </p>
              <h2
                className="mt-0.5 break-keep [overflow-wrap:anywhere] text-[16px] wght-620 text-[var(--color-apple-ink)]"
                title={materialTitle}
              >
                {materialTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="ml-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-surface,#f5f5f7)] hover:text-[var(--color-apple-ink)]"
              aria-label="닫기"
            >
              <X size={18} aria-hidden />
            </button>
          </div>
          <fieldset disabled={busy} className="mt-2 flex justify-end disabled:opacity-50">
            <ChatThreadMenu
              threads={threads}
              currentId={threadId}
              onSelect={(id) => void selectThread(id)}
              onCreateNew={startNewThread}
              onRename={renameThread}
              onDelete={deleteThread}
            />
          </fieldset>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4">
          {!hydrated && (
            <p className="mt-8 text-center text-[16px] wght-450 text-[var(--color-apple-muted)]">
              불러오는 중…
            </p>
          )}
          {hydrated && messages.length === 0 && !pendingAssistant && (
            <ChatEmptyState onPickPrompt={send} lecture={Boolean(pageLabel)} />
          )}
          {(messages.length > 0 || pendingAssistant) && (
            <ChatMessageList
              messages={messages}
              pendingAssistant={pendingAssistant}
              onJumpPage={onJumpPage}
              pageLabel={pageLabel}
            />
          )}
          {answering && !pendingAssistant && (
            <p role="status" className="mt-4 text-[16px] text-[var(--color-apple-muted)]">
              {ownTask
                ? ownAiStageLabel(ownTask)
                : pageLabel
                  ? "수업 내용을 살펴보고 있어요…"
                  : "자료를 살펴보고 있어요…"}
              {ownTask && (
                <button
                  type="button"
                  onClick={() => cancelOwnAiTask(ownTask.id)}
                  className="ml-2 min-h-11 px-1 wght-560 text-[var(--color-apple-action)]"
                >
                  취소
                </button>
              )}
            </p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="border-t border-[var(--color-apple-hairline)] bg-[var(--color-urgent)]/5 px-5 py-2"
          >
            <p className="text-[16px] wght-450 text-[var(--color-urgent-strong)]">{error}</p>
          </div>
        )}

        <AiSourceToggle disabled={busy} className="px-5 pb-2" />
        {!ownAi.active && (
          <AllowanceNote
            meter="chat"
            className="block px-5 pb-2 text-[14px] tabular-nums text-[var(--color-apple-muted)]"
          />
        )}
        <ChatComposer
          disabled={answering || ownAi.checking || !hydrated}
          onSubmit={send}
          initialText={initialText}
          placeholder={pageLabel ? "수업에 대해 물어보기…" : undefined}
        />
      </aside>
    </>
  );
}

function createAssistantBubble(text: string): ChatBubble {
  const { body, citations } = parseClientCitations(text);
  return {
    id: `tmp-asst-${crypto.randomUUID()}`,
    role: "assistant",
    content: body,
    citations,
    created_at: new Date().toISOString(),
  };
}

// 클라이언트 사이드 인용 토큰 파서 (서비스의 parseChatResponse와 동일 형식).
// streaming 중 partial token이 끝까지 누적된 뒤 한 번에 파싱.
const CLIENT_CITATION_RE = /\n?\[CITATIONS\](\{[\s\S]*?\})\s*$/;
function parseClientCitations(text: string): {
  body: string;
  citations: Array<{ page: number; quote: string }>;
} {
  const m = text.match(CLIENT_CITATION_RE);
  if (!m) return { body: text.trim(), citations: [] };
  try {
    const parsed = JSON.parse(m[1]) as { items?: Array<{ page: number; quote: string }> };
    if (Array.isArray(parsed.items)) {
      return {
        body: text.replace(CLIENT_CITATION_RE, "").trim(),
        citations: parsed.items.slice(0, 5),
      };
    }
  } catch {
    // fallthrough
  }
  return { body: text.trim(), citations: [] };
}

/** A thread's saved messages; null when the API refuses, [] on a network error. */
async function fetchMessages(id: string): Promise<ChatBubble[] | null> {
  try {
    const res = await fetch(`/api/chat/threads/${id}/messages`);
    const body = (await res.json()) as { ok: boolean; messages?: ChatBubble[] };
    return body.ok ? (body.messages ?? []) : null;
  } catch {
    // 일시 오류는 빈 상태로 둠
    return [];
  }
}
