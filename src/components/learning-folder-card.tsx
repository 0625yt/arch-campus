import { CalendarDays, ChevronRight, Folder } from "lucide-react";
import Link from "next/link";

export function LearningFolderCard({
  href,
  name,
  detail,
  term,
}: {
  href: string;
  name: string;
  detail: string;
  term?: boolean;
}) {
  const Icon = term ? CalendarDays : Folder;
  return (
    <li>
      <Link
        href={href}
        className="glass-card home-glass flex min-h-[76px] items-center gap-3 rounded-[22px] px-4 py-3 transition-shadow hover:shadow-[0_0_0_2px_var(--color-accent)]"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
          <Icon size={19} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block break-words text-[15px] font-semibold text-[var(--color-fg)]">
            {name}
          </strong>
          <small className="mt-0.5 block text-[13px] text-[var(--color-fg-muted)]">{detail}</small>
        </span>
        <ChevronRight size={16} className="shrink-0 text-[var(--color-fg-muted)]" aria-hidden />
      </Link>
    </li>
  );
}
