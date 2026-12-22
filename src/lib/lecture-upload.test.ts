import { afterEach, describe, expect, it, vi } from "vitest";
import { activeSegmentIndex } from "./lecture-recording";
import {
  cancelLectureUpload,
  estimateEta,
  getLectureUpload,
  isAlreadyUploaded,
  type LectureUploadInput,
  startLectureUpload,
} from "./lecture-upload";

describe("activeSegmentIndex", () => {
  const segments = [
    { start: 2, text: "a" },
    { start: 7, text: "b" },
    { start: 7, text: "c" },
    { start: 20, text: "d" },
  ];
  it("finds the sentence being spoken", () => {
    expect(activeSegmentIndex(segments, 0)).toBe(-1);
    expect(activeSegmentIndex(segments, 2)).toBe(0);
    expect(activeSegmentIndex(segments, 12)).toBe(2);
    expect(activeSegmentIndex(segments, 999)).toBe(3);
    expect(activeSegmentIndex([], 5)).toBe(-1);
  });
  it("keeps the tapped sentence when a seek lands slightly early", () => {
    expect(activeSegmentIndex(segments, 19.8)).toBe(3);
  });
});

describe("lecture upload helpers", () => {
  it("shows time left only once the speed is known", () => {
    expect(estimateEta(1000, 10_000, 500)).toBeNull();
    expect(estimateEta(0, 10_000, 5000)).toBeNull();
    expect(estimateEta(5000, 10_000, 5000)).toBe(5);
    expect(estimateEta(10_000, 10_000, 5000)).toBeNull();
  });
  it("treats a duplicate answer on retry as uploaded", () => {
    expect(isAlreadyUploaded(400, '{"statusCode":"409","error":"Duplicate"}')).toBe(true);
    expect(isAlreadyUploaded(400, '{"error":"InvalidJWT"}')).toBe(false);
    expect(isAlreadyUploaded(500, "")).toBe(false);
  });
});

describe("cancelling an upload", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("removes the server row, frees the slot and never starts processing", async () => {
    const calls: string[] = [];
    let answerCreate: (value: unknown) => void = () => undefined;
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("fetch", (url: string, init: { method: string }) => {
      calls.push(`${init.method} ${url}`);
      if (url === "/api/lectures") {
        return new Promise((resolve) => {
          answerCreate = () => resolve({ json: async () => ({ ok: true, id: "a", upload: null }) });
        });
      }
      return Promise.resolve({ json: async () => ({ ok: true }) });
    });
    const input: LectureUploadInput = {
      courseId: "c",
      title: "t",
      source: "upload",
      filename: "a.txt",
      mimeType: "text/plain",
      blob: new Blob(["x"]),
      durationSeconds: 1,
      recordedAt: new Date(0).toISOString(),
      bookmarks: [],
      live: [],
      peaks: [],
      uploadAudio: false,
      transcriptFile: true,
    };
    expect(startLectureUpload(input)).toBe(true);
    expect(startLectureUpload(input)).toBe(false);
    cancelLectureUpload();
    expect(getLectureUpload()).toBeNull();
    answerCreate(null);
    await vi.waitFor(() => expect(calls).toContain("DELETE /api/lectures/a"));
    expect(calls.some((call) => call.includes("process"))).toBe(false);
  });
});
