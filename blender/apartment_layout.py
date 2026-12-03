# The apartment's layout, after the film stills and the production floor plan.
# Executed inside build_apartment.py, so it shares that script's helpers
# (box, cyl, rod, blob, M, P, material, ...) and replaces its build_* functions.
#
# Orientation, in game space: the window wall is at -Z, so facing it, +X is the
# right-hand wall (niches, stools, sofa bay) and -X the left (bed, bookshelf).
# Behind you (+Z) are the kitchen doorway and the corridor to the front door.

WINX, WY0, WY1 = 165, 2, 132          # window opening: x in [-165, 165], y in [2, 132]
WTHICK = 34                            # depth of the window recess
BAY = 55                               # how far the sofa bay steps out
KIT = dict(x0=-5, x1=155, z0=ZF + 20, z1=ZF + 300, top=150)
COR = dict(x0=-150, x1=-50, z0=ZF + 20, z1=ZF + 270, top=150)

M.update(
    concrete=material('concrete', (0.56, 0.63, 0.58), 0.8),          # smooth pale grey-green panels
    concrete_dark=material('concrete_dark', (0.30, 0.36, 0.34), 0.9),
    dado=material('dado', (0.10, 0.16, 0.20), 0.7),                  # painted band round the window
    winframe=material('winframe', (0.060, 0.058, 0.040), 0.5, 0.5),  # bronze-olive
    mattress=material('mattress', (0.22, 0.25, 0.25), 0.9),
    tile=material('tile', (0.62, 0.56, 0.42), 0.35),                 # kitchen: beige glazed tile
    tile_dark=material('tile_dark', (0.20, 0.19, 0.15), 0.6),
    appliance=material('appliance', (0.58, 0.58, 0.52), 0.35),
    door=material('door', (0.14, 0.17, 0.16), 0.6),
    steel=material('steel', (0.5, 0.5, 0.5), 0.3, 1.0),
    emit_strip=material('emit_strip', (1, 1, 1), emit=(1.0, 0.93, 0.80), strength=9),
    emit_kitchen=material('emit_kitchen', (1, 1, 1), emit=(1.0, 0.80, 0.46), strength=34),
    emit_kitchen_win=material('emit_kitchen_win', (1, 1, 1), emit=(1.0, 0.90, 0.62), strength=22),
)

PREVIEW_VIEWS = (
    ('preview_window', (0, 62, 210), (0, 48, -58)),       # the film's master shot
    ('preview_right', (-160, 60, 60), (240, 20, 150)),    # niches, stools, sofa bay
    ('preview_back', (-40, 62, -30), (10, 30, 330)),      # bed, kitchen door, corridor
)


def wall(axis, fixed, a0, a1, thick, sign, holes=(), mat='concrete', y0=FLOOR_Y, y1=CEIL, name='wall'):
    """A wall slab with rectangular openings. axis 'x': at x = fixed, running along z."""
    def piece(u0, u1, v0, v1):
        if u1 - u0 < 0.05 or v1 - v0 < 0.05:
            return
        c = fixed + sign * thick / 2
        if axis == 'x':
            box(name, c, (v0 + v1) / 2, (u0 + u1) / 2, thick, v1 - v0, u1 - u0, M[mat], 0.4)
        else:
            box(name, (u0 + u1) / 2, (v0 + v1) / 2, c, u1 - u0, v1 - v0, thick, M[mat], 0.4)
    # Openings that share a span are stacked one above another in the same strip.
    spans = {}
    for h0, h1, hy0, hy1 in holes:
        spans.setdefault((h0, h1), []).append((hy0, hy1))
    u = a0
    for (h0, h1), ys in sorted(spans.items()):
        piece(u, h0, y0, y1)
        v = y0
        for hy0, hy1 in sorted(ys):
            piece(h0, h1, v, hy0)
            v = hy1
        piece(h0, h1, v, y1)
        u = h1
    piece(u, a1, y0, y1)


def fixture(x, y, z, facing, vertical=True, mat='emit_strip', L=58, Wd=18):
    """Frosted light panel in a dark frame. `facing` is the direction it shines."""
    h, w = (L, Wd) if vertical else (Wd, L)
    dx = {'+x': 1, '-x': -1}.get(facing, 0)
    dz = {'+z': 1, '-z': -1}.get(facing, 0)
    if dx:
        box('fixture', x + dx * 2.2, y, z, 4.4, h + 5, w + 5, M['frame'], 0.5)
        box('fixture_glow', x + dx * 4.6, y, z, 1.2, h, w, M[mat], 0.3, coll=col_emit)
    else:
        box('fixture', x, y, z + dz * 2.2, w + 5, h + 5, 4.4, M['frame'], 0.5)
        box('fixture_glow', x, y, z + dz * 4.6, w, h, 1.2, M[mat], 0.3, coll=col_emit)


def book_stack(x, z, n, seed):
    r = random.Random(seed)
    y = FLOOR_Y
    cols = [M['book_a'], M['book_b'], M['book_c'], M['tan'], M['white']]
    for _ in range(n):
        h = 2 + r.random() * 2.6
        box('book', x + (r.random() - 0.5) * 2, y + h / 2, z + (r.random() - 0.5) * 2, 15 + r.random() * 5, h, 21 + r.random() * 4,
            r.choice(cols), 0.15, rot=rot_game(ry=(r.random() - 0.5) * 0.5))
        y += h


def build_shell():
    xr = X1 + BAY + 20
    box('floor', (X0 + xr) / 2 - 10, FLOOR_Y - 5, CZ, xr - X0 + 20, 10, D + 80, M['slate'], 0)
    box('ceiling', (X0 + xr) / 2 - 10, CEIL + 10, CZ, xr - X0 + 20, 20, D + 80, M['concrete'], 0)
    # Coved junction between walls and ceiling.
    box('cove', CX, CEIL, ZB, W + 60, 15, 15, M['concrete'], 0, rot=rot_game(rx=math.pi / 4))
    box('cove', CX, CEIL, ZF, W + 60, 15, 15, M['concrete'], 0, rot=rot_game(rx=math.pi / 4))
    box('cove', X0, CEIL, CZ, 15, 15, D, M['concrete'], 0, rot=rot_game(rz=math.pi / 4))
    box('cove', X1, CEIL, (ZB + 140) / 2, 15, 15, 140 - ZB, M['concrete'], 0, rot=rot_game(rz=math.pi / 4))
    # Ceiling panel outline.
    cp = dict(x0=-150, x1=190, z0=40, z1=250)
    for z in (cp['z0'], cp['z1']):
        box('ceil_gap', (cp['x0'] + cp['x1']) / 2, CEIL - 0.1, z, cp['x1'] - cp['x0'], 0.5, 1.4, M['gap'], 0)
    for x in (cp['x0'], cp['x1']):
        box('ceil_gap', x, CEIL - 0.1, (cp['z0'] + cp['z1']) / 2, 1.4, 0.5, cp['z1'] - cp['z0'], M['gap'], 0)

    # ---- window wall ----
    wall('z', ZB, X0 - 20, xr, WTHICK, -1, holes=[(-WINX, WINX, WY0, WY1)])
    # Stepped surround: a shallow rebate proud of the wall, then the painted band.
    for sx in (-1, 1):
        box('surround', sx * (WINX + 7), (WY0 + WY1) / 2 + 4, ZB + 2, 14, WY1 - WY0 + 22, 4, M['concrete'], 0.6)
        box('dado', sx * (WINX + 7), 14, ZB + 2.6, 15, 52, 5, M['dado'], 0.5)
    box('surround', 0, WY1 + 9, ZB + 2, 2 * WINX + 28, 14, 4, M['concrete'], 0.6)
    box('dado', 0, -15, ZB + 2.6, 2 * WINX + 29, 30, 5, M['dado'], 0.5)
    box('sill', 0, WY0 - 1.5, ZB - WTHICK / 2 + 2, 2 * WINX, 3, WTHICK + 6, M['dado'], 0.5)
    for sx in (-1, 1):  # painted lower reveals
        box('dado', sx * (WINX - 0.4), 21, ZB - WTHICK / 2, 0.8, 38, WTHICK - 2, M['dado'], 0)
    # Frame: narrow outer lights with four panes, wide middle lights with three rows.
    gz = ZB - WTHICK + 8
    fw = 6
    winH, winY = WY1 - WY0, (WY0 + WY1) / 2
    for x in (-WINX + fw / 2, -110, 0, 110, WINX - fw / 2):
        box('mullion', x, winY, gz, fw, winH, 8, M['winframe'], 0.3)
    for y in (WY0 + fw / 2, WY1 - fw / 2):
        box('mullion', 0, y, gz, 2 * WINX, fw, 8, M['winframe'], 0.3)
    for sx in (-1, 1):
        for y in (34.5, 67, 99.5):
            box('mullion', sx * 137.5, y, gz, 55, fw - 1, 8, M['winframe'], 0.3)
        for y in (50, 91):
            box('mullion', sx * 55, y, gz, 110, fw - 1, 8, M['winframe'], 0.3)
        # Bottom middle panes are hoppers: a second, inset frame.
        hx, hy0, hy1 = sx * 55, WY0 + fw + 4, 50 - fw - 1
        for y in (hy0, hy1):
            box('hopper', hx, y, gz + 2, 92, 3.2, 5, M['winframe'], 0.3)
        for dx in (-46, 46):
            box('hopper', hx + dx, (hy0 + hy1) / 2, gz + 2, 3.2, hy1 - hy0, 5, M['winframe'], 0.3)

    # ---- right wall: niches, then the bay that holds the sofa ----
    LT = 18
    niches = [(40, 76, 62, 92), (84, 120, 62, 92), (40, 76, 22, 52)]
    wall('x', X1, ZB - WTHICK, 140, LT, 1, holes=niches)
    books = [M['book_a'], M['book_c'], M['book_b'], M['white']]
    for i, (z0, z1, y0, y1) in enumerate(niches):
        box('niche_back', X1 + LT + 2, (y0 + y1) / 2, (z0 + z1) / 2, 4, y1 - y0 + 2, z1 - z0 + 2, M['concrete_dark'], 0)
        bz = z0 + 3
        for j in range(3 - i % 2):
            bw, bh = 2 + random.random() * 2.4, 14 + random.random() * 9
            box('book', X1 + 7.5, y0 + bh / 2, bz + bw / 2, 11, bh, bw, books[(i + j) % 4], 0.15,
                rot=rot_game(rx=0.2) if j == 2 else None)
            bz += bw + 0.3
        box('keepsake', X1 + 8, y0 + 3, z1 - 8, 8, 6, 8, M['black'], 0.8)
    # 45-degree facet out to the bay, then the bay's back wall.
    box('wall', X1 + BAY / 2 + 6.4, CY, 140 + BAY / 2 - 6.4, LT, H, BAY * math.sqrt(2) + 6, M['concrete'], 0.4, rot=rot_game(ry=math.pi / 4))
    wall('x', X1 + BAY, 140 + BAY, ZF + 20, LT, 1)
    box('cove', X1 + BAY, CEIL, (140 + BAY + ZF) / 2, 15, 15, ZF - 140 - BAY, M['concrete'], 0, rot=rot_game(rz=math.pi / 4))

    # ---- left wall ----
    wall('x', X0, ZB - WTHICK, ZF + 20, 20, -1)
    for z in (-10, 76, 252):
        box('gap_l', X0 + 0.1, CY, z, 0.6, H, 1.2, M['gap'], 0)
    for z in (20, 132):
        box('gap_r', X1 - 0.1, CY, z, 0.6, H, 1.2, M['gap'], 0)

    # ---- the wall behind you: corridor opening and kitchen doorway ----
    wall('z', ZF, X0 - 20, xr, 20, 1, holes=[(COR['x0'], COR['x1'], FLOOR_Y, COR['top']), (40, 110, FLOOR_Y, 128)])
    for x in (40, 110):  # door jambs
        box('jamb', x, (128 + FLOOR_Y) / 2, ZF + 1, 5, 128 - FLOOR_Y, 24, M['concrete'], 0.8)
    box('jamb', 75, 130, ZF + 1, 75, 5, 24, M['concrete'], 0.8)
    box('panel', 22, 44, ZF - 1, 9, 12, 2, material('panel', (0.03, 0.18, 0.12), 0.4), 0.6)  # wall console
    box('panel_glow', 22, 44, ZF - 2.2, 6.5, 9, 0.6, material('emit_panel', (0, 0, 0), emit=(0.2, 1.0, 0.6), strength=3), 0.2, coll=col_emit)

    # Corridor to the front door.
    c = COR
    ccx, ccz = (c['x0'] + c['x1']) / 2, (c['z0'] + c['z1']) / 2
    box('floor_c', ccx, FLOOR_Y - 5, ccz, c['x1'] - c['x0'] + 40, 10, c['z1'] - c['z0'] + 20, M['slate'], 0)
    box('ceil_c', ccx, c['top'] + 8, ccz, c['x1'] - c['x0'] + 40, 16, c['z1'] - c['z0'] + 20, M['concrete'], 0)
    wall('x', c['x0'], c['z0'], c['z1'], 14, -1, y1=c['top'])
    wall('x', c['x1'], c['z0'], c['z1'], 14, 1, y1=c['top'])
    wall('z', c['z1'], c['x0'] - 14, c['x1'] + 14, 14, 1, y1=c['top'])
    box('door', ccx, (118 + FLOOR_Y) / 2, c['z1'] - 2, 78, 118 - FLOOR_Y, 4, M['door'], 0.8)
    box('door_frame', ccx, 121, c['z1'] - 2, 90, 6, 6, M['concrete_dark'], 0.6)
    for sx in (-1, 1):
        box('door_frame', ccx + sx * 42, (118 + FLOOR_Y) / 2, c['z1'] - 2, 6, 118 - FLOOR_Y, 6, M['concrete_dark'], 0.6)
    fixture(c['x1'], 96, ccz - 30, '-x', vertical=False)


def build_kitchen():
    kc = KIT
    kx, kz = (kc['x0'] + kc['x1']) / 2, (kc['z0'] + kc['z1']) / 2
    kw, kd = kc['x1'] - kc['x0'], kc['z1'] - kc['z0']
    box('floor_k', kx, FLOOR_Y - 5, kz, kw + 40, 10, kd + 20, M['slate'], 0)
    box('ceil_k', kx, kc['top'] + 8, kz, kw + 40, 16, kd + 20, M['tile_dark'], 0)
    wall('x', kc['x0'], kc['z0'], kc['z1'], 12, -1, mat='tile', y1=kc['top'])
    wall('x', kc['x1'], kc['z0'], kc['z1'], 12, 1, mat='tile', y1=kc['top'])
    # End wall with the barred window that floods the galley.
    wall('z', kc['z1'], kc['x0'] - 12, kc['x1'] + 12, 12, 1, holes=[(42, 108, 12, 128)], mat='tile', y1=kc['top'])
    box('k_window', 75, 70, kc['z1'] + 10, 70, 120, 1, M['emit_kitchen_win'], 0, coll=col_emit)
    for i in range(9):
        cyl('k_bar', 46 + i * 7.25, 70, kc['z1'] + 3, 0.7, 0.7, 116, M['frame'], 8)
    for y in (40, 70, 100):
        box('k_bar', 75, y, kc['z1'] + 3, 66, 1.2, 1.2, M['frame'], 0)
    # Counters down both sides, appliance fronts, wall units, and the light under them.
    for sx, x0, x1 in ((-1, kc['x0'], kc['x0'] + 46), (1, kc['x1'] - 44, kc['x1'])):
        cxk = (x0 + x1) / 2
        face = x1 if sx < 0 else x0
        box('counter', cxk, FLOOR_Y + 43, kz + 6, x1 - x0, 86, kd - 30, M['tile'], 1.0)
        for i in range(4):
            box('k_front', face - sx * 0.6, FLOOR_Y + 40, kc['z0'] + 44 + i * 60, 2, 56, 50, M['appliance'], 3.0)
        box('k_upper', cxk - sx * 4, 118, kz + 6, x1 - x0 - 8, 56, kd - 30, M['appliance'], 2.4)
        for i in range(4):
            box('k_door', face - sx * 8.4, 118, kc['z0'] + 44 + i * 60, 2, 48, 52, M['appliance'], 4.0)
        box('k_hood', cxk - sx * 2, 84, kz + 6, x1 - x0 - 4, 12, kd - 30, M['tile'], 1.5, rot=rot_game(rz=sx * 0.5))
        box('k_strip', face - sx * 14, 80.5, kz + 6, 5, 2, kd - 70, M['emit_kitchen'], 0.4, coll=col_emit)
    box('k_sink', kc['x0'] + 23, FLOOR_Y + 86.4, kz + 40, 34, 1, 56, M['steel'], 0.4)
    box('k_hob', kc['x1'] - 22, FLOOR_Y + 86.6, kz - 30, 34, 1.4, 50, M['black'], 0.4)
    for i, (dz, r, h) in enumerate(((-90, 7, 11), (-72, 5, 8), (60, 6, 14))):
        cyl('k_pot', kc['x1'] - 22, FLOOR_Y + 86 + h / 2, kz + dz, r, r, h, M['steel'], 24)


def build_furniture():
    # ---- lights ----
    fixture(X1, 104, 4, '-x', vertical=True)
    fixture(X1 + BAY, 104, 262, '-x', vertical=False)
    fixture(X0, 112, 20, '+x', vertical=False)
    fixture(X0, 96, 284, '+x', vertical=False)
    fixture(-8, 98, ZF, '-z', vertical=False)

    # ---- right wall: shelf with bottles, two stools ----
    box('shelf', X1 - 12, 30, 102, 24, 2.4, 40, M['white'], 0.6)
    for i in range(4):
        h, r = 10 + random.random() * 9, 1.8 + random.random() * 1.2
        cyl('bottle', X1 - 9 - random.random() * 8, 31.2 + h / 2, 88 + i * 9, r * 0.7, r, h, M['bottle'], 18)
    for z, s in ((56, 1.0), (116, 0.94)):
        box('stool', X1 - 32, FLOOR_Y + 19 * s, z, 46 * s, 38 * s, 46 * s, M['white'], 3.6, rot=rot_game(ry=0.05 if z > 100 else -0.03))
        box('stool_pad', X1 - 32, FLOOR_Y + 41 * s, z, 42 * s, 7 * s, 42 * s, M['tan'], 2.4, rot=rot_game(ry=0.05 if z > 100 else -0.03))

    # ---- sofa in the bay, and the low table in front of it ----
    sx = X1 + BAY
    box('sofa_base', sx - 44, FLOOR_Y + 13, 262, 86, 22, 136, M['sofa'], 4)
    box('sofa_back', sx - 11, FLOOR_Y + 42, 262, 22, 50, 136, M['sofa'], 6)
    for dz in (-33, 33):
        blob('sofa_seat', sx - 50, FLOOR_Y + 30, 262 + dz, 36, 9, 32, M['sofa'], squash=4)
        blob('sofa_cush', sx - 22, FLOOR_Y + 58, 262 + dz, 10, 21, 32, M['sofa'], rot=rot_game(rz=0.12), squash=3.5)
    for dz in (-74, 74):
        box('sofa_arm', sx - 44, FLOOR_Y + 26, 262 + dz, 86, 48, 14, M['sofa'], 5)
    box('low_table', 168, FLOOR_Y + 15, 250, 46, 30, 66, M['white'], 5)
    blob('ashtray', 166, FLOOR_Y + 33, 244, 7, 3.2, 7, M['black'], squash=2.4)

    # ---- bed alcove on the left wall ----
    AL = dict(z0=96, z1=236, top=118)
    alZ, alW = (AL['z0'] + AL['z1']) / 2, AL['z1'] - AL['z0']
    box('alcove_back', X0 + 0.4, (AL['top'] + FLOOR_Y) / 2, alZ, 0.8, AL['top'] - FLOOR_Y, alW, M['concrete_dark'], 0)
    for z in (AL['z0'] - 8, AL['z1'] + 8):
        box('alcove', X0 + 6.5, (AL['top'] - 14 + FLOOR_Y) / 2, z, 13, AL['top'] - FLOOR_Y - 14, 16, M['concrete'], 0.5)
    box('alcove', X0 + 6.5, AL['top'] + 8, alZ, 13, 16, alW - 24, M['concrete'], 0.5)
    for s in (-1, 1):
        box('alcove', X0 + 6.5, AL['top'] - 2, alZ + s * (alW / 2 + 1), 13, 16, 36, M['concrete'], 0.5, rot=rot_game(rx=s * math.pi / 4))
    for i in range(3):  # padded headboard
        box('headboard', X0 + 4, FLOOR_Y + 46 + i * 25, alZ, 6, 22, alW - 26, M['tan'], 2.6)
    # Low platform with white drawer fronts.
    bedX = X0 + 82
    box('bed_base', bedX, FLOOR_Y + 10, alZ, 160, 20, 136, M['white'], 2.5)
    for i in range(3):
        box('bed_drawer', bedX - 50 + i * 50, FLOOR_Y + 10, alZ - 68.4, 44, 13, 1.6, M['linen'], 1.6)
    for dz in (-34, 34):
        box('bed_drawer', bedX + 80.4, FLOOR_Y + 10, alZ + dz, 1.6, 13, 58, M['linen'], 1.6)
    box('mattress', bedX - 4, FLOOR_Y + 27, alZ, 148, 14, 124, M['mattress'], 3.5)
    for dz in (-30, 30):
        blob('pillow', X0 + 32, FLOOR_Y + 39.5, alZ + dz, 17, 6.5, 27, M['linen'], rot=rot_game(ry=dz * 0.004), squash=3.2)
    # Bedside cube with its reading light.
    bz = AL['z1'] + 44
    box('bedside', X0 + 26, FLOOR_Y + 21, bz, 42, 42, 44, M['white'], 3.2)
    box('bedside_pad', X0 + 26, FLOOR_Y + 44, bz, 38, 5, 40, M['linen'], 2)
    rod('lamp_arm', (X0 + 2, 26, bz - 6), (X0 + 22, 22, bz - 4), 0.5, M['frame'], 10)
    box('lamp_head', X0 + 26, 22, bz - 4, 13, 1.6, 5, M['frame'], 0.4)
    box('lamp_glow', X0 + 26, 20.9, bz - 4, 11, 0.6, 3.6, M['emit_lamp'], 0.2, coll=col_emit)

    # ---- bookshelf by the window, and the piles that no longer fit on it ----
    shX, shZ = X0 + 13, 20
    box('shelf_base', shX, FLOOR_Y + 22, shZ, 26, 44, 84, M['white'], 2.4)
    for dz in (-21, 21):
        box('shelf_drawer', shX + 13.4, FLOOR_Y + 22, shZ + dz, 1.4, 30, 36, M['linen'], 1.6)
    cols = [M['book_a'], M['book_b'], M['book_c'], M['white'], M['tan']]
    for y in (-8, 22, 52, 82):
        box('shelf_board', shX - 1, y, shZ, 24, 2, 84, M['white'], 0.4)
        bz2 = shZ - 39
        while bz2 < shZ + 30:
            bw, bh = 2 + random.random() * 2.6, 14 + random.random() * 9
            lean = random.random() > 0.88
            box('book', shX, y + 1 + bh / 2, bz2 + bw / 2, 15, bh, bw, random.choice(cols), 0.15, rot=rot_game(rx=-0.18) if lean else None)
            bz2 += bw + (3.5 if lean else 0.3)
    for sx2 in (-1, 1):
        box('shelf_side', shX - 1, 38, shZ + sx2 * 43, 24, 96, 2, M['white'], 0.4)
    for i, (x, z, n) in enumerate(((X0 + 52, 66, 9), (X0 + 44, 84, 14), (X0 + 68, 80, 6), (-20, ZF - 22, 12), (2, ZF - 18, 7))):
        book_stack(x, z, n, 40 + i)

    # ---- ceiling rail and projector arm ----
    railZ = 26
    box('rail', 10, CEIL - 2.5, railZ, 380, 5, 9, M['frame'], 0.4)
    box('rail', 60, CEIL - 2.5, railZ + 90, 9, 5, 190, M['frame'], 0.4)
    car = (-34, CEIL - 9, railZ)
    box('carriage', *car, 24, 9, 16, M['black'], 0.8)
    elbow, head = (car[0] + 34, CEIL - 26, railZ - 6), (-18, 122, 8)
    rod('arm', car, elbow, 1.6, M['frame'])
    rod('arm', elbow, head, 1.3, M['frame'])
    blob('arm_joint', *elbow, 2.4, 2.4, 2.4, M['frame'], squash=2)
    box('proj_head', *head, 17, 7, 11, M['white'], 1.2)
    for dx in (-4.5, 4.5):
        cyl('proj_lens', head[0] + dx, head[1] - 3.8, head[2], 1.8, 1.8, 0.8, M['emit_lens'], 20, coll=col_emit)

    # ---- the chair, pushed back from the table ----
    turn = Matrix.Rotation(0.5, 4, 'Y')
    cm = Matrix.Translation((-116, FLOOR_Y, 62)) @ turn

    def at(*p):
        return tuple(cm @ Vector(p))

    blob('chair_seat', *at(0, 46, 0), 24, 5.5, 23, M['velvet'], rot=turn, squash=3.4)
    blob('chair_back', *at(0, 80, -21), 23, 23, 5, M['velvet'], rot=turn @ Matrix.Rotation(-0.14, 4, 'X'), squash=3.8)
    for s in (-1, 1):
        x = s * 25
        for a, b in (((x, 0, 20), (x, 62, 16)), ((x, 62, 16), (x, 64, -20)), ((x, 64, -20), (x, 0, -22)), ((x, 1.2, 20), (x, 1.2, -22))):
            rod('chair_frame', at(*a), at(*b), 1.2, M['chrome'])
        for p in ((x, 62, 16), (x, 64, -20)):
            blob('chair_joint', *at(*p), 1.2, 1.2, 1.2, M['chrome'], squash=2)
        box('chair_arm', *at(x, 64.4, -2), 4.4, 2, 26, M['black'], 0.7, rot=turn)
    for a, b in (((-25, 42, 14), (25, 42, 14)), ((-25, 42, -16), (25, 42, -16)), ((-25, 64, -20), (25, 64, -20))):
        rod('chair_frame', at(*a), at(*b), 1.1, M['chrome'])

    build_kitchen()
    return AL, bedX, alZ


def window_image(name, seed):
    """Facade of the block opposite: big lit rooms in warm yellow and teal."""
    rng = np.random.default_rng(seed)
    w, h = 256, 512
    px = np.zeros((h, w, 4), dtype=np.float32)
    px[..., 3] = 1
    lit = np.array([(1.0, 0.72, 0.30), (0.42, 0.85, 0.78), (0.95, 0.90, 0.70), (1.0, 0.55, 0.22), (0.55, 0.80, 0.90)])
    for y in range(8, h - 14, 32):
        x = 6
        while x < w - 30:
            ww = 22 + int(rng.integers(3)) * 4
            if rng.random() > 0.58:
                c = lit[rng.integers(len(lit))] * (0.3 + rng.random() * 0.7)
                px[y:y + 18, x:x + ww, :3] = c
                # Mullions, a blind, something standing in the room.
                px[y:y + 18, x + ww // 2:x + ww // 2 + 1, :3] *= 0.35
                if rng.random() > 0.5:
                    px[y + 11:y + 18, x:x + ww, :3] *= 0.55
                if rng.random() > 0.6:
                    sx = x + 3 + int(rng.integers(max(1, ww - 8)))
                    px[y + 2:y + 12, sx:sx + 3, :3] *= 0.3
            x += ww + 6 + int(rng.integers(3)) * 2
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def build_outside():
    mats = [facade_material(f'facade{i}', i + 1) for i in range(3)]
    rnd = random.Random(11)

    def block(x, z, w, d, top):
        bottom = -30000
        ob = box('block', x, (top + bottom) / 2, z, w, top - bottom, d, rnd.choice(mats), 0, coll=col_out)
        world_uv(ob, 21.0, 50.0)
        return dict(x=x, z=z, w=w, d=d, top=top)

    # The block across the light well is close enough to see into its rooms.
    block(300, -4300, 7000, 2600, 12000)
    block(-6500, -5200, 3800, 3000, 16000)
    block(7200, -5600, 4200, 3200, 15000)
    for _ in range(18):
        depth = 9000 + rnd.random() * 30000
        block((rnd.random() - 0.5) * (30000 + depth), -depth, 2600 + rnd.random() * 3600, 2600 + rnd.random() * 2400, 2000 + rnd.random() * 22000)

    world = bpy.data.worlds.new('dusk')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.10, 0.20, 0.22, 1)
    bg.inputs['Strength'].default_value = 0.9

    fog = box('fog', 0, 3000, -30000, 160000, 70000, 110000, bpy.data.materials.new('fog'), 0, coll=col_out)
    fm = fog.data.materials[0]
    fm.use_nodes = True
    nt = fm.node_tree
    nt.nodes.remove(nt.nodes['Principled BSDF'])
    vol = nt.nodes.new('ShaderNodeVolumeScatter')
    vol.inputs['Color'].default_value = (0.62, 0.86, 0.80, 1)
    vol.inputs['Density'].default_value = 0.011
    vol.inputs['Anisotropy'].default_value = 0.3
    nt.links.new(vol.outputs['Volume'], nt.nodes['Material Output'].inputs['Volume'])
    return fog
