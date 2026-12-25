import Link from "next/link";
import plain from "@/components/plain.module.css";

export interface ReviewCourse {
  id: string;
  href: string;
  name: string;
  color?: string | null;
  /** Named only when courses of several terms stand together. */
  term?: string | null;
  today: number;
  wrong: number;
  upcoming: number;
}

/** Courses that are not in today's pile, as quiet rows. */
export function ReviewCourses({ courses }: { courses: ReviewCourse[] }) {
  return (
    <ul className={plain.rows}>
      {courses.map((course) => (
        <li key={course.id}>
          <Link href={course.href} className={plain.row}>
            <span>
              <span className={plain.name}>{course.name}</span>
              {course.term && <span className={plain.sub}>{course.term}</span>}
            </span>
            <span className={plain.value}>{status(course)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The one number that matters for a course right now. */
function status({ today, wrong, upcoming }: ReviewCourse) {
  if (today > 0) return `오늘 ${today}문제`;
  if (wrong > 0) return `남은 오답 ${wrong}문제`;
  return upcoming > 0 ? `예정 ${upcoming}문제` : "복습 끝";
}
