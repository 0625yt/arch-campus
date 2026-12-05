import { beforeEach, expect, it, vi } from "vitest";

const database = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: database }));

import { hashCalendarToken } from "@/lib/data/calendar-export";
import { GET } from "./route";

const request = new Request("https://app.example.invalid/api/calendar/feed");
const token = "A".repeat(43);
const filename = `${token}.ics`;
const ownerId = "10000000-0000-4000-8000-000000000001";

beforeEach(() => vi.resetAllMocks());

it("returns 404 for malformed and revoked addresses before reading events", async () => {
  const invalid = await GET(request, { params: Promise.resolve({ token: "invalid.ics" }) });
  expect(invalid.status).toBe(404);
  expect(database).not.toHaveBeenCalled();

  const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const from = vi.fn().mockReturnValue({ select: () => ({ eq }) });
  database.mockReturnValue({ from });
  const revoked = await GET(request, { params: Promise.resolve({ token: filename }) });
  expect(revoked.status).toBe(404);
  expect(eq).toHaveBeenCalledWith("token_hash", hashCalendarToken(token));
  expect(from).toHaveBeenCalledExactlyOnceWith("calendar_subscriptions");
});

it("returns a non-cacheable feed scoped to the matched owner and confirmed events", async () => {
  const subscriptions = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { owner_id: ownerId }, error: null }),
  };
  const events = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            id: "fictional-event",
            title: "과제 마감",
            notes: "비공개 시험 노트",
            location: "비공개 장소",
            starts_at: "2026-11-16T01:00:00Z",
            ends_at: null,
            all_day: false,
            recurrence_rule: null,
            reminder_minutes: 60,
            updated_at: "2026-11-15T01:00:00Z",
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: [], error: null }),
  };
  database.mockReturnValue({
    from: (table: string) => (table === "calendar_subscriptions" ? subscriptions : events),
  });
  const response = await GET(request, { params: Promise.resolve({ token: filename }) });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(events.eq.mock.calls).toEqual([
    ["owner_id", ownerId],
    ["confirmed", true],
    ["owner_id", ownerId],
    ["confirmed", true],
  ]);
  const calendar = await response.text();
  expect(calendar).toContain("SUMMARY:과제 마감");
  expect(calendar).toContain("DTSTART:20261116T010000Z");
  expect(calendar).not.toMatch(/DESCRIPTION|LOCATION|VALARM/);
});
