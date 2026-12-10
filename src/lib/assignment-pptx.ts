import PptxGenJS from "pptxgenjs";
import {
  type AssignmentSlide,
  assignmentKoreanFont,
  referenceLabel,
} from "@/lib/assignment-export";
import { WIZARD_DRAFT_NOTICE } from "@/lib/wizard-limits";

const ink = "172735";
const accent = "136D65";
const muted = "405564";
const paper = "F7F8F5";

export function buildAssignmentDeck(
  topic: string,
  parts: AssignmentSlide[],
  fontFace = assignmentKoreanFont(),
) {
  const deck = new PptxGenJS();
  deck.layout = "LAYOUT_WIDE";
  deck.title = topic;
  deck.author = "Arch Campus";
  deck.theme = { headFontFace: fontFace, bodyFontFace: fontFace };

  for (const [index, part] of parts.entries()) {
    const slide = deck.addSlide();
    const first = index === 0 && !part.table;
    const last = index === parts.length - 1 && !part.table && !first;
    slide.background = { color: first || last ? ink : paper };
    const highlighted = first || last;
    // Opening warning above every slide's content; the closing one sits at the bottom.
    slide.addText(WIZARD_DRAFT_NOTICE, {
      x: 0.72,
      y: 0.07,
      w: 11.9,
      h: 0.2,
      margin: 0,
      fontFace,
      fit: "shrink",
      fontSize: 9,
      bold: true,
      color: highlighted ? "F2C7B8" : "9A3412",
    });
    if (!first || topic !== part.heading)
      slide.addText(topic, {
        x: 0.72,
        y: 0.33,
        w: 11.9,
        h: 0.31,
        margin: 0,
        fontFace,
        fontSize: 11,
        color: highlighted ? "A8DBC8" : accent,
        fit: "shrink",
      });
    slide.addText(part.heading, {
      x: 0.72,
      y: 0.88,
      w: 11.9,
      h: 1.08,
      margin: 0,
      fontFace,
      fontSize: first ? 36 : 32,
      bold: true,
      color: highlighted ? "FFFFFF" : ink,
      valign: "middle",
      fit: "shrink",
    });
    slide.addShape(deck.ShapeType.line, {
      x: 0.72,
      y: 2.14,
      w: 11.89,
      h: 0,
      line: { color: highlighted ? "4C8179" : "A9BFB5", width: 1 },
    });
    const points = part.points.map((text) => ({
      text,
      options: { bullet: { indent: 19 }, breakLine: true },
    }));
    slide.addText(points, {
      x: 0.76,
      y: 2.48,
      w: part.table ? 5.0 : 11.5,
      h: 3.64,
      margin: 0,
      fontFace,
      valign: "top",
      fit: "shrink",
      fontSize: part.table ? 20 : 24,
      paraSpaceAfter: 14,
      color: highlighted ? "E7F2EC" : ink,
    });
    if (part.table) {
      const { caption, headers, rows } = part.table;
      slide.addText(caption, {
        x: 6.14,
        y: 2.43,
        w: 6.32,
        h: 0.48,
        fontFace,
        margin: 0,
        fit: "shrink",
        bold: true,
        color: accent,
        fontSize: 15,
      });
      slide.addTable(
        [
          headers.map((text) => ({
            text,
            options: { color: "FFFFFF", fill: { color: accent }, bold: true },
          })),
          ...rows.map((row) => row.map((text) => ({ text }))),
        ],
        {
          x: 6.14,
          y: 3.04,
          w: 6.32,
          h: 2.84,
          margin: 5,
          fontFace,
          fontSize: rows.length > 3 ? 14 : 18,
          color: ink,
          fill: { color: "FFFFFF" },
          border: { color: "C2D1CB", pt: 0.6 },
          valign: "middle",
          autoPage: false,
          rowH: 2.84 / (rows.length + 1),
        },
      );
    }
    const sources = [
      ...new Set(
        (part.references ?? []).map((reference) => {
          const title = reference.title ?? "연결 자료";
          return `${title.slice(0, 28)}${reference.page ? ` ${reference.page}쪽` : ""}`;
        }),
      ),
    ];
    if (sources.length) {
      slide.addText(
        `출처  ${sources.slice(0, 3).join(" · ")}${sources.length > 3 ? ` 외 ${sources.length - 3}` : ""}`,
        {
          x: 0.72,
          y: 6.55,
          w: 11.05,
          h: 0.22,
          margin: 0,
          fontFace,
          fit: "shrink",
          fontSize: 9,
          color: highlighted ? "C8DEDB" : muted,
        },
      );
    }
    slide.addText(WIZARD_DRAFT_NOTICE, {
      x: 0.72,
      y: 7.0,
      w: 11,
      h: 0.2,
      margin: 0,
      fontFace,
      fit: "shrink",
      fontSize: 9,
      bold: true,
      color: highlighted ? "C8DEDB" : muted,
    });
    slide.addText(`${index + 1} / ${parts.length}`, {
      x: 11.8,
      y: 6.99,
      w: 0.8,
      h: 0.22,
      margin: 0,
      fontFace,
      align: "right",
      fontSize: 9,
      color: highlighted ? "C8DEDB" : muted,
    });
    slide.addNotes(
      [
        WIZARD_DRAFT_NOTICE,
        `목표 시간 ${part.seconds}초`,
        part.text?.trim() || "대본을 작성할 부분",
        `리허설 메모 — ${part.rehearsalNote}`,
        ...(part.references ?? []).map((ref) => `${referenceLabel(ref)} — ${ref.quote}`),
        WIZARD_DRAFT_NOTICE,
      ].join("\n\n"),
    );
  }
  return deck;
}

const xmlEscape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/**
 * Speaker notes accept plain text only, so the written notes are rewritten to put each
 * AI-draft warning in its own bold run (CLAUDE.md §4 guard 1).
 */
export function boldNoticeRuns(xml: string) {
  const notice = xmlEscape(WIZARD_DRAFT_NOTICE);
  return xml.replace(
    /<a:r><a:rPr([^>]*?)\/><a:t>([^<]*)<\/a:t><\/a:r>/g,
    (run, attrs: string, text: string) => {
      if (!text.includes(notice)) return run;
      return text
        .split(notice)
        .flatMap((part, index) => [
          ...(index ? [`<a:r><a:rPr${attrs} b="1"/><a:t>${notice}</a:t></a:r>`] : []),
          ...(part ? [`<a:r><a:rPr${attrs}/><a:t>${part}</a:t></a:r>`] : []),
        ])
        .join("");
    },
  );
}

export async function writeAssignmentDeck(
  title: string,
  parts: AssignmentSlide[],
  fontFace?: string,
): Promise<Uint8Array> {
  const data = (await buildAssignmentDeck(title, parts, fontFace).write({
    outputType: "uint8array",
  })) as Uint8Array;
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data);
  for (const name of Object.keys(zip.files)) {
    if (!/^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(name)) continue;
    const file = zip.file(name);
    if (file) zip.file(name, boldNoticeRuns(await file.async("string")));
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export async function packPresentation(title: string, parts: AssignmentSlide[], fontFace?: string) {
  return new Blob([(await writeAssignmentDeck(title, parts, fontFace)) as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}
