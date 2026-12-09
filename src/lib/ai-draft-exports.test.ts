import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { formatChatReplyText } from "./assignment-chat";
import { buildAssignmentDeck } from "./assignment-pptx";
import { WIZARD_DRAFT_NOTICE } from "./wizard-limits";

const escapeXml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

describe("AI draft warning in exports (CLAUDE.md §4)", () => {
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
    const deck = buildAssignmentDeck("도서관 좌석 예약", [
      {
        id: 1,
        heading: "비교 기준",
        text: "두 제도를 같은 기준으로 비교해요.",
        points: ["대기 시간", "공정성"],
        rehearsalNote: "기준을 먼저 말하기",
        seconds: 60,
      },
    ]);
    const buffer = (await deck.write({ outputType: "nodebuffer" })) as Buffer;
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
    expect(slide).toContain(notice);
    const run = slide?.slice(
      slide.lastIndexOf("<a:rPr", slide.indexOf(notice)),
      slide.indexOf(notice),
    );
    expect(run).toContain('b="1"');
    expect(notes?.split(notice).length).toBe(3);
  });
});
