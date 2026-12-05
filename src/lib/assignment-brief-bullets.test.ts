import { expect, it } from "vitest";
import { collectBriefBullets } from "./assignment-brief-bullets";

it("recovers second-page format requirements with their PDF origin", () => {
  const results = collectBriefBullets([
    {
      id: "a",
      title: "과제.pdf",
      fullText: [
        "=== Page 1 ===",
        "Consider:",
        "• A question about why readers disagree.",
        "Requirements",
        "• Your sources must include at least two readings.",
        "",
        "=== Page 2 ===",
        "Formatting guidelines",
        "• Block quotations should be indented",
        "from the left margin.",
        "• The pages should be numbered.",
      ].join("\n"),
    },
  ]);
  expect(results.map(({ quote, page }) => [quote, page])).toEqual([
    ["Your sources must include at least two readings.", 1],
    ["Block quotations should be indented\nfrom the left margin.", 2],
    ["The pages should be numbered.", 2],
  ]);
});
