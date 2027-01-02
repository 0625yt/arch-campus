import { ClayEngine } from "@/components/clay-stage/engine";
import type { ClayScene } from "@/components/clay-stage/scene";
import { SCULPTURES } from "@/components/clay-stage/sculptures";
import { type StackStage, stackBlocks } from "@/components/clay-stage/stack";
import { ARCH_TONES, type ArchTone } from "@/lib/course-arch";

/** Draws one still picture and returns it as a PNG data URL. Run by render.mjs. */
function draw(scene: ClayScene, dark: boolean, width: number, height: number): string {
  const canvas = document.createElement("canvas");
  const engine = new ClayEngine(canvas, { onDraw() {}, onLost() {} }, dark, true);
  engine.set(scene);
  engine.resize(width, height);
  engine.start(false);
  const url = canvas.toDataURL("image/png");
  engine.dispose();
  return url;
}

const STACK_VIEW = { tall: 4.3, wide: 4.3, y: 0.95, elevation: 0.42, sx: 0.47 };
const TOOL_VIEW = { tall: 3.9, wide: 3.9, y: 0.66, elevation: 0.6, sx: 0.47 };

export function pictures(): Array<{ name: string; url: string }> {
  const out: Array<{ name: string; url: string }> = [];
  for (const tone of Object.keys(ARCH_TONES) as ArchTone[])
    for (const stage of [0, 1, 2, 3, 4, "due"] as StackStage[])
      for (const dark of [false, true]) {
        // A full stack has no glass, so one picture does for both; an empty one has no colour.
        if ((stage === 4 && dark) || (stage === 0 && tone !== "blue")) continue;
        const name = `${stage === 0 ? "empty" : `${tone}-${stage}`}${dark ? "-dark" : ""}`;
        const towers = [{ id: "a", blocks: stackBlocks("a", tone, stage) }];
        out.push({ name, url: draw({ towers, view: STACK_VIEW }, dark, 400, 400) });
      }
  for (const [name, { tone, pieces }] of Object.entries(SCULPTURES))
    out.push({
      name: `tools/${name}`,
      url: draw(
        { towers: [{ id: "a", tone, pieces, turn: -0.5 }], view: TOOL_VIEW },
        false,
        400,
        400,
      ),
    });
  return out;
}
