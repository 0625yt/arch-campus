/**
 * Draws the still pictures of the pal into public/pal with the app's own renderer.
 * Run from the repository root: node scripts/arch/pal-stills.mjs
 * (CHROMIUM_PATH picks a browser other than the one Playwright installed.)
 *
 * One picture per form and tone, without eyes: those are laid on top at the places written to
 * src/components/pal/eye-spots.json, so every face works with every picture. In sizes, the large one matches the live canvas exactly, so the page can
 * show it first and swap; the small one (-s) is closer up, for thumbnails and the account button.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { build } from "esbuild";
import sharp from "sharp";

const OUT = "public/pal";
const { chromium } = createRequire(import.meta.url)("playwright");

const { outputFiles } = await build({
  stdin: {
    contents: `
      import { Body } from "@/components/pal/body";
      import { Stage, VIEW } from "@/components/pal/stage";
      import { PAL_FORMS, PAL_TONES } from "@/lib/pal";
      Object.assign(window, { Body, Stage, VIEW, PAL_FORMS, PAL_TONES });`,
    resolveDir: process.cwd(),
  },
  tsconfig: "tsconfig.json",
  bundle: true,
  write: false,
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage();
await page.addScriptTag({ content: outputFiles[0].text });
await mkdir(OUT, { recursive: true });

const { shots, spots } = await page.evaluate(() => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1120;
  const stage = new Stage(canvas, true);
  const body = new Body("arch");
  const out = [];
  const spots = {};
  for (const form of Object.keys(PAL_FORMS)) {
    body.set(form);
    spots[form] = {};
    for (const [size, suffix, far] of [
      ["large", "", VIEW.far],
      ["small", "-s", 7],
    ]) {
      stage.camera(VIEW.yaw, VIEW.pitch, far, 1, 1);
      spots[form][size] = stage.eyeSpots(body);
      for (const [tone, { colors }] of Object.entries(PAL_TONES)) {
        stage.draw(body, { tone: colors, face: null });
        out.push([`${form}-${tone}${suffix}`, canvas.toDataURL("image/png").split(",")[1]]);
      }
    }
  }
  return { shots: out, spots };
});
await browser.close();
await writeFile("src/components/pal/eye-spots.json", `${JSON.stringify(spots)}\n`);
await Promise.all(
  shots.map(async ([name, png]) => {
    const size = name.endsWith("-s") ? 176 : 560;
    const picture = sharp(Buffer.from(png, "base64")).resize(size, size, { kernel: "lanczos3" });
    await writeFile(
      `${OUT}/${name}.webp`,
      await picture.webp({ quality: 78, alphaQuality: 90 }).toBuffer(),
    );
  }),
);
console.info("Pal pictures written to public/pal");
