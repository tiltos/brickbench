"""Builds K's apartment for Brickbench, bakes its lighting and exports it.

Run headless:
  blender --background --factory-startup --python build_apartment.py -- preview bake pano export

Stages (any combination, after the "--"):
  preview  quick Cycles still from the game's default camera -> blender/out/preview.png
  bake     lightmap for the static room                      -> public/assets/apartment/lightmap.hdr
  pano     the view out of the window                         -> public/assets/apartment/outside.jpg
  export   the room mesh                                      -> public/assets/apartment/room.glb

Coordinates: everything is authored in the game's own space (centimetres,
Y up, desk top at y = 0, window wall towards -Z) and converted on the way in,
so numbers here match src/themes/brutalist.js one to one.
"""
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'public', 'assets', 'apartment')
TMP = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)
STAGES = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['preview']
random.seed(7)

# ---------------------------------------------------------------- conversion
# game (x, y, z) cm  ->  blender (x, -z, y) m.  A proper rotation, so a turn
# about game Y is the same turn about blender Z.
TO_BL = Matrix(((0.01, 0, 0, 0), (0, 0, -0.01, 0), (0, 0.01, 0, 0), (0, 0, 0, 1)))


def P(x, y, z):
    return Vector((x / 100, -z / 100, y / 100))


FLOOR_Y = -74
X0, X1, ZB, ZF, CEIL = -230, 250, -58, 330, 168
W, D, H = X1 - X0, ZF - ZB, CEIL - FLOOR_Y
CX, CZ, CY = (X0 + X1) / 2, (ZB + ZF) / 2, (CEIL + FLOOR_Y) / 2
WIN = dict(x0=-150, x1=150, y0=6, y1=128)
WT = 28
DESK = dict(w=150, d=75, t=4)

# ---------------------------------------------------------------- scene setup
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
col_room = bpy.data.collections.new('Room')        # static, baked, exported
col_emit = bpy.data.collections.new('Emitters')    # glowing fixtures, exported unbaked
col_live = bpy.data.collections.new('LiveStandIn') # bench etc: built in the game, here only to cast shadow
col_out = bpy.data.collections.new('Outside')      # the city, rendered to a panorama
for c in (col_room, col_emit, col_live, col_out):
    scene.collection.children.link(c)


def material(name, color, rough=0.8, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m


# Flat stand-ins: the game lays photographic textures over these by name.
M = dict(
    concrete=material('concrete', (0.60, 0.65, 0.63), 0.85),
    concrete_dark=material('concrete_dark', (0.36, 0.41, 0.39), 0.9),
    slate=material('slate', (0.085, 0.095, 0.092), 0.35),
    oak=material('oak', (0.46, 0.34, 0.20), 0.6),
    white=material('white', (0.78, 0.79, 0.76), 0.3),
    tan=material('tan', (0.36, 0.30, 0.19), 0.8),
    frame=material('frame', (0.012, 0.014, 0.013), 0.5, 0.7),
    chrome=material('chrome', (0.75, 0.78, 0.78), 0.18, 1.0),
    brass=material('brass', (0.28, 0.22, 0.09), 0.55, 0.6),
    gap=material('gap', (0.03, 0.035, 0.032), 0.9),
    velvet=material('velvet', (0.085, 0.035, 0.10), 0.95),
    sofa=material('sofa', (0.30, 0.28, 0.22), 1.0),
    blanket=material('blanket', (0.25, 0.27, 0.26), 0.95),
    linen=material('linen', (0.68, 0.70, 0.68), 0.95),
    black=material('black', (0.02, 0.02, 0.022), 0.6),
    book_a=material('book_a', (0.62, 0.59, 0.50), 0.85),
    book_b=material('book_b', (0.10, 0.13, 0.15), 0.85),
    book_c=material('book_c', (0.24, 0.17, 0.09), 0.85),
    bottle=material('bottle', (0.55, 0.62, 0.60), 0.1),
    bench=material('bench', (0.20, 0.23, 0.22), 0.45),
    # Emitters. Strengths are in W/m2 and set the whole room's light balance.
    emit_strip=material('emit_strip', (1, 1, 1), emit=(0.86, 1.0, 0.93), strength=42),
    emit_lamp=material('emit_lamp', (1, 1, 1), emit=(1.0, 0.86, 0.66), strength=30),
    emit_lens=material('emit_lens', (1, 1, 1), emit=(0.9, 1.0, 0.96), strength=8),
)


def add(name, bm, mat, coll=col_room, smooth=False):
    """Bakes the game->blender transform into the mesh so objects stay at identity."""
    bm.transform(TO_BL)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(42))
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    me.materials.append(mat)
    return ob


def rot_game(rx=0, ry=0, rz=0):
    return Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X') @ Matrix.Rotation(rz, 4, 'Z')


def box(name, x, y, z, w, h, d, mat, bevel=0.35, rot=None, coll=col_room):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
    b = min(bevel, min(w, h, d) * 0.3)
    if b > 0.02:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=2, affect='EDGES', profile=0.5)
    m = Matrix.Translation((x, y, z))
    if rot is not None:
        m = m @ rot
    bm.transform(m)
    return add(name, bm, mat, coll, smooth=b > 0.02)


def cyl(name, x, y, z, r0, r1, h, mat, seg=28, rot=None, coll=col_room, caps=True):
    """Cone/cylinder along game Y. r0 = top radius, r1 = bottom radius."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, segments=seg, radius1=r1, radius2=r0, depth=h)
    bm.transform(Matrix.Rotation(-math.pi / 2, 4, 'X'))  # bmesh cones run along Z
    m = Matrix.Translation((x, y, z))
    if rot is not None:
        m = m @ rot
    bm.transform(m)
    return add(name, bm, mat, coll, smooth=True)


def rod(name, a, b, r, mat, seg=12, coll=col_room):
    a, b = Vector(a), Vector(b)
    d = b - a
    q = Vector((0, 1, 0)).rotation_difference(d.normalized())
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length)
    bm.transform(Matrix.Rotation(-math.pi / 2, 4, 'X'))
    bm.transform(Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4())
    return add(name, bm, mat, coll, smooth=True)


def blob(name, x, y, z, sx, sy, sz, mat, rot=None, squash=2.6, coll=col_room):
    """A soft cushion: a superellipsoid, so it has flat faces and rounded edges."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=1)
    for v in bm.verts:
        c = v.co
        v.co = Vector([math.copysign(abs(q) ** (2 / squash), q) for q in c])
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    m = Matrix.Translation((x, y, z))
    if rot is not None:
        m = m @ rot
    bm.transform(m)
    return add(name, bm, mat, coll, smooth=True)


# ---------------------------------------------------------------- shell
def build_shell():
    box('floor', CX, FLOOR_Y - 5, CZ, W + 40, 10, D + 60, M['slate'], 0)
    box('ceiling', CX, CEIL + 10, CZ - 10, W + 40, 20, D + 60, M['concrete'], 0)
    # Recessed ceiling panel outline.
    cp = dict(x0=-150, x1=190, z0=40, z1=250)
    for z in (cp['z0'], cp['z1']):
        box('ceil_gap', (cp['x0'] + cp['x1']) / 2, CEIL - 0.1, z, cp['x1'] - cp['x0'], 0.5, 1.4, M['gap'], 0)
    for x in (cp['x0'], cp['x1']):
        box('ceil_gap', x, CEIL - 0.1, (cp['z0'] + cp['z1']) / 2, 1.4, 0.5, cp['z1'] - cp['z0'], M['gap'], 0)

    # Window wall, in four pieces around the opening.
    wz = ZB - WT / 2
    box('wall_win_l', (WIN['x0'] + X0 - 20) / 2, CY, wz, WIN['x0'] - X0 + 20, H, WT, M['concrete'], 0.5)
    box('wall_win_r', (WIN['x1'] + X1 + 20) / 2, CY, wz, X1 + 20 - WIN['x1'], H, WT, M['concrete'], 0.5)
    box('wall_win_b', 0, (WIN['y0'] + FLOOR_Y) / 2, wz, WIN['x1'] - WIN['x0'], WIN['y0'] - FLOOR_Y, WT, M['concrete'], 0.5)
    box('wall_win_t', 0, (CEIL + WIN['y1']) / 2, wz, WIN['x1'] - WIN['x0'], CEIL - WIN['y1'], WT, M['concrete'], 0.5)
    winW, winH, winY = WIN['x1'] - WIN['x0'], WIN['y1'] - WIN['y0'], (WIN['y0'] + WIN['y1']) / 2
    gz = ZB - WT + 5
    box('trim', 0, WIN['y0'] - 1.3, ZB + 0.7, winW + 6, 2.6, 1.4, M['brass'], 0.2)
    for sx in (-1, 1):
        box('trim', sx * (winW / 2 + 1.7), WIN['y0'] + 14, ZB + 0.7, 2.6, 34, 1.4, M['brass'], 0.2)
    for x in (WIN['x0'], -94, 0, 94, WIN['x1']):
        box('mullion', x, winY, gz, 7, winH, 7, M['frame'], 0.3)
    for y in (WIN['y0'], 47, 88, WIN['y1']):
        box('mullion', 0, y, gz, winW, 7, 7, M['frame'], 0.3)

    # Right wall: a thick lining with two book niches cast into it.
    LT = 18
    niches = [dict(z0=66, z1=98, y0=50, y1=84), dict(z0=128, z1=178, y0=44, y1=80)]
    zc = ZB - WT
    books = [M['book_a'], M['book_c'], M['book_b'], M['book_a']]
    for n in niches:
        nw, nz = n['z1'] - n['z0'], (n['z0'] + n['z1']) / 2
        box('wall_r', X1 + LT / 2, CY, (n['z0'] + zc) / 2, LT, H, n['z0'] - zc, M['concrete'], 0.5)
        box('wall_r', X1 + LT / 2, (n['y0'] + FLOOR_Y) / 2, nz, LT, n['y0'] - FLOOR_Y, nw, M['concrete'], 0.5)
        box('wall_r', X1 + LT / 2, (CEIL + n['y1']) / 2, nz, LT, CEIL - n['y1'], nw, M['concrete'], 0.5)
        box('niche_back', X1 + LT + 2, (n['y0'] + n['y1']) / 2, nz, 4, n['y1'] - n['y0'] + 2, nw + 2, M['concrete_dark'], 0)
        bz = n['z0'] + 3
        for i in range(4):
            if bz > n['z1'] - 14:
                break
            bw, bh = 2 + random.random() * 2.4, 16 + random.random() * 8
            box('book', X1 + 7.5, n['y0'] + bh / 2, bz + bw / 2, 11, bh, bw, books[i], 0.15,
                rot=rot_game(rx=0.22) if i == 3 else None)
            bz += bw + 0.3
        box('keepsake', X1 + 8, n['y0'] + 3.5, n['z1'] - 9, 8, 7, 9, M['black'], 0.6)
        zc = n['z1']
    box('wall_r', X1 + LT / 2, CY, (ZF + 20 + zc) / 2, LT, H, ZF - zc + 20, M['concrete'], 0.5)
    for z in (10, 112, 200, 268):
        box('gap_r', X1 - 0.1, CY, z, 0.6, H, 1.2, M['gap'], 0)
    box('gap_r', X1 - 0.1, 104, CZ, 0.6, 1.2, D, M['gap'], 0)

    # Left wall and the wall behind you.
    box('wall_l', X0 - 10, CY, CZ - WT / 2 + 10, 20, H, D + WT + 20, M['concrete'], 0)
    for z in (-10, 76, 252):
        box('gap_l', X0 + 0.1, CY, z, 0.6, H, 1.2, M['gap'], 0)
    box('wall_f', CX, CY, ZF + 10, W + 40, H, 20, M['concrete'], 0)


# ---------------------------------------------------------------- furniture
def build_furniture():
    # Strip light and shelf on the right wall.
    box('strip_body', X1 - 1.5, 100, 26, 3, 50, 7, M['white'], 0.4)
    box('strip_glow', X1 - 3.4, 100, 26, 2.2, 46, 4.6, M['emit_strip'], 0.3, coll=col_emit)
    box('shelf', X1 - 13, 30, 100, 26, 2.4, 62, M['white'], 0.5)
    for i in range(5):
        h, r = 9 + random.random() * 9, 1.8 + random.random() * 1.2
        cyl('bottle', X1 - 10 - random.random() * 8, 31.2 + h / 2, 78 + i * 10, r * 0.7, r, h, M['bottle'], 18)
    # White cube units with tan pads.
    for z, s in ((150, 1.0), (214, 0.92)):
        ry = 0.08 if z > 200 else -0.04
        box('cube', X1 - 44, FLOOR_Y + 23 * s + 2, z, 54 * s, 46 * s, 52 * s, M['white'], 3.2, rot=rot_game(ry=ry))
        box('cube_pad', X1 - 60, FLOOR_Y + 36 * s, z, 30 * s, 9 * s, 53.4 * s, M['tan'], 1.2, rot=rot_game(ry=ry))

    # Bed alcove with chamfered corners.
    AL = dict(z0=96, z1=236, top=118)
    alZ, alW = (AL['z0'] + AL['z1']) / 2, AL['z1'] - AL['z0']
    box('alcove_back', X0 + 0.4, (AL['top'] + FLOOR_Y) / 2, alZ, 0.8, AL['top'] - FLOOR_Y, alW, M['concrete_dark'], 0)
    for z in (AL['z0'] - 8, AL['z1'] + 8):
        box('alcove', X0 + 6.5, (AL['top'] - 14 + FLOOR_Y) / 2, z, 13, AL['top'] - FLOOR_Y - 14, 16, M['concrete'], 0.5)
    box('alcove', X0 + 6.5, AL['top'] + 8, alZ, 13, 16, alW - 24, M['concrete'], 0.5)
    for s in (-1, 1):
        box('alcove', X0 + 6.5, AL['top'] - 2, alZ + s * (alW / 2 + 1), 13, 16, 36, M['concrete'], 0.5,
            rot=rot_game(rx=s * math.pi / 4))
    for z in (AL['z0'] + 4, AL['z1'] - 4):
        box('alcove_rail', X0 + 1.2, 6, z, 1.6, 62, 2.4, M['chrome'], 0.3)

    # Bed: platform, mattress, pillows. The blanket is simulated separately.
    bedX = X0 + 82
    box('bed_base', bedX, FLOOR_Y + 6, alZ, 160, 12, 150, M['oak'], 0.6)
    box('mattress', bedX - 4, FLOOR_Y + 20, alZ, 146, 16, 122, M['linen'], 3.5)
    for dz in (-30, 30):
        blob('pillow', X0 + 30, FLOOR_Y + 33.5, alZ + dz, 17, 6.5, 27, M['linen'], rot=rot_game(ry=dz * 0.004), squash=3.2)

    # Bedside drawers, reading light, strip light.
    bz = AL['z1'] + 44
    box('drawers', X0 + 20, FLOOR_Y + 23, bz, 36, 46, 42, M['oak'], 0.5)
    for y in (14, 30):
        box('drawer_gap', X0 + 38.05, FLOOR_Y + y, bz, 0.4, 0.8, 38, M['gap'], 0)
    box('drawer_top', X0 + 30, FLOOR_Y + 48, bz, 34, 3, 40, M['white'], 0.8)
    box('strip_body', X0 + 1.5, 52, bz + 2, 3, 5, 42, M['white'], 0.4)
    box('strip_glow', X0 + 3.2, 52, bz + 2, 2, 3.4, 38, M['emit_strip'], 0.3, coll=col_emit)
    rod('lamp_arm', (X0 + 2, 20, bz - 14), (X0 + 20, 16, bz - 12), 0.5, M['frame'], 10)
    box('lamp_glow', X0 + 22, 15.4, bz - 12, 9, 1, 4, M['emit_lamp'], 0.2, coll=col_emit)

    # Shelving by the window.
    shX, shZ = X0 + 13, 20
    box('shelf_base', shX, FLOOR_Y + 24, shZ, 26, 48, 84, M['oak'], 0.5)
    for y in (16, 32):
        box('drawer_gap', shX + 13.05, FLOOR_Y + y, shZ, 0.4, 0.8, 80, M['gap'], 0)
    cols = [M['book_a'], M['book_b'], M['book_c'], M['white'], M['black']]
    for y in (-2, 26, 54):
        box('shelf_board', shX - 1, y, shZ, 24, 2, 84, M['oak'], 0.3)
        bz2 = shZ - 38
        n = 3 + int(random.random() * 5)
        for i in range(n):
            bw, bh = 2 + random.random() * 2.6, 15 + random.random() * 8
            flat = random.random() > 0.8
            box('book', shX, y + 1 + (bw if flat else bh) / 2, bz2 + (10 if flat else bw / 2), 15,
                bw if flat else bh, 20 if flat else bw, random.choice(cols), 0.15,
                rot=rot_game(rx=-0.2) if (not flat and i == n - 1) else None)
            bz2 += (21 if flat else bw) + 0.3

    # Sofa.
    sx = 30
    box('sofa_base', sx, FLOOR_Y + 13, ZF - 46, 214, 22, 84, M['sofa'], 4)
    box('sofa_back', sx, FLOOR_Y + 44, ZF - 13, 214, 52, 22, M['sofa'], 6)
    for i in range(3):
        blob('sofa_seat', sx + (i - 1) * 70, FLOOR_Y + 31, ZF - 52, 34, 9, 36, M['sofa'], squash=4)
        blob('sofa_cush', sx + (i - 1) * 70, FLOOR_Y + 60, ZF - 30, 34, 21, 10, M['sofa'], rot=rot_game(rx=-0.12), squash=3.5)

    # Ceiling rail and projector arm.
    railZ = 26
    box('rail', 10, CEIL - 2.5, railZ, 380, 5, 9, M['frame'], 0.4)
    box('rail', 60, CEIL - 2.5, railZ + 80, 9, 5, 170, M['frame'], 0.4)
    car = (-34, CEIL - 9, railZ)
    box('carriage', *car, 24, 9, 16, M['black'], 0.8)
    elbow, head = (car[0] + 34, CEIL - 26, railZ - 6), (-18, 122, 8)
    rod('arm', car, elbow, 1.6, M['frame'])
    rod('arm', elbow, head, 1.3, M['frame'])
    blob('arm_joint', *elbow, 2.4, 2.4, 2.4, M['frame'], squash=2)
    box('proj_head', *head, 17, 7, 11, M['white'], 1.2)
    for dx in (-4.5, 4.5):
        cyl('proj_lens', head[0] + dx, head[1] - 3.8, head[2], 1.8, 1.8, 0.8, M['emit_lens'], 20, coll=col_emit)

    # The chair, pushed aside.
    cm = Matrix.Translation((-122, FLOOR_Y, 44)) @ Matrix.Rotation(0.85, 4, 'Y')

    def at(*p):
        return tuple(cm @ Vector(p))

    blob('chair_seat', *at(0, 46, 0), 24, 5.5, 23, M['velvet'], rot=Matrix.Rotation(0.85, 4, 'Y'), squash=3.4)
    blob('chair_back', *at(0, 78, -21), 23, 22, 5, M['velvet'], rot=Matrix.Rotation(0.85, 4, 'Y') @ Matrix.Rotation(-0.14, 4, 'X'), squash=3.4)
    for s in (-1, 1):
        x = s * 25
        for a, b in (((x, 0, 20), (x, 62, 16)), ((x, 62, 16), (x, 64, -20)), ((x, 64, -20), (x, 0, -22)), ((x, 1.2, 20), (x, 1.2, -22))):
            rod('chair_frame', at(*a), at(*b), 1.2, M['chrome'])
        for p in ((x, 62, 16), (x, 64, -20)):
            blob('chair_joint', *at(*p), 1.2, 1.2, 1.2, M['chrome'], squash=2)
        box('chair_arm', *at(x, 64.4, -2), 4.4, 2, 26, M['black'], 0.7, rot=Matrix.Rotation(0.85, 4, 'Y'))
    for a, b in (((-25, 42, 14), (25, 42, 14)), ((-25, 42, -16), (25, 42, -16)), ((-25, 64, -20), (25, 64, -20))):
        rod('chair_frame', at(*a), at(*b), 1.1, M['chrome'])
    return AL, bedX, alZ


def build_blanket(bedX, alZ):
    """Drops an oversized sheet on the bed with cloth physics so it rucks up for real."""
    sizeX, sizeZ = 132, 150
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=84, y_segments=96, size=0.5)
    bmesh.ops.scale(bm, vec=(sizeX, sizeZ, 1), verts=bm.verts)
    bm.transform(Matrix.Rotation(math.pi / 2, 4, 'X'))  # lie flat in game space (XZ plane)
    bm.transform(Matrix.Translation((bedX + 16, FLOOR_Y + 44, alZ + 3)) @ Matrix.Rotation(0.13, 4, 'Y'))
    for v in bm.verts:
        v.co.y += math.sin(v.co.x * 0.11) * 1.2 + math.sin(v.co.z * 0.09 + 1) * 1.2
    ob = add('blanket', bm, M['blanket'], smooth=True)
    for name in ('bed_base', 'mattress'):
        for o in col_room.objects:
            if o.name.startswith(name) or o.name.startswith('pillow'):
                c = o.modifiers.new('col', 'COLLISION')
                o.collision.thickness_outer = 0.012
                o.collision.cloth_friction = 18
    # The floor catches whatever slides off the edge.
    cloth = ob.modifiers.new('cloth', 'CLOTH').settings
    cloth.quality = 8
    cloth.mass = 0.25
    cloth.tension_stiffness = cloth.compression_stiffness = 12
    cloth.shear_stiffness = 4
    cloth.bending_stiffness = 0.6
    cloth.shrink_min = -0.14  # the sheet grows 14%, which is what makes it bunch
    ob.modifiers['cloth'].collision_settings.distance_min = 0.008
    ob.modifiers['cloth'].collision_settings.use_self_collision = True
    ob.modifiers['cloth'].collision_settings.self_distance_min = 0.006
    floor = next(o for o in col_room.objects if o.name == 'floor')
    floor.modifiers.new('col', 'COLLISION')
    scene.frame_start, scene.frame_end = 1, 46
    for f in range(1, 47):
        scene.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    bpy.data.meshes.remove(old)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    sol = ob.modifiers.new('solid', 'SOLIDIFY')
    sol.thickness = 0.012
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = sub.render_levels = 1
    for o in col_room.objects:
        for m in [m for m in o.modifiers if m.type == 'COLLISION']:
            o.modifiers.remove(m)
    scene.frame_set(1)


def build_live_standins():
    """The bench is built live in the game; this copy only shades the floor in the bake."""
    box('bench_top', 0, -DESK['t'] / 2, 0, DESK['w'], DESK['t'], DESK['d'], M['bench'], 0.3, coll=col_live)
    legH = -FLOOR_Y - DESK['t'] - 1
    for sx in (-1, 1):
        for sz in (-1, 1):
            cyl('bench_leg', sx * (DESK['w'] / 2 - 5), -DESK['t'] - 1 - legH / 2, sz * (DESK['d'] / 2 - 5), 1.5, 1.5, legH, M['chrome'], 14, coll=col_live)


# ---------------------------------------------------------------- lights
def build_lights():
    # The projector head is the room's one hard source; it also lights the bench in the game.
    d = bpy.data.lights.new('projector', 'SPOT')
    d.energy = 120
    d.color = (0.91, 0.96, 0.94)
    d.spot_size = math.radians(72)
    d.spot_blend = 0.85
    d.shadow_soft_size = 0.05
    ob = bpy.data.objects.new('projector', d)
    scene.collection.objects.link(ob)
    ob.location = P(-18, 117, 8)
    aim = P(0, 0, 3) - ob.location
    ob.rotation_euler = aim.to_track_quat('-Z', 'Y').to_euler()


# ---------------------------------------------------------------- outside
def window_image(name, seed):
    rng = np.random.default_rng(seed)
    w, h = 256, 512
    px = np.zeros((h, w, 4), dtype=np.float32)
    px[..., 3] = 1
    lit = np.array([(0.80, 0.92, 0.84), (0.66, 0.88, 0.84), (0.94, 0.88, 0.59), (0.59, 0.78, 0.92), (0.88, 0.94, 0.90)])
    for y in range(10, h - 12, 32):
        for x in range(8, w - 20, 32):
            r = rng.random()
            if r > 0.72:
                c = lit[rng.integers(len(lit))] * (0.35 + rng.random() * 0.65)
                wd = 20 if r > 0.9 else 9 + int(rng.integers(2)) * 11
                px[y:y + 15, x + 1:x + 1 + wd, :3] = c
                px[y:y + 15, x + 10:x + 12, :3] *= 0.5
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def facade_material(name, seed):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.035, 0.04, 0.05, 1)
    b.inputs['Roughness'].default_value = 0.8
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = window_image(name, seed)
    tex.interpolation = 'Closest'
    nt.links.new(tex.outputs['Color'], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 3.0
    return m


def world_uv(ob, su, sv):
    """Box-projects UVs in world metres so textures keep one real-world size."""
    me = ob.data
    uv = me.uv_layers.new(name='UVMap') if not me.uv_layers else me.uv_layers[0]
    for poly in me.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if ax == 2:
                uv.data[li].uv = (co.x / su, co.y / su)
            elif ax == 0:
                uv.data[li].uv = (co.y / su, co.z / sv)
            else:
                uv.data[li].uv = (co.x / su, co.z / sv)


def build_outside():
    mats = [facade_material(f'facade{i}', i + 1) for i in range(3)]
    rnd = random.Random(11)

    def block(x, z, w, d, top):
        bottom = -30000
        ob = box('block', x, (top + bottom) / 2, z, w, top - bottom, d, rnd.choice(mats), 0, coll=col_out)
        world_uv(ob, 15.0, 32.0)
        return dict(x=x, z=z, w=w, d=d, top=top)

    near = block(1500, -5600, 5200, 2600, 9000)
    left = block(-5200, -8200, 3800, 3000, 14000)
    block(-9500, -4200, 3200, 3200, 5200)
    block(6800, -9500, 4200, 3200, 16000)
    for _ in range(26):
        depth = 11000 + rnd.random() * 34000
        block((rnd.random() - 0.5) * (30000 + depth), -depth, 2600 + rnd.random() * 3600, 2600 + rnd.random() * 2400, -4000 + rnd.random() * 22000)

    # Advertising: generic signage, not the film's brands.
    def glow(name, color, strength):
        return material(name, (0, 0, 0), emit=color, strength=strength)

    font = None
    for f in ('YuGothB.ttc', 'meiryob.ttc', 'msgothic.ttc'):
        path = os.path.join('C:\\Windows\\Fonts', f)
        if os.path.exists(path):
            try:
                font = bpy.data.fonts.load(path)
                break
            except Exception:
                pass

    def sign(text, color, x, y, z, height, vertical=False, strength=22, latin=None):
        body = text if font else (latin or 'NEON')
        cu = bpy.data.curves.new('sign', 'FONT')
        cu.body = '\n'.join(body) if vertical else body
        if font:
            cu.font = font
        cu.align_x, cu.align_y = 'CENTER', 'CENTER'
        cu.size = height / 100 / (len(body) if vertical else 1) * (0.9 if vertical else 1)
        cu.space_line = 1.0
        cu.extrude = 0.05
        ob = bpy.data.objects.new('sign', cu)
        col_out.objects.link(ob)
        ob.location = P(x, y, z)
        ob.rotation_euler = (math.pi / 2, 0, 0)
        ob.data.materials.append(glow('sign_' + body, color, strength))
        wchars = 1 if vertical else len(body)
        bw = height * (0.62 if vertical else 0.95 * wchars) + height * 0.25
        bh = height * 1.2
        box('sign_back', x, y, z - 12, bw, bh, 8, material('sign_back', (0.01, 0.01, 0.012)), 0, coll=col_out)

    faceZ = near['z'] + near['d'] / 2 + 30
    sign('夢', (1.0, 0.25, 0.75), -300, 500, faceZ, 560, latin='DREAM')
    sign('ホテル', (1.0, 0.16, 0.12), 400, 900, faceZ, 950, vertical=True, latin='HOTEL')
    sign('BAR', (1.0, 0.78, 0.22), 2300, -300, faceZ, 240)
    sign('電気', (0.3, 0.9, 1.0), left['x'] + 900, 3200, left['z'] + left['d'] / 2 + 30, 840, vertical=True, latin='ELEC')
    # Hologram hoarding: a soft pink-violet panel.
    m = bpy.data.materials.new('holo')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    wave = nt.nodes.new('ShaderNodeTexNoise')
    wave.inputs['Scale'].default_value = 0.22
    wave.inputs['Detail'].default_value = 3
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.55, 0.12, 0.8, 1)
    ramp.color_ramp.elements[1].color = (0.25, 0.3, 1.0, 1)
    nt.links.new(wave.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 2.0
    box('holo', -300, 1500, faceZ - 10, 1500, 1100, 6, m, 0, coll=col_out)

    # Sky and haze.
    world = bpy.data.worlds.new('dusk')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes['Background']
    hdr = os.path.join(ROOT, 'public', 'assets', 'hdr', 'overcast_soil_puresky.hdr')
    if os.path.exists(hdr):
        env = nt.nodes.new('ShaderNodeTexEnvironment')
        env.image = bpy.data.images.load(hdr)
        mix = nt.nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Fac'].default_value = 1
        mix.inputs['Color2'].default_value = (0.20, 0.30, 0.72, 1)
        nt.links.new(env.outputs['Color'], mix.inputs['Color1'])
        nt.links.new(mix.outputs['Color'], bg.inputs['Color'])
        bg.inputs['Strength'].default_value = 1.1
    else:
        bg.inputs['Color'].default_value = (0.05, 0.08, 0.2, 1)
        bg.inputs['Strength'].default_value = 1.0

    fog = box('fog', 0, 3000, -30000, 160000, 70000, 110000, bpy.data.materials.new('fog'), 0, coll=col_out)
    fm = fog.data.materials[0]
    fm.use_nodes = True
    nt = fm.node_tree
    nt.nodes.remove(nt.nodes['Principled BSDF'])
    vol = nt.nodes.new('ShaderNodeVolumeScatter')
    vol.inputs['Color'].default_value = (0.6, 0.72, 1.0, 1)
    vol.inputs['Density'].default_value = 0.003
    vol.inputs['Anisotropy'].default_value = 0.35
    nt.links.new(vol.outputs['Volume'], nt.nodes['Material Output'].inputs['Volume'])
    return fog


# ---------------------------------------------------------------- render setup
USE_GPU = [True]


def guarded(fn):
    """Runs a render or bake on the GPU, falling back to the CPU if video memory runs out."""
    try:
        return fn()
    except RuntimeError as e:
        if not USE_GPU[0] or 'memory' not in str(e).lower():
            raise
        print('GPU out of memory, retrying on CPU')
        USE_GPU[0] = False
        scene.cycles.device = 'CPU'
        return fn()


def setup_cycles(samples):
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    if USE_GPU[0]:
        try:
            prefs.compute_device_type = 'OPTIX'
            prefs.get_devices()
            for dev in prefs.devices:
                dev.use = dev.type == 'OPTIX'
            scene.cycles.device = 'GPU'
        except Exception as e:
            print('GPU unavailable, using CPU:', e)
            USE_GPU[0] = False
    if not USE_GPU[0]:
        scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    # Denoise on the CPU: it keeps video memory free when the desktop is busy.
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    if hasattr(scene.cycles, 'denoising_use_gpu'):
        scene.cycles.denoising_use_gpu = False
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 6
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'


def stage_preview():
    setup_cycles(96)
    cam = bpy.data.cameras.new('cam')
    cam.sensor_fit = 'VERTICAL'
    cam.angle_y = math.radians(46)
    ob = bpy.data.objects.new('cam', cam)
    scene.collection.objects.link(ob)
    scene.camera = ob
    scene.render.resolution_x, scene.render.resolution_y = 1280, 800
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = 1.0
    for name, eye, target in PREVIEW_VIEWS:
        ob.location = P(*eye)
        ob.rotation_euler = (P(*target) - ob.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(TMP, name + '.png')
        guarded(lambda: bpy.ops.render.render(write_still=True))
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = 0


def join_room():
    """Collapses the static room into one mesh with two UV sets: tiling and lightmap."""
    bpy.ops.object.select_all(action='DESELECT')
    obs = list(col_room.objects)
    dg = bpy.context.evaluated_depsgraph_get()
    for o in obs:  # apply the blanket's modifiers
        if o.modifiers:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
            o.modifiers.clear()
            o.data = me
    for o in obs:
        world_uv(o, 2.4, 2.4)
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    room = bpy.context.view_layer.objects.active
    room.name = room.data.name = 'Room'
    lm = room.data.uv_layers.new(name='Lightmap')
    room.data.uv_layers.active = lm
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0025, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return room


def stage_bake(room, fog):
    setup_cycles(768)
    fog.hide_render = True
    SIZE = 3072
    img = bpy.data.images.new('lightmap', SIZE, SIZE, alpha=False, float_buffer=True)
    for slot in room.material_slots:
        nt = slot.material.node_tree
        node = nt.nodes.new('ShaderNodeTexImage')
        node.image = img
        nt.nodes.active = node
    room.data.uv_layers.active = room.data.uv_layers['Lightmap']
    bpy.ops.object.select_all(action='DESELECT')
    room.select_set(True)
    bpy.context.view_layer.objects.active = room
    bk = scene.render.bake
    bk.use_pass_direct = bk.use_pass_indirect = True
    bk.use_pass_color = False
    bk.margin = 10
    bk.use_clear = True
    guarded(lambda: bpy.ops.object.bake(type='DIFFUSE'))
    raw = os.path.join(TMP, 'lightmap_raw.exr')
    img.filepath_raw = raw
    img.file_format = 'OPEN_EXR'
    img.save()

    # Denoise through the compositor, then write Radiance HDR for the game.
    scene.use_nodes = True
    nt = scene.node_tree
    nt.nodes.clear()
    src = nt.nodes.new('CompositorNodeImage')
    src.image = bpy.data.images.load(raw)
    dn = nt.nodes.new('CompositorNodeDenoise')
    out = nt.nodes.new('CompositorNodeComposite')
    nt.links.new(src.outputs['Image'], dn.inputs['Image'])
    nt.links.new(dn.outputs['Image'], out.inputs['Image'])
    if scene.camera is None:
        cam = bpy.data.objects.new('bakecam', bpy.data.cameras.new('bakecam'))
        scene.collection.objects.link(cam)
        scene.camera = cam
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'HDR'
    scene.render.filepath = os.path.join(OUT, 'lightmap.hdr')
    scene.cycles.samples = 1
    bpy.ops.render.render(write_still=True)
    scene.use_nodes = False
    fog.hide_render = False
    for slot in room.material_slots:
        nt = slot.material.node_tree
        for n in [n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image == img]:
            nt.nodes.remove(n)


def stage_pano(fog):
    """Half-sphere panorama of the city from the bench, room hidden."""
    setup_cycles(160)
    for c in (col_room, col_emit, col_live):
        for o in c.objects:
            o.hide_render = True
    for o in scene.collection.objects:
        if o.type == 'LIGHT':
            o.hide_render = True
    cam = bpy.data.cameras.new('pano')
    cam.type = 'PANO'
    pano = cam if hasattr(cam, 'panorama_type') else cam.cycles  # moved onto Camera in newer Blenders
    pano.panorama_type = 'EQUIRECTANGULAR'
    pano.longitude_min, pano.longitude_max = -math.pi / 2, math.pi / 2
    pano.latitude_min, pano.latitude_max = -math.radians(60), math.radians(60)
    cam.clip_end = 5000
    ob = bpy.data.objects.new('pano', cam)
    scene.collection.objects.link(ob)
    ob.location = P(0, 30, 0)
    # Aim the panorama's centre straight out of the window (game -Z = blender +Y).
    ob.rotation_euler = (Vector((0, 1, 0))).to_track_quat('-Z', 'Z').to_euler()
    scene.camera = ob
    scene.render.resolution_x, scene.render.resolution_y = 4608, 3072
    scene.render.resolution_percentage = 100
    scene.cycles.volume_bounces = 1
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = 0.6
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 92
    scene.render.filepath = os.path.join(OUT, 'outside.jpg')
    guarded(lambda: bpy.ops.render.render(write_still=True))
    for c in (col_room, col_emit, col_live):
        for o in c.objects:
            o.hide_render = False


def stage_export(room):
    bpy.ops.object.select_all(action='DESELECT')
    room.select_set(True)
    for o in col_emit.objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = room
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, 'room.glb'), export_format='GLB', use_selection=True,
        export_apply=True, export_yup=True, export_texcoords=True, export_normals=True,
        export_materials='EXPORT', export_cameras=False, export_lights=False,
    )


# The room's actual layout lives in its own file and replaces the build_* functions above.
PREVIEW_VIEWS = ()
with open(os.path.join(HERE, 'apartment_layout.py'), encoding='utf-8') as fh:
    exec(compile(fh.read(), 'apartment_layout.py', 'exec'))

# ---------------------------------------------------------------- main
build_shell()
AL, bedX, alZ = build_furniture()
build_blanket(bedX, alZ)
build_live_standins()
build_lights()
fog = build_outside()
print('BUILD ok: room objects', len(col_room.objects))

if 'preview' in STAGES:
    stage_preview()
    print('STAGE preview done')
room = None
if 'bake' in STAGES or 'export' in STAGES:
    room = join_room()
    print('JOIN ok: faces', len(room.data.polygons))
if 'bake' in STAGES:
    stage_bake(room, fog)
    print('STAGE bake done')
if 'pano' in STAGES:
    stage_pano(fog)
    print('STAGE pano done')
if 'export' in STAGES:
    stage_export(room)
    print('STAGE export done')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(TMP, 'apartment.blend'))
print('ALL done')
