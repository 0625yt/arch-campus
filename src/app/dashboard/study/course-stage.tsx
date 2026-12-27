"use client";

import Link from "next/link";
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { CourseArch } from "@/components/course-arch";
import ui from "@/components/group.module.css";
import { archButton, archStage, archTone, shelfColumns } from "@/lib/course-arch";
import { type CourseStepInput, deriveCourseSteps } from "@/lib/course-steps";
import type { CourseListItem } from "@/lib/data/materials";
import { CourseActionsMenu } from "./course-actions-menu";
import { CourseContextWrapper } from "./course-context-wrapper";
import s from "./course-stage.module.css";

export interface StageCourse {
  course: CourseListItem;
  progress: CourseStepInput;
  /** "오늘 10:00" when the course meets today. */
  today: string | null;
}

/** One course at a time: its arch, its name and the next thing to do. Swipe or pick from the shelf. */
export function CourseStage({
  items,
  toolbar,
  empty,
}: {
  items: StageCourse[];
  /** Filters and search. They act on the shelf, so they sit right above it. */
  toolbar: ReactNode;
  /** Shown in place of the shelf when nothing matches. */
  empty: ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const order = items.map(({ course }) => course.id).join();

  // A new order or filter starts from its first course.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reruns when the list changes
  useEffect(() => {
    trackRef.current?.scrollTo({ left: 0, behavior: "instant" });
    setCurrent(0);
  }, [order]);

  const onScroll = useCallback(() => {
    const track = trackRef.current;
    if (track?.clientWidth) setCurrent(Math.round(track.scrollLeft / track.clientWidth));
  }, []);

  const show = (index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: index * track.clientWidth, behavior: still ? "instant" : "smooth" });
  };

  return (
    <div className={s.stage}>
      <div ref={trackRef} className={s.track} onScroll={onScroll} hidden={items.length === 0}>
        {items.map((item, index) => (
          <div key={item.course.id} className={s.slot}>
            <Slide {...item} first={index === 0} />
          </div>
        ))}
      </div>
      {toolbar}
      {items.length === 0 && empty}
      {items.length > 1 && (
        <ul
          className={s.shelf}
          aria-label="과목 고르기"
          style={{ "--per-row": shelfColumns(items.length) } as CSSProperties}
        >
          {items.map(({ course, progress }, index) => (
            <li key={course.id}>
              <button type="button" aria-pressed={index === current} onClick={() => show(index)}>
                <CourseArch
                  name={course.name}
                  color={course.color}
                  stage={archStage(course.id, progress)}
                  small
                  className={s.thumb}
                />
                {course.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Slide({ course, progress, today, first }: StageCourse & { first: boolean }) {
  const flow = deriveCourseSteps(course.id, progress);
  const props = {
    courseId: course.id,
    initialName: course.name,
    initialProfessor: course.professor,
    initialColor: course.color,
    isPersonal: course.category === "personal",
  };
  return (
    <CourseContextWrapper {...props}>
      <article className={s.slide}>
        <div className={s.menu}>
          <CourseActionsMenu {...props} />
        </div>
        <Link href={`/dashboard/study/${course.id}`} className={s.link}>
          <CourseArch
            name={course.name}
            color={course.color}
            stage={archStage(course.id, progress)}
            courseId={first ? course.id : undefined}
            className={s.arch}
          />
          <h3>{course.name}</h3>
          <p>
            {today && <b>{today} 수업</b>}
            <span>{flow.next}</span>
          </p>
        </Link>
        <Link
          href={flow.href}
          className={`${ui.stone} ${s.go}`}
          style={archButton(archTone(course.name, course.color)) as CSSProperties}
        >
          {flow.cta}
        </Link>
      </article>
    </CourseContextWrapper>
  );
}
