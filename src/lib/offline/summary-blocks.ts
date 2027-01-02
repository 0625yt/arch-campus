import type { OfflineBlock } from "./store";

const BLOCK_TAGS: Record<string, "h" | "p" | "li" | "quote" | "code"> = {
  H1: "h",
  H2: "h",
  H3: "h",
  H4: "h",
  P: "p",
  LI: "li",
  BLOCKQUOTE: "quote",
  PRE: "code",
};
const MAX_BLOCKS = 600;
const MAX_TEXT = 4000;

/** Text as read, with each formula given as its TeX source instead of KaTeX's drawn glyphs. */
function readText(node: Element): string {
  const copy = node.cloneNode(true) as Element;
  for (const math of Array.from(copy.querySelectorAll(".katex"))) {
    const tex = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
    // A text node is inert: the TeX source is never parsed as markup.
    // bearer:disable javascript_lang_dangerous_insert_html
    math.replaceWith(copy.ownerDocument.createTextNode(tex ? ` ${tex} ` : ""));
  }
  for (const hidden of Array.from(copy.querySelectorAll("[aria-hidden='true'], button, svg")))
    hidden.remove();
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
}

/**
 * The summary on screen as plain blocks for offline reading. Only text is kept: the offline page
 * builds its own elements from it, so no stored markup is ever parsed.
 */
export function summaryBlocks(root: Element): OfflineBlock[] {
  const blocks: OfflineBlock[] = [];
  const walk = (node: Element) => {
    if (blocks.length >= MAX_BLOCKS) return;
    if (node.getAttribute("aria-hidden") === "true" || node.closest("[data-no-offline]")) return;
    if (node.tagName === "TABLE") {
      const rows = Array.from(node.querySelectorAll("tr"))
        .map((row) => Array.from(row.querySelectorAll("th, td")).map(readText))
        .filter((row) => row.some(Boolean));
      if (rows.length) blocks.push({ t: "table", rows });
      return;
    }
    const tag = BLOCK_TAGS[node.tagName];
    // A list item holding its own list: its own line first, then the nested items.
    if (tag && !(tag === "li" && node.querySelector("ul, ol"))) {
      const text = readText(node);
      if (text) blocks.push({ t: tag, x: text });
      return;
    }
    if (tag === "li") {
      const own = Array.from(node.childNodes)
        .filter((child) => !(child instanceof Element && /^(UL|OL)$/.test(child.tagName)))
        .map((child) => child.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (own) blocks.push({ t: "li", x: own.slice(0, MAX_TEXT) });
    }
    for (const child of Array.from(node.children)) walk(child);
  };
  walk(root);
  return blocks;
}
