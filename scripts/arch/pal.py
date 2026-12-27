"""Renders the profile pal into public/pal. Run from the repository root:
    python scripts/arch/pal.py

A pal is drawn in layers that share one camera: a body per shape and tone, then a face, a hat and
a thing beside it, each rendered with the body as a holdout so the page can stack any mix.
Names must match PAL_* in src/lib/pal.ts.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # First: it provides bmesh and mathutils.
import numpy as np
from mathutils import Vector
from PIL import Image, ImageFilter
from stones import TONES, aim, clay, colours, front_light, linear, paint, save, settle, shoot, stone, studio

OUT = "public/pal"
FACES = ("smile", "round", "sleepy", "wink")
HATS = ("cap", "sprout", "phones", "ribbon")
ITEMS = ("books", "coffee")

def rounded(w, h, r, steps=10, x0=0, z0=0):
    pts = []
    for cx, cz, a0 in ((w/2-r, h-r, 0), (-w/2+r, h-r, 90), (-w/2+r, r, 180), (w/2-r, r, 270)):
        for i in range(steps+1):
            a = math.radians(a0 + 90*i/steps)
            pts.append((x0 + cx + r*math.cos(a), z0 + cz + r*math.sin(a)))
    return pts

def ellipse(rx, rz, cz, n=72):
    return [(rx*math.cos(2*math.pi*i/n), cz + rz*math.sin(2*math.pi*i/n)) for i in range(n)]

# outline (x,z), depth, softness, eye height, eye gap
SHAPES = {
    "key": ([(-.5, 0), (.5, 0), (.72, 1.36), (-.72, 1.36)], .96, .5, .80, .21),
    "pebble": (ellipse(.74, .6, .6), 1.04, .5, .68, .22),
    "tall": (rounded(1.0, 1.66, .46), .9, .5, 1.06, .19),
}

def body(kind):
    outline, depth, soft, *_ = SHAPES[kind]
    return stone(outline, depth, "body", softness=soft)

def setup(size, samples):
    scene = studio(size, samples=samples)
    scene.camera.data.lens = 96
    aim(scene.camera, (-2.0, -9.6, 2.7), (0, 0, .98))
    front_light()
    return scene

def tube(points, radius, name, mat):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 6
    curve.use_fill_caps = True
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for p, xyz in zip(spline.points, points):
        p.co = (*xyz, 1)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj

def glossy(colour, rough=.3, coat=.6):
    m = bpy.data.materials.new("gloss")
    m.use_nodes = True
    n = m.node_tree.nodes["Principled BSDF"].inputs
    n["Base Color"].default_value = linear(colour)
    n["Roughness"].default_value = rough
    n["Coat Weight"].default_value = coat
    return m

class Surface:
    def __init__(self, b):
        self.b = b
    def at(self, x, z, lift=.004):
        hit, loc, nor, idx = self.b.ray_cast(Vector((x, -5, z)), Vector((0, 1, 0)))
        return (x, loc.y - lift, z) if hit else (x, -.5, z)
    def top(self, x=0, y=0):
        hit, loc, nor, idx = self.b.ray_cast(Vector((x, y, 5)), Vector((0, 0, -1)))
        return loc.z if hit else 1.4
    def side(self, z, sign):
        hit, loc, nor, idx = self.b.ray_cast(Vector((sign*5, 0, z)), Vector((-sign, 0, 0)))
        return loc.x if hit else sign*.6

def arc_pts(cx, cz, r, a0, a1, n=14, sx=1.0):
    return [(cx + sx*r*math.cos(math.radians(a0+(a1-a0)*i/(n-1))), cz + r*math.sin(math.radians(a0+(a1-a0)*i/(n-1)))) for i in range(n)]

def blob(name, mat, loc, scale, rot=(0, 0, 0), seg=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg//2, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    o.rotation_euler = rot
    bpy.ops.object.shade_smooth()
    o.data.materials.append(mat)
    return o

def face(kind, style, s):
    _, _, _, ez, gap = SHAPES[kind]
    ink = glossy("#272B36")
    parts = []
    def line(pts2, r=.021):
        parts.append(tube([s.at(x, z) for x, z in pts2], r, "f", ink))
    def oval(x, z, w=.062, h=.092):
        p = s.at(x, z, lift=-.012)
        parts.append(blob("eye", ink, p, (w, .03, h)))
    if style == "smile":
        for sx in (-gap, gap):
            line(arc_pts(sx, ez - .05, .1, 20, 160), .025)
        line(arc_pts(0, ez - .13, .05, 205, 335), .017)
    elif style == "round":
        for sx in (-gap, gap):
            oval(sx, ez)
        line(arc_pts(0, ez - .1, .045, 210, 330), .016)
    elif style == "sleepy":
        for sx in (-gap, gap):
            line(arc_pts(sx, ez + .05, .1, 215, 325), .025)
        line([(-.035, ez - .15), (.035, ez - .15)], .016)
    elif style == "wink":
        line(arc_pts(-gap, ez - .05, .1, 20, 160), .025)
        oval(gap, ez)
        line(arc_pts(0, ez - .12, .06, 200, 340), .017)
    return parts

def hat(kind, style, s):
    t = s.top()
    half = s.side(t - .25, 1)
    parts = []
    if style == "cap":
        navy = clay("#3B4A6E")
        base = stone(ellipse(.38, .16, 0), .7, "capbase", softness=.1)
        base.location = (0, 0, t - .08)
        board = stone([(-.5, 0), (.5, 0), (.5, .11), (-.5, .11)], 1.0, "board", softness=.05)
        board.location = (0, 0, t + .05)
        board.rotation_euler = (0, 0, math.radians(8))
        for o in (base, board):
            paint(o, navy)
        gold = clay("#F4D25C")
        knob = blob("knob", gold, (0, 0, t + .17), (.06, .06, .035))
        cord = tube([(0, 0, t + .17), (.3, -.22, t + .17), (.46, -.34, t + .15), (.48, -.35, t - .08)], .02, "cord", gold)
        tassel = blob("tassel", gold, (.48, -.35, t - .15), (.05, .05, .1))
        parts += [base, board, knob, cord, tassel]
    elif style == "sprout":
        green = clay("#61D19A")
        stem = tube([(0, 0, t - .04), (0, 0, t + .1), (.02, 0, t + .2)], .03, "stem", green)
        l1 = blob("leaf", green, (-.13, 0, t + .24), (.15, .06, .07), (0, math.radians(25), 0))
        l2 = blob("leaf", green, (.15, 0, t + .27), (.16, .06, .075), (0, math.radians(-30), 0))
        parts += [stem, l1, l2]
    elif style == "phones":
        band_m, cup_m = clay("#F4F2EE"), clay("#F290C0")
        zc = t - .42
        side = half + .02
        pts = [(side * math.cos(math.radians(a)), 0, zc + (t + .1 - zc) * math.sin(math.radians(a))) for a in range(0, 181, 6)]
        parts.append(tube(pts, .045, "band", band_m))
        for sg in (-1, 1):
            x = s.side(zc, sg)
            cup = blob("cup", cup_m, (x + sg * .06, 0, zc), (.09, .2, .23))
            parts.append(cup)
    elif style == "ribbon":
        red = clay("#F67878")
        cx, cz, y = .24, t + .02, -.18
        knot = blob("knot", red, (cx, y, cz + .07), (.08, .08, .08))
        l = blob("loop", red, (cx - .2, y, cz + .12), (.2, .09, .13), (0, math.radians(-20), 0))
        r = blob("loop", red, (cx + .2, y, cz + .12), (.2, .09, .13), (0, math.radians(20), 0))
        parts += [knot, l, r]
    return parts

def item(style):
    """Something that sits on the floor beside the pal."""
    parts = []
    if style == "books":
        for i, (c, w, rot) in enumerate((("#6D98F5", .62, 4), ("#F8A650", .56, -6), ("#B499EF", .5, 10))):
            o = stone([(-w/2, 0), (w/2, 0), (w/2, .13), (-w/2, .13)], .42, "book", softness=.05)
            o.location = (1.02, -.1, .005 + i * .135)
            o.rotation_euler = (0, 0, math.radians(rot + 20))
            paint(o, clay(c))
            parts.append(o)
    elif style == "coffee":
        cup = stone(rounded(.46, .56, .14), .46, "cup", softness=.1)
        cup.location = (1.0, -.2, 0)
        paint(cup, clay("#F4F2EE"))
        sleeve = stone(rounded(.5, .22, .07), .5, "sleeve", softness=.05)
        sleeve.location = (1.0, -.2, .16)
        paint(sleeve, clay("#C9A27E"))
        lid = stone(rounded(.52, .1, .04), .52, "lid", softness=.04)
        lid.location = (1.0, -.2, .55)
        paint(lid, clay("#4A3F3A"))
        parts += [cup, sleeve, lid]
    return parts


def trim_floor(path):
    """The shadow catcher shades the whole floor a little. Keep only the shadow near the thing."""
    image = Image.open(path).convert("RGBA")
    pixels = np.asarray(image).astype(np.float32)
    alpha = pixels[..., 3] / 255
    solid = Image.fromarray(((alpha > .97) * 255).astype(np.uint8))
    near = np.asarray(solid.filter(ImageFilter.GaussianBlur(max(4, image.width // 24)))) / 255
    pixels[..., 3] = np.where(alpha > .97, alpha, alpha * np.clip(near * 2.5, 0, 1)) * 255
    Image.fromarray(pixels.astype(np.uint8)).save(path, quality=88, method=6)


def main(kind, size=720, samples=28):
    sizes = {"": size, "-s": 240}
    setup(size, samples)
    b = body(kind)
    solid = shoot(floor=False)[..., 3]
    pictures, bare = colours([b], TONES)
    for tone, picture in pictures.items():
        save(settle(np.dstack([picture, bare[..., 3]]), solid, TONES[tone]), f"{OUT}/{kind}-{tone}", sizes)
    paint(b, clay("#808080"))
    b.is_holdout = True
    s = Surface(b)

    def layer(name, parts, floor=False):
        save(shoot(floor=floor), f"{OUT}/{kind}-{name}", sizes)
        for o in parts:
            bpy.data.objects.remove(o, do_unlink=True)
        if floor:
            for suffix in sizes:
                trim_floor(f"{OUT}/{kind}-{name}{suffix}.webp")

    for f in FACES:
        layer(f"face-{f}", face(kind, f, s))
    for h in HATS:
        layer(f"hat-{h}", hat(kind, h, s))
    for i in ITEMS:
        layer(f"item-{i}", item(i), floor=True)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for kind in sys.argv[1:] or SHAPES:
        main(kind)
