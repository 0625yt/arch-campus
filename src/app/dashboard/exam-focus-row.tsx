import { NotebookPen } from "lucide-react";
import Link from "next/link";
import { Chevron, GlyphTile } from "@/components/group";
import ui from "@/components/group.module.css";
import { cn } from "@/lib/utils";
import { type ExamFocus, examFocusDetail } from "./exam-focus";
import styles from "./home.module.css";

/** The nearest exam in two weeks and today's share of its plan, as one row in "지금 할 일". */
export function ExamFocusRow({ focus }: { focus: ExamFocus }) {
  const planned = focus.today !== null;
  return (
    <section aria-label="다가오는 시험">
      <Link href={focus.href} className={cn(ui.row, styles.plan)}>
        <GlyphTile>
          <NotebookPen size={18} strokeWidth={2} />
        </GlyphTile>
        <span className="min-w-0">
          <span className={ui.rowTitle}>
            {focus.title} {focus.dDay}
          </span>
          <span className={ui.rowSub}>{examFocusDetail(focus)}</span>
        </span>
        <span className={ui.rowEnd}>
          {planned ? "오늘 공부" : "계획 만들기"}
          <Chevron />
        </span>
      </Link>
    </section>
  );
}
