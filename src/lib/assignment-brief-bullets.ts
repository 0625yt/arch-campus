import type { AssignmentBriefT, AssignmentSourceT } from "@/lib/assignment-workspace";

type Requirement = AssignmentBriefT["requirements"][number];

const formalHeading =
  /^(?:requirements|presentation guidelines|formatting guidelines|submission instructions|grading criteria|(?:과제|제출|보고서|발표|평가)\s*(?:요건|방법|조건|기준|안내|형식)|작성\s*(?:기준|요령))\s*[:：]?$/iu;
const bullet = /^\s*[•●▪‣–-]\s+(.+)$/u;

function categoryFor(text: string): Requirement["category"] {
  if (/마감|기한|deadline|due (?:on|by|at)/iu.test(text)) return "마감";
  if (/생성형|인공지능|\bAI\b/iu.test(text)) return "AI 사용";
  if (/\d+\s*(?:쪽|분|자|pages?\b|words?\b|minutes?\b)/iu.test(text)) return "분량·시간";
  if (/읽기|참고|인용|texts? we have read|quotation|research/iu.test(text)) return "읽기 범위";
  if (/평가|점수|배점|grading|\d+\s*%/iu.test(text)) return "평가";
  return "파일·제출";
}

/** Preserve explicit lists when the brief model summarizes or skips a formatting bullet. */
export function collectBriefBullets(documents: AssignmentSourceT[]) {
  const items: Requirement[] = [];
  for (const [index, document] of documents.entries()) {
    let page: number | null = null;
    let capture = false;
    let current: string[] = [];
    function flush() {
      const quote = current
        .join("\n")
        .split(/(?:like this|for example|as follows|아래 예시)[:：]\s*\n/iu, 1)[0]
        .trim();
      current = [];
      if (quote.length < 10 || quote.length > 360) return;
      items.push({
        sourceId: `S${index + 1}-1`,
        title: document.title,
        page,
        category: categoryFor(quote),
        label: quote.replace(/\s+/g, " ").slice(0, 200),
        quote,
      });
    }
    for (const line of document.fullText.split("\n")) {
      const marker = /^=== Page (\d+) ===$/.exec(line.trim());
      if (marker) {
        flush();
        page = Number(marker[1]);
        capture = false;
      } else if (formalHeading.test(line.trim())) {
        flush();
        capture = true;
      } else if (capture) {
        const item = bullet.exec(line);
        if (item) {
          flush();
          current = [item[1]];
        } else if (line.trim() && current.length) {
          current.push(line);
        } else if (!line.trim() && current.length) {
          flush();
          capture = false;
        }
      }
    }
    flush();
  }
  return items;
}
