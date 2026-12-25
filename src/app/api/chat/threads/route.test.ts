import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), consent: vi.fn(), insert: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getOwnerId: async () => "owner",
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/ratelimit", () => ({ guardRateLimit: mocks.guard, guardConsent: mocks.consent }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({
        data: { id: "m1", course_id: null, title: "자료", full_text: "본문 ".repeat(60) },
        error: null,
      }),
      insert: (row: unknown) => {
        mocks.insert(row);
        return query;
      },
      single: async () => ({ data: { id: "t1", title: "자료" }, error: null }),
    };
    return { from: () => query };
  },
}));

import { POST } from "./route";

const request = () =>
  new Request("http://localhost/api/chat/threads", {
    method: "POST",
    body: JSON.stringify({ materialId: "m1" }),
  });

describe("starting a conversation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.consent.mockResolvedValue(null);
  });

  it("works for the student's own AI after our monthly AI budget is used up", async () => {
    mocks.guard.mockImplementation(async (kind: string) =>
      kind === "ai" ? new Response(null, { status: 429 }) : null,
    );
    expect((await POST(request())).status).toBe(200);
    expect(mocks.insert).toHaveBeenCalledOnce();
  });

  it("still needs the current terms", async () => {
    mocks.consent.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await POST(request())).status).toBe(403);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});
