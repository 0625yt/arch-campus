"""Shared set for the soft stone renders: material, light, camera and shadow clean-up.

Needs Python 3.11 with `pip install bpy==4.5.18 numpy pillow`.
"""
import math
import os
import tempfile

import bpy  # First: it provides bmesh and mathutils.
import bmesh
import numpy as np
from mathutils import Vector
from PIL import Image

# Must match ARCH_TONES in src/lib/course-arch.ts.
TONES = {
    "red": "#F67878", "orange": "#F8A650", "yellow": "#F4D25C", "green": "#61D19A",
    "teal": "#5DCCE2", "blue": "#6D98F5", "purple": "#B499EF", "pink": "#F290C0",
}
VOXEL = 0.016


def rgb(hex_colour):
    return [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]


def linear(hex_colour):
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb(hex_colour)) + (1,)


def studio(size, samples=40, lens=92, look=(0, 0, 1.12)):
    """An empty white studio with one soft key light and a floor that only catches shadow."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.use_persistent_data = True
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = .5
    for place, aim, width, power in (
        ((-4, -3, 6), (0, 0, 1), 3.2, 230),
        ((5, -5, 3), (0, 0, 1), 5, 50),
        ((1, 5, 4), (0, 0, 1.4), 3, 90),
    ):
        light = bpy.data.lights.new("light", "AREA")
        light.size, light.energy = width, power
        lamp = bpy.data.objects.new("light", light)
        lamp.location = place
        lamp.rotation_euler = (Vector(aim) - Vector(place)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lamp)
    bpy.ops.mesh.primitive_plane_add(size=30)
    floor = bpy.context.object
    floor.name = "floor"
    floor.is_shadow_catcher = True
    camera = bpy.data.cameras.new("camera")
    camera.lens = lens
    eye = bpy.data.objects.new("camera", camera)
    eye.location = (-4.6, -9.6, 4.3)
    eye.rotation_euler = (Vector(look) - eye.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(eye)
    scene.camera = eye
    return scene


def aim(thing, place, at):
    thing.location = place
    thing.rotation_euler = (Vector(at) - Vector(place)).to_track_quat("-Z", "Y").to_euler()


def front_light():
    """Lifts the face of a stone, so its colour is the tone itself and text on it reads."""
    front = bpy.data.lights.new("front", "AREA")
    front.size, front.energy = 4, 70
    lamp = bpy.data.objects.new("front", front)
    aim(lamp, (-2, -8, 4), (0, 0, 1.1))
    bpy.context.scene.collection.objects.link(lamp)


def clay(colour, matte=False):
    """Soft and slightly translucent, like a silicone toy. Matte for the empty places."""
    material = bpy.data.materials.new("clay")
    material.use_nodes = True
    node = material.node_tree.nodes["Principled BSDF"]
    for name, value in {
        "Base Color": linear(colour), "Roughness": .6 if matte else .42,
        "Subsurface Weight": .35, "Subsurface Radius": (.25, .18, .15), "Subsurface Scale": .35,
        "Coat Weight": 0 if matte else .25, "Coat Roughness": .25,
    }.items():
        node.inputs[name].default_value = value
    return material


def decode(values):
    return np.where(values <= .04045, values / 12.92, ((values + .055) / 1.055) ** 2.4)


def encode(values):
    values = np.clip(values, 0, 1)
    return np.where(values <= .0031308, values * 12.92, 1.055 * values ** (1 / 2.4) - .055)


GREYS = (.03, .12, .3, .55, 1.0)


def colours(blocks, wanted):
    """Pictures of the same scene in any number of colours, from five grey ones.

    Light mixes per channel, so what a channel looks like depends only on how much of it the clay
    returns. Each channel is read between the greys around it. Also returns the middle grey frame."""
    greys, bare = [], None
    for level in GREYS:
        material = clay("#808080")
        node = material.node_tree.nodes["Principled BSDF"].inputs
        node["Base Color"].default_value = (level, level, level, 1)
        for block in blocks:
            paint(block, material)
        frame = shoot()
        greys.append(decode(frame[..., :3]))
        bare = frame if level == GREYS[2] else bare
    pictures = {}
    for name, colour in wanted.items():
        channels = []
        for c, value in enumerate(linear(colour)[:3]):
            near = min(max(int(np.searchsorted(GREYS, value)) - 1, 0), len(GREYS) - 3)
            at = GREYS[near:near + 3]
            channel = 0
            for i in range(3):
                weight = np.prod([(value - at[j]) / (at[i] - at[j]) for j in range(3) if j != i])
                channel = channel + greys[near + i][..., c] * weight
            channels.append(encode(channel))
        pictures[name] = tinted(np.dstack(channels).astype(np.float32), colour)
    return pictures, bare


def tinted(picture, colour):
    """Glare fades to a light tint of the clay. Pure white would melt into a white page."""
    tone = np.array(rgb(colour), dtype=np.float32)
    most = tone + (1 - tone) * .5
    knee = tone + (1 - tone) * .15
    soft = knee + (most - knee) * (1 - np.exp(-np.maximum(picture - knee, 0) / (most - knee)))
    return np.where(picture > knee, soft, picture)


def flat(value):
    """An unlit grey, for drawing masks."""
    material = bpy.data.materials.new("flat")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    glow = nodes.new("ShaderNodeEmission")
    glow.inputs[0].default_value = (value, value, value, 1)
    material.node_tree.links.new(glow.outputs[0], nodes["Material Output"].inputs[0])
    return material


def stone(outline, depth, name, softness=.4, y=0):
    """A block along a 2D outline (x, z), melted until every edge is round."""
    n = len(outline)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(
        [(x, y - depth / 2, z) for x, z in outline] + [(x, y + depth / 2, z) for x, z in outline], [],
        [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
        + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)])
    shell = bmesh.new()
    shell.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(shell, faces=shell.faces)
    shell.to_mesh(mesh)
    block = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(block)
    grid = block.modifiers.new("grid", "REMESH")
    grid.mode, grid.voxel_size, grid.use_smooth_shade = "VOXEL", VOXEL, True
    melt = block.modifiers.new("melt", "SMOOTH")
    # Smoothing spreads with the square root of its steps, so this keeps one radius on any grid.
    melt.factor, melt.iterations = .5, int((softness / VOXEL) ** 2)
    # Bake once: later renders only swap materials.
    baked = bpy.data.meshes.new_from_object(block.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    block.modifiers.clear()
    block.data = baked
    return block


def paint(block, material):
    block.data.materials.clear()
    block.data.materials.append(material)


def shoot(floor=True, samples=None):
    """The current frame as straight RGBA floats."""
    scene = bpy.context.scene
    scene.objects["floor"].hide_render = not floor
    before = scene.cycles.samples
    scene.cycles.samples = samples or before
    path = os.path.join(tempfile.mkdtemp(), "frame.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    scene.cycles.samples = before
    return np.asarray(Image.open(path).convert("RGBA"), dtype=np.float32) / 255


def spread(values, trusted, reach=3):
    """Fills untrusted pixels with the average of the trusted ones around them."""
    weight = trusted[..., None].astype(np.float32)
    total, count = np.zeros_like(values), np.zeros_like(weight)
    for dy in range(-reach, reach + 1):
        for dx in range(-reach, reach + 1):
            total += np.roll(values * weight, (dy, dx), (0, 1))
            count += np.roll(weight, (dy, dx), (0, 1))
    return np.where((weight > 0) | (count == 0), values, total / np.maximum(count, 1))


def settle(image, solid, tint, strength=.74):
    """Tints the floor shadow with the object's colour and lets it end well inside the picture."""
    size = image.shape[0]
    ys, xs = np.mgrid[0:size, 0:size] / size
    reach = np.hypot((xs - .5) / .47, (ys - .66) / .27)
    ease = np.clip((1 - reach) / .75, 0, 1)
    ease = (ease * ease * (3 - 2 * ease))[..., None]
    # Edge pixels mix object and shadow, so both are taken from just inside and just outside.
    near = solid.copy()
    for shift in ((0, 2), (0, -2), (2, 0), (-2, 0)):
        near = np.maximum(near, np.roll(solid, shift, (0, 1)))
    shadow = spread(image[..., 3:], near < .01, 5) * ease * strength
    surface = spread(image[..., :3], solid > .99)
    solid = solid[..., None]
    alpha = solid + (1 - solid) * shadow
    light = surface * solid + np.array(rgb(tint), dtype=np.float32) * .3 * (1 - solid) * shadow
    return np.concatenate([light / np.maximum(alpha, 1e-4), alpha], axis=2)


def save(image, path, sizes, quality=88):
    picture = Image.fromarray((np.clip(image, 0, 1) * 255 + .5).astype(np.uint8))
    for suffix, size in sizes.items():
        picture.resize((size, size), Image.LANCZOS).save(f"{path}{suffix}.webp", quality=quality, method=6)


def arc(a0, a1, outer, inner, base, steps=48):
    at = [a0 + (a1 - a0) * i / steps for i in range(steps + 1)]
    return ([(outer * math.cos(a), base + outer * math.sin(a)) for a in at]
            + [(inner * math.cos(a), base + inner * math.sin(a)) for a in reversed(at)])
