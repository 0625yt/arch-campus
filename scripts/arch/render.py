"""Renders the course arches into public/arch.

Needs Python 3.11 with `pip install bpy==4.5.18 numpy pillow`. Run from the repository root:
    python scripts/arch/render.py
About 15 seconds a picture on four cores. Tones must match ARCH_TONES in src/lib/course-arch.ts.
"""
import math
import os
import tempfile

import bpy
import numpy as np
from PIL import Image
from mathutils import Vector
OUT = "public/arch"
TONES = {
    "red": "#FF4F5E", "orange": "#FFA024", "yellow": "#FFC928", "green": "#10B981",
    "teal": "#14B4CC", "blue": "#2F6BFF", "purple": "#9A6BFF", "pink": "#F25FA8",
}
GHOST = {"light": "#E9EAEE", "dark": "#565862"}

def lin(h):
    r=[int(h[i:i+2],16)/255 for i in(1,3,5)]
    return tuple(c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4 for c in r)+(1,)
def reset(w,h,s):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=s;sc.cycles.use_denoising=True
    sc.render.resolution_x=w;sc.render.resolution_y=h;sc.render.film_transparent=True
    sc.view_settings.view_transform='Standard';sc.render.image_settings.color_mode='RGBA'
    wd=bpy.data.worlds.new('w');sc.world=wd;wd.use_nodes=True
    wd.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1);wd.node_tree.nodes['Background'].inputs[1].default_value=.5
    return sc
def area(loc,to,size,power):
    l=bpy.data.lights.new('l','AREA');l.size=size;l.energy=power;o=bpy.data.objects.new('l',l);o.location=loc
    o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler();bpy.context.scene.collection.objects.link(o)
def mat(col,ghost=False):
    m=bpy.data.materials.new('m');m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=lin(col);b.inputs['Roughness'].default_value=.42
    b.inputs['Subsurface Weight'].default_value=.35;b.inputs['Subsurface Radius'].default_value=(.25,.18,.15);b.inputs['Subsurface Scale'].default_value=.35
    b.inputs['Coat Weight'].default_value=.25;b.inputs['Coat Roughness'].default_value=.25
    if ghost:b.inputs['Roughness'].default_value=.6;b.inputs['Coat Weight'].default_value=0
    return m
def sweep(pts,w,d,r,m,name):
    # closed prism along a 2D profile, then heavy bevel
    me=bpy.data.meshes.new(name);v=[(x,-d/2,z) for x,z in pts]+[(x,d/2,z) for x,z in pts];n=len(pts)
    f=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)]
    me.from_pydata(v,[],f);me.update();o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o)
    import bmesh;bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(me)
    b=o.modifiers.new('r','REMESH');b.mode='VOXEL';b.voxel_size=.026;b.use_smooth_shade=True
    q=o.modifiers.new('s','SMOOTH');q.factor=.5;q.iterations=int(r)
    for p in me.polygons:p.use_smooth=True
    o.data.materials.append(m);return o
def arch(col,done,ghost):
    sc=reset(560,560,32)
    R,ri,leg,d,g=1.34,.5,1.0,1.0,-.03
    def arc(a0,a1):
        N=28;o=[(R*math.cos(a0+(a1-a0)*i/N),leg+g+R*math.sin(a0+(a1-a0)*i/N)) for i in range(N+1)]
        i_=[(ri*math.cos(a1-(a1-a0)*i/N),leg+g+ri*math.sin(a1-(a1-a0)*i/N)) for i in range(N+1)]
        return o+i_
    P=[[(-R,0),(-ri,0),(-ri,leg),(-R,leg)],[(ri,0),(R,0),(R,leg),(ri,leg)],arc(math.pi/2-.01,math.pi),arc(0,math.pi/2+.01)]
    on=mat(col);off=mat(ghost,True)
    for i,p in enumerate(P): sweep(p,0,d,150,on if i<done else off,'s%d'%i)
    bpy.ops.mesh.primitive_plane_add(size=30);bpy.context.object.is_shadow_catcher=True
    cam=bpy.data.cameras.new('c');cam.type='PERSP';cam.lens=92;o=bpy.data.objects.new('c',cam);sc.collection.objects.link(o);sc.camera=o
    o.location=(-4.6,-9.6,4.3);o.rotation_euler=(Vector((0,0,1.12))-o.location).to_track_quat('-Z','Y').to_euler()
    area((-4,-3,6),(0,0,1),3.2,230);area((5,-5,3),(0,0,1),5,50);area((1,5,4),(0,0,1.4),3,90)

def fade(image):
    """Let the floor shadow run out before the edge of the picture."""
    a=np.array(image.convert('RGBA'));n=a.shape[0]
    e=np.clip(np.minimum(np.arange(n),np.arange(n)[::-1])/(n*.17),0,1);e=e*e*(3-2*e)
    a[...,3]=np.where(a[...,3]<250,a[...,3]*np.minimum.outer(e,e),a[...,3])
    return Image.fromarray(a)

def main():
    os.makedirs(OUT,exist_ok=True)
    jobs=[(f'{t}-0','#ffffff',0,t) for t in GHOST]
    jobs+=[(f'{t}-{k}-{n}',c,n,t) for t in GHOST for k,c in TONES.items() for n in (1,2,3)]
    jobs+=[(f'{k}-4',c,4,'light') for k,c in TONES.items()]
    raw=os.path.join(tempfile.mkdtemp(),'arch.png')
    for name,col,done,theme in jobs:
        arch(col,done,GHOST[theme])
        bpy.context.scene.render.filepath=raw;bpy.ops.render.render(write_still=True)
        image=fade(Image.open(raw))
        image.save(f'{OUT}/{name}.webp',quality=86,method=6)
        image.resize((192,192),Image.LANCZOS).save(f'{OUT}/{name}-s.webp',quality=84,method=6)

if __name__=='__main__':
    main()
