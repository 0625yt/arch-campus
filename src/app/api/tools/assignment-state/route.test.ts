import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/auth", () => ({ tryGetOwnerId: vi.fn(async () => "owner-b") }));
vi.mock("@/lib/ratelimit", () => ({ guardRateLimit: vi.fn(async () => null) }));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => ({ rpc }) }));

const { GET, PUT } = await import("./route");

const body = (owner?: string) =>
  JSON.stringify({
    id: "0f3c2b9a-1d2e-8f5a-8b6c-7d8e9f0a1b2c",
    scope: "drafts",
    title: "독후감",
    version: 1,
    snapshot: { text: "학생 A의 글", version: 1 },
    ...(owner ? { owner } : {}),
  });

describe("assignment-state account check", () => {
  beforeEach(() => rpc.mockReset().mockResolvedValue({ data: true, error: null }));

  it("refuses a save made for another account and never writes it", async () => {
    const response = await PUT(
      new Request("http://localhost/api/tools/assignment-state", {
        method: "PUT",
        body: body("owner-a"),
      }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("X-Account-Changed")).toBe("1");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("saves when the editor's account is the signed-in one", async () => {
    const response = await PUT(
      new Request("http://localhost/api/tools/assignment-state", {
        method: "PUT",
        body: body("owner-b"),
      }),
    );
    expect(response.status).toBe(204);
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("refuses to read another account's copy", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/tools/assignment-state?scope=drafts&id=0f3c2b9a-1d2e-8f5a-8b6c-7d8e9f0a1b2c&owner=owner-a",
      ),
    );
    expect(response.status).toBe(403);
  });
});
