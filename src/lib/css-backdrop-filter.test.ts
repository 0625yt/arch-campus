import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { transform } from "lightningcss";
import { describe, expect, it } from "vitest";

// Lightning CSS (used by Next for CSS) keeps only the -webkit- line when a rule
// declares both backdrop-filter forms, so Chrome and Android lose the blur.
// Write only the standard property and let the build add the prefix.
function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return cssFiles(full);
    return name.endsWith(".css") ? [full] : [];
  });
}

describe("backdrop-filter in source CSS", () => {
  it("never hand-writes the -webkit- prefix", () => {
    const offenders = cssFiles(path.join(process.cwd(), "src")).filter((file) =>
      /-webkit-backdrop-filter\s*:/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("the build still emits the standard property for Safari targets", () => {
    const { code } = transform({
      filename: "a.css",
      code: Buffer.from(".a{backdrop-filter:blur(2px)}"),
      targets: { safari: (16 << 16) | (4 << 8), chrome: 111 << 16 },
    });
    const out = code.toString();
    expect(out).toContain("-webkit-backdrop-filter");
    expect(out).toMatch(/[^-]backdrop-filter/);
  });
});
