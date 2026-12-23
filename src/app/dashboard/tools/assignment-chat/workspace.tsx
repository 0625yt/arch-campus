"use client";

import {
  ArrowRight,
  ChevronDown,
  Copy,
  FileText,
  LoaderCircle,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  Component,
  type ComponentType,
  type LazyExoticComponent,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { OwnWordsField, useOwnWords } from "@/components/own-words";
import { WizardReferences } from "@/components/wizard-draft";
import { AiDraftNotice, RewriteInOwnWordsButton } from "@/components/wizard-shell";
import {
  ANSWER_FORMATS,
  type AssignmentChatReplyT,
  type AssignmentChatRequestT,
  CHAT_STARTERS,
  ChatFormatChoice,
  type ChatFormatChoiceT,
  type ChatPlanT,
  type CustomAssignmentToolT,
  chatReplyBodyText,
  formatChatReplyText,
  getChatTable,
  looksLikeDraftReply,
} from "@/lib/assignment-chat";
import { ASSIGNMENT_REQUEST_MAX_CHARS } from "@/lib/assignment-workspace";
import {
  type AssignmentPdfWithRole,
  assignmentResponse,
  uploadAssignmentPdf,
} from "@/lib/assignment-workspace-client";
import { clientErrorMessage } from "@/lib/client-error";
import { copyDraftText } from "@/lib/draft-clipboard";
import { isImeComposing } from "@/lib/ime";
import { keyedItems } from "@/lib/keyed-items";
import { ownWordsStorageKey } from "@/lib/own-words";
import {
  type ConversationTool,
  type ToolJob,
  type ToolThread,
  type ToolThreadDetail,
  type ToolTurn,
  toolLabels,
} from "@/lib/tool-conversations";
import { WIZARD_DRAFT_NOTICE, WIZARD_MATERIAL_LIMIT } from "@/lib/wizard-limits";
import { AssignmentStartContext } from "../assignment/assignment-storage";

// Both open only after the student acts (a saved job, or "hand off to the workspace"). Loading
// them on demand keeps every wizard's result card and schemas out of each tool page's first load.
const LazyLoading = () => (
  <p role="status" className="flex items-center gap-2 py-3 text-sm text-fg-muted">
    <LoaderCircle size={16} aria-hidden className="motion-safe:animate-spin" /> 불러오는 중이에요.
  </p>
);
type LazyLoader<P> = () => Promise<ComponentType<P>>;

/**
 * A lazy component that can be loaded again after a failed chunk request. React caches a
 * rejected lazy import, so each retry gets a fresh lazy wrapper keyed by attempt number.
 */
function retryableLazy<P extends object>(load: LazyLoader<P>) {
  const byAttempt = new Map<number, LazyExoticComponent<ComponentType<P>>>();
  return (attempt: number) => {
    let LazyPart = byAttempt.get(attempt);
    if (!LazyPart) {
      LazyPart = lazy(() => load().then((component) => ({ default: component })));
      byAttempt.set(attempt, LazyPart);
    }
    return LazyPart;
  };
}

const savedWizardResultFor = retryableLazy(() =>
  import("@/components/saved-wizard-result").then((m) => m.SavedWizardResult),
);
const assignmentWorkspaceFor = retryableLazy(() =>
  import("../assignment/workspace").then((m) => m.AssignmentWorkspace),
);

function isChunkLoadError(error: unknown) {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "ChunkLoadError" ||
    /Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
      error.message,
    )
  );
}

/**
 * Keeps a failed on-demand chunk (stale tab after a deploy, flaky network) inside its own box,
 * with a retry that keeps the conversation and drafts mounted. Any other error is rethrown so
 * real bugs still reach the dashboard error page.
 */
class LazyPart extends Component<
  { render: (attempt: number) => ReactNode },
  { error: unknown; attempt: number }
> {
  state: { error: unknown; attempt: number } = { error: null, attempt: 0 };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    const { error, attempt } = this.state;
    if (error && !isChunkLoadError(error)) throw error;
    if (!error) {
      return <Suspense fallback={<LazyLoading />}>{this.props.render(attempt)}</Suspense>;
    }
    return (
      <div className="space-y-2 py-3 text-sm text-fg-muted">
        <p role="alert">이 부분을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => this.setState({ error: null, attempt: attempt + 1 })}
            className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-sm text-fg hover:bg-surface-strong"
          >
            다시 불러오기
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-fg-muted underline-offset-4 hover:underline"
          >
            페이지 새로고침(작성 중인 내용은 사라져요)
          </button>
        </div>
      </div>
    );
  }
}

const field =
  "w-full resize-y rounded-xl border border-[var(--color-apple-hairline)] bg-transparent px-3.5 py-2.5 text-sm leading-relaxed";
const action =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-4 py-2 text-sm wght-620 text-on-accent hover:opacity-90 disabled:opacity-45";
const secondary =
  "inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong px-3.5 py-2 text-sm wght-560 hover:bg-surface-strong disabled:opacity-45";

type Message =
  | {
      id: string;
      role: "user";
      content: string;
      state?: ToolTurn["state"];
      mode?: ToolTurn["mode"];
      format?: ChatFormatChoiceT;
    }
  | {
      id: string;
      role: "assistant";
      reply: AssignmentChatReplyT;
      /** A draft (finish reply or long prose) that keeps its warnings and rewrite editor. */
      draft?: boolean;
      /** A "마무리 정리" reply. */
      finish?: boolean;
    };
const blankPlan: ChatPlanT = {
  topic: "",
  kind: "discussion",
  reportType: "분석",
  targetPages: null,
  durationMin: null,
  guideOnly: false,
  confirmedConditions: [],
  studentNotes: [],
};
const planLabels = {
  discussion: "채팅으로 정리",
  report: "리포트",
  slides: "발표",
  both: "리포트와 발표",
};

function messagesFromTurns(turns: ToolTurn[]): Message[] {
  return turns.flatMap((turn): Message[] => [
    { id: turn.id, role: "user", content: turn.prompt, mode: turn.mode, state: turn.state },
    ...(turn.reply
      ? [
          {
            id: `${turn.id}-answer`,
            role: "assistant" as const,
            reply: turn.reply,
            draft: turn.mode === "finish" || looksLikeDraftReply(turn.reply),
            finish: turn.mode === "finish",
          },
        ]
      : []),
  ]);
}

export function AssignmentChat({
  materials,
  custom,
  tool = "assignment-chat",
  readLocation = true,
  initialWork,
  ownerId,
}: {
  materials: { id: string; title: string }[];
  custom?: CustomAssignmentToolT;
  tool?: ConversationTool;
  readLocation?: boolean;
  initialWork?: ReactNode;
  ownerId?: string;
}) {
  const scope: ConversationTool = custom ? `custom:${custom.id}` : tool;
  const toolName = custom?.name ?? toolLabels[tool as keyof typeof toolLabels] ?? "도구";
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState(custom?.starter ?? "");
  const [format, setFormat] = useState<ChatFormatChoiceT>("auto");
  const [files, setFiles] = useState<AssignmentPdfWithRole[]>([]);
  const [plan, setPlan] = useState<ChatPlanT | null>(null);
  const [handoff, setHandoff] = useState(false);
  const handoffBackRef = useRef<HTMLButtonElement>(null);
  // The button that opened the workspace unmounts; move keyboard focus to the way back.
  useEffect(() => {
    if (handoff) handoffBackRef.current?.focus();
  }, [handoff]);
  const [finishing, setFinishing] = useState(false);
  const [extra, setExtra] = useState("");
  const [completedRequest, setCompletedRequest] = useState("");
  const [final, setFinal] = useState<AssignmentChatReplyT | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [threads, setThreads] = useState<ToolThread[]>([]);
  const [selectedThread, setSelectedThread] = useState<ToolThread | null>(null);
  const [historyMore, setHistoryMore] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [olderTurns, setOlderTurns] = useState<string | null>(null);
  const [job, setJob] = useState<ToolJob | null>(null);
  const [screen, setScreen] = useState<"start" | "chat">(initialWork ? "start" : "chat");
  const [formVersion, setFormVersion] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const listId = useId();
  const pending = useRef(false);
  const navigation = useRef(0);
  const retry = useRef<{
    thread: string;
    id: string;
    prompt: string;
    mode: ToolTurn["mode"];
    format: ChatFormatChoiceT;
  } | null>(null);
  const activeId = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const followReply = useRef(false);
  const finishRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const hasReply = messages.some((message) => message.role === "assistant");
  const waitingForAnswer = messages.some(
    (message) => message.role === "user" && message.state === "answering",
  );

  const endpoint = (id: string) =>
    `/api/tools/conversations/${id}?tool=${encodeURIComponent(scope)}`;

  async function reloadThreads(offset = 0) {
    setHistoryError("");
    try {
      const data = await assignmentResponse<{ items: ToolThread[]; more: boolean }>(
        await fetch(`/api/tools/conversations?tool=${encodeURIComponent(scope)}&offset=${offset}`, {
          cache: "no-store",
        }),
      );
      setThreads((old) =>
        offset
          ? [...old, ...data.items.filter((item) => !old.some((thread) => thread.id === item.id))]
          : data.items,
      );
      setHistoryMore(data.more);
    } catch (cause) {
      setHistoryError(clientErrorMessage(cause, "대화 목록을 불러오지 못했어요."));
    }
  }

  function setLocation(id: string | null, mode: "push" | "replace" = "replace") {
    if (!readLocation) return;
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("conversation", id);
    else url.searchParams.delete("conversation");
    if (url.href !== window.location.href) {
      if (mode === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    }
  }

  function cancelPanelAction() {
    navigation.current += 1;
    pending.current = false;
    followReply.current = false;
    setBusy("");
    setError("");
    setOpening(false);
    setHandoff(false);
    setHistoryOpen(false);
  }

  function focusPanel() {
    requestAnimationFrame(() => {
      panelRef.current?.focus({ preventScroll: true });
      panelRef.current?.scrollIntoView({ block: "start" });
    });
  }

  function startNew(mode: "push" | "replace" = "push", moveFocus = true) {
    cancelPanelAction();
    activeId.current = null;
    retry.current = null;
    setSelectedThread(null);
    setLocation(null, mode);
    setScreen(initialWork ? "start" : "chat");
    setFormVersion((version) => version + 1);
    setDraft(custom?.starter ?? "");
    setFormat("auto");
    setMessages([]);
    setFiles([]);
    setPlan(null);
    setJob(null);
    setOlderTurns(null);
    setFinishing(false);
    setExtra("");
    setCompletedRequest("");
    setFinal(null);
    if (moveFocus) {
      focusPanel();
      void reloadThreads();
    }
  }

  async function openThread(id: string, mode: "push" | "replace" = "push", moveFocus = true) {
    if (id === activeId.current && !opening && !handoff) {
      setHistoryOpen(false);
      if (moveFocus) focusPanel();
      return;
    }
    cancelPanelAction();
    activeId.current = null;
    setSelectedThread(null);
    setMessages([]);
    setFiles([]);
    setPlan(null);
    setJob(null);
    setFinal(null);
    setOlderTurns(null);
    setDraft("");
    setFormat("auto");
    setFinishing(false);
    setScreen("chat");
    setOpening(true);
    const version = navigation.current;
    try {
      const data = await assignmentResponse<ToolThreadDetail>(
        await fetch(endpoint(id), { cache: "no-store" }),
      );
      if (version !== navigation.current) return;
      activeId.current = id;
      retry.current = null;
      setSelectedThread(data.thread);
      setLocation(id, mode);
      const last = data.turns.at(-1);
      const completed = last?.mode === "finish" && last.reply ? last : null;
      setFormat(data.turns.findLast((turn) => turn.reply)?.reply?.requestedFormat ?? "auto");
      setMessages(messagesFromTurns(completed ? data.turns.slice(0, -1) : data.turns));
      setFiles(data.files);
      setPlan(data.plan);
      setFinal(completed?.reply ?? null);
      setCompletedRequest(completed?.prompt ?? "");
      setJob(data.job);
      setOlderTurns(data.before);
      setExtra("");
    } catch (cause) {
      if (version === navigation.current) {
        setError(clientErrorMessage(cause, "대화를 불러오지 못했어요."));
        setLocation(null, "replace");
      }
    } finally {
      if (version === navigation.current) {
        setOpening(false);
        if (moveFocus) focusPanel();
      }
    }
  }

  async function loadOlder() {
    if (!olderTurns || !activeId.current) return;
    const id = activeId.current;
    await act("이전 메시지를 불러오는 중", async (isCurrent) => {
      const data = await assignmentResponse<Pick<ToolThreadDetail, "turns" | "before">>(
        await fetch(`${endpoint(id)}&before=${encodeURIComponent(olderTurns)}`),
      );
      if (!isCurrent()) return;
      setOlderTurns(data.before);
      setMessages((current) => [...messagesFromTurns(data.turns), ...current]);
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: Each mounted tool owns its initial list and optional conversation deep link.
  useEffect(() => {
    void reloadThreads();
    if (!readLocation) return;
    const readConversation = (resetIfEmpty: boolean) => {
      const id = new URLSearchParams(window.location.search).get("conversation");
      if (id && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
        void openThread(id, "replace", false);
      } else if (id || resetIfEmpty) {
        startNew("replace", false);
      }
    };
    readConversation(false);
    const onPopState = () => readConversation(true);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [scope, readLocation]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Only poll the open job or answer while its state can change.
  useEffect(() => {
    if (
      !selectedThread ||
      (!waitingForAnswer && (!job || !["pending", "running"].includes(job.status)))
    )
      return;
    const id = selectedThread.id;
    let lastSignature: string | null = null;
    const timer = setInterval(async () => {
      // A light status check first; the whole conversation only once a turn has changed.
      const statusResponse = await fetch(`${endpoint(id)}&view=status`, {
        cache: "no-store",
      }).catch(() => null);
      if (!statusResponse?.ok || activeId.current !== id) return;
      const status: { job: ToolJob | null; answering: boolean; signature: string } | null =
        await statusResponse.json().catch(() => null);
      if (!status || activeId.current !== id) return;
      setJob(status.job);
      if (!waitingForAnswer) return;
      if (status.answering && (lastSignature === null || status.signature === lastSignature)) {
        lastSignature = status.signature;
        return;
      }
      const response = await fetch(endpoint(id), { cache: "no-store" }).catch(() => null);
      if (!response?.ok || activeId.current !== id) return;
      const data: ToolThreadDetail | null = await response.json().catch(() => null);
      if (!data || activeId.current !== id) return;
      lastSignature = status.signature;
      setJob(data.job);
      const fresh = messagesFromTurns(data.turns);
      const ids = new Set(fresh.map((message) => message.id));
      const earliest = fresh[0]?.id;
      setMessages((old) => [
        ...(earliest
          ? old
              .slice(
                0,
                Math.max(
                  0,
                  old.findIndex((message) => message.id === earliest),
                ),
              )
              .filter((message) => !ids.has(message.id))
          : []),
        ...fresh,
      ]);
      setPlan(data.plan);
      setFiles(data.files);
    }, 2500);
    return () => clearInterval(timer);
  }, [selectedThread, job?.status, scope, waitingForAnswer]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Follow a new reply after its content has rendered.
  useEffect(() => {
    if (followReply.current) {
      followReply.current = false;
      endRef.current?.scrollIntoView({ block: "end", behavior: "auto" });
    }
  }, [messages, final]);

  async function act(label: string, run: (isCurrent: () => boolean) => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(label);
    setError("");
    const version = navigation.current;
    const isCurrent = () => version === navigation.current;
    try {
      await run(isCurrent);
    } catch (cause) {
      if (isCurrent()) {
        setError(clientErrorMessage(cause, "잠시 후 다시 시도해 주세요."));
      }
    } finally {
      if (isCurrent()) {
        pending.current = false;
        setBusy("");
      }
    }
  }

  async function attach(list: FileList | null) {
    const pdfs = Array.from(list ?? []);
    if (!pdfs.length) return;
    if (files.length + pdfs.length > WIZARD_MATERIAL_LIMIT) {
      setError("PDF는 8개까지 연결할 수 있어요.");
      return;
    }
    await act("PDF를 읽는 중", async (isCurrent) => {
      const errors: string[] = [];
      for (const pdf of pdfs) {
        try {
          const result = await uploadAssignmentPdf(pdf);
          if (!isCurrent()) return;
          setFiles((current) => [...current, { ...result, role: "reading" }]);
        } catch (cause) {
          if (!isCurrent()) return;
          errors.push(`${pdf.name} · ${clientErrorMessage(cause, "읽지 못했어요.")}`);
        }
      }
      if (errors.length) setError(errors.join("\n"));
    });
  }

  async function turn(
    mode: AssignmentChatRequestT["mode"],
    additionalRequest?: string,
    saved?: Extract<Message, { role: "user" }>,
  ) {
    const prompt =
      saved?.content ??
      (mode === "chat"
        ? draft.trim()
        : additionalRequest?.trim() || "지금까지 논의한 내용을 정리해 주세요.");
    if (!prompt) return;
    const threadId = activeId.current ?? retry.current?.thread ?? crypto.randomUUID();
    const previous = retry.current;
    const answerFormat = saved?.format ?? format;
    const turnId =
      saved?.id ??
      (previous?.thread === threadId &&
      previous.mode === mode &&
      previous.prompt === prompt &&
      previous.format === answerFormat
        ? previous.id
        : crypto.randomUUID());
    await act(mode === "chat" ? "답변을 작성하는 중" : "대화를 정리하는 중", async (isCurrent) => {
      retry.current = { thread: threadId, id: turnId, mode, prompt, format: answerFormat };
      const response = await fetch(`/api/tools/conversations/${threadId}/turns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          answerFormat,
          tool: scope,
          turnId,
          prompt,
          files: files.map((file) => ({ ...file.source, role: file.role })),
          custom: custom ? { name: custom.name, instructions: custom.instructions } : undefined,
        }),
      });
      if (!isCurrent()) {
        void reloadThreads();
        return;
      }
      if (response.status === 502) {
        activeId.current = threadId;
        setLocation(threadId);
        setMessages((current) => [
          ...current.filter(
            (message) => message.id !== turnId && message.id !== `${turnId}-answer`,
          ),
          { id: turnId, role: "user", content: prompt, state: "error", mode, format: answerFormat },
        ]);
        void reloadThreads();
      }
      const result = await assignmentResponse<{ thread: ToolThread; reply: AssignmentChatReplyT }>(
        response,
      );
      if (!isCurrent()) {
        void reloadThreads();
        return;
      }
      retry.current = null;
      activeId.current = result.thread.id;
      setSelectedThread(result.thread);
      setLocation(result.thread.id);
      setThreads((current) => [
        result.thread,
        ...current.filter((thread) => thread.id !== result.thread.id),
      ]);
      setPlan(result.reply.plan ?? plan);
      setFormat(result.reply.requestedFormat ?? answerFormat);
      followReply.current = true;
      if (mode === "finish") {
        setMessages((current) =>
          current.filter((message) => message.id !== turnId && message.id !== `${turnId}-answer`),
        );
        setFinal(result.reply);
        setCompletedRequest(additionalRequest ?? "");
        setFinishing(false);
      } else {
        setMessages((current) => [
          ...current.filter(
            (message) => message.id !== turnId && message.id !== `${turnId}-answer`,
          ),
          ...(final
            ? [
                {
                  id: `summary-${turnId}`,
                  role: "assistant" as const,
                  reply: final,
                  draft: true,
                  finish: true,
                },
              ]
            : []),
          { id: turnId, role: "user", content: prompt },
          {
            id: `${turnId}-answer`,
            role: "assistant",
            reply: result.reply,
            draft: looksLikeDraftReply(result.reply),
          },
        ]);
        setDraft("");
        setFinal(null);
        setCompletedRequest("");
      }
    });
  }

  return (
    <div className="mt-3 grid min-w-0 items-start gap-2 lg:mt-5 lg:grid-cols-[minmax(164px,210px)_minmax(0,1fr)] lg:gap-4 lg:gap-6">
      <nav
        aria-label="대화 목록"
        className="min-w-0 space-y-2 border-line lg:sticky lg:top-4 lg:rounded-xl lg:border lg:bg-surface lg:p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="hidden text-sm wght-700 lg:block">대화 목록</h2>
          <button
            type="button"
            aria-expanded={historyOpen}
            aria-controls={listId}
            onClick={() => setHistoryOpen((open) => !open)}
            className="inline-flex min-h-11 items-center gap-1 text-sm wght-620 lg:hidden"
          >
            대화 목록{" "}
            <ChevronDown size={16} aria-hidden className={historyOpen ? "rotate-180" : ""} />
          </button>
          {initialWork && screen === "start" && (
            <button
              type="button"
              onClick={() => {
                setHistoryOpen(false);
                setScreen("chat");
                focusPanel();
              }}
              className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-lg px-2.5 text-xs wght-620 text-fg hover:bg-surface-strong lg:hidden"
            >
              <MessageSquare size={15} aria-hidden /> 질문하기
            </button>
          )}
          <button
            type="button"
            onClick={() => startNew()}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-surface-strong px-2.5 text-xs wght-620 hover:bg-surface"
          >
            <Plus size={15} aria-hidden /> 새 채팅
          </button>
        </div>
        <div id={listId} className={historyOpen ? "space-y-2" : "hidden space-y-2 lg:block"}>
          {threads.length ? (
            <ul className="max-h-[30vh] space-y-0.5 overflow-y-auto overscroll-contain lg:max-h-[56vh]">
              {threads.map((thread) => (
                <li key={thread.id}>
                  <button
                    type="button"
                    aria-current={selectedThread?.id === thread.id ? "true" : undefined}
                    onClick={() => void openThread(thread.id)}
                    className="min-h-11 w-full break-words rounded-lg px-2.5 py-2 text-left text-xs leading-relaxed hover:bg-surface-strong aria-[current=true]:bg-surface-strong aria-[current=true]:font-semibold"
                  >
                    {thread.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            !historyError && <p className="text-xs text-fg-muted">질문을 보내면 여기에 저장돼요.</p>
          )}
          {historyError && (
            <p role="alert" className="text-xs text-[var(--color-urgent-strong)]">
              {historyError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {historyMore && (
              <button
                type="button"
                className="min-h-11 px-2 text-xs text-fg"
                onClick={() => void reloadThreads(threads.length)}
              >
                대화 더 보기
              </button>
            )}
            {historyError && (
              <button
                type="button"
                className="min-h-11 px-2 text-xs text-fg"
                onClick={() => void reloadThreads()}
              >
                목록 다시 불러오기
              </button>
            )}
          </div>
          {initialWork && (
            <Link
              href="/dashboard/history"
              className="inline-flex min-h-11 items-center px-2 text-xs text-fg-muted hover:underline"
            >
              이전 생성 결과
            </Link>
          )}
        </div>
      </nav>
      <section
        ref={panelRef}
        tabIndex={-1}
        aria-label="도구 작업 화면"
        className="grid min-w-0 scroll-mt-4 items-start gap-4 outline-none"
      >
        {initialWork && (
          <div key={formVersion} hidden={screen !== "start"}>
            <div className="mb-3 hidden justify-end lg:flex">
              <button
                type="button"
                onClick={() => {
                  setScreen("chat");
                  focusPanel();
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm text-fg hover:bg-surface-strong"
              >
                <MessageSquare size={16} aria-hidden /> 질문하기
              </button>
            </div>
            <AssignmentStartContext.Provider value={formVersion}>
              {initialWork}
            </AssignmentStartContext.Provider>
          </div>
        )}
        {screen === "chat" &&
          (opening ? (
            <p
              role="status"
              className="native-card flex items-center gap-2 p-5 text-sm text-fg-muted"
            >
              <LoaderCircle size={16} aria-hidden className="motion-safe:animate-spin" /> 대화를
              불러오는 중이에요.
            </p>
          ) : handoff ? (
            <div>
              <button
                ref={handoffBackRef}
                type="button"
                className={`${secondary} mb-4`}
                onClick={() => setHandoff(false)}
              >
                ‹ 대화로 돌아가기
              </button>
              <LazyPart
                render={(attempt) => {
                  const Workspace = assignmentWorkspaceFor(attempt);
                  return (
                    <Workspace
                      materials={materials}
                      chatPlan={plan ?? blankPlan}
                      chatFiles={files}
                      initialRequest={completedRequest}
                      ownerId={selectedThread ? ownerId : undefined}
                      conversationId={selectedThread?.id}
                    />
                  );
                }}
              />
            </div>
          ) : (
            <>
              <section className="native-card min-w-0 space-y-5 p-5 sm:p-8">
                <header className="border-b border-[var(--color-apple-hairline)] pb-4">
                  <h1 className="text-3xl wght-700 tracking-tight sm:text-4xl">{toolName}</h1>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--color-apple-muted)]">
                    {custom
                      ? "저장한 작업 방식을 적용해요. 과제 내용이나 질문을 보내 주세요."
                      : tool === "assignment-chat"
                        ? "과제 안내와 내 초안을 검토하고, 필요한 답을 단계별 안내·체크리스트·비교표로 받아 보세요."
                        : "저장된 작업을 열어 이어서 질문하거나, 도구에 대해 바로 질문하세요."}
                  </p>
                </header>
                {selectedThread && (
                  <a
                    className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-sm text-fg hover:bg-surface"
                    href={`/api/tools/conversations/${selectedThread.id}/export?tool=${encodeURIComponent(scope)}`}
                    download
                  >
                    AI 사용 기록 내려받기
                  </a>
                )}
                {!messages.length && !custom && tool === "assignment-chat" && !job && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {CHAT_STARTERS.map(({ label, text }) => (
                      <button
                        key={label}
                        type="button"
                        className={secondary}
                        onClick={() => {
                          setDraft(text);
                          inputRef.current?.focus();
                        }}
                      >
                        <MessageSquare size={15} aria-hidden /> {label}
                      </button>
                    ))}
                  </div>
                )}
                {job && (
                  <section
                    className="space-y-2 rounded-xl border border-line bg-surface px-4 py-3"
                    aria-label="저장된 도구 작업"
                  >
                    <h2 className="text-sm wght-700">저장된 작업</h2>
                    {job.request && (
                      <details>
                        <summary className="cursor-pointer py-2 text-sm wght-620">
                          입력한 내용
                        </summary>
                        <p className="whitespace-pre-wrap break-words text-sm text-fg-muted">
                          {job.request}
                        </p>
                      </details>
                    )}
                    {job.status === "done" && job.payload ? (
                      <LazyPart
                        render={(attempt) => {
                          const Saved = savedWizardResultFor(attempt);
                          return (
                            <Saved tool={job.tool} payload={job.payload ?? {}} ownerId={ownerId} />
                          );
                        }}
                      />
                    ) : job.status === "done" && (job.result || job.evidence.length > 0) ? (
                      <details>
                        <summary className="cursor-pointer py-2 text-sm wght-620">
                          생성 결과와 출처
                        </summary>
                        <AiDraftNotice className="mb-3" />
                        <div className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                          {job.result}
                        </div>
                        <AiDraftNotice className="mt-3" />
                        {job.evidence.length > 0 && (
                          <ul className="mt-3 space-y-2 text-xs text-fg-muted">
                            {job.evidence.map((ref) => (
                              <li key={ref}>{ref}</li>
                            ))}
                          </ul>
                        )}
                      </details>
                    ) : (
                      <p className="text-xs text-fg-muted">
                        {job.status === "error" || job.status === "cancelled"
                          ? "이 작업은 결과를 완료하지 못했어요."
                          : job.status === "done"
                            ? "작업을 완료했어요."
                            : "결과를 생성하는 중이에요."}
                      </p>
                    )}
                  </section>
                )}
                {olderTurns && (
                  <button
                    type="button"
                    className={secondary}
                    disabled={!!busy}
                    onClick={() => void loadOlder()}
                  >
                    이전 메시지 보기
                  </button>
                )}
                {messages.length > 0 && (
                  <ol className="space-y-5" aria-label="과제 대화">
                    {messages.map((message) => (
                      <li key={message.id}>
                        {message.role === "user" ? (
                          <div className="ml-auto max-w-[90%]">
                            <p className="whitespace-pre-wrap break-words rounded-xl rounded-tr-sm bg-[var(--color-apple-action)] px-4 py-3 text-sm leading-relaxed text-on-accent">
                              {message.content}
                            </p>
                            {message.state === "error" && (
                              <button
                                type="button"
                                disabled={!!busy}
                                onClick={() =>
                                  void turn(message.mode ?? "chat", undefined, message)
                                }
                                className="min-h-11 px-2 text-xs text-fg"
                              >
                                이 질문 다시 시도
                              </button>
                            )}
                            {message.state === "answering" && (
                              <p className="pt-2 text-xs text-fg-muted">
                                답변을 작성하는 중이에요.
                              </p>
                            )}
                          </div>
                        ) : message.draft ? (
                          <DraftAnswer
                            reply={message.reply}
                            ownerId={ownerId}
                            copyLabel={message.finish ? "정리 복사" : "답변 복사"}
                          />
                        ) : (
                          <Answer reply={message.reply} />
                        )}
                      </li>
                    ))}
                  </ol>
                )}

                {final && (
                  <section
                    className="rounded-2xl border border-[var(--color-apple-hairline)] p-4"
                    aria-label="과제 마무리 결과"
                  >
                    <h2 className="mb-2 text-sm wght-700">마무리 정리</h2>
                    <DraftAnswer
                      key={final.heading}
                      reply={final}
                      ownerId={ownerId}
                      copyLabel="정리 복사"
                    />
                  </section>
                )}

                {finishing ? (
                  <section className="rounded-xl border border-[var(--color-apple-hairline)] p-4">
                    <label className="block text-sm wght-620">
                      추가 요청 사항 (선택)
                      <textarea
                        ref={finishRef}
                        className={`${field} mt-2`}
                        rows={3}
                        maxLength={ASSIGNMENT_REQUEST_MAX_CHARS}
                        value={extra}
                        disabled={!!busy}
                        onChange={(event) => setExtra(event.target.value)}
                        placeholder="예: 수정할 부분을 3개로 압축하고, 문단별로 정리해 줘."
                      />
                    </label>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <AnswerFormatPicker value={format} onChange={setFormat} disabled={!!busy} />
                      <button
                        type="button"
                        className={secondary}
                        disabled={!!busy}
                        onClick={() => setFinishing(false)}
                      >
                        대화 계속하기
                      </button>
                      <button
                        type="button"
                        className={extra.trim() ? secondary : action}
                        disabled={!!busy}
                        onClick={() => void turn("finish")}
                      >
                        건너뛰고 정리
                      </button>
                      {extra.trim() && (
                        <button
                          type="button"
                          className={action}
                          disabled={!!busy}
                          onClick={() => void turn("finish", extra.trim())}
                        >
                          요청 반영해 정리
                        </button>
                      )}
                    </div>
                  </section>
                ) : (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void turn("chat");
                    }}
                    className="space-y-3"
                  >
                    <label className="block text-sm wght-620">
                      과제 질문 또는 내 초안
                      <textarea
                        ref={inputRef}
                        className={`${field} mt-2`}
                        value={draft}
                        rows={4}
                        maxLength={3800}
                        disabled={!!busy}
                        placeholder="예: 두 글을 비교하는 과제인데 어떤 기준으로 읽으면 될까요?"
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (
                            (event.metaKey || event.ctrlKey) &&
                            event.key === "Enter" &&
                            !isImeComposing(event.nativeEvent)
                          ) {
                            event.preventDefault();
                            void turn("chat");
                          }
                        }}
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileRef}
                        type="file"
                        multiple
                        accept="application/pdf,.pdf"
                        aria-label="채팅 PDF 첨부"
                        hidden
                        onChange={(event) => {
                          void attach(event.currentTarget.files);
                          event.currentTarget.value = "";
                        }}
                      />
                      <button
                        type="button"
                        className={secondary}
                        disabled={!!busy}
                        onClick={() => fileRef.current?.click()}
                      >
                        <Paperclip size={16} aria-hidden /> PDF 첨부
                      </button>
                      <AnswerFormatPicker value={format} onChange={setFormat} disabled={!!busy} />
                      <button type="submit" className={action} disabled={!!busy || !draft.trim()}>
                        <Send size={15} aria-hidden /> 전송
                      </button>
                      {hasReply && (
                        <button
                          type="button"
                          className={secondary}
                          disabled={!!busy}
                          onClick={() => {
                            setFinishing(true);
                            requestAnimationFrame(() => finishRef.current?.focus());
                          }}
                        >
                          대화 마무리
                        </button>
                      )}
                    </div>
                  </form>
                )}
                {hasReply && (tool === "assignment-chat" || tool === "assignment" || custom) && (
                  <button
                    type="button"
                    className={action}
                    disabled={!!busy}
                    onClick={() => setHandoff(true)}
                  >
                    Word·PPT 작업으로 <ArrowRight size={15} aria-hidden />
                  </button>
                )}
                {busy && (
                  <p role="status" className="flex items-center gap-2 text-sm">
                    <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden />
                    {busy}…
                  </p>
                )}
                {error && (
                  <p
                    role="alert"
                    className="whitespace-pre-line text-sm text-[var(--color-urgent-strong)]"
                  >
                    {error}
                  </p>
                )}
                <div ref={endRef} />
              </section>
              <aside
                aria-label="과제 작업 정보"
                className="space-y-3 rounded-xl border border-[var(--color-apple-hairline)] p-4"
              >
                <h2 className="text-sm wght-700">연결한 PDF</h2>
                {files.length ? (
                  <ul className="space-y-2">
                    {files.map((file) => (
                      <li key={file.source.id} className="flex items-start gap-2 text-xs">
                        <FileText size={15} className="shrink-0" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <span className="block break-words">
                            {file.source.title}
                            {file.pageCount ? ` · ${file.pageCount}쪽` : ""}
                            {file.needsReview && " · 읽기 확인 필요"}
                          </span>
                          <select
                            aria-label={`${file.source.title} 용도`}
                            value={file.role}
                            disabled={!!busy}
                            className="mt-1 max-w-full rounded border border-[var(--color-apple-hairline)] bg-transparent p-1"
                            onChange={(event) => {
                              const role = event.target.value === "brief" ? "brief" : "reading";
                              setFiles((current) =>
                                current.map((item) =>
                                  item.source.id === file.source.id ? { ...item, role } : item,
                                ),
                              );
                              setPlan((current) =>
                                current ? { ...current, confirmedConditions: [] } : null,
                              );
                            }}
                          >
                            <option value="reading">읽기 자료</option>
                            <option value="brief">과제 안내</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          aria-label={`${file.source.title} 제거`}
                          disabled={!!busy}
                          onClick={() => {
                            setFiles((current) =>
                              current.filter((item) => item.source.id !== file.source.id),
                            );
                            setPlan((current) =>
                              current ? { ...current, confirmedConditions: [] } : null,
                            );
                          }}
                        >
                          <X size={15} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[var(--color-apple-muted)]">
                    파일 없이 질문부터 시작할 수 있어요.
                  </p>
                )}
                {plan?.topic && (
                  <div className="border-t border-[var(--color-apple-hairline)] pt-3">
                    <h2 className="mb-2 text-sm wght-700">과제 조건</h2>
                    <p className="break-words text-sm wght-620">{plan.topic}</p>
                    <p className="mt-1 text-xs text-[var(--color-apple-muted)]">
                      {[
                        planLabels[plan.kind],
                        plan.targetPages ? `${plan.targetPages}쪽` : "",
                        plan.durationMin ? `${plan.durationMin}분 발표` : "",
                        plan.guideOnly ? "작성 가이드" : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {plan.confirmedConditions.length > 0 && (
                      <details className="mt-2 rounded-lg bg-surface px-3">
                        <summary className="cursor-pointer py-2.5 text-sm wght-620">
                          확인한 조건 {plan.confirmedConditions.length}개
                        </summary>
                        <ul className="list-disc space-y-1.5 break-words pb-3 pl-4 text-sm text-fg-muted">
                          {keyedItems(plan.confirmedConditions).map(({ item, key }) => (
                            <li key={key}>{item}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                )}
                {tool !== "assignment" && (
                  <Link
                    href="/dashboard/tools/assignment"
                    className="block text-xs wght-560 text-[var(--color-apple-action)] hover:underline"
                  >
                    과제 도우미 열기
                  </Link>
                )}
              </aside>
            </>
          ))}
      </section>
    </div>
  );
}

function AnswerFormatPicker({
  value,
  onChange,
  disabled,
}: {
  value: ChatFormatChoiceT;
  onChange: (format: ChatFormatChoiceT) => void;
  disabled: boolean;
}) {
  return (
    <label className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong px-2.5 text-xs text-fg-muted">
      <span>답변 형식</span>
      <select
        className="min-h-10 bg-transparent pr-1 text-sm wght-620 text-fg"
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const option = ChatFormatChoice.safeParse(event.target.value);
          if (option.success) onChange(option.data);
        }}
      >
        {Object.entries(ANSWER_FORMATS).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * A finish ("마무리 정리") reply is a draft the student may paste into an assignment, so it keeps
 * the bold warning at both ends and the rewrite editor (CLAUDE.md §4) wherever it is shown:
 * just finished, earlier in a continued conversation, or restored from the server.
 */
function DraftAnswer({
  reply,
  ownerId,
  copyLabel,
}: {
  reply: AssignmentChatReplyT;
  ownerId?: string;
  copyLabel: string;
}) {
  const own = useOwnWords(
    ownerId ? ownWordsStorageKey(ownerId, "assignment-chat", reply) : undefined,
  );
  const [copyStatus, setCopyStatus] = useState("");
  return (
    <div className="min-w-0 space-y-3">
      <AiDraftNotice />
      <Answer reply={reply} copyLabel={copyLabel} />
      <div className="flex flex-wrap items-center gap-2">
        <RewriteInOwnWordsButton onClick={() => own.start(chatReplyBodyText(reply))} />
        {own.text !== null && (
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line-strong px-4 text-sm wght-620 hover:bg-surface-strong"
            onClick={async () => {
              try {
                await copyDraftText(
                  `${WIZARD_DRAFT_NOTICE}\n\n${own.text ?? ""}\n\n${WIZARD_DRAFT_NOTICE}`,
                );
                setCopyStatus("고친 글을 복사했어요.");
              } catch {
                setCopyStatus("복사 권한을 확인해 주세요.");
              }
            }}
          >
            <Copy size={14} aria-hidden /> 고친 글 복사
          </button>
        )}
        <span role="status" className="text-xs text-fg-muted">
          {copyStatus}
        </span>
      </div>
      {own.text !== null && (
        <OwnWordsField
          value={own.text}
          onChange={own.update}
          activation={own.activation}
          status={own.status}
          hint="정리를 내 생각과 말투로 고쳐 써요. 과제에 쓸 때는 고친 글을 복사해요."
        />
      )}
      <AiDraftNotice />
    </div>
  );
}

function Answer({
  reply,
  copyLabel = "답변 복사",
}: {
  reply: AssignmentChatReplyT;
  copyLabel?: string;
}) {
  const [copyStatus, setCopyStatus] = useState("");
  const entries = keyedItems(reply.sections);
  const table = reply.format === "table" ? getChatTable(reply) : null;
  const checklist = reply.format === "checklist";
  const List = reply.format === "steps" ? "ol" : "ul";
  return (
    <div className="min-w-0 space-y-3 rounded-xl border border-line bg-surface p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="min-w-0 break-words text-[15px] wght-700">{reply.heading}</h3>
        {reply.format && (
          <p className="text-xs wght-620 text-accent">{ANSWER_FORMATS[reply.format]}</p>
        )}
      </header>
      {table ? (
        <section
          aria-label="답변 표"
          tabIndex={table.headers.length > 2 ? 0 : undefined}
          className="overflow-x-auto rounded-md"
        >
          {table.headers.length > 2 && (
            <p
              className={`mb-2 text-xs text-fg-muted ${table.headers.length > 3 ? "sm:hidden" : "min-[400px]:hidden"}`}
            >
              표가 잘리면 옆으로 밀어 나머지 열을 볼 수 있어요.
            </p>
          )}
          <table
            aria-label={reply.heading}
            className="w-full table-fixed border-collapse text-left text-sm leading-relaxed"
            style={{ minWidth: table.headers.length > 2 ? table.headers.length * 94 : undefined }}
          >
            <thead className="bg-surface-strong text-fg-muted">
              <tr>
                {keyedItems(table.headers).map(({ item, key }, index) => (
                  <th
                    key={key}
                    scope="col"
                    className={`break-words p-2 wght-620 ${index === 0 && table.headers.length === 2 ? "w-[32%]" : ""}`}
                  >
                    {item}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {entries.map(({ item, key }, index) => (
                <tr key={key} className="align-top">
                  <th scope="row" className="break-words p-2 wght-620">
                    {table.rows[index][0]}
                  </th>
                  {keyedItems(table.rows[index].slice(1)).map(
                    ({ item: cell, key: cellKey }, cellIndex) => (
                      <td className="p-2" key={cellKey}>
                        <p className="whitespace-pre-wrap break-words">{cell}</p>
                        {cellIndex === table.headers.length - 2 && (
                          <WizardReferences references={item.references} />
                        )}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <List
          className={
            reply.format === "steps"
              ? "list-decimal space-y-3 pl-5 marker:text-accent"
              : "space-y-3"
          }
        >
          {entries.map(({ item, key }) => (
            <li
              key={key}
              className={`text-sm leading-relaxed ${checklist ? "flex items-start gap-2.5" : ""}`}
            >
              {checklist && (
                <span
                  aria-hidden
                  className="mt-1 size-3.5 shrink-0 rounded-[3px] border border-line-strong"
                />
              )}
              <div className="min-w-0">
                {item.label && <p className="break-words wght-620">{item.label}</p>}
                <p className="whitespace-pre-wrap break-words">{item.text}</p>
                <WizardReferences references={item.references} />
              </div>
            </li>
          ))}
        </List>
      )}
      {reply.question && (
        <p className="border-t border-[var(--color-apple-hairline)] pt-2 text-sm wght-560">
          {reply.question}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-2 border-t border-line pt-1">
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1.5 text-xs wght-620 text-fg-muted hover:bg-surface-strong hover:text-fg"
          onClick={async () => {
            try {
              await copyDraftText(formatChatReplyText(reply));
              setCopyStatus("복사했어요.");
            } catch {
              setCopyStatus("복사 권한을 확인해 주세요.");
            }
          }}
        >
          <Copy size={14} aria-hidden /> {copyLabel}
        </button>
        <span role="status" className="text-xs text-fg-muted">
          {copyStatus}
        </span>
      </div>
    </div>
  );
}
