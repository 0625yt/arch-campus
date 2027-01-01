/**
 * Draws the still clay pictures in public/clay with the app's own 3D engine.
 * Needs Chromium: `node scripts/clay/render.mjs` (CHROMIUM=/path to choose one).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const { outputFiles } = await build({
  entryPoints: [join(root, "scripts/clay/harness.ts")],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "clay",
  alias: { "@": join(root, "src") },
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage();
await page.addScriptTag({ content: outputFiles[0].text });
const pictures = await page.evaluate("clay.pictures()");
await browser.close();
for (const { name, url } of pictures) {
  const path = join(root, "public/clay", `${name}.webp`);
  await mkdir(dirname(path), { recursive: true });
  const png = Buffer.from(url.split(",")[1], "base64");
  await writeFile(path, await sharp(png).webp({ quality: 88, alphaQuality: 90 }).toBuffer());
}
