import { NextResponse } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  school: vi.fn(),
  feed: vi.fn(),
  rpc: vi.fn(),
  limit: vi.fn(),
  generate: vi.fn(),
  generateWithFile: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ tryGetOwnerId: mocks.owner }));
vi.mock("@/lib/data/universities", () => ({ findProfileSchool: mocks.school }));
vi.mock("@/lib/data/generation-log", () => ({ logGenerationUsage: vi.fn(async () => ({})) }));
vi.mock("@/lib/ratelimit", () => ({ guardRateLimit: mocks.limit }));
vi.mock("@/lib/prompts", () => ({ loadStandalonePrompt: () => "규칙" }));
vi.mock("@/lib/claude", () => ({
  generate: mocks.generate,
  generateWithFile: mocks.generateWithFile,
  estimateCost: () => 0,
  getModelVendor: () => "google",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.feed }) }) }) }),
    rpc: mocks.rpc,
  }),
}));

import { POST } from "./route";

const days = [2, 3, 4, 5, 8];
const PAGE = `<h1>2027학년도 학사일정</h1>${days.map((d) => `<p>3.${d} 일정${d}</p>`).join("")}`;
const MODEL = {
  text: JSON.stringify({
    stated_year: 2027,
    events: days.map((d) => ({ start: `2027-03-0${d}`, end: `2027-03-0${d}`, title: `일정${d}` })),
  }),
  modelId: "gemini-3.5-flash-lite",
  usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheCreationTokens: 0 },
};
const fetchMock = vi.fn();

function request(body: Record<string, string | File>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(body)) form.set(key, value);
  return new Request("http://localhost/api/universities/calendar-submissions", {
    method: "POST",
    body: form,
  });
}
const urlRequest = (url = "https://www.school.ac.kr/calendar") => request({ url });
const html = (body: string) => new Response(body, { headers: { "content-type": "text/html" } });
const site = (robots: Response, page: Response) =>
  fetchMock.mockImplementation(async (url: URL) =>
    url.pathname === "/robots.txt" ? robots : page,
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-02T00:00:00Z"));
  vi.stubGlobal("fetch", fetchMock);
  mocks.owner.mockResolvedValue("user-1");
  mocks.school.mockResolvedValue({ id: "s1", homepage: "http://www.school.ac.kr" });
  mocks.feed.mockResolvedValue({ data: null, error: null });
  mocks.limit.mockResolvedValue(null);
  mocks.generate.mockResolvedValue(MODEL);
  mocks.generateWithFile.mockResolvedValue(MODEL);
  mocks.rpc.mockResolvedValue({ data: "new-id", error: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("requires a signed-in student", async () => {
  mocks.owner.mockResolvedValue(null);
  expect((await POST(urlRequest())).status).toBe(401);
  expect(fetchMock).not.toHaveBeenCalled();
});

it.each([
  "https://other.ac.kr/calendar",
  "http://www.school.ac.kr/calendar",
  "https://127.0.0.1/calendar",
])("refuses %s before fetching or spending", async (url) => {
  expect((await POST(urlRequest(url))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(mocks.limit).not.toHaveBeenCalled();
});

it("stops at the plan limit", async () => {
  mocks.limit.mockResolvedValue(NextResponse.json({ ok: false }, { status: 429 }));
  expect((await POST(urlRequest())).status).toBe(429);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(mocks.generate).not.toHaveBeenCalled();
});

it("honours robots.txt", async () => {
  site(new Response("User-agent: *\nDisallow: /calendar"), html(PAGE));
  expect((await POST(urlRequest())).status).toBe(422);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(mocks.generate).not.toHaveBeenCalled();
});

it("does not follow a redirect off the school domain", async () => {
  site(
    new Response("", { status: 404 }),
    new Response(null, { status: 302, headers: { location: "https://evil.example/x" } }),
  );
  expect((await POST(urlRequest())).status).toBe(422);
  expect(fetchMock.mock.calls.every(([url]) => url.hostname === "www.school.ac.kr")).toBe(true);
  expect(mocks.generate).not.toHaveBeenCalled();
});

it("refuses a page over 2MB", async () => {
  site(new Response("", { status: 404 }), html("a".repeat(2 * 1024 * 1024 + 1)));
  expect((await POST(urlRequest())).status).toBe(422);
  expect(mocks.generate).not.toHaveBeenCalled();
});

it("saves the validated events of a school page", async () => {
  site(new Response("", { status: 404 }), html(PAGE));
  const response = await POST(urlRequest());
  expect(response.status).toBe(200);
  expect(fetchMock.mock.calls[0][1].headers["User-Agent"]).toBe(
    "ArchCampusCalendarBot/1.0 (+https://archcampus.kr)",
  );
  expect(mocks.rpc).toHaveBeenCalledWith(
    "replace_calendar_submission",
    expect.objectContaining({
      p_user_id: "user-1",
      p_university_id: "s1",
      p_academic_year: 2027,
      p_source_url: "https://www.school.ac.kr/calendar",
    }),
  );
});

it("rejects fewer than five events", async () => {
  site(new Response("", { status: 404 }), html("2027학년도 3.2 일정2"));
  expect((await POST(urlRequest())).status).toBe(422);
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("reads a PDF without keeping it and refuses other files", async () => {
  const pdf = new File(["%PDF-1.4\n%%EOF"], "a.pdf", { type: "application/pdf" });
  expect((await POST(request({ file: pdf }))).status).toBe(200);
  expect(mocks.generateWithFile).toHaveBeenCalledWith(
    expect.objectContaining({ tool: "event-parse", mediaType: "application/pdf" }),
  );
  expect(mocks.rpc).toHaveBeenCalledWith(
    "replace_calendar_submission",
    expect.objectContaining({ p_source_kind: "file", p_source_url: null }),
  );
  const text = new File(["hello"], "a.pdf", { type: "application/pdf" });
  expect((await POST(request({ file: text }))).status).toBe(400);
});
