import { expect, it } from "vitest";
import { TOOL_CATALOG } from "./tool-catalog";

const find = (query: string) =>
  TOOL_CATALOG.filter((tool) => {
    const text = `${tool.title} ${tool.output} ${tool.keywords}`.toLocaleLowerCase("ko");
    return query.split(" ").every((word) => text.includes(word));
  }).map((tool) => tool.href);

it("keeps finding tools by group names and by words the short descriptions dropped", () => {
  expect(find("발표 준비")).toContain("/dashboard/tools/presentation");
  expect(find("시험 공부")).toContain("/dashboard/tools/exam-cram");
  expect(find("다시 볼 개념")).toContain("/dashboard/review");
  expect(find("주관식")).toContain("/dashboard/study");
});
