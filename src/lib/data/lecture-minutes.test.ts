import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => ({ rpc: mocks.rpc }) }));

import { claimLectureTranscription, getLectureMinutesUsage } from "./lecture-recordings";

const NOW = new Date("2026-12-22T06:00:00.000Z");

describe("lecture minutes (0065 RPCs)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("LECTURE_MONTHLY_MINUTES", "300");
  });

  it("sums used seconds in the database and rounds up to minutes", async () => {
    mocks.rpc.mockResolvedValue({ data: 12_001, error: null });
    await expect(getLectureMinutesUsage("u", NOW)).resolves.toEqual({
      usedMinutes: 201,
      limitMinutes: 300,
      remainingMinutes: 99,
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "lecture_seconds_used",
      expect.objectContaining({ p_owner_id: "u", p_stale_before: "2026-12-22T05:52:00.000Z" }),
    );
  });

  it("checks and claims in one call and returns a Z-form claim time", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ result: "claimed", claimed_at: "2026-12-22T06:00:00.123+00:00", used_minutes: 200 }],
      error: null,
    });
    await expect(claimLectureTranscription("u", "r", NOW)).resolves.toEqual({
      kind: "claimed",
      claimedAt: "2026-12-22T06:00:00.123Z",
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "claim_lecture_transcription",
      expect.objectContaining({ p_recording_id: "r", p_limit_minutes: 300 }),
    );
  });

  it("reports the limit with current usage", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ result: "limit", claimed_at: null, used_minutes: 275 }],
      error: null,
    });
    await expect(claimLectureTranscription("u", "r", NOW)).resolves.toEqual({
      kind: "limit",
      usage: { usedMinutes: 275, limitMinutes: 300, remainingMinutes: 25 },
    });
  });

  it("treats an already running recording as busy", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ result: "busy", claimed_at: null, used_minutes: null }],
      error: null,
    });
    await expect(claimLectureTranscription("u", "r", NOW)).resolves.toEqual({ kind: "busy" });
  });

  it("fails closed when the database call fails", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "down" } });
    await expect(claimLectureTranscription("u", "r", NOW)).rejects.toThrow();
    await expect(getLectureMinutesUsage("u", NOW)).rejects.toThrow();
  });
});
