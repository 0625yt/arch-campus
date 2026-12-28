import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { launchImages } from "@/lib/pal";
import { GET } from "./route";

const read = (pal: string, size: string) =>
  GET(new Request("https://arch.test"), { params: Promise.resolve({ pal, size }) });

describe("GET /api/launch/[pal]/[size]", () => {
  it("draws the pal at exactly the size of the screen", async () => {
    const response = await read("half-mint", "1179x2556");
    expect(response.headers.get("content-type")).toBe("image/png");
    const { width, height } = await sharp(await response.arrayBuffer()).metadata();
    expect([width, height]).toEqual([1179, 2556]);
  });
  it("answers every address the page names", async () => {
    const links = launchImages("love-pink");
    expect(new Set(links.map((link) => link.media)).size).toBe(links.length);
    for (const { url } of links) expect(url).toMatch(/^\/api\/launch\/love-pink\/\d+x\d+$/);
  });
  it("draws nothing else", async () => {
    for (const [pal, size] of [
      ["wow-mint", "1179x2556"],
      ["../secret", "1179x2556"],
      ["half-mint", "99999x99999"],
    ])
      expect((await read(pal, size)).status).toBe(404);
  });
});
