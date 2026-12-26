import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { Chevron, CourseTile, GlyphTile } from "./group";
import ui from "./group.module.css";

/** One course or term in a `ui.group` list. */
export function LearningFolderRow({
  href,
  name,
  detail,
  color,
  term,
}: {
  href: string;
  name: string;
  detail: string;
  color?: string | null;
  /** A term rather than a course. */
  term?: boolean;
}) {
  return (
    <li>
      <Link href={href} className={ui.row}>
        {term ? (
          <GlyphTile>
            <CalendarDays size={19} strokeWidth={2} />
          </GlyphTile>
        ) : (
          <CourseTile name={name} color={color} />
        )}
        <span className="min-w-0">
          <strong className={ui.rowTitle}>{name}</strong>
          <span className={ui.rowSub}>{detail}</span>
        </span>
        <span className={ui.rowEnd}>
          <Chevron />
        </span>
      </Link>
    </li>
  );
}
