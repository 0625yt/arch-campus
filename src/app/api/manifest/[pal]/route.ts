import { NextResponse } from "next/server";
import manifest from "@/app/manifest";
import { PAL_KEYS, PAL_TONES, type PalTone, palIcon } from "@/lib/pal";

/**
 * The app manifest with one pal on the icon. Browsers read a manifest without cookies, so the pal
 * is named in the address; it holds nothing about the student. The id stays the same, so an
 * installed app is updated instead of installed twice.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ pal: string }> }) {
  const { pal } = await params;
  if (!PAL_KEYS.includes(pal)) return NextResponse.json({ ok: false }, { status: 404 });
  const src = palIcon(pal, 512);
  const icon = { src, sizes: "512x512", type: "image/png" };
  return NextResponse.json(
    {
      ...manifest(),
      // Android fills the screen with this around the icon until the app is ready.
      background_color: PAL_TONES[pal.split("-")[1] as PalTone].colors[1],
      icons: [
        { ...icon, purpose: "any" },
        { ...icon, purpose: "maskable" },
        { src: palIcon(pal, 180), sizes: "180x180", type: "image/png", purpose: "any" },
      ],
    },
    {
      headers: {
        "content-type": "application/manifest+json",
        "cache-control": "public, max-age=3600",
      },
    },
  );
}
