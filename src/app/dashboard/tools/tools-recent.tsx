import { ArrowUpRight, History } from "lucide-react";
import Link from "next/link";
import { tryGetOwnerId } from "@/lib/auth";
import { kstDateKey, kstTimeLabel } from "@/lib/kst";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { toolLabels } from "@/lib/tool-conversations";
import { TOOL_CATALOG } from "./tool-catalog";

const resumableTools = Object.keys(toolLabels);

export async function ToolsRecent() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return null;

  const { data, error } = await getAdminSupabase()
    .from("tool_conversations")
    .select("id,title,tool,updated_at")
    .eq("owner_id", ownerId)
    .in("tool", resumableTools)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(3);
  if (error || !data.length) return null;
  const today = kstDateKey(new Date());

  return (
    <section className="mt-6 sm:mt-8" aria-labelledby="tools-recent-title">
      <h2
        id="tools-recent-title"
        className="flex items-center gap-2 text-lg wght-700 tracking-tight text-fg"
      >
        <History aria-hidden size={17} strokeWidth={1.8} className="text-fg-muted" />
        이어서 작업
      </h2>
      <ul className="mt-2.5 divide-y divide-line overflow-hidden rounded-[12px] border border-line bg-bg">
        {data.map((thread) => {
          const tool = TOOL_CATALOG.find((item) => item.href === `/dashboard/tools/${thread.tool}`);
          if (!tool) return null;
          const day = kstDateKey(thread.updated_at);
          const date =
            day === today ? `오늘 ${kstTimeLabel(thread.updated_at)}` : day.replaceAll("-", ".");
          return (
            <li key={thread.id}>
              <Link
                href={`${tool.href}?conversation=${thread.id}`}
                className="group grid min-h-[57px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 motion-safe:transition-colors hover:bg-surface-strong focus-visible:outline-offset-[-3px] sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]"
              >
                <span className="min-w-0 break-words text-[14px] leading-snug wght-620 text-fg">
                  {thread.title}
                </span>
                <span className="col-start-1 row-start-2 text-xs text-fg-muted sm:col-start-auto sm:row-start-auto">
                  {tool.title}
                </span>
                <time
                  dateTime={thread.updated_at}
                  className="col-start-2 row-start-2 text-right text-xs tabular-nums text-fg-muted sm:col-start-auto sm:row-start-auto"
                >
                  {date}
                </time>
                <ArrowUpRight
                  aria-hidden
                  size={15}
                  strokeWidth={1.7}
                  className="col-start-2 row-start-1 justify-self-end text-fg-muted group-hover:text-accent sm:col-start-auto sm:row-start-auto"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
