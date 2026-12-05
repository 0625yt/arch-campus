import type { AssignmentTableT, WizardSourceReferenceT } from "@/lib/schemas";

// A valid citation ID alone cannot establish a claimed temperature, percentage or measurement.
const MEASUREMENT =
  /(?<![\d.,])[+−-]?\d+(?:[.,]\d+)*\s*(?:°[CF]|%|(?:mL|μL|L|kg|mg|μg|g|km|cm|mm|μm|m|kWh|ms)(?![a-z]))/giu;

export function hasSupportedMeasurements(text: string, evidence: string[]) {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[−–]/gu, "-");
  const measurements = (value: string) =>
    [...normalize(value).matchAll(MEASUREMENT)].map(([match]) => match.replace(/\s+/gu, ""));
  const used = measurements(text);
  if (!used.length) return true;
  const known = new Set(evidence.flatMap(measurements));
  return used.every((measurement) => known.has(measurement));
}

export function verifyAssignmentTable(
  table: AssignmentTableT | null | undefined,
  references: readonly WizardSourceReferenceT[],
): AssignmentTableT | undefined {
  if (!table || table.rows.some((row) => row.length !== table.headers.length)) return;
  const sources = [...new Set(table.sourceIds)].map((id) =>
    references.filter((reference) => reference.sourceId === id),
  );
  if (sources.some((group) => !group.length)) return;
  const compact = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  const rows = table.rows.map((row) => row.map((cell) => compact(cell)));
  // Only render direct observations whose labels and values co-occur in a
  // verified quote. This also prevents swapping numbers between categories.
  const labels = rows.map(([label]) => label);
  if (new Set(labels).size !== labels.length) return;
  const matches = rows.every(([label, ...values]) =>
    sources.flat().some(({ quote }) => {
      const text = compact(quote);
      const start = text.indexOf(label);
      if (start < 0) return false;
      const afterLabel = start + label.length;
      const competingLabels = labels
        .filter((other) => other !== label)
        .map((other) => text.indexOf(other, afterLabel))
        .filter((index) => index >= 0);
      const segment = text.slice(afterLabel, Math.min(text.length, ...competingLabels));
      return values.every((cell) => {
        if (!/\d/u.test(cell)) return segment.includes(cell);
        const literal = cell.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`(?<![\\d.,+−-])${literal}(?![\\d])`, "u").test(segment);
      });
    }),
  );
  const containsMeasurement = rows.every((row) => row.slice(1).some((cell) => /\d/u.test(cell)));
  // Headers/caption carry context, units are repeated in numeric cells so units
  // are matched against the source alongside the value.
  const valuesIncludeUnits = rows.every((row) =>
    row.slice(1).every((cell) => !/\d/u.test(cell) || /\d[^\d.]+$/u.test(cell)),
  );
  return matches && containsMeasurement && valuesIncludeUnits ? table : undefined;
}
