import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  allowed: vi.fn(),
  database: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  DEV_FALLBACK_USER_ID: "00000000-0000-0000-0000-000000000001",
  tryGetOwnerId: mocks.owner,
}));
vi.mock("@/lib/auth/admin", () => ({ isAdminUserId: mocks.allowed }));
vi.mock("@/lib/auth/admin-assurance", () => ({
  hasAdminMfa: async () => true,
  adminSecuritySettings: "/dashboard/settings/security",
}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: mocks.database }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
  useRouter: () => ({ refresh: vi.fn() }),
}));

import AdminFeedbackPage from "./feedback/page";
import AdminIncidentsPage from "./incidents/page";
import AdminJobsPage from "./jobs/page";
import AdminUsagePage from "./usage/page";

beforeEach(() => vi.clearAllMocks());
describe("admin data access", () => {
  for (const [label, page] of [
    ["jobs", AdminJobsPage],
    ["feedback", AdminFeedbackPage],
    ["incidents", AdminIncidentsPage],
    ["usage", AdminUsagePage],
  ] as const) {
    it(`${label}: denies signed-in non-admins before accessing privileged data`, async () => {
      mocks.owner.mockResolvedValue("ordinary-user");
      mocks.allowed.mockReturnValue(false);
      await expect(page({ searchParams: Promise.resolve({}) })).rejects.toThrow("404");
      expect(mocks.database).not.toHaveBeenCalled();
    });
    it(`${label}: denies missing sessions before accessing privileged data`, async () => {
      mocks.owner.mockResolvedValue(null);
      mocks.allowed.mockReturnValue(false);
      await expect(page({ searchParams: Promise.resolve({}) })).rejects.toThrow("404");
      expect(mocks.database).not.toHaveBeenCalled();
    });
  }

  it("shows an incident's account, material, error and user report for an admin", async () => {
    mocks.owner.mockResolvedValue("admin-session");
    mocks.allowed.mockReturnValue(true);
    const accountId = "10000000-0000-4000-8000-000000000001";
    const incidents = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValue({
        data: [
          {
            id: "20000000-0000-4000-8000-000000000001",
            owner_id: accountId,
            source: "job_report",
            material_title: "운영체제",
            filename: "lecture.pdf",
            related_materials: ["notes.txt"],
            source_files: [{ storagePath: `${accountId}/lecture.pdf`, filename: "lecture.pdf" }],
            tool: "summarize",
            stage: "generating-summary",
            attempt: 2,
            error_message: "자료 본문이 비어 있어요.",
            user_note: "2주차 자료만 계속 실패해요.",
            status: "new",
            occurred_at: "2026-11-16T09:00:00.000Z",
          },
        ],
        error: null,
      }),
    };
    const profiles = {
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockResolvedValue({
        data: [{ id: accountId, email: "fixture@example.invalid" }],
      }),
    };
    mocks.database.mockReturnValue({
      from: (table: string) => (table === "profiles" ? profiles : incidents),
      rpc: vi.fn().mockResolvedValue({
        data: [
          {
            incident_id: "20000000-0000-4000-8000-000000000001",
            recovery_state: "available",
            checkpoint_stage: null,
          },
        ],
      }),
    });
    const screen = renderToStaticMarkup(
      await AdminIncidentsPage({ searchParams: Promise.resolve({ source: "reports" }) }),
    );
    expect(incidents.in).toHaveBeenCalledWith("source", ["job_report", "upload_report"]);
    expect(profiles.in).toHaveBeenCalledWith("id", [accountId]);
    for (const value of [
      "fixture@example.invalid",
      "lecture.pdf",
      "notes.txt",
      "요약 생성",
      "2차 시도",
      "자료 본문이 비어 있어요.",
      "2주차 자료만 계속 실패해요.",
      "원본 다운로드",
      "해결하기",
    ]) {
      expect(screen).toContain(value);
    }
    expect(screen).not.toContain(`${accountId}/lecture.pdf`);
  });

  it("loads and displays monthly accounts and per-tool spend for an admin", async () => {
    const account = "10000000-0000-4000-8000-000000000001";
    const metrics = {
      calls: 1,
      input_tokens: 120,
      output_tokens: 40,
      cache_read_tokens: 20,
      cache_creation_tokens: 0,
      cost_usd: 0.0012,
    };
    const rpc = vi.fn().mockImplementation((name) =>
      Promise.resolve({
        data:
          name === "get_admin_ai_usage"
            ? {
                total_accounts: 1,
                matching_accounts: 1,
                totals: { ...metrics, active_accounts: 1 },
                accounts: [
                  {
                    ...metrics,
                    id: account,
                    email: "fixture@example.invalid",
                    display_name: "검증 계정",
                  },
                ],
              }
            : [{ ...metrics, tool: "event-parse", call_count: 1 }],
        error: null,
      }),
    );
    mocks.owner.mockResolvedValue("admin-session");
    mocks.allowed.mockReturnValue(true);
    mocks.database.mockReturnValue({ rpc });
    const screen = renderToStaticMarkup(
      await AdminUsagePage({
        searchParams: Promise.resolve({ month: "2026-11", q: "검증", account }),
      }),
    );
    expect(rpc).toHaveBeenCalledWith("get_admin_ai_usage", {
      p_start: "2026-10-31T15:00:00.000Z",
      p_end: "2026-11-30T15:00:00.000Z",
      p_query: "검증",
      p_offset: 0,
      p_limit: 25,
    });
    expect(screen).toContain("fixture@example.invalid");
    expect(screen).toContain("일정 정리");
    expect(screen).toContain("$0.0012");
  });
});
