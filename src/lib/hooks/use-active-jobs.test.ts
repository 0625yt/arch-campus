import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  cleanup: undefined as undefined | (() => void),
  status: undefined as undefined | ((status: string) => void),
}));

// The hook only needs state setters, refs and one mount effect.
vi.mock("react", () => ({
  useState: (initial: unknown) => [initial, () => {}],
  useRef: (current: unknown) => ({ current }),
  useEffect: (effect: () => () => void) => {
    h.cleanup = effect();
  },
}));
vi.mock("@/lib/supabase/client", () => {
  const channel = {
    on: () => channel,
    subscribe: (callback: (status: string) => void) => {
      h.status = callback;
      return channel;
    },
  };
  return { getBrowserSupabase: () => ({ channel: () => channel, removeChannel: () => {} }) };
});

import { pingActiveJobs, useActiveJobs } from "./use-active-jobs";

const fetchMock = vi.fn(
  () =>
    new Promise((resolve) => {
      setTimeout(
        () => resolve({ ok: true, status: 200, json: async () => ({ ok: true, jobs: [] }) }),
        200,
      );
    }),
);

async function requestsDuring(ms: number) {
  fetchMock.mockClear();
  await vi.advanceTimersByTimeAsync(ms);
  return fetchMock.mock.calls.length;
}

describe("useActiveJobs polling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    h.cleanup?.();
    h.status = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps a single timer chain when pings land during a request", async () => {
    useActiveJobs();
    for (let i = 0; i < 5; i++) {
      pingActiveJobs();
      await vi.advanceTimersByTimeAsync(50);
      pingActiveJobs();
      await vi.advanceTimersByTimeAsync(1000);
    }
    await vi.advanceTimersByTimeAsync(2000);
    // Idle and unsubscribed: one request per 6.2s.
    expect(await requestsDuring(62_000)).toBe(10);
  });

  it("slows to 30s while Realtime is subscribed and falls back when it drops", async () => {
    useActiveJobs();
    await vi.dynamicImportSettled();
    h.status?.("SUBSCRIBED");
    await vi.advanceTimersByTimeAsync(7000);
    expect(await requestsDuring(302_000)).toBe(10);
    h.status?.("CHANNEL_ERROR");
    await vi.advanceTimersByTimeAsync(1000);
    expect(await requestsDuring(62_000)).toBe(10);
  });
});
