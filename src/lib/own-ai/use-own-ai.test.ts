import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("own AI preference", () => {
  it("keeps a switch made while the app is still answering", async () => {
    let answer: (value: unknown) => void = () => {};
    const status = vi.fn(() => new Promise((resolve) => (answer = resolve)));
    const saved = new Map<string, string>();
    vi.stubGlobal("window", {
      archDesktop: {
        version: 1,
        capabilities: ["generate"],
        ai: { providers: ["claude"], status, generate: vi.fn(), cancel: vi.fn() },
      },
      localStorage: {
        getItem: (key: string) => saved.get(key) ?? null,
        setItem: (key: string, value: string) => saved.set(key, value),
      },
    });
    const { ownAiState, preferOwnAi, refreshOwnAi } = await import("./use-own-ai");
    const checking = refreshOwnAi();
    expect(ownAiState().status).toBe("checking");
    preferOwnAi(false);
    answer({ ok: true, data: { installed: true, loggedIn: true } });
    await checking;
    expect(ownAiState()).toMatchObject({ status: "ready", preferred: false });
  });
});
