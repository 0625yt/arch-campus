"""Renders the review pile into public/arch: one slab per tone and thickness.
    python scripts/arch/pile.py

The camera has no perspective, so slabs stacked by the page line up at any height.
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render import OUT
from stones import TONES, clay, paint, rgb, save, shoot, stone, studio

SIZE, SCALE = 480, 3.0
# Thickness and turn of each slab: a thin one lies a little askew, like a hand-stacked pile.
SLABS = {"thin": (.58, -6), "mid": (.82, -21), "thick": (1.1, -13)}


def main(only=None):
    studio(SIZE, samples=24)
    eye = bpy.context.scene.camera
    eye.data.type, eye.data.ortho_scale = "ORTHO", SCALE
    for size, (height, turn) in SLABS.items():
        slab = stone([(-1.16, 0), (1.16, 0), (1.16, height), (-1.16, height)], 1.35, size, .46)
        slab.location.z = .006  # Never in one plane with the floor.
        slab.rotation_euler = (0, 0, math.radians(turn))
        solid = shoot(floor=False, samples=16)[..., 3]
        for tone, colour in TONES.items():
            if only and f"{tone}-{size}" not in only:
                continue
            paint(slab, clay(colour))
            save(contact(shoot(), solid, colour), f"{OUT}/pile-{tone}-{size}", {"": SIZE}, 92)
        bpy.data.objects.remove(slab)


def contact(image, solid, tint):
    """Keeps only the shadow that touches the slab, so it lies on the slab below."""
    halo = solid
    for _ in range(3):
        halo = sum(np.roll(halo, (dy, dx), (0, 1)) for dy in range(-6, 7, 3) for dx in range(-6, 7, 3)) / 25
    shade = (1 - solid)[..., None]
    colour = image[..., :3] + np.array(rgb(tint), dtype=np.float32) * .25 * shade
    alpha = image[..., 3:] * np.maximum(solid, np.clip(halo * 2, 0, 1) * .7)[..., None]
    return np.concatenate([colour, alpha], axis=2)


if __name__ == "__main__":
    main(sys.argv[1:])
