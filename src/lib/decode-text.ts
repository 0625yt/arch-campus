/**
 * Text files saved by Korean Windows programs are often CP949 or UTF-16 rather than UTF-8.
 * Decoding them as UTF-8 would fill the page with broken characters.
 *
 * `damaged` is how to read a file that is valid in neither encoding.
 */
export function decodeKoreanText(
  bytes: ArrayBuffer | Uint8Array,
  damaged: "utf-8" | "euc-kr" = "utf-8",
): string {
  const [first, second] = new Uint8Array(
    bytes instanceof Uint8Array ? bytes.subarray(0, 2) : bytes.slice(0, 2),
  );
  if (first === 0xff && second === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (first === 0xfe && second === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {}
  if (damaged === "euc-kr") return new TextDecoder("euc-kr").decode(bytes);
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  // A UTF-8 file with a few damaged bytes can pass as CP949 by chance. It is UTF-8 when the
  // letters that did read outweigh the broken ones. A Korean letter is three bytes that fit
  // together, which CP949 text almost never shows, so it counts three times.
  let read = 0;
  let broken = 0;
  for (const letter of utf8) {
    if (letter === "\uFFFD") broken += 1;
    else if (/[가-힣]/.test(letter)) read += 3;
    else if (letter > "\x7F") read += 1;
  }
  // Broken letters that were saved as such are sound UTF-8, so they do not speak for CP949.
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 2; i < view.length; i += 1) {
    if (view[i - 2] === 0xef && view[i - 1] === 0xbf && view[i] === 0xbd) broken -= 1;
  }
  if (read > broken) return utf8;
  try {
    return new TextDecoder("euc-kr", { fatal: true }).decode(bytes);
  } catch {
    return utf8;
  }
}
