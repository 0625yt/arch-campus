import { describe, expect, it } from "vitest";
import { deriveCourseSteps } from "./course-steps";

const states = (r: ReturnType<typeof deriveCourseSteps>) => r.steps.map((s) => s.state);
const zero = { materials: 0, summarized: 0, quizzes: 0, dueCards: 0, retention: null };

describe("deriveCourseSteps", () => {
  it("asks for material first", () => {
    const r = deriveCourseSteps("c1", zero);
    expect(states(r)).toEqual(["now", "todo", "todo", "todo"]);
    expect(r.href).toBe("/dashboard/study/c1#upload-zone");
    expect(r.cta).toBe("자료 넣기");
  });
  it("points to unread summaries", () => {
    const r = deriveCourseSteps("c1", { ...zero, materials: 3, summarized: 1 });
    expect(states(r)).toEqual(["done", "now", "todo", "todo"]);
    expect(r.next).toContain("2개");
    expect(r.steps[1].sub).toBe("1/3");
  });
  it("asks for a quiz once every material is summarized", () => {
    const r = deriveCourseSteps("c1", { ...zero, materials: 2, summarized: 2 });
    expect(states(r)).toEqual(["done", "done", "now", "todo"]);
    expect(r.cta).toBe("문제 만들기");
  });
  it("sends due cards to review for that course", () => {
    const r = deriveCourseSteps("c1", {
      materials: 2,
      summarized: 2,
      quizzes: 1,
      dueCards: 4,
      retention: 72,
    });
    expect(states(r)).toEqual(["done", "done", "done", "now"]);
    expect(r.href).toBe("/dashboard/review?course=c1");
    expect(r.steps[3].sub).toBe("기억 72%");
  });
  it("marks everything done when nothing is left", () => {
    const r = deriveCourseSteps("c1", {
      materials: 2,
      summarized: 2,
      quizzes: 1,
      dueCards: 0,
      retention: 90,
    });
    expect(states(r)).toEqual(["done", "done", "done", "done"]);
  });
});

describe("quizzes left unsolved", () => {
  const done = { materials: 2, summarized: 2, quizzes: 3, dueCards: 0, retention: 90 };

  it("does not call the day done while a quiz has no answer", () => {
    const step = deriveCourseSteps("c1", { ...done, unsolved: 2 });
    expect(step.next).toBe("아직 안 푼 문제 2세트");
    expect(step.href).toBe("/dashboard/quiz?course=c1");
  });

  it("puts today's review first", () => {
    expect(deriveCourseSteps("c1", { ...done, unsolved: 2, dueCards: 4 }).cta).toBe("복습하기");
  });
});
