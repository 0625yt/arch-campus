import {
  canGenerate,
  type DesktopResult,
  desktopProviders,
  getDesktopBridge,
  savedProvider,
} from "@/lib/desktop-bridge";
import type {
  OwnAiChatDone,
  OwnAiQuizDone,
  OwnAiRun,
  OwnAiStep,
  OwnAiSummaryDone,
} from "@/lib/own-ai-protocol";

/**
 * Work done by the student's own AI on this PC.
 *
 * Tasks live at module level, so they go on while the student moves between pages. The answers
 * collected so far stay with a failed task: pressing the button again after a usage limit
 * continues instead of spending the student's plan twice.
 */
export type OwnAiKind = "summary" | "quiz" | "chat";
type OwnAiDone = OwnAiSummaryDone | OwnAiQuizDone | OwnAiChatDone;

export interface OwnAiTaskInput {
  kind: OwnAiKind;
  materialId: string;
  title: string;
  courseId?: string | null;
  body: Record<string, unknown>;
  /** The upload's reading job: the material has no text before it ends. */
  waitForJobId?: string;
}

export interface OwnAiTask {
  id: string;
  kind: OwnAiKind;
  materialId: string;
  title: string;
  courseId: string | null;
  /** The conversation a question belongs to. */
  threadId: string | null;
  status: "active" | "done" | "error";
  /** What the student sees while it runs. */
  stage: "reading" | "queued" | "thinking" | "checking";
  progress: { done: number; total: number };
  error: string | null;
  result: OwnAiDone | null;
}

interface Entry {
  key: string;
  input: OwnAiTaskInput;
  outputs: Record<string, string>;
  view: OwnAiTask;
  cancelled: boolean;
  running: boolean;
  finished: Promise<OwnAiTask>;
}

const UNREACHABLE = "PC 앱과 연결하지 못했어요. 앱을 다시 열어 주세요.";
const OFFLINE = "연결이 잠깐 끊겼어요. 다시 시도해 주세요.";
/** A real task needs a few steps; this only stops a loop that never settles. */
const MAX_STEPS = 40;
const JOB_POLL_MS = 3_000;
const JOB_WAIT_MS = 15 * 60_000;

class TaskError extends Error {}
class Cancelled extends Error {}

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let snapshot: OwnAiTask[] = [];

function publish(): void {
  snapshot = [...entries.values()].map((entry) => entry.view);
  for (const listener of listeners) listener();
}

export function subscribeOwnAiTasks(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function ownAiTasks(): OwnAiTask[] {
  return snapshot;
}

function patch(entry: Entry, change: Partial<OwnAiTask>): void {
  entry.view = { ...entry.view, ...change };
  publish();
}

/* The app runs one prompt at a time. Questions go ahead of a long summary's next part. */
let locked = false;
const queue: Array<{ first: boolean; start: () => void }> = [];

function lock(first: boolean): Promise<void> {
  if (!locked) {
    locked = true;
    return Promise.resolve();
  }
  return new Promise((start) => queue.push({ first, start }));
}

function unlock(): void {
  const next = queue.findIndex((item) => item.first);
  const [item] = queue.splice(Math.max(next, 0), 1);
  if (item) item.start();
  else locked = false;
}

/** For a PDF being read while the student waits to upload: next in line, one run at a time. */
export async function runInTurn<T>(work: () => Promise<T>): Promise<T> {
  await lock(true);
  try {
    return await work();
  } finally {
    unlock();
  }
}

/** For the box in settings, which calls the app directly. Null when a task is using it. */
export async function runWhenIdle<T>(work: () => Promise<T>): Promise<T | null> {
  if (locked) return null;
  locked = true;
  try {
    return await work();
  } finally {
    unlock();
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function assertWanted(entry: Entry): void {
  if (entry.cancelled) throw new Cancelled();
}

async function runPrompt(entry: Entry, run: OwnAiRun): Promise<string> {
  patch(entry, { stage: "queued" });
  await lock(entry.input.kind === "chat");
  try {
    assertWanted(entry);
    const bridge = getDesktopBridge();
    if (!bridge || !canGenerate(bridge)) throw new TaskError(UNREACHABLE);
    patch(entry, { stage: "thinking" });
    entry.running = true;
    const call = () =>
      bridge.ai.generate?.({
        provider: savedProvider(desktopProviders(bridge)),
        tier: run.tier,
        json: run.json,
        prompt: run.prompt,
      });
    let result: DesktopResult<{ text: string }> | undefined;
    try {
      result = await call();
      // We hold the lock, so this is a run left over from before the page reloaded.
      for (let i = 0; i < 3 && result && !result.ok && result.code === "busy"; i++) {
        await bridge.ai.cancel();
        await sleep(1_000);
        assertWanted(entry);
        result = await call();
      }
    } catch (error) {
      if (error instanceof Cancelled) throw error;
      throw new TaskError(UNREACHABLE);
    }
    assertWanted(entry);
    if (!result) throw new TaskError(UNREACHABLE);
    if (!result.ok) throw new TaskError(result.message);
    return result.data.text;
  } finally {
    entry.running = false;
    unlock();
  }
}

async function requestStep(entry: Entry): Promise<OwnAiStep<OwnAiDone>> {
  const bridge = getDesktopBridge();
  if (!bridge) throw new TaskError(UNREACHABLE);
  const payload = JSON.stringify({
    ...entry.input.body,
    provider: savedProvider(desktopProviders(bridge)),
    runId: entry.view.id,
    outputs: entry.outputs,
  });
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(`/api/own-ai/${entry.input.kind}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: payload,
      });
    } catch {
      if (attempt >= 2) throw new TaskError(OFFLINE);
      await sleep(1_000 * (attempt + 1));
      assertWanted(entry);
      continue;
    }
    if (response.status === 429 && attempt < 2) {
      const seconds = Number(response.headers.get("retry-after"));
      await sleep(Math.min(Math.max(seconds || 10, 1), 65) * 1_000);
      assertWanted(entry);
      continue;
    }
    const step = (await response.json().catch(() => null)) as OwnAiStep<OwnAiDone> | null;
    if (!step) throw new TaskError(OFFLINE);
    return step;
  }
}

async function waitForReading(entry: Entry, jobId: string): Promise<void> {
  patch(entry, { stage: "reading" });
  const deadline = Date.now() + JOB_WAIT_MS;
  while (Date.now() < deadline) {
    assertWanted(entry);
    try {
      const response = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
      const body = (await response.json()) as {
        ok: boolean;
        job?: { status: string; errorMessage: string | null };
      };
      if (response.status === 404) throw new TaskError("올린 자료를 찾지 못했어요.");
      if (body.job?.status === "done") return;
      if (body.job?.status === "error" || body.job?.status === "cancelled")
        throw new TaskError(body.job.errorMessage ?? "자료를 읽지 못했어요. 다시 올려 주세요.");
    } catch (error) {
      if (error instanceof TaskError) throw error;
      // A dropped connection: ask again.
    }
    await sleep(JOB_POLL_MS);
  }
  throw new TaskError("자료를 읽는 데 너무 오래 걸려요. 자료 화면에서 요약을 다시 눌러 주세요.");
}

async function drive(entry: Entry): Promise<void> {
  if (entry.input.waitForJobId) {
    await waitForReading(entry, entry.input.waitForJobId);
    entry.input = { ...entry.input, waitForJobId: undefined };
  }
  for (let i = 0; i < MAX_STEPS; i++) {
    assertWanted(entry);
    patch(entry, { stage: "checking" });
    const step = await requestStep(entry);
    if (!step.ok) {
      if (step.discardOutputs) entry.outputs = {};
      throw new TaskError(step.error);
    }
    // A finished save wins over a cancel that came too late.
    if (step.done) {
      patch(entry, { status: "done", result: step });
      return;
    }
    const { done, total } = step.progress;
    patch(entry, { progress: { done, total } });
    for (const [index, run] of step.runs.entries()) {
      entry.outputs[run.id] = await runPrompt(entry, run);
      patch(entry, { progress: { done: Math.min(done + index + 1, total), total } });
    }
  }
  entry.outputs = {};
  throw new TaskError("내 AI의 답을 정리하지 못했어요. 다시 시도해 주세요.");
}

async function execute(entry: Entry): Promise<OwnAiTask> {
  try {
    await drive(entry);
  } catch (error) {
    if (error instanceof Cancelled) entries.delete(entry.view.id);
    patch(entry, {
      status: "error",
      error:
        error instanceof Cancelled ? null : error instanceof TaskError ? error.message : OFFLINE,
    });
  }
  return entry.view;
}

function start(entry: Entry): Promise<OwnAiTask> {
  entry.cancelled = false;
  entry.view = { ...entry.view, status: "active", stage: "queued", error: null };
  publish();
  entry.finished = execute(entry);
  return entry.finished;
}

/**
 * Starts a task, or continues the same one: a running task is joined, a failed one resumes with
 * the answers it already has. Resolves when the task ends; a cancelled task ends with no error.
 */
export function startOwnAiTask(input: OwnAiTaskInput): Promise<OwnAiTask> {
  const key = JSON.stringify([input.kind, input.materialId, input.body]);
  for (const entry of entries.values()) {
    if (entry.key === key && entry.view.status === "active" && !entry.cancelled)
      return entry.finished;
    if (entry.key === key && entry.view.status === "error") return start(entry);
    // A new request replaces what an earlier one of the same kind left on screen.
    if (
      entry.view.status !== "active" &&
      entry.view.kind === input.kind &&
      entry.view.materialId === input.materialId
    )
      entries.delete(entry.view.id);
  }
  const id = crypto.randomUUID();
  const entry: Entry = {
    key,
    input,
    outputs: {},
    cancelled: false,
    running: false,
    finished: Promise.resolve(null as unknown as OwnAiTask),
    view: {
      id,
      kind: input.kind,
      materialId: input.materialId,
      title: input.title,
      courseId: input.courseId ?? null,
      threadId: typeof input.body.threadId === "string" ? input.body.threadId : null,
      status: "active",
      stage: "queued",
      progress: { done: 0, total: 1 },
      error: null,
      result: null,
    },
  };
  entries.set(id, entry);
  return start(entry);
}

export function retryOwnAiTask(id: string): void {
  const entry = entries.get(id);
  if (entry?.view.status === "error") void start(entry);
}

export function cancelOwnAiTask(id: string): void {
  const entry = entries.get(id);
  if (entry?.view.status !== "active") return;
  entry.cancelled = true;
  if (entry.running)
    void getDesktopBridge()
      ?.ai.cancel()
      .catch(() => {});
  // Off the screen at once; the loop notices at its next step.
  entries.delete(id);
  publish();
}

/** Removes a finished or failed task from the screen. */
export function dismissOwnAiTask(id: string): void {
  if (entries.get(id)?.view.status === "active") return;
  if (entries.delete(id)) publish();
}

export function ownAiStageLabel(task: OwnAiTask): string {
  const part = task.progress.total > 1 ? ` (${task.progress.done}/${task.progress.total})` : "";
  switch (task.stage) {
    case "reading":
      return "자료를 읽는 중";
    case "queued":
      return `차례를 기다리는 중${part}`;
    case "thinking":
      return `내 AI가 만드는 중${part}`;
    case "checking":
      return `결과를 확인하는 중${part}`;
  }
}
