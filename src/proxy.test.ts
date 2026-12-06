import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { state } = vi.hoisted(() => ({
  state: {
    user: null as null | { id: string; factors: { status: string }[] },
    aal: "aal1",
    error: null as null | object,
  },
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: unknown,
    _key: unknown,
    options: {
      cookies: { setAll: (cookies: { name: string; value: string; options: object }[]) => void };
    },
  ) => ({
    auth: {
      getUser: async () => {
        options.cookies.setAll([
          { name: "refreshed-session", value: "fixture", options: { httpOnly: true } },
        ]);
        return { data: { user: state.user } };
      },
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: state.aal },
          error: state.error,
        }),
      },
    },
  }),
}));

import { proxy } from "./proxy";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "fixture");
  state.user = null;
  state.aal = "aal1";
  state.error = null;
});
describe("OAuth code landing on the Site URL", () => {
  it("forwards a code on / to the callback with the same query", async () => {
    const r = await proxy(new NextRequest("https://campus.example/?code=abc&next=%2Fdashboard"));
    const u = new URL(r.headers.get("location")!);
    expect(u.pathname).toBe("/auth/callback");
    expect(u.searchParams.get("code")).toBe("abc");
    expect(u.searchParams.get("next")).toBe("/dashboard");
  });
  it("leaves the plain landing alone", async () => {
    const r = await proxy(new NextRequest("https://campus.example/"));
    expect(r.headers.get("location")).toBeNull();
  });
});
describe("MFA page gate", () => {
  it("keeps refreshed cookies and query when redirecting to login", async () => {
    const r = await proxy(new NextRequest("https://campus.example/dashboard/study?semester=fall"));
    const u = new URL(r.headers.get("location")!);
    expect(u.pathname).toBe("/login");
    expect(u.searchParams.get("next")).toBe("/dashboard/study?semester=fall");
    expect(r.cookies.get("refreshed-session")?.value).toBe("fixture");
  });
  it("requires challenge for enrolled AAL1", async () => {
    state.user = { id: "a", factors: [{ status: "verified" }] };
    const r = await proxy(new NextRequest("https://campus.example/dashboard"));
    expect(new URL(r.headers.get("location")!).pathname).toBe("/auth/mfa");
    expect(r.cookies.get("refreshed-session")?.value).toBe("fixture");
  });
  it("leaves challenge reachable", async () => {
    state.user = { id: "a", factors: [{ status: "verified" }] };
    const r = await proxy(new NextRequest("https://campus.example/auth/mfa"));
    expect(r.headers.get("location")).toBeNull();
  });
  it("allows verified AAL2", async () => {
    state.user = { id: "a", factors: [{ status: "verified" }] };
    state.aal = "aal2";
    const r = await proxy(new NextRequest("https://campus.example/dashboard"));
    expect(r.headers.get("location")).toBeNull();
  });
  it("fails closed on assurance service failure", async () => {
    state.user = { id: "a", factors: [{ status: "verified" }] };
    state.error = {};
    const r = await proxy(new NextRequest("https://campus.example/dashboard"));
    expect(new URL(r.headers.get("location")!).pathname).toBe("/auth/mfa");
  });
});

describe("signed-in landing", () => {
  const withSession = (url: string) => {
    const req = new NextRequest(url);
    req.cookies.set("sb-example-auth-token", "fixture");
    return req;
  };
  it("serves the static landing to first-time visitors without a session lookup", async () => {
    const r = await proxy(new NextRequest("https://campus.example/"));
    expect(r.headers.get("location")).toBeNull();
    expect(r.cookies.get("refreshed-session")).toBeUndefined();
  });
  it("sends signed-in visitors from the landing straight to the dashboard", async () => {
    state.user = { id: "a", factors: [] };
    const r = await proxy(withSession("https://campus.example/"));
    expect(new URL(r.headers.get("location")!).pathname).toBe("/dashboard");
  });
  it("keeps the landing when the session cookie is stale", async () => {
    const r = await proxy(withSession("https://campus.example/"));
    expect(r.headers.get("location")).toBeNull();
  });
  it("honours next when a signed-in user opens the login page", async () => {
    state.user = { id: "a", factors: [] };
    const r = await proxy(withSession("https://campus.example/login?next=%2Fdashboard%2Fstudy"));
    expect(new URL(r.headers.get("location")!).pathname).toBe("/dashboard/study");
  });
  it("ignores an off-site next on the login page", async () => {
    state.user = { id: "a", factors: [] };
    const r = await proxy(withSession("https://campus.example/login?next=%2F%2Fevil.example"));
    const u = new URL(r.headers.get("location")!);
    expect(u.host).toBe("campus.example");
    expect(u.pathname).toBe("/dashboard");
  });
});
