import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ insert: vi.fn(), single: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => ({
      insert: (row: unknown) => {
        mocks.insert(row);
        return { select: () => ({ single: mocks.single }) };
      },
    }),
  }),
}));

import { logGenerationUsage, usageOnlyRow } from "./generation-log";

const row = {
  owner_id: "u",
  material_id: "m-deleted",
  tool: "lecture-transcribe",
  model_id: "gemini-transcribe-1",
  model_provider: "google" as const,
  status: "ok" as const,
  input_tokens: 1000,
  output_tokens: 200,
  cost_usd: 0.15,
  error_message: "long text",
  payload: { billedSeconds: 2700, transcript: ["…"] },
};

describe("AI 비용 기록 실패 대비", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("전체 행이 저장되면 그대로 끝난다", async () => {
    mocks.single.mockResolvedValueOnce({ data: { id: "g1" }, error: null });
    await expect(logGenerationUsage(row)).resolves.toEqual({ id: "g1", complete: true });
    expect(mocks.insert).toHaveBeenCalledTimes(1);
  });

  it("전체 행이 실패하면(예: 자료가 지워짐) 비용만 남긴 행을 저장한다", async () => {
    mocks.single
      .mockResolvedValueOnce({ data: null, error: { code: "23503" } })
      .mockResolvedValueOnce({ data: { id: "g2" }, error: null });
    await expect(logGenerationUsage(row, { keepPayloadKeys: ["billedSeconds"] })).resolves.toEqual({
      id: "g2",
      complete: false,
    });
    const fallback = mocks.insert.mock.calls[1][0];
    expect(fallback).not.toHaveProperty("material_id");
    expect(fallback).not.toHaveProperty("error_message");
    expect(fallback).toMatchObject({
      cost_usd: 0.15,
      input_tokens: 1000,
      tool: "lecture-transcribe",
    });
    expect(fallback.payload).toEqual({ billedSeconds: 2700, usage_only: true, log_fallback: true });
  });

  it("비용 행도 실패하면 잠시 뒤 한 번 더 시도한다", async () => {
    mocks.single
      .mockResolvedValueOnce({ data: null, error: { code: "08006" } })
      .mockResolvedValueOnce({ data: null, error: { code: "08006" } })
      .mockResolvedValueOnce({ data: { id: "g3" }, error: null });
    await expect(logGenerationUsage(row)).resolves.toEqual({ id: "g3", complete: false });
    expect(mocks.insert).toHaveBeenCalledTimes(3);
  });

  it("비용이 없는 행은 대체 행을 만들지 않는다", async () => {
    mocks.single.mockResolvedValueOnce({ data: null, error: { code: "23503" } });
    await expect(
      logGenerationUsage({ ...row, cost_usd: 0, input_tokens: 0, output_tokens: 0 }),
    ).resolves.toEqual({ id: null, complete: false });
    expect(mocks.insert).toHaveBeenCalledTimes(1);
  });

  it("고정 문구만 로그에 남긴다", async () => {
    mocks.single.mockResolvedValue({ data: null, error: { message: "row value leak" } });
    await logGenerationUsage(row);
    for (const call of vi.mocked(console.error).mock.calls) expect(call).toHaveLength(1);
  });

  it("잘못된 숫자와 공급자 이름을 대체 행에서 바로잡는다", () => {
    const fixed = usageOnlyRow({
      ...row,
      cost_usd: Number.NaN,
      input_tokens: -5,
      model_provider: "openai" as never,
    });
    expect(fixed).toMatchObject({ cost_usd: 0, input_tokens: 0, model_provider: null });
  });
});
