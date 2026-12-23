import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemorySupabase } from "@/test/memory-supabase";

const OWNER = "00000000-0000-4000-8000-000000000001";
const THREAD = "00000000-0000-4000-8000-0000000000c1";

let db = createMemorySupabase();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => db.client }));
vi.mock("@/lib/data/jobs", () => ({ getJob: vi.fn(async () => null) }));

const { loadToolThreadStatus } = await import("./tool-conversations");

function turn(id: string, state: string, updatedAt: string) {
  return {
    id,
    thread_id: THREAD,
    owner_id: OWNER,
    mode: "chat",
    prompt: "질문",
    state,
    reply: { big: "x".repeat(50_000) },
    created_at: updatedAt,
    updated_at: updatedAt,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T10:00:00Z"));
  db = createMemorySupabase({
    tool_conversations: [
      {
        id: THREAD,
        owner_id: OWNER,
        tool: "assignment-chat",
        title: "과제",
        job_id: null,
        files: [{ text: "y".repeat(50_000) }],
        plan: null,
        updated_at: "2026-12-23T09:59:00Z",
      },
    ],
    tool_conversation_turns: [turn("t1", "answering", "2026-12-23T09:59:30Z")],
  });
});

describe("loadToolThreadStatus", () => {
  it("reports a running answer and changes its signature when the turn changes", async () => {
    const first = await loadToolThreadStatus(OWNER, "assignment-chat", THREAD);
    expect(first?.answering).toBe(true);
    expect(JSON.stringify(first).length).toBeLessThan(500);

    const row = db.rows("tool_conversation_turns")[0];
    row.state = "done";
    row.updated_at = "2026-12-23T09:59:50Z";
    const second = await loadToolThreadStatus(OWNER, "assignment-chat", THREAD);
    expect(second?.answering).toBe(false);
    expect(second?.signature).not.toBe(first?.signature);
  });

  it("treats an answer stuck past three minutes as finished, like the full view", async () => {
    vi.setSystemTime(new Date("2026-12-23T10:05:00Z"));
    expect((await loadToolThreadStatus(OWNER, "assignment-chat", THREAD))?.answering).toBe(false);
  });

  it("returns null for another owner's thread", async () => {
    expect(
      await loadToolThreadStatus("00000000-0000-4000-8000-000000000009", "assignment-chat", THREAD),
    ).toBeNull();
  });
});
