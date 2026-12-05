import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  allowed: vi.fn(),
  admin: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  DEV_FALLBACK_USER_ID: "00000000-0000-0000-0000-000000000001",
  tryGetOwnerId: mocks.owner,
}));
vi.mock("@/lib/auth/admin", () => ({ isAdminUserId: mocks.allowed }));
vi.mock("@/lib/auth/admin-assurance", async (original) => ({
  ...(await original<typeof import("@/lib/auth/admin-assurance")>()),
  hasAdminMfa: async () => true,
}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: mocks.admin }));

import { PATCH } from "./route";

const id = "10000000-0000-4000-8000-000000000001";

function request(status: string, origin = "http://localhost") {
  return new Request(`http://localhost/api/admin/incidents/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ status }),
  });
}

beforeEach(() => vi.resetAllMocks());

it("protects incident mutations behind the admin allowlist", async () => {
  mocks.owner.mockResolvedValue("ordinary-user");
  mocks.allowed.mockReturnValue(false);
  expect((await PATCH(request("resolved"), { params: Promise.resolve({ id }) })).status).toBe(404);
  expect(mocks.admin).not.toHaveBeenCalled();
});

it("rejects cross-origin admin writes before accessing the database", async () => {
  mocks.owner.mockResolvedValue("admin");
  mocks.allowed.mockReturnValue(true);
  const response = await PATCH(request("resolved", "https://foreign.invalid"), {
    params: Promise.resolve({ id }),
  });
  expect(response.status).toBe(403);
  expect(mocks.admin).not.toHaveBeenCalled();
});

it("changes the status of only the selected incident", async () => {
  mocks.owner.mockResolvedValue("admin");
  mocks.allowed.mockReturnValue(true);
  const query = {
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id }, error: null }),
  };
  mocks.admin.mockReturnValue({ from: () => query });
  expect((await PATCH(request("resolved"), { params: Promise.resolve({ id }) })).status).toBe(200);
  expect(query.update).toHaveBeenCalledWith({
    status: "resolved",
    reviewed_at: expect.any(String),
  });
  expect(query.eq).toHaveBeenCalledWith("id", id);
});
