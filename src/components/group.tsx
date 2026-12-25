import { ChevronRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { courseHex } from "@/lib/course-palette";
import ui from "./group.module.css";

/** A course's own icon: its first letter on its colour. */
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
    <span
      className={ui.tile}
      data-course=""
      data-size={large ? "large" : undefined}
      style={{ "--c": courseHex(name, color) } as CSSProperties}
      aria-hidden="true"
    >
      {name.trim().charAt(0)}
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
