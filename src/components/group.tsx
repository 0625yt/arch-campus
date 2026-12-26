import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { CourseArch } from "./course-arch";
import ui from "./group.module.css";

/** A course's own icon: its finished arch. */
export function CourseTile({
  name,
  color,
  large = false,
}: {
  name: string;
  color?: string | null;
  large?: boolean;
}) {
  return (
    <span className={ui.courseTile} data-size={large ? "large" : undefined} aria-hidden="true">
      <CourseArch name={name} color={color} stage={4} small />
    </span>
  );
}

export function GlyphTile({ children, large = false }: { children: ReactNode; large?: boolean }) {
  return (
    <span className={ui.tile} data-size={large ? "large" : undefined} aria-hidden="true">
      {children}
    </span>
  );
}

export function Chevron() {
  return <ChevronRight size={16} strokeWidth={2.2} aria-hidden="true" />;
}
