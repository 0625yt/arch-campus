import type { AssignmentPart } from "./assignment-export";

export function assignmentDraftIssues(parts: AssignmentPart[]) {
  const missing: string[] = [];
  const unknownReferences: { heading: string; ids: string[] }[] = [];
  const used = new Set<string>();
  for (const part of parts) {
    const text = part.text?.trim() ?? "";
    if (!text || /\[작성할 부분\]|\[근거\s*(?:추가|확인)\]|\bTODO\b/iu.test(text))
      missing.push(part.heading);
    const ids = new Set((part.references ?? []).map((ref) => ref.sourceId));
    for (const id of ids) used.add(id);
    const unresolved = new Set<string>();
    for (const match of text.matchAll(/\[(S\d+-\d+(?:\s*,\s*S\d+-\d+)*)\]/gu)) {
      for (const id of match[1].split(/\s*,\s*/u)) {
        if (!ids.has(id)) unresolved.add(id);
      }
    }
    if (unresolved.size) unknownReferences.push({ heading: part.heading, ids: [...unresolved] });
  }
  return { missing, unknownReferences, sourceCount: used.size };
}
