import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  cleanup: undefined as undefined | (() => void),
  state: [] as unknown[],
  slot: 0,
  subscribed: 0,
  removed: 0,
}));

// The hook only needs state setters, refs and one mount effect.
vi.mock("react", () => ({
  useState: (initial: unknown) => {
    const slot = h.slot++;
    h.state[slot] = initial;
    return [
      initial,
      (next: unknown) => {
        h.state[slot] = next;
      },
    ];
  },
  useRef: (current: unknown) => ({ current }),
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => () => void) => {
    h.cleanup = effect();
  },
}));
vi.mock("@/lib/supabase/client", () => {
  const channel = {
    on: () => channel,
    subscribe: () => {
      h.subscribed++;
      return channel;
    },
  };
  return {
    getBrowserSupabase: () => ({
      channel: () => channel,
      removeChannel: () => {
        h.removed++;
      },
    }),
  };
});

import { useJob } from "./use-job";

const [JOB, LOADING, ERROR] = [0, 1, 2];
const fetchMock = vi.fn<() => Promise<unknown>>();

const reply = (status: string) => ({
  ok: true,
  status: 200,
  json: async () => ({ ok: true, job: { id: "j1", status } }),
});
const fail = (status: number) => ({ ok: false, status });

async function run(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.dynamicImportSettled();
}

describe("useJob fetch failures", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    Object.assign(h, { state: [], slot: 0, subscribed: 0, removed: 0 });
  });
  afterEach(() => {
    h.cleanup?.();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("retries a network error and a 5xx, then polls and subscribes", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(fail(503))
      .mockResolvedValue(reply("running"));
    useJob("j1");
    await run(3000);
    expect(h.state[JOB]).toMatchObject({ status: "running" });
    expect(h.state[ERROR]).toBeNull();
    expect(h.subscribed).toBe(1);
    fetchMock.mockResolvedValue(reply("done"));
    await run(4000);
    expect(h.state[JOB]).toMatchObject({ status: "done" });
  });

  it("gives up after a bounded number of retries", async () => {
    fetchMock.mockResolvedValue(fail(500));
    useJob("j1");
    await run(120_000);
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(h.state[ERROR]).toBe("작업 진행 상황을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
    expect(h.state[LOADING]).toBe(false);
  });

  it("looks the same job up again when asked after giving up", async () => {
    fetchMock.mockResolvedValue(fail(404));
    const first = useJob("j1");
    await run(0);
    first.retry();
    // The new attempt number reruns the effect; this mock has no renderer, so run it by hand.
    fetchMock.mockResolvedValue(reply("done"));
    h.slot = 0;
    useJob("j1");
    await run(0);
    expect(fetchMock).toHaveBeenLastCalledWith("/api/jobs/j1", { cache: "no-store" });
    expect(h.state[JOB]).toMatchObject({ status: "done" });
    expect(h.state[ERROR]).toBeNull();
  });

  it("does not retry a 404 on the first fetch", async () => {
    fetchMock.mockResolvedValue(fail(404));
    useJob("j1");
    await run(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(h.state[ERROR]).toBe("작업 진행 상황을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
  });

  it.each([401, 404])("stops the fallback poll on %i", async (status) => {
    fetchMock.mockResolvedValueOnce(reply("running")).mockResolvedValue(fail(status));
    useJob("j1");
    await run(0);
    await run(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(h.state[ERROR]).toBe(`HTTP ${status}`);
    expect(h.state[LOADING]).toBe(false);
    expect(h.removed).toBe(1);
  });

  it("stops retrying once unmounted", async () => {
    fetchMock.mockResolvedValue(fail(500));
    useJob("j1");
    await run(0);
    h.cleanup?.();
    await run(60_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
