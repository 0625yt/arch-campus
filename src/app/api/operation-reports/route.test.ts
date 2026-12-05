import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  limit: vi.fn(),
  admin: vi.fn(),
  find: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: mocks.admin }));
vi.mock("@/lib/ratelimit", () => ({ guardRateLimit: mocks.limit }));

import { POST } from "./route";

const jobId = "20000000-0000-4000-8000-000000000002";
const requestId = "30000000-0000-4000-8000-000000000001";
const ownerId = "10000000-0000-4000-8000-000000000001";

function request(input: Record<string, unknown>) {
  return new Request("http://localhost/api/operation-reports", {
    method: "POST",
    body: JSON.stringify({ requestId, ...input }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: ownerId });
  mocks.upsert.mockResolvedValue({ error: null });
});

describe("operation reports", () => {
  it("requires a session", async () => {
    mocks.user.mockResolvedValue(null);
    expect((await POST(request({ source: "job", jobId }))).status).toBe(401);
    expect(mocks.admin).not.toHaveBeenCalled();
  });

  it("finds the failed job only within the authenticated owner's logs", async () => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: mocks.find,
      upsert: mocks.upsert,
    };
    const failure = {
      job_id: jobId,
      material_id: ownerId,
      tool: "summarize",
      filename: "lecture.pdf",
      error_message: "본문 추출 실패",
    };
    mocks.find.mockResolvedValueOnce({ data: null, error: null });
    mocks.find.mockResolvedValueOnce({ data: failure, error: null });
    mocks.admin.mockReturnValue({ from: () => query });

    const input = {
      source: "job",
      jobId,
      ownerId: "someone-else",
      error: "forged",
      notes: "멈췄어요",
    };
    expect((await POST(request(input))).status).toBe(404);
    expect(query.eq.mock.calls).toEqual([
      ["owner_id", ownerId],
      ["job_id", jobId],
      ["source", "job_failure"],
    ]);
    expect(mocks.upsert).not.toHaveBeenCalled();

    expect((await POST(request(input))).status).toBe(201);
    expect(mocks.upsert).toHaveBeenCalledWith(
      {
        ...failure,
        owner_id: ownerId,
        request_id: requestId,
        source: "job_report",
        user_note: "멈췄어요",
      },
      { onConflict: "owner_id,request_id", ignoreDuplicates: true },
    );
  });

  it("records a pre-registration upload report without trusting arbitrary job or material IDs", async () => {
    mocks.admin.mockReturnValue({ from: () => ({ upsert: mocks.upsert }) });
    expect(
      (
        await POST(
          request({
            source: "upload",
            filename: "과제.pdf",
            error: "등록 실패",
            jobId,
            materialId: jobId,
          }),
        )
      ).status,
    ).toBe(201);
    expect(mocks.upsert.mock.calls[0][0]).toEqual({
      owner_id: ownerId,
      request_id: requestId,
      user_note: null,
      source: "upload_report",
      tool: "material-upload",
      filename: "과제.pdf",
      error_message: "등록 실패",
    });
  });
});
