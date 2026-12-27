"""Renders the course arches into public/arch. Run from the repository root:
    python scripts/arch/render.py

An arch is drawn from an empty one (`light`, `dark`), a finished one per tone, and masks that
uncover the finished stones in study order: up the left side and down the right.
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stones import TONES, arc, clay, colours, flat, front_light, paint, save, settle, shoot, stone, studio

OUT = "public/arch"
EMPTY = {"light": "#E9EAEE", "dark": "#565862"}
SIZES = {"": 960, "-s": 264}
OUTER, INNER, LEG = 1.34, .5, 1.0


def main(size=960):
    os.makedirs(OUT, exist_ok=True)
    studio(size)
    front_light()
    stones = [
        stone([(-OUTER, 0), (-INNER, 0), (-INNER, LEG), (-OUTER, LEG)], 1, "in"),
        stone(arc(math.pi / 2, math.pi, OUTER, INNER, LEG - .03), 1, "summary"),
        stone(arc(0, math.pi / 2, OUTER, INNER, LEG - .03), 1, "quiz"),
        stone([(INNER, 0), (OUTER, 0), (OUTER, LEG), (INNER, LEG)], 1, "review"),
    ]

    def every_tone(suffix=""):
        pictures, bare = colours(stones, TONES)
        for tone, picture in pictures.items():
            image = np.dstack([picture, bare[..., 3]])
            save(settle(image, solid, TONES[tone]), f"{OUT}/{tone}{suffix}", SIZES)

    solid = shoot(floor=False, samples=32)[..., 3]
    # Masks: the first n stones, and stone n alone for the moment it lands.
    on, off = flat(1), flat(0)
    for n in (1, 2, 3, 4):
        for name, lit in ((f"upto-{n}", range(n)), (f"stone-{n}", [n - 1])):
            if name == "upto-4" or name == "stone-1":
                continue
            for i, block in enumerate(stones):
                paint(block, on if i in lit else off)
            seen = shoot(floor=False, samples=32)
            mask = np.zeros_like(seen)
            mask[..., 3] = seen[..., 0] * (seen[..., 3] > 0)
            save(mask, f"{OUT}/{name}", {"": 720, "-s": 264}, 100)
    for theme, colour in EMPTY.items():
        for block in stones:
            paint(block, clay(colour, matte=True))
        save(settle(shoot(), solid, "#3A4256"), f"{OUT}/{theme}", SIZES)
    every_tone()
    # Review: the stone that is slipping from memory has lifted out of a finished arch.
    stones[2].location = (.22, 0, .34)
    stones[2].rotation_euler = (0, math.radians(10), 0)
    solid = shoot(floor=False, samples=32)[..., 3]
    every_tone("-loose")


if __name__ == "__main__":
    main()
