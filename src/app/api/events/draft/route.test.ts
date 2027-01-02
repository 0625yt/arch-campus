import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  generate: vi.fn(),
  insert: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ tryGetOwnerId: mocks.owner }));
vi.mock("@/lib/ratelimit", () => ({ guardRateLimit: async () => null }));
vi.mock("@/lib/prompts", () => ({ loadPrompt: () => "rules" }));
vi.mock("@/lib/claude", () => ({
  generate: mocks.generate,
  estimateCost: () => 0,
  getModelVendor: () => "google",
}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({ from: () => ({ insert: mocks.insert }) }),
}));

import { POST } from "./route";

function modelAnswer(events: unknown[]) {
  mocks.generate.mockResolvedValue({
    text: JSON.stringify({ events }),
    modelId: "gemini-test",
    usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 },
  });
}

function request(text: string) {
  return new Request("http://localhost/api/events/draft", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
}

const base = {
  kind: "etc",
  ends_at: null,
  all_day: false,
  weight_percent: null,
  notes: null,
  confidence: 0.9,
};

beforeEach(() => {
  // The route moves a repeat whose first time has passed, so the dates below need a fixed "now".
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-21T09:00:00+09:00") });
  vi.resetAllMocks();
  mocks.owner.mockResolvedValue("owner-1");
  mocks.insert.mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.useRealTimers();
});

it("cleans the title and pins a week-only event to that week's Monday", async () => {
  modelAnswer([
    {
      ...base,
      title: "컴공ㅇ 술약속",
      starts_at: "2026-12-24T19:00:00+09:00",
      ends_at: "2026-12-24T21:00:00+09:00",
      week_only: true,
      repeat: { frequency: "weekly", until: null },
    },
  ]);
  const response = await POST(request("다음주 컴공ㅇ 술약속"));
  const json = await response.json();
  expect(response.status).toBe(200);
  expect(json.events[0]).toMatchObject({
    title: "컴공 술약속",
    starts_at: "2026-12-21T00:00:00.000Z",
    ends_at: null,
    all_day: true,
    week_only: true,
    week_time: "19:00",
    week_end_time: "21:00",
    repeat: null,
  });
  expect(json.events[0].confidence).toBeLessThanOrEqual(0.5);
});

it("leaves week_time empty when a week-only event named no time", async () => {
  modelAnswer([
    {
      ...base,
      title: "술약속",
      all_day: true,
      starts_at: "2026-12-21T09:00:00+09:00",
      week_only: true,
    },
  ]);
  const json = await (await POST(request("다음주 술약속"))).json();
  expect(json.events[0]).toMatchObject({ week_only: true, week_time: null, all_day: true });
});

it("moves a location too long for the field into notes instead of rejecting the batch", async () => {
  const link = `https://teams.microsoft.com/l/meetup-join/${"a".repeat(240)}`;
  modelAnswer([
    { ...base, title: "팀 회의", starts_at: "2026-12-21T19:00:00+09:00", location: link },
    { ...base, title: "스터디", starts_at: "2026-12-22T19:00:00+09:00", location: "도서관" },
  ]);
  const response = await POST(request("회의와 스터디"));
  const json = await response.json();
  expect(response.status).toBe(200);
  expect(json.events[0]).toMatchObject({ location: null, notes: link });
  expect(json.events[1]).toMatchObject({ location: "도서관" });
});

it("moves a deadline the model put at the start of a 자정 day to its end", async () => {
  modelAnswer([
    {
      ...base,
      title: "운영체제 과제 1 마감",
      kind: "assignment",
      starts_at: "2027-03-22T00:00:00+09:00",
    },
  ]);
  const json = await (await POST(request("3/15(월)~3/22(월) 자정까지 제출"))).json();
  expect(Date.parse(json.events[0].starts_at)).toBe(Date.parse("2027-03-22T23:59:00+09:00"));
});

it("keeps an exact midnight deadline when 자정 belongs to another date", async () => {
  modelAnswer([
    { ...base, title: "A 과제 마감", kind: "assignment", starts_at: "2027-03-22T00:00:00+09:00" },
    { ...base, title: "B 과제 마감", kind: "assignment", starts_at: "2027-03-23T23:59:00+09:00" },
  ]);
  const json = await (
    await POST(request("A 과제는 3월 22일 오전 0시까지 제출. B 과제는 3월 23일 자정까지 제출."))
  ).json();
  expect(Date.parse(json.events[0].starts_at)).toBe(Date.parse("2027-03-22T00:00:00+09:00"));
});

it("passes location, repeat and reminder through with safe values", async () => {
  modelAnswer([
    {
      ...base,
      title: "알고리즘 스터디",
      starts_at: "2026-12-23T19:00:00+09:00",
      location: " 도서관 4층 ",
      repeat: { frequency: "weekly", until: null },
      reminder_minutes: 45,
    },
  ]);
  const json = await (await POST(request("매주 수요일 저녁 7시 알고리즘 스터디"))).json();
  expect(json.events[0]).toMatchObject({
    location: "도서관 4층",
    repeat: { frequency: "weekly", until: "2027-02-17" },
    reminder_minutes: null,
    week_only: false,
  });
});

it("still accepts an answer without the newer fields", async () => {
  modelAnswer([{ ...base, title: "치과", starts_at: "2026-12-22T15:00:00+09:00" }]);
  const json = await (await POST(request("화요일 오후 3시 치과"))).json();
  expect(json.events[0]).toMatchObject({
    title: "치과",
    location: null,
    repeat: null,
    reminder_minutes: null,
    week_only: false,
  });
});
