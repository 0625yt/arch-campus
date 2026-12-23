import { afterEach, expect, it, vi } from "vitest";
import { onGradesSaved, pendingGradeEdits, saveGradeEdits } from "./grade-save-queue";

type Reply = (ok: boolean) => void;

function mockServer() {
  const bodies: unknown[] = [];
  const replies: Reply[] = [];
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Promise((resolve) => {
      replies.push((ok) => resolve({ ok, json: async () => ({ ok }) }));
    });
  });
  return { bodies, replies };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => vi.unstubAllGlobals());

it("sends one request at a time and keeps edits to other fields made meanwhile", async () => {
  const { bodies, replies } = mockServer();
  void saveGradeEdits("a", { grade: "A+" });
  void saveGradeEdits("a", { credits: "2" });
  // A row remounted here restores both edits, then the student changes only the target.
  expect(pendingGradeEdits("a")).toEqual({
    values: { grade: "A+", credits: "2" },
    status: "saving",
  });
  void saveGradeEdits("a", { targetGrade: "B" });
  expect(bodies).toHaveLength(1);
  replies[0](true);
  await settle();
  expect(bodies).toEqual([{ grade: "A+" }, { credits: 2, target_grade: "B" }]);
  replies[1](true);
  await settle();
  expect(pendingGradeEdits("a")).toEqual({ values: {}, status: "idle" });
});

it("sends only the last choice for a field", async () => {
  const { bodies, replies } = mockServer();
  void saveGradeEdits("b", { grade: "A0" });
  void saveGradeEdits("b", { grade: "B0" });
  void saveGradeEdits("b", { grade: "" });
  replies[0](true);
  await settle();
  expect(bodies).toEqual([{ grade: "A0" }, { grade: null }]);
  replies[1](true);
  await settle();
});

it("keeps a failed edit and sends it again with the next one", async () => {
  const { bodies, replies } = mockServer();
  const saved = vi.fn();
  const stop = onGradesSaved(saved);
  void saveGradeEdits("c", { grade: "A0" });
  replies[0](false);
  await settle();
  expect(pendingGradeEdits("c")).toEqual({ values: { grade: "A0" }, status: "error" });
  expect(saved).not.toHaveBeenCalled();
  void saveGradeEdits("c", { credits: "1" });
  expect(bodies[1]).toEqual({ grade: "A0", credits: 1 });
  replies[1](true);
  await settle();
  expect(saved).toHaveBeenCalledWith("c", { grade: "A0", credits: "1" });
  stop();
});

it("reports a finished save to the gradebook mounted now, not the one that started it", async () => {
  const { replies } = mockServer();
  const first = vi.fn();
  const second = vi.fn();
  const stopFirst = onGradesSaved(first);
  void saveGradeEdits("d", { grade: "A0" });
  stopFirst();
  const stopSecond = onGradesSaved(second);
  replies[0](true);
  await settle();
  expect(first).not.toHaveBeenCalled();
  expect(second).toHaveBeenCalledWith("d", { grade: "A0" });
  stopSecond();
});
