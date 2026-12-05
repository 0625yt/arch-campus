import { beforeEach, expect, it, vi } from "vitest";
import { extractionCacheKey, forgetExtractions, reuseExtraction } from "./cache";
import type { ParsedDocument } from "./types";

const input = {
  ownerId: "owner-a",
  bytes: new Uint8Array([1, 2, 3]),
  parser: "pdf",
  mimeType: "application/pdf",
  modelId: "fixture",
  ocrMode: "default",
};
const document: ParsedDocument = {
  text: "=== Page 1 ===\n충분히 읽을 수 있는 실제 원문 내용입니다.",
  pageCount: 1,
  mimeType: "application/pdf",
  source: "pdf",
  warnings: [],
};
beforeEach(() => {
  forgetExtractions("owner-a");
  forgetExtractions("owner-b");
});
it("coalesces concurrent identical extractions and does not repeat paid work on a hit", async () => {
  const load = vi.fn(async () => {
    await new Promise((r) => setTimeout(r, 5));
    return structuredClone(document);
  });
  const key = extractionCacheKey(input);
  const all = await Promise.all(Array.from({ length: 10 }, () => reuseExtraction(key, load)));
  expect(load).toHaveBeenCalledOnce();
  all[0].text = "changed";
  expect((await reuseExtraction(key, load)).text).toBe(document.text);
  expect(load).toHaveBeenCalledOnce();
});
it("isolates owners, changed bytes, OCR mode and model", async () => {
  const variants = [
    input,
    { ...input, ownerId: "owner-b" },
    { ...input, bytes: new Uint8Array([1, 2, 4]) },
    { ...input, modelId: "new-model" },
    { ...input, ocrMode: "off" },
  ];
  const keys = variants.map(extractionCacheKey);
  expect(new Set(keys).size).toBe(5);
  const load = vi.fn(async () => structuredClone(document));
  for (const key of keys) await reuseExtraction(key, load);
  expect(load).toHaveBeenCalledTimes(5);
});
it("does not retain provider failures, incomplete pages or warning results", async () => {
  const key = extractionCacheKey(input);
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error("provider failed"))
    .mockResolvedValueOnce({ ...document, text: "=== Page 1 ===\n[unreadable: 페이지 추출 실패]" })
    .mockResolvedValueOnce({ ...document, warnings: ["원문 대체"] })
    .mockResolvedValue(document);
  await expect(reuseExtraction(key, load)).rejects.toThrow("provider failed");
  await expect(reuseExtraction(key, load)).rejects.toThrow("본문");
  await reuseExtraction(key, load);
  await reuseExtraction(key, load);
  await reuseExtraction(key, load);
  expect(load).toHaveBeenCalledTimes(4);
});
it("deletion clears only the owner's text and prevents pending work from refilling it", async () => {
  const a = extractionCacheKey(input),
    b = extractionCacheKey({ ...input, ownerId: "owner-b" });
  const load = vi.fn(async () => structuredClone(document));
  await reuseExtraction(b, load);
  let finish!: (v: ParsedDocument) => void;
  const pending = reuseExtraction(
    a,
    () =>
      new Promise((r) => {
        finish = r;
      }),
  );
  forgetExtractions("owner-a");
  finish(document);
  await pending;
  await reuseExtraction(a, load);
  await reuseExtraction(b, load);
  expect(load).toHaveBeenCalledTimes(2);
});
