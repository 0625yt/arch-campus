import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  allowed: vi.fn(),
  mfa: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  DEV_FALLBACK_USER_ID: "00000000-0000-0000-0000-000000000001",
  tryGetOwnerId: mocks.owner,
}));
vi.mock("@/lib/auth/admin", () => ({ isAdminUserId: mocks.allowed }));
vi.mock("@/lib/auth/admin-assurance", async (original) => ({
  ...(await original<typeof import("@/lib/auth/admin-assurance")>()),
  hasAdminMfa: mocks.mfa,
}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => ({ rpc: mocks.rpc }) }));

import { PATCH } from "./route";

const id = "10000000-0000-4000-8000-000000000001";
const call = (action: string) =>
  PATCH(
    new Request(`http://localhost/api/admin/academic-calendars/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: "http://localhost" },
      body: JSON.stringify({ action }),
    }),
    { params: Promise.resolve({ id }) },
  );

beforeEach(() => {
  vi.resetAllMocks();
  mocks.owner.mockResolvedValue("admin");
  mocks.allowed.mockReturnValue(true);
  mocks.mfa.mockResolvedValue(true);
  mocks.rpc.mockResolvedValue({ data: "ok", error: null });
});

it("only lets a verified admin review", async () => {
  mocks.allowed.mockReturnValue(false);
  expect((await call("approve")).status).toBe(404);
  mocks.allowed.mockReturnValue(true);
  mocks.mfa.mockResolvedValue(false);
  expect((await call("approve")).status).toBe(403);
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("approves and rejects through one database transaction", async () => {
  expect((await call("approve")).status).toBe(200);
  expect(mocks.rpc).toHaveBeenLastCalledWith("review_calendar_submission", {
    p_id: id,
    p_reviewer: "admin",
    p_approve: true,
  });
  await call("reject");
  expect(mocks.rpc).toHaveBeenLastCalledWith(
    "review_calendar_submission",
    expect.objectContaining({ p_approve: false }),
  );
});

it.each(["not_found", "no_source"])("reports %s as a conflict", async (result) => {
  mocks.rpc.mockResolvedValue({ data: result, error: null });
  expect((await call("approve")).status).toBe(409);
});
