"""Renders one class stone per tone into public/arch, plus a plain one for each theme.
    python scripts/arch/key.py

The timetable stretches the middle of the picture (border-image), so any class length works.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render import OUT
from stones import TONES, clay, paint, shoot, stone, studio

WIDTH, HEIGHT, ROUND = 1.2, 2, .34
# White text needs a deeper blue than the arch has.
DEEP = {"blue": "#1450EE"}
PLAIN = {"plain": "#E3E5EA", "plain-dark": "#2D2F35"}


def outline():
    x, corners = WIDTH / 2 - ROUND, []
    for turn, (cx, cz) in enumerate([(x, HEIGHT - ROUND), (-x, HEIGHT - ROUND), (-x, ROUND), (x, ROUND)]):
        for step in range(0, 91, 10):
            a = math.radians(step + turn * 90)
            corners.append((cx + ROUND * math.cos(a), cz + ROUND * math.sin(a)))
    return corners


def aim(thing, place, at=(0, 0, 1)):
    thing.location = place
    thing.rotation_euler = (Vector(at) - Vector(place)).to_track_quat("-Z", "Y").to_euler()


def main():
    scene = studio(420, samples=48)
    eye = scene.camera
    eye.data.type, eye.data.ortho_scale = "ORTHO", 2.5
    # Almost straight on: enough of the top shows to read as a stone, and the face stays flat for text.
    aim(eye, (0, -9.8, 2.9))
    for lamp in [o for o in scene.objects if o.type == "LIGHT"]:
        lamp.data.energy *= .4
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .72
    front = bpy.data.lights.new("front", "AREA")
    front.size, front.energy = 3, 190
    lamp = bpy.data.objects.new("front", front)
    aim(lamp, (-3, -7, 5))
    scene.collection.objects.link(lamp)
    block = stone(outline(), .66, "key", .36)
    for tone, colour in {**TONES, **DEEP, **PLAIN}.items():
        paint(block, clay(colour, matte=tone in PLAIN))
        image = shoot(floor=False)
        ys, xs = (np.where((image[..., 3] > .02).any(axis))[0] for axis in (1, 0))
        cut = image[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1]
        picture = Image.fromarray((np.clip(cut, 0, 1) * 255 + .5).astype(np.uint8))
        picture.save(f"{OUT}/key-{tone}.webp", quality=92, method=6)
        face = cut[cut.shape[0] // 2, cut.shape[1] // 2, :3]
        print("KEY", tone, picture.size, "#%02x%02x%02x" % tuple(int(c * 255) for c in face), flush=True)


if __name__ == "__main__":
    main()
