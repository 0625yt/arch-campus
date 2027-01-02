import { describe, expect, it } from "vitest";
import { decodeKoreanText } from "./decode-text";
import { parseText } from "./parsers/text";
import { maskPersonalInfo } from "./sanitize";

// "운영체제 3주차" saved by Notepad as ANSI (CP949).
const CP949 = Uint8Array.from([
  0xbf, 0xee, 0xbf, 0xb5, 0xc3, 0xbc, 0xc1, 0xa6, 0x20, 0x33, 0xc1, 0xd6, 0xc2, 0xf7,
]);

describe("decodeKoreanText", () => {
  it("reads a CP949 text file as Korean", async () => {
    expect(decodeKoreanText(CP949)).toBe("운영체제 3주차");
    const parsed = await parseText({ bytes: CP949, filename: "note.txt" });
    expect(parsed.text).toBe("운영체제 3주차");
  });

  it("reads UTF-8 with accents, and UTF-16 from Notepad", () => {
    expect(decodeKoreanText(new TextEncoder().encode("café 운영체제"))).toBe("café 운영체제");
    const utf16 = new Uint8Array([
      0xff,
      0xfe,
      ...new Uint8Array(Uint16Array.from([0xc6b4]).buffer),
    ]);
    expect(decodeKoreanText(utf16)).toBe("운");
  });

  it("keeps a CP949 transcript readable when it is cut off", () => {
    const cut = Uint8Array.from([...CP949.slice(0, 8), 0xb0]);
    expect(decodeKoreanText(cut, "euc-kr")).toBe("운영체제\uFFFD");
  });

  it("does not read a cut-off UTF-8 document as CP949", () => {
    const utf8 = new TextEncoder().encode("한글");
    for (const end of [4, 5]) expect(decodeKoreanText(utf8.slice(0, end))).toMatch(/^한/);
    const greek = new TextEncoder().encode("α + β = γδ");
    expect(decodeKoreanText(greek.slice(0, -1))).toBe("α + β = γ\uFFFD");
  });

  it("does not read a damaged UTF-8 document as CP949", () => {
    const utf8 = new TextEncoder().encode("물리 과목\n결과 1");
    const middle = Uint8Array.from([0xef, 0xbb, 0xbf, 0xa1, ...utf8]);
    expect(decodeKoreanText(middle)).toBe("\uFFFD물리 과목\n결과 1");
    const line = new TextEncoder().encode("물리 과목\n결과 1조");
    const cut = Uint8Array.from([...line.slice(0, -1), 0x0d, 0x0a]);
    expect(decodeKoreanText(cut)).toBe("물리 과목\n결과 1\uFFFD\r\n");
  });

  it("does not count letters that were already saved as broken", () => {
    const saved = new TextEncoder().encode(`물리결과${"\uFFFD".repeat(10)}`);
    const text = decodeKoreanText(Uint8Array.from([...saved, 0xb0, 0xa1]));
    expect(text).toMatch(/^물리결과\uFFFD+$/);
  });

  it("keeps a UTF-8 file readable when one byte is damaged", () => {
    const bytes = Uint8Array.from([...new TextEncoder().encode("운영체제 강의 "), 0xff]);
    expect(decodeKoreanText(bytes)).toContain("운영체제 강의");
  });
});

describe("maskPersonalInfo phone numbers", () => {
  it.each(["010-1234-5678", "010 1234 5678", "010.1234.5678", "01012345678", "011 234 5678"])(
    "hides %s",
    (number) => expect(maskPersonalInfo(`연락처 ${number}로`)).toBe("연락처 [masked-phone]로"),
  );
  it.each(["010 1010 1101", "0101 1010", "페이지 101 1234"])("leaves %s", (text) =>
    expect(maskPersonalInfo(text)).toBe(text),
  );
});
