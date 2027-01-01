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
  // A cut-off UTF-8 file can pass as CP949 by chance: without its last letter it is whole.
  const all = new Uint8Array(bytes);
  for (let cut = 1; cut <= 3; cut++) {
    try {
      const start = new TextDecoder("utf-8", { fatal: true }).decode(all.subarray(0, -cut));
      if (/[^\0-\x7F]/.test(start)) return utf8;
    } catch {}
  }
  try {
    return new TextDecoder("euc-kr", { fatal: true }).decode(bytes);
  } catch {
    return utf8;
  }
}
