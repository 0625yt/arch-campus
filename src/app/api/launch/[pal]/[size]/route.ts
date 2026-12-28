import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { LAUNCH_SCREENS, PAL_KEYS, PAL_TONES, type PalTone } from "@/lib/pal";

export const runtime = "nodejs";

/**
 * The picture iOS shows while the app starts: the first frame of public/opening.html at the size
 * of one screen. Holds nothing about the student; only listed pals and screens are drawn.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ pal: string; size: string }> },
) {
  const { pal, size } = await params;
  const screen = LAUNCH_SCREENS.find(([w, h, , ratio]) => size === `${w * ratio}x${h * ratio}`);
  if (!PAL_KEYS.includes(pal) || !screen) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }
  const [width, height, bar, ratio] = screen.map((n, i) => (i < 3 ? n * screen[3] : n));
  const [top, mid, low] = PAL_TONES[pal.split("-")[1] as PalTone].colors;
  const side = Math.round(Math.min(width * 0.78, 340 * ratio));
  // CSS draws 165deg from corner to corner of the box; these are the same two points.
  const angle = (165 * Math.PI) / 180;
  const reach = (width * Math.sin(angle) + height * Math.abs(Math.cos(angle))) / 2;
  const [dx, dy] = [Math.sin(angle) * reach, -Math.cos(angle) * reach];
  const ground =
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${width / 2 - dx}" y1="${height / 2 - dy}" x2="${width / 2 + dx}" y2="${height / 2 + dy}">
        <stop offset="0" stop-color="${top}" stop-opacity=".7"/>
        <stop offset=".48" stop-color="${mid}" stop-opacity=".62"/>
        <stop offset="1" stop-color="${low}" stop-opacity=".58"/>
      </linearGradient>
      <radialGradient id="l" cx=".5" cy=".48" r="1" gradientTransform="translate(.5 .48) scale(.7 .42) translate(-.5 -.48)">
        <stop offset="0" stop-color="#fff" stop-opacity=".82"/>
        <stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="#fff"/>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <rect width="100%" height="100%" fill="url(#l)"/>
  </svg>`);
  const picture = await sharp(
    await readFile(path.join(process.cwd(), "public", "pal", `${pal}.webp`)),
  )
    .resize(side)
    .toBuffer();
  const png = await sharp(ground)
    .composite([
      {
        input: picture,
        left: Math.round((width - side) / 2),
        // The page starts under the status bar, this picture above it.
        top: Math.round((height + bar - side) / 2),
      },
    ])
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toBuffer();
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "content-type": "image/png",
      "cache-control": "public, max-age=86400, s-maxage=31536000",
    },
  });
}
