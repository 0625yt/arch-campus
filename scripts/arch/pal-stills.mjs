/**
 * Draws the still pictures of the pal into public/pal with the app's own renderer.
 * Run from the repository root: node scripts/arch/pal-stills.mjs
 * (CHROMIUM_PATH picks a browser other than the one Playwright installed.)
 *
 * One picture per form and tone: the large one matches the live canvas exactly, so the page can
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

const shots = await page.evaluate(() => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1280;
  const stage = new Stage(canvas, true);
  const body = new Body("arch");
  const out = [];
  for (const [form, { face }] of Object.entries(PAL_FORMS)) {
    body.set(form);
    for (const [tone, { colors }] of Object.entries(PAL_TONES))
      for (const [suffix, far] of [
        ["", VIEW.far],
        ["-s", 7.7],
      ]) {
        stage.camera(VIEW.yaw, VIEW.pitch, far, 1, 1);
        stage.draw(body, { tone: colors, face, wear: form });
        out.push([`${form}-${tone}${suffix}`, canvas.toDataURL("image/png").split(",")[1]]);
      }
  }
  return out;
});
await browser.close();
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
