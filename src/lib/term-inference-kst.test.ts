import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inferAcademicTerm } from "./academic";
import { inferSemester } from "./semester";

// Run as the production server does, so the machine timezone cannot hide the bug.
beforeAll(() => {
  vi.stubEnv("TZ", "UTC");
});
afterAll(() => {
  vi.unstubAllEnvs();
});

describe("term inference uses the KST calendar date", () => {
  it("starts spring on March 1 just after KST midnight", () => {
    const now = new Date("2027-03-01T00:30:00+09:00");
    expect(inferAcademicTerm(now)).toEqual({ year: 2027, term: "spring" });
    expect(inferSemester(now).label).toBe("2027 봄학기");
  });

  it("starts fall on September 1 just after KST midnight", () => {
    const now = new Date("2027-09-01T08:59:00+09:00");
    expect(inferAcademicTerm(now)).toEqual({ year: 2027, term: "fall" });
    expect(inferSemester(now).label).toBe("2027 가을학기");
  });
});
