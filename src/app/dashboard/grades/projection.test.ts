import { describe, expect, it } from "vitest";
import { projectSemester } from "./projection";

const course = (credits: number, grade: string | null, targetGrade: string | null = null) =>
  ({ semesterYear: 2027, semesterTerm: "spring", credits, grade, targetGrade }) as never;

describe("projectSemester", () => {
  it("fills open courses with their targets", () => {
    const result = projectSemester([course(3, "A+"), course(3, null, "B")]);
    expect(result).toEqual({ gpa: 3.75, open: 1, targeted: 1 });
  });

  it("says nothing when no open course has a target", () => {
    expect(projectSemester([course(3, "A+"), course(3, null)])).toEqual({
      gpa: null,
      open: 1,
      targeted: 0,
    });
  });

  it("leaves out open courses without a target", () => {
    const result = projectSemester([course(3, null, "A+"), course(2, null)]);
    expect(result).toEqual({ gpa: 4.5, open: 2, targeted: 1 });
  });

  it("has nothing open once every grade is in", () => {
    expect(projectSemester([course(3, "B0", "A")])).toMatchObject({ gpa: null, open: 0 });
  });
});
