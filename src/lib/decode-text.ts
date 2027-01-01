/**
 * Text files saved by Korean Windows programs are often CP949 or UTF-16 rather than UTF-8.
 * Decoding them as UTF-8 would fill the page with broken characters.
 */
export function decodeKoreanText(bytes: ArrayBuffer | Uint8Array): string {
  const [first, second, third] = new Uint8Array(
    bytes instanceof Uint8Array ? bytes.subarray(0, 3) : bytes.slice(0, 3),
  );
  if (first === 0xff && second === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (first === 0xfe && second === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  if (first === 0xef && second === 0xbb && third === 0xbf) return new TextDecoder().decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {}
  try {
    return new TextDecoder("euc-kr", { fatal: true }).decode(bytes);
  } catch {}
  // A damaged or cut-off file. CP949 read as UTF-8 leaves only stray accented letters, while
  // real UTF-8 keeps its Korean, or accents inside English words.
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  const broken = utf8.match(/\uFFFD+/g)?.length ?? 0;
  const whole = utf8.match(/[\u0800-\uFFFC]|(?<=[A-Za-z])[\u00C0-\u024F]/g)?.length ?? 0;
  return whole >= broken ? utf8 : new TextDecoder("euc-kr").decode(bytes);
}
