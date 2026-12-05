import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ generate: vi.fn(), db: vi.fn() }));
vi.mock("ai", async (original) => ({
  ...(await original<typeof import("ai")>()),
  generateText: mocks.generate,
}));
vi.mock("@/lib/auth", () => ({
  getOwnerId: async () => "admin",
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/auth/admin", () => ({ isAdminUserId: () => true }));
vi.mock("@/lib/auth/admin-assurance", async (original) => ({
  ...(await original<typeof import("@/lib/auth/admin-assurance")>()),
  hasAdminMfa: async () => true,
}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: mocks.db }));

import { POST } from "./route";

afterEach(() => vi.unstubAllEnvs());
it("blocks direct admin analysis before database/provider work when paid calls are disabled", async () => {
  vi.stubEnv("AI_PAID_CALLS_DISABLED", "1");
  const r = await POST(
    new Request("http://localhost/api/admin/feedback/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids: ["00000000-0000-4000-8000-000000000001"] }),
    }),
  );
  expect(r.status).toBe(503);
  expect((await r.json()).error).toContain("비활성화");
  expect(mocks.generate).not.toHaveBeenCalled();
  expect(mocks.db).not.toHaveBeenCalled();
});
