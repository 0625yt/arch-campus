import { describe, expect, it } from "vitest";
import { GET } from "./route";

const read = (pal: string) =>
  GET(new Request("https://arch.test"), { params: Promise.resolve({ pal }) });

describe("GET /api/manifest/[pal]", () => {
  it("is the same app with the pal on its icon", async () => {
    const response = await read("love-pink");
    expect(response.headers.get("content-type")).toBe("application/manifest+json");
    const body = await response.json();
    expect(body).toMatchObject({
      id: "/",
      background_color: "#FFC1BF",
      start_url: "/dashboard",
      display: "standalone",
    });
    for (const icon of body.icons) expect(icon.src).toMatch(/^\/pal\/icon\/love-pink-\d+\.png$/);
  });
  it("knows only pals a student can make", async () => {
    for (const pal of ["wow-mint", "love", "../secret", "love-pink-512"])
      expect((await read(pal)).status).toBe(404);
  });
});
