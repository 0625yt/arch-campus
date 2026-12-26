import { History } from "lucide-react";
import Link from "next/link";
import { GlyphTile } from "@/components/group";
import ui from "@/components/group.module.css";
import { tryGetOwnerId } from "@/lib/auth";
import { kstDateKey, kstTimeLabel } from "@/lib/kst";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { toolLabels } from "@/lib/tool-conversations";
import { TOOL_CATALOG } from "./tool-catalog";

const resumableTools = Object.keys(toolLabels);

export async function ToolsRecent() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return null;

  // A failed read only hides this optional list; the catalog still renders.
  const { data, error } = await loadRecent(ownerId);
  if (error || !data?.length) return null;
  const today = kstDateKey(new Date());

  return (
    <section className="mt-6 sm:mt-8" aria-labelledby="tools-recent-title">
      <div className={ui.caption}>
        <h2 id="tools-recent-title">이어서 작업</h2>
      </div>
      <ul className={ui.group}>
        {data.map((thread) => {
          const tool = TOOL_CATALOG.find((item) => item.href === `/dashboard/tools/${thread.tool}`);
          if (!tool) return null;
          const day = kstDateKey(thread.updated_at);
          const date =
            day === today ? `오늘 ${kstTimeLabel(thread.updated_at)}` : day.replaceAll("-", ".");
          return (
            <li key={thread.id}>
              <Link href={`${tool.href}?conversation=${thread.id}`} className={ui.row}>
                <GlyphTile>
                  <History size={18} strokeWidth={2} />
                </GlyphTile>
                <span className="min-w-0">
                  <span className={ui.rowTitle}>{thread.title}</span>
                  <span className={ui.rowSub}>{tool.title}</span>
                </span>
                <time dateTime={thread.updated_at} className={ui.rowEnd}>
                  {date}
                </time>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function loadRecent(ownerId: string) {
  try {
    return await getAdminSupabase()
      .from("tool_conversations")
      .select("id,title,tool,updated_at")
      .eq("owner_id", ownerId)
      .in("tool", resumableTools)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(3);
  } catch {
    return { data: null, error: true };
  }
}
