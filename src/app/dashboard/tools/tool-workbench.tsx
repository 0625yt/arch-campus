import type { ReactNode } from "react";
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
    <AssignmentChat tool={tool} materials={materials} initialWork={children} ownerId={ownerId} />
  );
}
