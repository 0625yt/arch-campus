import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { type AssignmentPart, assignmentKoreanFont, referenceLabel } from "@/lib/assignment-export";
import { WIZARD_DRAFT_NOTICE } from "@/lib/wizard-limits";

export function buildReportDocument(title: string, parts: AssignmentPart[]) {
  const references = new Map(
    parts
      .flatMap((part) => part.references ?? [])
      .map((ref) => [`${referenceLabel(ref)} ${ref.quote}`, ref]),
  );
  const notice = () =>
    new Paragraph({
      children: [new TextRun({ text: WIZARD_DRAFT_NOTICE, bold: true, color: "52647A", size: 18 })],
    });
  return new Document({
    title,
    styles: {
      default: {
        document: {
          run: {
            font: { ascii: "Arial", eastAsia: assignmentKoreanFont() },
            size: 22,
            color: "182739",
          },
          paragraph: { spacing: { after: 160, line: 360 } },
        },
      },
    },
    sections: [
      {
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "52647A" }),
                ],
              }),
            ],
          }),
        },
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1100, bottom: 1100, left: 1200, right: 1200 },
          },
        },
        children: [
          notice(),
          new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
          ...parts.flatMap((part) => {
            const body = (part.text?.trim() || "[작성할 부분]")
              .split(/\n+/)
              .map((text) => new Paragraph({ text }));
            if (part.table) {
              const table = part.table;
              body.push(
                new Paragraph({
                  keepNext: true,
                  children: [new TextRun({ text: table.caption, bold: true })],
                }),
              );
              return [
                new Paragraph({
                  text: part.heading,
                  heading: HeadingLevel.HEADING_1,
                  keepNext: true,
                }),
                ...body,
                new Table({
                  width: { size: 100, type: WidthType.PERCENTAGE },
                  rows: [table.headers, ...table.rows].map(
                    (row, index) =>
                      new TableRow({
                        tableHeader: index === 0,
                        cantSplit: true,
                        children: row.map(
                          (text) =>
                            new TableCell({
                              shading: index === 0 ? { fill: "E7EFF7" } : undefined,
                              children: [
                                new Paragraph({
                                  alignment: AlignmentType.LEFT,
                                  children: [new TextRun({ text, bold: index === 0 })],
                                }),
                              ],
                            }),
                        ),
                      }),
                  ),
                }),
                new Paragraph({
                  text: `표의 근거 ${table.sourceIds.map((id) => `[${id}]`).join(" ")}`,
                }),
              ];
            }
            return [
              new Paragraph({
                text: part.heading,
                heading: HeadingLevel.HEADING_1,
                keepNext: true,
              }),
              ...body,
            ];
          }),
          ...(references.size
            ? [
                new Paragraph({ text: "연결 자료와 인용 원문", heading: HeadingLevel.HEADING_1 }),
                ...[...references.values()].map(
                  (ref) =>
                    new Paragraph({
                      children: [
                        new TextRun({ text: referenceLabel(ref), bold: true }),
                        new TextRun({ text: ref.quote, break: 1 }),
                      ],
                    }),
                ),
              ]
            : []),
          notice(),
        ],
      },
    ],
  });
}

export function packReport(title: string, parts: AssignmentPart[]) {
  return Packer.toBlob(buildReportDocument(title, parts));
}
