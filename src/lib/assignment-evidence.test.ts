import { expect, it } from "vitest";
import { verifyAssignmentTable } from "./assignment-evidence";

const table = {
  caption: "15분 후 온도",
  headers: ["단열재", "온도"],
  rows: [
    ["종이", "47°C"],
    ["펠트", "51°C"],
  ],
  sourceIds: ["S1-1"],
};
const references = [
  {
    sourceId: "S1-1",
    quote: "15분 후 종이 용기의 물은 47°C, 펠트 용기의 물은 51°C였다.",
    page: 2,
  },
];

it("keeps observed measurements and refuses changed units, swapped rows, and wrong sources", () => {
  expect(verifyAssignmentTable(table, references)).toEqual(table);
  expect(
    verifyAssignmentTable(
      {
        ...table,
        rows: [
          ["종이", "51°C"],
          ["펠트", "47°C"],
        ],
      },
      references,
    ),
  ).toBeUndefined();
  expect(
    verifyAssignmentTable(
      {
        ...table,
        rows: [
          ["종이", "47°F"],
          ["펠트", "51°C"],
        ],
      },
      references,
    ),
  ).toBeUndefined();
  expect(verifyAssignmentTable({ ...table, sourceIds: ["S2-1"] }, references)).toBeUndefined();
});
