"use client";

import { createContext, type ReactNode, useContext } from "react";
import { lecturePageStart } from "@/lib/lecture-material";
import { formatClock } from "@/lib/lecture-recording";

const FromLecture = createContext(false);

/** Marks questions made from a class, whose "pages" are moments in the recording. */
export function LectureSource({ lecture, children }: { lecture: boolean; children: ReactNode }) {
  return <FromLecture value={lecture}>{children}</FromLecture>;
}

export function useFromLecture(): boolean {
  return useContext(FromLecture);
}

export function lecturePlace(page: number): string {
  return `수업 ${formatClock(lecturePageStart(page))}쯤`;
}

/** Where a quote stands: "7쪽" in a file, "수업 12:00쯤" in a class. */
export function EvidencePlace({ page }: { page: number | null | undefined }) {
  const lecture = useFromLecture();
  if (!page) return null;
  return <>, {lecture ? lecturePlace(page) : `${page}쪽`}</>;
}
