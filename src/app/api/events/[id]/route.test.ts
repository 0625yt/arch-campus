import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  tryGetOwnerId: vi.fn(),
  result: { data: null, error: null } as {
    data: unknown;
    error: unknown;
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ tryGetOwnerId: mocks.tryGetOwnerId }));
vi.mock("@/lib/supabase/admin", () => {
  // Every query chain resolves to the same canned result.
  const chain: Record<string, unknown> = {};
  for (const method of ["from", "select", "eq", "update", "delete", "in"]) {
    chain[method] = () => chain;
  }
  chain.maybeSingle = async () => mocks.result;
  return { getAdminSupabase: () => chain };
});

import { DELETE, PATCH } from "./route";

const ctx = { params: Promise.resolve({ id: "event-1" }) };
const hangul = /[가-힣]/;

describe("/api/events/[id] error messages", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.tryGetOwnerId.mockResolvedValue("user-1");
    mocks.result = {
      data: null,
      error: { message: "permission denied for table events", code: "42501" },
    };
  });

  it("hides the database error behind a Korean sentence", async () => {
    const res = await DELETE(new Request("http://localhost/api/events/event-1"), ctx);
    const body = (await res.json()) as { error: string };
    expect(res.status).toBe(500);
    expect(body.error).toMatch(hangul);
    expect(body.error).not.toMatch(/permission|denied|events/);
  });

  it("does not echo zod issue JSON for a bad body", async () => {
    const res = await PATCH(
      new Request("http://localhost/api/events/event-1", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: 123, startsAt: "not a date" }),
      }),
      ctx,
    );
    const body = (await res.json()) as { error: string };
    expect(res.status).toBe(400);
    expect(body.error).toMatch(hangul);
    expect(body.error).not.toMatch(/[{}[\]]|invalid_type|expected/);
  });
});
