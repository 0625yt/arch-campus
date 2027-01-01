/**
 * Text files saved by Korean Windows programs are often CP949 or UTF-16 rather than UTF-8.
 * Decoding them as UTF-8 would fill the page with broken characters.
 */
export function decodeKoreanText(bytes: ArrayBuffer | Uint8Array): string {
  const [first, second] = new Uint8Array(
    bytes instanceof Uint8Array ? bytes.subarray(0, 2) : bytes.slice(0, 2),
  );
  if (first === 0xff && second === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (first === 0xfe && second === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {}
  try {
    return new TextDecoder("euc-kr", { fatal: true }).decode(bytes);
  } catch {
    // A mostly fine UTF-8 file with one damaged byte stays readable.
    return new TextDecoder("utf-8").decode(bytes);
  }
}
