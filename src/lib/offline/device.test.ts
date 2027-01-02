import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAccountDataOnDevice, clearAllAccountDataOnDevice, guardDevice } from "./device";

function fakeStorage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
  };
}

let local: ReturnType<typeof fakeStorage>;
let session: ReturnType<typeof fakeStorage>;

beforeEach(() => {
  local = fakeStorage({
    "arch-theme": "dark",
    "arch.material.splitRatio": "0.5",
    "arch-campus:own-words:v1:u1:report:abc": "내가 고친 글",
    "arch-campus:own-words:v1:u9:report:def": "다른 계정의 글",
    "arch-needed-score:c1": "{}",
    "arch-quiz-draft:q1": "{}",
    "arch.offline.owner": "u1",
    "arch.device.owner": "u1",
  });
  session = fakeStorage({ draft: "x" });
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("sessionStorage", session);
});
afterEach(() => vi.unstubAllGlobals());

describe("device data", () => {
  it("sign-out keeps preferences and the account's own writing, drops the rest", async () => {
    await clearAccountDataOnDevice();
    expect([...local.map.keys()].sort()).toEqual([
      "arch-campus:own-words:v1:u1:report:abc",
      "arch-campus:own-words:v1:u9:report:def",
      "arch-theme",
      "arch.material.splitRatio",
    ]);
    expect(session.map.size).toBe(0);
  });

  it("clearing everything drops this account's writing, never another account's", async () => {
    await clearAllAccountDataOnDevice("u1");
    expect([...local.map.keys()].sort()).toEqual([
      "arch-campus:own-words:v1:u9:report:def",
      "arch-theme",
      "arch.material.splitRatio",
    ]);
  });

  it("another account signing in here wipes what the last one left", async () => {
    await guardDevice("u2", 1_000);
    expect(local.map.has("arch.offline.owner")).toBe(false);
    expect(local.map.has("arch-needed-score:c1")).toBe(false);
    expect(local.getItem("arch.device.owner")).toBe("u2");
  });

  it("the same account keeps its offline switch", async () => {
    await guardDevice("u1", 1_000);
    expect(local.getItem("arch.offline.owner")).toBe("u1");
  });
});
