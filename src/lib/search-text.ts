/**
 * Folds text for client-side title search. Korean file names uploaded from
 * macOS keep decomposed jamo (NFD), which never match what an IME types (NFC).
 */
export function searchText(value: string): string {
  return value.normalize("NFC").trim().toLocaleLowerCase("ko-KR");
}
