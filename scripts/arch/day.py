"""Renders the stones of the home timetable into public/arch/day, and their places into
src/app/dashboard/arch-stones.json. Run from the repository root:
    python scripts/arch/day.py [count ...]

A day with n plans is an arch of n stones. Every stone is its own picture in every colour, so the
page can build any day. The order is the order of the day: up the left side and down the right.
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stones import TONES, aim, colours, flat, front_light, paint, settle, shoot, spread, stone, studio

OUT, PLACES = "public/arch/day", "src/app/dashboard/arch-stones.json"
OUTER, INNER, DEPTH, MID = 1.34, .46, .92, .9
# "over" and "over-dark" have no colour, "rest" gathers what no longer fits.
COLOURS = {**TONES, "over": "#E9EAEE", "over-dark": "#565862", "rest": "#34363E"}
MOST = 8


def curve(start, end, radius, leg):
    steps = max(3, int(abs(end - start) / 4))
    turns = [math.radians(start + (end - start) * i / steps) for i in range(steps + 1)]
    return [(radius * math.cos(a), leg + radius * math.sin(a)) for a in turns]


def wedge(high, low, leg):
    """A stone of the curve between two angles, and the middle of its face."""
    turn = math.radians((high + low) / 2)
    face = (MID * 1.02 * math.cos(turn), leg + MID * 1.02 * math.sin(turn))
    return curve(low, high, OUTER, leg) + curve(low, high, INNER, leg)[::-1], face


def layout(n, leg):
    """Up to three stones share the whole curve; from four on the feet are stones of their own."""
    if n == 1:
        whole = [(-OUTER, 0), (-INNER, 0), *curve(180, 0, INNER, leg), (INNER, 0), (OUTER, 0), *curve(0, 180, OUTER, leg)]
        return [(whole, (0, leg + MID))]
    if n <= 3:
        stones = [wedge(180 - 180 * i / n, 180 - 180 * (i + 1) / n, leg) for i in range(n)]
        cut, height = 180 / n, leg * (.62 if n == 3 else 1.05)
        x = MID if n == 3 else MID * .93
        left = curve(180 - cut, 180, OUTER, leg) + [(-OUTER, 0), (-INNER, 0)] + curve(180 - cut, 180, INNER, leg)[::-1]
        right = [(OUTER, 0)] + curve(0, cut, OUTER, leg) + curve(0, cut, INNER, leg)[::-1] + [(INNER, 0)]
        return [(left, (-x, height)), *stones[1:-1], (right, (x, height))]
    side = 1 if n < 7 else 2
    tall, top = leg / side, n - 2 * side

    def block(x0, x1, i):
        z0, z1 = i * tall, (i + 1) * tall - .03
        return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], ((x0 + x1) / 2, (i + .5) * tall)

    return ([block(-OUTER, -INNER, i) for i in range(side)]
            + [wedge(180 - 180 * i / top, 180 - 180 * (i + 1) / top, leg) for i in range(top)]
            + [block(INNER, OUTER, i) for i in reversed(range(side))])


def leg_of(n):
    return 1.5 if n > 6 else .98


def stage(n, size, samples=1):
    """The studio, with the camera where an arch of n stones fills the picture."""
    many = n > 6
    scene = studio(size, samples)
    eye = scene.camera
    eye.data.lens = 84 if many else 100
    aim(eye, (-3, -10.6, 3.3), (.03, 0, 1.36 if many else 1.13))
    bpy.context.view_layer.update()
    return scene


def places_of(n, scene):
    """The arch's opening, and for every stone the largest upright box of text its face holds."""
    leg, grid = leg_of(n), 480

    def spot(x, z):
        seen = world_to_camera_view(scene, scene.camera, Vector((x, -DEPTH / 2, z)))
        return seen.x, 1 - seen.y

    stones = []
    for outline, _ in layout(n, leg):
        face = Image.new("L", (grid, grid))
        ImageDraw.Draw(face).polygon([(x * grid, y * grid) for x, y in (spot(*point) for point in outline)], fill=1)
        # The rounded edge carries no text.
        room = np.array(face.filter(ImageFilter.MinFilter(2 * round(grid * .013) + 1)), int)
        total = np.pad(room.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        best = (0, None)
        for w in range(40, 150, 2):
            for h in range(34, 104, 2):
                inside = total[h:, w:] - total[:-h, w:] - total[h:, :-w] + total[:-h, :-w] == w * h
                if inside.any():
                    # Text wants width first; past two lines more height adds little.
                    worth = min(w, 116) ** 1.35 * min(h, 84)
                    if worth > best[0]:
                        ys, xs = np.where(inside)
                        best = (worth, (xs.mean() + w / 2, ys.mean() + h / 2, w, h))
        x, y, w, h = (round(value / grid, 4) for value in best[1])
        stones.append({"face": [x, y], "room": [w, h]})
    return {"opening": [round(value, 4) for value in spot(0, leg * .62)], "stones": stones}


def render(n, size=960, samples=14):
    leg = leg_of(n)
    scene = stage(n, size, samples)
    front_light()

    outlines = layout(n, leg)
    blocks = [stone(outline, DEPTH, f"stone-{i}", .36) for i, (outline, _) in enumerate(outlines)]
    bpy.context.view_layer.update()

    solid = shoot(floor=False, samples=16)[..., 3]
    on, off = flat(1), flat(0)
    masks = []
    for lit in blocks:
        for block in blocks:
            paint(block, on if block is lit else off)
        seen = shoot(floor=False, samples=12)
        masks.append(np.clip(seen[..., 0] * seen[..., 3], 0, 1))
    frames = []
    for i, mask in enumerate(masks):
        ys, xs = np.where(mask > .02)
        frames.append((ys.min(), ys.max() + 1, xs.min(), xs.max() + 1))

    pictures, bare = colours(blocks, COLOURS)
    shadow = settle(bare, solid, "#000000")
    shade = np.zeros_like(shadow)
    shade[..., 3] = shadow[..., 3] * (1 - np.clip(sum(masks), 0, 1))
    save(shade, f"{n}-shadow", 70)
    for tone, picture in pictures.items():
        surface = spread(picture, solid > .99)  # Edge pixels hold some of the floor.
        for i, (y0, y1, x0, x1) in enumerate(frames):
            if tone == "rest" and (n, i) != (MOST, MOST - 1):
                continue
            save(np.dstack([surface, masks[i]])[y0:y1, x0:x1], f"{n}-{i}-{tone}", 88)
    ys, xs = np.where(sum(masks) > .5)
    share = lambda value: round(float(value) / size, 4)
    where = places_of(n, scene)
    return {
        "box": [share(xs.min()), share(ys.min()), share(xs.max() + 1), share(ys.max() + 1)],
        "opening": where["opening"],
        "stones": [{"at": [share(x0), share(y0), share(x1 - x0), share(y1 - y0)], **stone}
                   for (y0, y1, x0, x1), stone in zip(frames, where["stones"])],
    }


def save(image, name, quality):
    """The full picture, and a half-size one (-s) for the seven arches of a week."""
    picture = Image.fromarray((np.clip(image, 0, 1) * 255 + .5).astype(np.uint8))
    picture.save(f"{OUT}/{name}.webp", quality=quality, method=6)
    half = [max(1, round(side / 2)) for side in picture.size]
    picture.resize(half, Image.LANCZOS).save(f"{OUT}/{name}-s.webp", quality=quality, method=6)


def main(counts):
    os.makedirs(OUT, exist_ok=True)
    places = json.load(open(PLACES)) if os.path.exists(PLACES) else {}
    for n in counts or range(1, MOST + 1):
        places[str(n)] = render(n)
        with open(PLACES, "w") as file:
            json.dump(dict(sorted(places.items())), file)
        print("DAY", n, flush=True)


if __name__ == "__main__":
    main([int(n) for n in sys.argv[1:]])
