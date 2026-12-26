"""Renders one object per tool into public/tools, from the same soft stone as the arches.
    python scripts/arch/tools.py [name ...]
Colour says what the work is for: blue for assignments, orange for talks, pink for exams, red for recording.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from stones import TONES, clay, front_light, paint, save, settle, shoot, stone, studio

OUT = "public/tools"
WHITE = "#F0F1F5"
BLUE, ORANGE, PINK, TEAL, RED = (TONES[name] for name in ("blue", "orange", "pink", "teal", "red"))


def box(x, z, w, h):
    return [(x - w / 2, z), (x + w / 2, z), (x + w / 2, z + h), (x - w / 2, z + h)]


DISC = [(.82 * math.cos(math.radians(a)), 1.25 + .82 * math.sin(math.radians(a))) for a in range(0, 360, 15)]

# Each part: outline, depth, colour, softness, distance towards the viewer.
def bar(x, z, w, h=.31, y=-.38, colour=WHITE, depth=.3):
    return (box(x, z, w, h), depth, colour, .15, y)


CHECK = [(-.75, .95), (-.42, 1.28), (-.1, .96), (.72, 1.78), (1.05, 1.45), (-.1, .3)]
BUBBLE = [(-1.25, .62), (-.75, .62), (-.95, 0), (-.1, .62), (1.25, .62), (1.25, 2.3), (-1.25, 2.3)]
GLASS = [(-.82, .2), (.82, .2), (.74, .75), (.2, 1.16), (.74, 1.57), (.82, 2.12), (-.82, 2.12),
         (-.74, 1.57), (-.2, 1.16), (-.74, .75)]

TOOLS = {
    "assignment": (BLUE, [(box(0, 0, 2.05, 2.46), .62, BLUE, .4, 0),
                          bar(0, 1.68, 1.3), bar(0, 1.13, 1.3), bar(-.27, .58, .76)]),
    "submission-review": (BLUE, [(box(0, 0, 2.05, 2.46), .62, WHITE, .4, 0), (CHECK, .5, BLUE, .2, -.5)]),
    "assignment-chat": (BLUE, [(BUBBLE, .74, BLUE, .32, 0), bar(0, 1.58, 1.5, y=-.45), bar(-.3, 1.03, .9, y=-.45)]),
    "report-structure": (BLUE, [(box(-.1, 1.62, 2.3, .66), .95, BLUE, .3, 0),
                                (box(.32, .81, 1.78, .66), .95, WHITE, .3, 0),
                                (box(.32, 0, 1.78, .66), .95, WHITE, .3, 0)]),
    "report-checklist": (BLUE, [part for i, done in enumerate((WHITE, BLUE, BLUE)) for part in (
        (box(-.95, i * .82, .66, .66), .75, done, .28, 0), (box(.42, i * .82 + .1, 1.7, .46), .62, WHITE, .24, 0))]),
    "book-review": (BLUE, [(box(0, 0, 1.9, 2.42), .3, BLUE, .17, .42), (box(.1, .16, 1.8, 2.1), .66, WHITE, .14, 0),
                           (box(.84, 0, .26, 2.42), 1.1, BLUE, .15, 0), (box(0, 0, 1.9, 2.42), .3, BLUE, .17, -.42),
                           bar(-.08, 1.55, 1, y=-.66, depth=.26)]),
    "presentation": (ORANGE, [(box(0, .72, 2.6, 1.7), .6, ORANGE, .36, 0), (box(0, .1, .46, .85), .4, WHITE, .14, .05),
                              (box(0, 0, 1.4, .3), .9, WHITE, .12, .05),
                              bar(-.66, 1.03, .44, .44), bar(0, 1.03, .44, .76), bar(.66, 1.03, .44, 1.08)]),
    "plans": (PINK, [(box(0, 0, 2.3, 2.1), .8, WHITE, .36, 0), (box(0, 1.48, 2.36, .8), .94, PINK, .3, 0),
                     (box(.52, .34, .62, .62), .42, PINK, .2, -.46)]),
    "exam-cram": (PINK, [(GLASS, 1.1, WHITE, .27, 0), (box(0, 0, 2.05, .42), 1.35, PINK, .22, 0),
                         (box(0, 1.98, 2.05, .42), 1.35, PINK, .22, 0)]),
    # Not a tool: the button of the lecture recorder.
    "record": (RED, [(box(0, 0, 2.5, 2.5), .8, WHITE, .5, 0), (DISC, .8, RED, .3, -.55)]),
    "custom": (TEAL, [(box(0, 1.5, 2.5, .42), .55, WHITE, .2, 0), (box(0, .42, 2.5, .42), .55, WHITE, .2, 0),
                      (box(.55, 1.3, .8, .82), .86, TEAL, .32, 0), (box(-.55, .22, .8, .82), .86, TEAL, .32, 0)]),
}


def main(names, size=480, samples=40):
    os.makedirs(OUT, exist_ok=True)
    for name in names or TOOLS:
        tint, parts = TOOLS[name]
        studio(size, samples)
        front_light()
        for i, (outline, depth, colour, softness, y) in enumerate(parts):
            paint(stone(outline, depth, f"part-{i}", softness, y), clay(colour))
        save(settle(shoot(), shoot(floor=False, samples=32)[..., 3], tint), f"{OUT}/{name}", {"": size})


if __name__ == "__main__":
    main(sys.argv[1:])
