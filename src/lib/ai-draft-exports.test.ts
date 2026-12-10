import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { bookReviewBodyText } from "@/app/dashboard/tools/book-review/wizard";
import {
  DRAFT_LIKE_PROSE_CHARS,
  formatChatReplyText,
  looksLikeDraftReply,
} from "./assignment-chat";
import { writeAssignmentDeck } from "./assignment-pptx";
import { draftHtml } from "./draft-clipboard";
import { ownWordsStorageKey, ownWordsSyncId } from "./own-words";
import type { BookReviewOutputT } from "./schemas";
import { WIZARD_DRAFT_NOTICE } from "./wizard-limits";

const escapeXml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

describe("AI draft warning in exports (CLAUDE.md §4)", () => {
  it("rich copies put every warning in bold and keep the plain text", () => {
    const html = draftHtml(
      `${WIZARD_DRAFT_NOTICE}\n\n본문 <첫 줄>\n둘째 줄\n\n${WIZARD_DRAFT_NOTICE}`,
    );
    expect(html.split(`<strong>${escapeXml(WIZARD_DRAFT_NOTICE)}</strong>`).length).toBe(3);
    expect(html).toContain("본문 &lt;첫 줄&gt;<br>둘째 줄");
  });

  it("book review rewrites and copies keep each quote's source", () => {
    const text = bookReviewBodyText({
      title: "작은 것들의 힘",
      bookTitle: "작은 것들",
      bookAuthor: "김작가",
      paragraphs: [
        {
          role: "intro",
          text: "처음 읽었을 때 놀랐다.",
          citations: [{ sourceLabel: "본문 12쪽", quote: "작은 것이 모인다" }],
        },
      ],
      watermark: "",
    } as unknown as BookReviewOutputT);
    expect(text).toBe('처음 읽었을 때 놀랐다.\n[출처: 본문 12쪽] "작은 것이 모인다"');
  });

  it("the rewrite key ignores key order and differs between owners", () => {
    const a = ownWordsStorageKey("owner-1", "book-review", { b: 1, a: [1, { y: 2, x: 1 }] });
    const b = ownWordsStorageKey("owner-1", "book-review", { a: [1, { x: 1, y: 2 }], b: 1 });
    expect(a).toBe(b);
    expect(ownWordsStorageKey("owner-2", "book-review", { b: 1 })).not.toBe(
      ownWordsStorageKey("owner-1", "book-review", { b: 1 }),
    );
    expect(ownWordsStorageKey("owner-1", "book-review", { b: 2 })).not.toBe(
      ownWordsStorageKey("owner-1", "book-review", { b: 1 }),
    );
  });

  it("long prose chat answers are treated as drafts, structured coaching is not", () => {
    const reply = (text: string, format?: "steps") => ({
      heading: "방향",
      sections: [{ label: "", text, references: [] }],
      question: "",
      plan: null,
      ...(format ? { format } : {}),
    });
    const long = "가".repeat(DRAFT_LIKE_PROSE_CHARS);
    expect(looksLikeDraftReply(reply(long))).toBe(true);
    expect(looksLikeDraftReply(reply(long, "steps"))).toBe(false);
    expect(looksLikeDraftReply(reply("짧은 조언"))).toBe(false);
  });

  it("account sync ids are valid UUIDs, stable per draft and kind", () => {
    const id = ownWordsSyncId("book-review", { b: 1, a: "가" });
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(ownWordsSyncId("book-review", { a: "가", b: 1 })).toBe(id);
    expect(ownWordsSyncId("presentation", { a: "가", b: 1 })).not.toBe(id);
  });

  it("copied chat replies start and end with the warning", () => {
    const text = formatChatReplyText({
      heading: "결론 정리",
      sections: [{ label: "결론", text: "비교 기준을 먼저 세운다.", references: [] }],
      question: "",
      plan: null,
    });
    expect(text.startsWith(WIZARD_DRAFT_NOTICE)).toBe(true);
    expect(text.endsWith(WIZARD_DRAFT_NOTICE)).toBe(true);
  });

  it("PPTX slides show the warning in bold and notes carry it before and after the script", async () => {
    const deckParts = [
      {
        id: 1,
        heading: "비교 기준",
        text: "두 제도를 같은 기준으로 비교해요.",
        points: ["대기 시간", "공정성"],
        rehearsalNote: "기준을 먼저 말하기",
        seconds: 60,
      },
    ];
    const buffer = await writeAssignmentDeck("도서관 좌석 예약", deckParts);
    const zip = await JSZip.loadAsync(buffer);
    const slideName = Object.keys(zip.files).find((name) =>
      /^ppt\/slides\/slide\d+\.xml$/.test(name),
    );
    const notesName = Object.keys(zip.files).find((name) =>
      /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(name),
    );
    expect(slideName).toBeDefined();
    expect(notesName).toBeDefined();
    const slide = await zip.file(slideName as string)?.async("string");
    const notes = await zip.file(notesName as string)?.async("string");
    const notice = escapeXml(WIZARD_DRAFT_NOTICE);
    // Opening and closing warnings on the slide itself, each in a bold run.
    const positions = [...(slide ?? "").matchAll(new RegExp(notice, "g"))].map((m) => m.index);
    expect(positions).toHaveLength(2);
    for (const at of positions) {
      const run = slide?.slice(slide.lastIndexOf("<a:rPr", at), at);
      expect(run).toContain('b="1"');
    }
    // The opening warning comes before the heading, the closing one after the bullets.
    expect(positions[0]).toBeLessThan(slide?.indexOf("비교 기준") ?? -1);
    expect(positions[1]).toBeGreaterThan(slide?.indexOf("공정성") ?? Number.POSITIVE_INFINITY);
    const notesText = notes ?? "";
    expect(notesText.split(notice).length).toBe(3);
    // Both notes warnings are bold runs of their own.
    expect(notesText.split(`b="1"/><a:t>${notice}</a:t>`).length).toBe(3);
    expect(notesText.indexOf(notice)).toBeLessThan(notesText.indexOf("리허설 메모"));
    expect(notesText.lastIndexOf(notice)).toBeGreaterThan(notesText.indexOf("리허설 메모"));
  });
});
