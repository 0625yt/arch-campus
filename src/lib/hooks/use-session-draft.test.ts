import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftKeyFor, readSessionDraft } from "./use-session-draft";

const store = new Map<string, string>();

describe("session drafts", () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("window", {
      sessionStorage: { getItem: (key: string) => store.get(key) ?? null },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps accounts apart and stores nothing before the account is known", () => {
    expect(draftKeyFor("a", "exam-cram")).not.toBe(draftKeyFor("b", "exam-cram"));
    expect(draftKeyFor(undefined, "exam-cram")).toBeUndefined();
  });

  it("reads back what was stored", () => {
    store.set("k", JSON.stringify({ subject: "운영체제" }));
    expect(readSessionDraft("k")).toEqual({ subject: "운영체제" });
  });

  it.each(["", "{", "null", "[]", '"text"'])("ignores broken content %j", (raw) => {
    store.set("k", raw);
    expect(readSessionDraft("k")).toBeNull();
  });

  it("works when storage is blocked", () => {
    vi.stubGlobal("window", {
      get sessionStorage() {
        throw new DOMException("blocked");
      },
    });
    expect(readSessionDraft("k")).toBeNull();
  });
});
