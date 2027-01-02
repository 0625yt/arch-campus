const byTitle = new Intl.Collator("ko", { numeric: true });

/** Week files read in number order (2, 3, 10), whatever order they were uploaded in. */
export function sortByTitle<T extends { title: string }>(materials: readonly T[]): T[] {
  return materials.toSorted((a, b) => byTitle.compare(a.title, b.title));
}
