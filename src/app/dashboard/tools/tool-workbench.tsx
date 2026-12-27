import type { ReactNode } from "react";
import { toolTone } from "@/components/tool-form";
import type { StandardTool } from "@/lib/tool-conversations";
import { AssignmentChat } from "./assignment-chat/workspace";

export function ToolWorkbench({
  tool,
  materials = [],
  children,
  ownerId,
}: {
  tool: StandardTool;
  materials?: { id: string; title: string }[];
  children: ReactNode;
  ownerId?: string;
}) {
  return (
    <AssignmentChat
      tool={tool}
      materials={materials}
      initialWork={<div style={toolTone(tool)}>{children}</div>}
      ownerId={ownerId}
    />
  );
}
