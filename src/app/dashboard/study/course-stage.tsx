"use client";

import Link from "next/link";
import { type CSSProperties, type ReactNode, useState } from "react";
import { type ClayLabel, ClayStage } from "@/components/clay-stage/clay-stage";
import { shelfScene } from "@/components/clay-stage/scene";
import { stackBlocks } from "@/components/clay-stage/stack";
import ui from "@/components/group.module.css";
import { archButton, archStage, archTone } from "@/lib/course-arch";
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

/** Every course as a tower of its four study steps; the picked one says what comes next. */
export function CourseStage({
  items,
  toolbar,
  empty,
}: {
  items: StageCourse[];
  /** Filters and search. They act on the towers, so they sit right above them. */
  toolbar: ReactNode;
  /** Shown in place of the towers when nothing matches. */
  empty: ReactNode;
}) {
  const [pick, setPick] = useState<string | null>(null);
  const picked = items.find(({ course }) => course.id === pick) ?? items[0];

  const scene = shelfScene(
    items.map(({ course, progress }) => {
      const tone = archTone(course.name, course.color);
      const on = course.id === picked?.course.id;
      return {
        id: course.id,
        tone,
        blocks: stackBlocks(course.id, tone, archStage(course.id, progress)).map((block) => ({
          ...block,
          soft: on ? 0 : 0.34,
        })),
        on,
      };
    }),
  );
  const labels = items.map(
    ({ course }): ClayLabel => ({
      id: course.id,
      at: "top",
      on: course.id === picked?.course.id,
      content: (
        <span className={s.name} title={course.name}>
          {course.name}
        </span>
      ),
    }),
  );

  return (
    <div className={s.stage}>
      {toolbar}
      {picked ? (
        <div className={s.layout}>
          <ClayStage
            className={s.picture}
            style={{ "--rows": Math.ceil(items.length / 5) } as CSSProperties}
            scene={scene}
            labels={labels}
            // Pressing a block of a tower picks its course.
            onPick={(id) => setPick(id.split("/")[0])}
            label="과목 고르기"
          />
          {/* Stays in place while the picked course below is swapped, so the change is read out. */}
          <p className="sr-only" aria-live="polite">
            {pick &&
              `${picked.course.name}, ${deriveCourseSteps(picked.course.id, picked.progress).next}`}
          </p>
          <Picked key={picked.course.id} {...picked} />
        </div>
      ) : (
        empty
      )}
    </div>
  );
}

function Picked({ course, progress, today }: StageCourse) {
  const flow = deriveCourseSteps(course.id, progress);
  const done = archStage(course.id, progress);
  const href = `/dashboard/study/${course.id}`;
  const props = {
    courseId: course.id,
    initialName: course.name,
    initialProfessor: course.professor,
    initialColor: course.color,
    isPersonal: course.category === "personal",
  };
  return (
    <CourseContextWrapper {...props}>
      <article className={s.say}>
        <div className={s.head}>
          <h3>
            <Link href={href}>{course.name}</Link>
          </h3>
          <CourseActionsMenu {...props} />
        </div>
        <p>
          {today && <b>{today} 수업</b>}
          <span>{flow.next}</span>
        </p>
        <ol className={s.steps} aria-label={`${course.name} 공부 단계`}>
          {flow.steps.map((step) => (
            <li
              key={step.label}
              data-state={step.state}
              aria-current={step.state === "now" ? "step" : undefined}
            >
              {step.label}
              <span className="sr-only">{step.state === "done" ? ", 끝남" : ""}</span>
              <small>{step.sub}</small>
            </li>
          ))}
        </ol>
        <div className={s.actions}>
          <Link
            href={flow.href}
            className={ui.stone}
            style={archButton(archTone(course.name, course.color)) as CSSProperties}
          >
            {flow.cta}
          </Link>
          {flow.href !== href && (
            <Link href={href} className={ui.quiet}>
              과목 열기
            </Link>
          )}
          <span className={s.count}>
            <b>{done}</b>/4단계
          </span>
        </div>
      </article>
    </CourseContextWrapper>
  );
}
