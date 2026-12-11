import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ supabase: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ getServerSupabase: mocks.supabase }));
vi.mock("@/lib/data/profile", () => ({ getProfile: vi.fn() }));
vi.mock("@/lib/mfa", () => ({ requiresMfa: vi.fn() }));

import { GET } from "./route";

const call = (query: string) =>
  GET(new NextRequest(`https://archcampus.kr/auth/callback?${query}`));

describe("desktop sign-in handoff", () => {
  beforeEach(() => vi.resetAllMocks());

  it("hands the code to the desktop app without exchanging it", async () => {
    const response = await call("code=abc-123_XYZ.def&desktop=1&next=%2Fdashboard%2Fsettings");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain(
      "archcampus://auth/callback?code=abc-123_XYZ.def&#38;next=%2Fdashboard%2Fsettings",
    );
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it("hands off for the native mobile shell with the same desktop=1 flag", async () => {
    const response = await call("code=native-code-123&desktop=1");
    const html = await response.text();
    expect(html).toContain("archcampus://auth/callback?code=native-code-123&#38;next=%2Fdashboard");
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it("drops an unsafe next path", async () => {
    const html = await (await call("code=abcdefgh123&desktop=1&next=https://evil.example")).text();
    expect(html).toContain("next=%2Fdashboard");
    expect(html).not.toContain("evil");
  });

  it("refuses a code that is not a plain token", async () => {
    const response = await call(`code=${encodeURIComponent('"><script>x</script>')}&desktop=1`);
    expect(response.status).toBe(400);
  });
});
