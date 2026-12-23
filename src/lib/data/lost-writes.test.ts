import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemorySupabase } from "@/test/memory-supabase";

vi.mock("server-only", () => ({}));

let db = createMemorySupabase();
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => db.client }));
vi.mock("./quizzes", () => ({
  getQuizForSolving: async () => ({ questions: [{ id: 1 }, { id: 2 }] }),
  getExtractedExam: async () => null,
}));

const { upsertAttemptResults } = await import("./attempts");
const { rateReviewCard } = await import("./reviews");
const { syncCourseClassEvents } = await import("@/lib/services/course-class-events");

const OWNER = "owner";
const QUIZ = "quiz";

function graded(questionId: number, correct: boolean) {
  return {
    questionId,
    correct,
    submitted: correct ? "B" : "A",
    answer: "B",
    explanation: "",
    evidence: "",
  } as unknown as Parameters<typeof upsertAttemptResults>[0]["newResults"][number];
}

describe("answers saved at the same time", () => {
  beforeEach(() => {
    db = createMemorySupabase({
      quiz_attempts: [
        { id: "attempt", owner_id: OWNER, quiz_id: QUIZ, results: [], score: 0, total: 0 },
      ],
    });
  });

  it("keeps both answers when two tabs save into one attempt at once", async () => {
    const [first, second] = await Promise.all([
      upsertAttemptResults({
        ownerId: OWNER,
        quizId: QUIZ,
        attemptId: "attempt",
        newResults: [graded(1, true)],
      }),
      upsertAttemptResults({
        ownerId: OWNER,
        quizId: QUIZ,
        attemptId: "attempt",
        newResults: [graded(2, false)],
      }),
    ]);
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    const [row] = db.rows("quiz_attempts");
    expect((row.results as Array<{ questionId: number }>).map((r) => r.questionId).sort()).toEqual([
      1, 2,
    ]);
    expect(row.total).toBe(2);
    expect(row.score).toBe(1);
    expect(row.revision).toBe(2);
  });
});

describe("review ratings", () => {
  beforeEach(() => {
    db = createMemorySupabase();
  });

  it("applies two ratings at once one after the other, each with its own log", async () => {
    await Promise.all([
      rateReviewCard({ ownerId: OWNER, quizId: QUIZ, questionId: 1, rating: 3 }),
      rateReviewCard({ ownerId: OWNER, quizId: QUIZ, questionId: 1, rating: 3 }),
    ]);
    const cards = db.rows("review_cards");
    expect(cards).toHaveLength(1);
    expect(cards[0].reps).toBe(2);
    expect(db.rows("review_logs")).toHaveLength(2);
  });
});

describe("course time edits reach the calendar", () => {
  const now = new Date("2026-10-07T03:00:00Z"); // Wed 12:00 KST
  beforeEach(() => {
    db = createMemorySupabase({
      courses: [
        {
          id: "course",
          owner_id: OWNER,
          name: "자료구조",
          location: "공학관 301",
          schedule: ["화 13:00-14:15"],
          term_start: "2026-09-01",
          term_end: "2026-12-21",
          semester_year: 2026,
          semester_term: "fall",
        },
      ],
      events: [
        // Held last Monday at the old time: stays as it was.
        {
          id: "past",
          owner_id: OWNER,
          course_id: "course",
          source_material_id: "timetable",
          kind: "class",
          title: "데이터구조",
          notes: "공학관 301",
          starts_at: "2026-10-05T00:00:00.000Z",
          reminder_minutes: 10,
        },
        {
          id: "next",
          owner_id: OWNER,
          course_id: "course",
          source_material_id: "timetable",
          kind: "class",
          title: "데이터구조",
          notes: "공학관 301",
          starts_at: "2026-10-12T00:00:00.000Z",
          reminder_minutes: 10,
        },
        {
          id: "exam",
          owner_id: OWNER,
          course_id: "course",
          kind: "exam",
          title: "중간고사",
          starts_at: "2026-10-20T00:00:00.000Z",
        },
      ],
    });
  });

  it("replaces upcoming classes with the new weekly time and keeps held ones", async () => {
    const error = await syncCourseClassEvents({
      ownerId: OWNER,
      courseId: "course",
      previous: { name: "데이터구조", location: "공학관 301" },
      changed: { name: true, schedule: true, location: false },
      now,
    });
    expect(error).toBeNull();
    const events = db.rows("events");
    const classes = events.filter((event) => event.kind === "class");
    const past = classes.find((event) => event.id === "past");
    expect(past?.starts_at).toBe("2026-10-05T00:00:00.000Z");
    expect(past?.title).toBe("자료구조");
    expect(classes.some((event) => event.id === "next")).toBe(false);
    const upcoming = classes.filter((event) => event.id !== "past");
    // Tuesdays from Oct 13 through Dec 15.
    expect(upcoming).toHaveLength(10);
    expect(upcoming[0]).toMatchObject({
      starts_at: "2026-10-13T04:00:00.000Z",
      ends_at: "2026-10-13T05:15:00.000Z",
      title: "자료구조",
      notes: "공학관 301",
      source_material_id: "timetable",
      reminder_minutes: 10,
    });
    expect(events.some((event) => event.id === "exam")).toBe(true);
  });

  it("moves the room of upcoming classes that showed the old room", async () => {
    db.rows("courses")[0].location = "본관 102";
    const error = await syncCourseClassEvents({
      ownerId: OWNER,
      courseId: "course",
      previous: { name: "자료구조", location: "공학관 301" },
      changed: { name: false, schedule: false, location: true },
      now,
    });
    expect(error).toBeNull();
    const byId = new Map(db.rows("events").map((event) => [event.id, event]));
    expect(byId.get("past")?.notes).toBe("공학관 301");
    expect(byId.get("next")?.notes).toBe("본관 102");
  });
});
