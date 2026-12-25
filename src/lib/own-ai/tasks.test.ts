import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelOwnAiTask,
  dismissOwnAiTask,
  type OwnAiTaskInput,
  ownAiTasks,
  retryOwnAiTask,
  runWhenIdle,
  startOwnAiTask,
} from "./tasks";

const generate = vi.fn();
const cancel = vi.fn();
const server = vi.fn();
const ok = (text: string) => ({ ok: true, data: { text, durationMs: 1 } });
const pending = (...ids: string[]) => ({
  ok: true,
  done: false,
  runs: ids.map((id) => ({ id, prompt: `prompt ${id}`, tier: "standard", json: true })),
  progress: { done: 0, total: ids.length },
});
const input = (extra: Partial<OwnAiTaskInput> = {}): OwnAiTaskInput => ({
  kind: "summary",
  materialId: "m1",
  title: "자료",
  body: { materialId: "m1" },
  ...extra,
});
const sent = (call: number) => JSON.parse(server.mock.calls[call][1].body);

beforeEach(() => {
  vi.stubGlobal("window", {
    archDesktop: {
      version: 1,
      capabilities: ["generate"],
      ai: { providers: ["claude", "codex", "gemini"], generate, cancel },
    },
    localStorage: { getItem: () => "codex" },
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const body = await server(url, init);
    return new Response(JSON.stringify(body), { status: body.status ?? 200 });
  });
  generate.mockReset().mockImplementation(async ({ prompt }) => ok(`answer to ${prompt}`));
  cancel.mockReset().mockResolvedValue({ ok: true, data: null });
  server.mockReset();
});
afterEach(() => {
  for (const task of ownAiTasks()) {
    cancelOwnAiTask(task.id);
    dismissOwnAiTask(task.id);
  }
  vi.unstubAllGlobals();
});

describe("own AI tasks", () => {
  it("runs every prompt with the chosen AI and sends the answers back", async () => {
    server.mockResolvedValueOnce(pending("a", "b")).mockResolvedValueOnce({ ok: true, done: true });
    const task = await startOwnAiTask(input());
    expect(task.status).toBe("done");
    expect(generate).toHaveBeenCalledWith({
      provider: "codex",
      tier: "standard",
      json: true,
      prompt: "prompt a",
    });
    expect(sent(1)).toMatchObject({
      provider: "codex",
      runId: task.id,
      outputs: { a: "answer to prompt a", b: "answer to prompt b" },
    });
  });

  it("continues after a usage limit without asking for finished parts again", async () => {
    server.mockResolvedValueOnce(pending("a", "b"));
    generate
      .mockResolvedValueOnce(ok("one"))
      .mockResolvedValueOnce({ ok: false, code: "limit_reached", message: "한도를 다 썼어요." });
    const failed = await startOwnAiTask(input());
    expect(failed).toMatchObject({ status: "error", error: "한도를 다 썼어요." });
    server.mockResolvedValueOnce(pending("b")).mockResolvedValueOnce({ ok: true, done: true });
    const resumed = await startOwnAiTask(input());
    expect(resumed).toMatchObject({ id: failed.id, status: "done" });
    expect(sent(1).outputs).toEqual({ a: "one" });
    expect(generate).toHaveBeenCalledTimes(3);
  });

  it("asks again from the start when the answers failed the server's checks", async () => {
    server
      .mockResolvedValueOnce(pending("a"))
      .mockResolvedValueOnce({ ok: false, error: "확인 실패", discardOutputs: true });
    const failed = await startOwnAiTask(input());
    expect(failed.error).toBe("확인 실패");
    server.mockResolvedValueOnce({ ok: true, done: true });
    retryOwnAiTask(failed.id);
    await vi.waitFor(() => expect(server).toHaveBeenCalledTimes(3));
    expect(sent(2).outputs).toEqual({});
  });

  it("joins the same running task instead of starting it twice", async () => {
    server.mockResolvedValueOnce(pending("a")).mockResolvedValueOnce({ ok: true, done: true });
    const first = startOwnAiTask(input());
    const second = startOwnAiTask(input());
    expect((await first).id).toBe((await second).id);
    expect(generate).toHaveBeenCalledOnce();
  });

  it("runs one prompt at a time and lets a question go before the next part", async () => {
    const order: string[] = [];
    let release: (value: unknown) => void = () => {};
    generate.mockImplementation(async ({ prompt }) => {
      order.push(prompt);
      if (prompt === "prompt a") await new Promise((resolve) => (release = resolve));
      return ok("답");
    });
    server.mockImplementation(async (url: string, init: RequestInit) => {
      const { outputs } = JSON.parse(String(init.body));
      if (Object.keys(outputs).length) return { ok: true, done: true };
      if (url.endsWith("chat")) return pending("question");
      return url.endsWith("quiz") ? pending("q") : pending("a", "b");
    });
    const summary = startOwnAiTask(input());
    await vi.waitFor(() => expect(order).toEqual(["prompt a"]));
    expect(await runWhenIdle(async () => "settings")).toBeNull();
    const quiz = startOwnAiTask(input({ kind: "quiz" }));
    const chat = startOwnAiTask(input({ kind: "chat" }));
    await vi.waitFor(() => expect(server).toHaveBeenCalledTimes(3));
    await new Promise((resolve) => setTimeout(resolve, 5));
    release(null);
    await Promise.all([summary, quiz, chat]);
    expect(order).toEqual(["prompt a", "prompt question", "prompt q", "prompt b"]);
    expect(await runWhenIdle(async () => "settings")).toBe("settings");
  });

  it("stops at once on cancel, and frees the AI for the next task", async () => {
    let release: (value: unknown) => void = () => {};
    generate.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    server.mockResolvedValue(pending("a"));
    const task = startOwnAiTask(input());
    await vi.waitFor(() => expect(generate).toHaveBeenCalled());
    cancelOwnAiTask(ownAiTasks()[0].id);
    expect(ownAiTasks()).toEqual([]);
    expect(cancel).toHaveBeenCalledOnce();
    release({ ok: false, code: "cancelled", message: "취소" });
    expect(await task).toMatchObject({ status: "error", error: null });
    expect(server).toHaveBeenCalledOnce();
    expect(await runWhenIdle(async () => 1)).toBe(1);
  });

  it("waits for the upload to be read, and reports why it could not", async () => {
    server.mockResolvedValueOnce({
      ok: true,
      job: { status: "error", errorMessage: "본문을 추출하지 못했어요." },
    });
    const task = await startOwnAiTask(input({ waitForJobId: "job" }));
    expect(server.mock.calls[0][0]).toBe("/api/jobs/job");
    expect(task).toMatchObject({ status: "error", error: "본문을 추출하지 못했어요." });
    expect(generate).not.toHaveBeenCalled();
  });
});
