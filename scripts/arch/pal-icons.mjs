/**
 * Puts each still of the pal on its own colour, as the app icon a student can keep on the home
 * screen. Run after pal-stills.mjs, from the repository root: node scripts/arch/pal-icons.mjs
 *
 * Opaque squares: iOS fills transparent icons with black and rounds the corners itself. The pal
 * stays inside the middle 80%, so Android can cut the same picture into any shape.
 *
 * The PC app wears the first pal too: electron-builder reads desktop/build/icon-*.png.
 */
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import sharp from "sharp";

const FROM = "public/pal";
const OUT = "public/pal/icon";
const SIZE = 512;
const DESKTOP = "desktop/build";
const DESKTOP_PAL = "half-mint"; // DEFAULT_PAL in src/lib/pal.ts

const { outputFiles } = await build({
  entryPoints: ["src/lib/pal.ts"],
  bundle: true,
  write: false,
  format: "esm",
});
const { PAL_TONES } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`
);

const ground = ([top, mid, low]) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
    <defs>
      <linearGradient id="g" x1="0.2" y1="0" x2="0.8" y2="1">
        <stop offset="0" stop-color="${top}" stop-opacity=".34"/>
        <stop offset=".55" stop-color="${mid}" stop-opacity=".5"/>
        <stop offset="1" stop-color="${low}" stop-opacity=".78"/>
      </linearGradient>
      <radialGradient id="l" cx=".5" cy=".46" r=".46">
        <stop offset="0" stop-color="#fff" stop-opacity=".95"/>
        <stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="#fff"/>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <rect width="100%" height="100%" fill="url(#l)"/>
  </svg>`);

const plate = async (icon, side, radius) => {
  const corners = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><rect width="100%" height="100%" rx="${radius}"/></svg>`,
  );
  const cut = await sharp(await sharp(icon).resize(side).ensureAlpha().png().toBuffer())
    .composite([{ input: corners, blend: "dest-in" }])
    .png()
    .toBuffer();
  const edge = (1024 - side) / 2;
  return sharp(cut)
    .extend({ top: edge, bottom: edge, left: edge, right: edge, background: "#0000" })
    .png()
    .toBuffer();
};

await mkdir(OUT, { recursive: true });
const stills = (await readdir(FROM)).filter((f) => /^[a-z]+-[a-z]+\.webp$/.test(f));
await Promise.all(
  stills.map(async (file) => {
    const name = file.slice(0, -5);
    const [face, tone] = name.split("-");
    if (face === "wow") return; // Not a face a student can pick.
    // Find the body, then move the whole picture so that it sits in the middle: cutting the
    // picture at the body would cut its soft shadow too.
    const { info } = await sharp(`${FROM}/${file}`)
      .trim({ threshold: 60 })
      .toBuffer({ resolveWithObject: true });
    const scale = Math.min(0.98, 400 / info.width, 390 / info.height);
    const whole = await sharp(`${FROM}/${file}`).metadata();
    const side = Math.round(whole.width * scale);
    const from = (offset, length) => Math.round((-offset + length / 2) * scale - SIZE / 2);
    const placed = await sharp(await sharp(`${FROM}/${file}`).resize(side).png().toBuffer())
      .extend({ top: SIZE, bottom: SIZE, left: SIZE, right: SIZE, background: "#0000" })
      .toBuffer()
      .then((big) =>
        sharp(big)
          .extract({
            left: SIZE + from(info.trimOffsetLeft, info.width),
            top: SIZE + from(info.trimOffsetTop, info.height),
            width: SIZE,
            height: SIZE,
          })
          .toBuffer(),
      );
    const icon = await sharp(ground(PAL_TONES[tone].colors))
      .composite([{ input: placed }])
      .removeAlpha()
      .png()
      .toBuffer();
    if (name === DESKTOP_PAL) {
      // Neither system rounds the picture by itself. macOS also expects empty space around it.
      await writeFile(`${DESKTOP}/icon-mac.png`, await plate(icon, 824, 185));
      await writeFile(`${DESKTOP}/icon-win.png`, await plate(icon, 1000, 200));
    }
    for (const size of [180, SIZE]) {
      const png = sharp(icon).resize(size).png({ palette: true, quality: 90, effort: 7 });
      await writeFile(`${OUT}/${name}-${size}.png`, await png.toBuffer());
    }
  }),
);
console.info(`App icons written to ${OUT}`);
