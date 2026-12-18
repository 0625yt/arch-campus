"use client";

import katex from "katex";
import "katex/contrib/mhchem";
import "katex/dist/katex.min.css";
import { Fragment, useMemo } from "react";
import { keyedItems } from "@/lib/keyed-items";
import {
  type CodeTokenKind,
  languageLabel,
  parseRichText,
  type RichSegment,
  tokenizeCode,
} from "@/lib/rich-text";

/**
 * Renders question text with formulas, chemical equations and code as on a printed paper.
 * Plain text without markup renders exactly as before, so classic questions are unchanged.
 * Inline-only text renders as a <span>; text with display math or a code block renders as
 * a <div>, so callers must not put RichText inside a <p>.
 * KaTeX runs with trust off: \href, \url and raw HTML commands are refused.
 */
export function RichText({ text, className }: { text: string; className?: string }) {
  const segments = useMemo(() => parseRichText(text), [text]);
  const blocks = groupInline(segments);
  const only = blocks.length === 1 ? blocks[0] : null;
  // A single paragraph of inline runs: one element, so the caller's layout holds.
  if (Array.isArray(only)) return <span className={className}>{renderInline(only)}</span>;
  return (
    <div className={className}>
      {keyedItems(blocks).map(({ key, item }) =>
        Array.isArray(item) ? (
          <Fragment key={key}>{renderInline(item)}</Fragment>
        ) : item.kind === "code-block" ? (
          <CodeBlock key={key} code={item.code} language={item.language} />
        ) : item.kind === "math" ? (
          <MathBlock key={key} tex={item.tex} />
        ) : null,
      )}
    </div>
  );
}

/** Inline runs stay together; display math and code blocks stand alone. */
function groupInline(segments: RichSegment[]): (RichSegment[] | RichSegment)[] {
  const out: (RichSegment[] | RichSegment)[] = [];
  for (const segment of segments) {
    const standalone =
      segment.kind === "code-block" || (segment.kind === "math" && segment.display);
    if (standalone) out.push(segment);
    else {
      const prev = out[out.length - 1];
      if (Array.isArray(prev)) prev.push(segment);
      else out.push([segment]);
    }
  }
  return out;
}

function renderInline(segments: RichSegment[]) {
  return keyedItems(segments).map(({ key, item }) => {
    if (item.kind === "text")
      return (
        <span key={key} className="whitespace-pre-wrap">
          {item.text}
        </span>
      );
    if (item.kind === "code")
      return (
        <code
          key={key}
          className="rounded-[6px] bg-[var(--color-apple-pearl)] px-1.5 py-0.5 font-mono text-[0.9em]"
        >
          {item.code}
        </code>
      );
    if (item.kind === "math") return <InlineMath key={key} tex={item.tex} />;
    return null;
  });
}

function renderTex(tex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: true,
      trust: false,
      strict: "ignore",
      output: "htmlAndMathml",
      maxSize: 20,
      maxExpand: 500,
    });
  } catch {
    return null;
  }
}

function InlineMath({ tex }: { tex: string }) {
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

function MathBlock({ tex }: { tex: string }) {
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

const TOKEN_CLASS: Record<CodeTokenKind, string> = {
  plain: "",
  keyword: "text-[var(--color-apple-action)] wght-600",
  // Theme tokens, so the colours follow light and dark mode.
  string: "text-[var(--color-apple-warn-ink)]",
  number: "text-[var(--color-tint-prez-ink)]",
  comment: "text-[var(--color-apple-muted)] italic",
};

/** Code with line numbers and a horizontal scroll, as in a printed exam. */
export function CodeBlock({ code, language }: { code: string; language: string }) {
  const lines = useMemo(() => code.replace(/\t/gu, "    ").split("\n"), [code]);
  const width = String(lines.length).length;
  return (
    <figure className="my-3 overflow-hidden rounded-[12px] border border-[var(--color-apple-hairline)] bg-[var(--color-apple-pearl)]">
      <figcaption className="border-b border-[var(--color-apple-hairline)] px-3 py-1.5 text-[11.5px] wght-560 text-[var(--color-apple-muted)]">
        {languageLabel(language)}
      </figcaption>
      <section
        aria-label={`${languageLabel(language)} 코드`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: The scroll area needs keyboard access.
        tabIndex={0}
        className="overflow-x-auto py-2"
      >
        <pre className="font-mono text-[13px] leading-[1.6]">
          <code>
            {keyedItems(lines).map(({ key, item: line }, index) => (
              <span key={key} className="flex min-w-max">
                <span
                  aria-hidden="true"
                  className="sticky left-0 shrink-0 select-none bg-[var(--color-apple-pearl)] pr-3 pl-3 text-right text-[var(--color-apple-muted)]/70 tabular-nums"
                  style={{ width: `${width + 2.5}ch` }}
                >
                  {index + 1}
                </span>
                <span className="pr-4 text-[var(--color-apple-ink)]">
                  {line
                    ? tokenizeCode(line, language).map((token, i) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: tokens of one fixed line
                        <span key={i} className={TOKEN_CLASS[token.kind]}>
                          {token.text}
                        </span>
                      ))
                    : " "}
                </span>
              </span>
            ))}
          </code>
        </pre>
      </section>
    </figure>
  );
}
