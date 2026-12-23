import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => ({}) }));

import { coursesLeftOut } from "./timetable";

describe("coursesLeftOut", () => {
  it("names registered courses with class times that the new timetable leaves out", () => {
    expect(
      coursesLeftOut(
        [
          { name: "자료구조", schedule: ["MON 09:00-10:15"] },
          { name: "운영 체제", schedule: ["TUE 10:30-11:45"] },
          { name: "선형대수", schedule: ["WED 13:00-14:15"] },
          // Already off the timetable: nothing more would leave.
          { name: "철학의 이해", schedule: [] },
          { name: "글쓰기", schedule: null },
        ],
        ["자료구조", "운영체제"],
      ),
    ).toEqual(["선형대수"]);
  });

  it("matches names regardless of spacing and width", () => {
    expect(
      coursesLeftOut([{ name: "Ｃ 프로그래밍", schedule: ["MON 09:00-10:15"] }], ["C프로그래밍"]),
    ).toEqual([]);
  });
});
