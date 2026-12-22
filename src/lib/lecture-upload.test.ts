import { describe, expect, it } from "vitest";
import { activeSegmentIndex } from "./lecture-recording";
import { estimateEta, isAlreadyUploaded } from "./lecture-upload";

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
