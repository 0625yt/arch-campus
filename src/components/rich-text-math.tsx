"use client";

import katex from "katex";
import "katex/contrib/mhchem";
import "katex/dist/katex.min.css";
import { useMemo } from "react";
import { KATEX_OPTIONS } from "@/lib/rich-text";

// Loaded on demand by rich-text.tsx, only for texts that contain math.

function renderTex(tex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(tex, { ...KATEX_OPTIONS, displayMode });
  } catch {
    return null;
  }
}

export function InlineMath({ tex }: { tex: string }) {
  const html = useMemo(() => renderTex(tex, false), [tex]);
  // A formula KaTeX cannot read is shown as typed rather than as an error box.
  if (html === null) return <code className="font-mono text-[0.9em]">{tex}</code>;
  return (
    <span
      className="katex-inline"
      // KaTeX output with trust off: every input character is escaped, no links or styles pass.
      // bearer:disable javascript_react_dangerously_set_inner_html
      // biome-ignore lint/security/noDangerouslySetInnerHtml: KaTeX output with trust off is escaped markup.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function MathBlock({ tex }: { tex: string }) {
  const html = useMemo(() => renderTex(tex, true), [tex]);
  if (html === null)
    return <code className="my-2 block font-mono text-[0.9em] whitespace-pre-wrap">{tex}</code>;
  return (
    <div
      className="my-2 max-w-full overflow-x-auto overflow-y-hidden py-1"
      // KaTeX output with trust off: every input character is escaped, no links or styles pass.
      // bearer:disable javascript_react_dangerously_set_inner_html
      // biome-ignore lint/security/noDangerouslySetInnerHtml: KaTeX output with trust off is escaped markup.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
