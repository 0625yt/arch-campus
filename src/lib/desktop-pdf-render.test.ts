import { describe, expect, it } from "vitest";
import { contentBox } from "@/lib/desktop-pdf-render";

describe("contentBox", () => {
  it("finds ink with padding and null on blank", () => {
    const w = 50,
      h = 40;
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    expect(contentBox(data, w, h)).toBeNull();
    for (let y = 10; y <= 20; y++)
      for (let x = 15; x <= 30; x++) {
        const i = (y * w + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
    expect(contentBox(data, w, h)).toEqual({ x: 7, y: 2, width: 32, height: 27 });
  });
});
