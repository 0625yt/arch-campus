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

  it("keeps a CP949 file readable when it is cut off or damaged", () => {
    expect(decodeKoreanText(Uint8Array.from([...CP949.slice(0, 8), 0xb0]))).toBe("운영체제\uFFFD");
    const damaged = Uint8Array.from([0xb0, 0xad, 0xc0, 0xc7, 0x20, 0xc6, 0x52]);
    expect(decodeKoreanText(damaged)).toMatch(/^강의 /);
  });

  it("tells damaged UTF-8 and damaged CP949 apart in short files", () => {
    const hangul = [0xed, 0x95, 0x9c, 0xea, 0xb8, 0x80, 0xea, 0xff, 0x80]; // "한글" + damage
    expect(decodeKoreanText(Uint8Array.from([0xef, 0xbb, 0xbf, ...hangul]))).toMatch(/^한글/);
    expect(decodeKoreanText(Uint8Array.from(hangul))).toMatch(/^한글/);
    expect(decodeKoreanText(Uint8Array.from([0xc3, 0xbc, 0xc5, 0xa9, 0xb8]))).toBe("체크\uFFFD");
    expect(decodeKoreanText(Uint8Array.from([0x63, 0x61, 0x66, 0xc3, 0xa9, 0xff]))).toBe(
      "café\uFFFD",
    );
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
