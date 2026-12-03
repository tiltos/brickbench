import * as THREE from 'three';
import { FLOOR_Y } from '../constants.js';
import { makeBricks, brickMats, U, HP, FLOOR } from './brickKit.js';
import { makeKit, benchSun } from './kit.js';

// The study as a brick diorama around the bench. Same layout as study.js (desk
// against the back wall, window to the left, shelf of books to the right), but
// every surface is voxelised into studded bricks and plates.
//
// Scale: scenery bricks are play bricks at 5x (4 cm stud, 4.8 cm course). The
// pencils are built at half that, and the garden behind the window is a
// micro-scale model: the same bricks at 20x, with a wall of 40x sky behind it.
const UP = 2;             // pencil stud pitch, cm
const UG = 16;            // garden stud pitch
const US = 32;            // sky stud pitch

export function buildBrickStudy() {
  const k = makeKit(4);
  const { group, add, solid, rnd } = k;
  const br = makeBricks(rnd);
  const { fill, xf, frame } = br;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const UP_Y = V(0, 1, 0), ONE = V(1, 1, 1);

  // The plan, snapped to the 4 cm stud grid and the 4.8 cm course grid.
  const X0 = -260, X1 = 260, ZB = -40, ZF = 292, CEIL = FLOOR + 58 * 4.8;
  const WT = 16, LT = 8;                          // back wall (deep enough for a window reveal), other walls
  const WIN = { x0: -144, x1: -68, y0: 12.8, y1: 113.6 };   // the glazed opening, inside the frame
  const SHELF = { x0: -12, x1: 84, top: 46.4 };

  const C = {
    wall: ['#c9cec2', '#c3c8bc', '#cfd4c8'],
    side: ['#d2ccbd', '#ccc6b7', '#d8d2c3'],
    floor: ['#b79f80', '#af9778', '#bfa788', '#b39a7a'],
    wood: ['#d4b88e', '#ccb086', '#dabf96'],
    white: ['#efece4', '#e9e6de'],
    steel: ['#26282c', '#222428'],
    oak: '#2a2019',
    shade: ['#27433a', '#2b4a40'],
    ceramic: '#e9e2d0', pot: ['#b96a45', '#b2633f'], soil: '#3a2a1e', leaf: ['#3f6b3a', '#47773f', '#376033'],
    books: ['#7a2e2a', '#23485c', '#c9a24a', '#3d5a45', '#d8cfbd', '#1f2430', '#8a5a3a', '#5b3a5e', '#b4532a', '#2f6f78'],
    pencils: ['#e0b02a', '#c43b2f', '#2f6fb0', '#2e8a55', '#e0b02a'], tip: '#d8b98c',
    grass: ['#7fb24a', '#76a944', '#88ba52'],
    hills: [['#5f9a45', '#578f3f', '#68a44c'], ['#4f8a52', '#48804b', '#57935a'], ['#6f9f96', '#67968d', '#78a89f']],
    trunk: '#6b4a2c', roof: ['#b4532a', '#aa4c25'],
  };
  const WARM = '#fff1d0';

  // A wall slab with rectangular openings (see brickApartment.js).
  // axis 'x': the slab spans x in [f0, f1] and runs along z; holes are [a0, a1, y0, y1].
  const wall = (axis, f0, f1, a0, a1, holes, col, o = {}) => {
    const y0 = o.y0 ?? FLOOR, y1 = o.y1 ?? CEIL;
    const piece = (u0, u1, v0, v1) => {
      if (u1 - u0 < 1 || v1 - v0 < 1) return;
      const opt = { studs: 'none', ...o };
      if (axis === 'x') fill(f0, f1, v0, v1, u0, u1, col, opt);
      else fill(u0, u1, v0, v1, f0, f1, col, opt);
    };
    let u = a0;
    for (const [h0, h1, hy0, hy1] of [...holes].sort((a, b) => a[0] - b[0])) {
      piece(u, h0, y0, y1);
      piece(h0, h1, y0, hy0);
      piece(h0, h1, hy1, y1);
      u = h1;
    }
    piece(u, a1, y0, y1);
  };

  // A local frame whose y = FLOOR plane passes through `pos`, so fills inside it
  // stay on the plate grid however the frame is turned.
  const pose = (pos, quat, ox = 0, oz = 0) =>
    new THREE.Matrix4().compose(pos, quat, ONE).multiply(new THREE.Matrix4().makeTranslation(ox, -FLOOR, oz));
  const turn = (rx, ry, rz, order = 'XYZ') => new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, order));
  // A one-stud column of bricks centred on the line from a to b (arms, pencils).
  const strut = (a, b, col, o = {}) => {
    const u = o.u || U, dir = b.clone().sub(a), len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP_Y, dir.normalize());
    xf(pose(a, q, -u / 2, -u / 2), () => fill(0, u, FLOOR, FLOOR + len, 0, u, col, { studs: 'none', ...o }));
  };

  // ================= shell =================
  br.at('shell');
  fill(X0, X1, FLOOR - HP, FLOOR, ZB, ZF, C.floor, { plates: true, wide: true, studs: 'all', vary: 0.09 });
  fill(X0, X1, CEIL, CEIL + HP, ZB, ZF, C.white, { plates: true, wide: true, studs: 'none' });
  // Only the room side of each wall is ever seen. The back wall is two bricks
  // deep so the window sits in a reveal.
  const hole = [WIN.x0 - U, WIN.x1 + U, WIN.y0 - 4.8, WIN.y1 + 4.8];
  wall('z', ZB - WT, ZB, X0 - LT, X1 + LT, [hole], C.wall, { face: 'hi' });
  wall('x', X0 - LT, X0, ZB, ZF, [], C.side);
  wall('x', X1, X1 + LT, ZB, ZF, [], C.side);
  wall('z', ZF, ZF + LT, X0 - LT, X1 + LT, [], C.side);
  // Skirting, one stud proud of the walls.
  fill(X0, X1, FLOOR, FLOOR + 9.6, ZB, ZB + U, C.white);
  fill(X0, X1, FLOOR, FLOOR + 9.6, ZF - U, ZF, C.white);
  for (const x of [X0, X1 - U]) fill(x, x + U, FLOOR, FLOOR + 9.6, ZB + U, ZF - U, C.white);

  // ---- window: white frame standing a stud proud of the wall, cross bars, sill ----
  const fz0 = ZB - U, fz1 = ZB + U, wo = { studs: 'none', vary: 0.03 };
  fill(hole[0], WIN.x0, hole[2], hole[3], fz0, fz1, C.white, wo);
  fill(WIN.x1, hole[1], hole[2], hole[3], fz0, fz1, C.white, wo);
  fill(WIN.x0, WIN.x1, hole[2], WIN.y0, fz0, fz1, C.white, wo);
  fill(WIN.x0, WIN.x1, WIN.y1, hole[3], fz0, fz1, C.white, wo);
  const mx = (WIN.x0 + WIN.x1) / 2, barY = 70.4;
  fill(mx - U / 2, mx + U / 2, WIN.y0, WIN.y1, fz0, ZB, C.white, wo);
  fill(WIN.x0, mx - U / 2, barY, barY + 4.8, fz0, ZB, C.white, wo);
  fill(mx + U / 2, WIN.x1, barY, barY + 4.8, fz0, ZB, C.white, wo);
  fill(hole[0] - U, hole[1] + U, hole[2] - HP, hole[2], ZB, ZB + 2 * U, C.white, { plates: true, studs: 'all' });

  // ================= on the back wall =================
  br.at('furn');
  // ---- shelf on two steel brackets ----
  const sz0 = ZB, sz1 = ZB + 16;
  fill(SHELF.x0, SHELF.x1, SHELF.top - 2 * HP, SHELF.top, sz0, sz1, C.wood, { plates: true, wide: true, studs: 'top' });
  for (const x of [SHELF.x0 + 8, SHELF.x1 - 12]) {
    fill(x, x + U, SHELF.top - 8 * HP, SHELF.top - 2 * HP, sz0, sz0 + U, C.steel, { studs: 'none' });
    fill(x, x + U, SHELF.top - 3 * HP, SHELF.top - 2 * HP, sz0 + U, sz1 - U, C.steel, { plates: true, studs: 'none' });
  }
  // A row of upright books, one stud thick each, and the last one fallen against them.
  let bx = SHELF.x0 + U;
  for (let i = 0; i < 12; i++) {
    const hgt = (3 + Math.floor(rnd() * 3)) * 4.8, deep = rnd() < 0.25 ? 8 : 12;
    fill(bx, bx + U, SHELF.top, SHELF.top + hgt, sz0, sz0 + deep, C.books[i % C.books.length], { studs: 'none', vary: 0.04 });
    bx += U;
  }
  const lean = 0.2, leanH = 19.2;
  xf(pose(V(bx + leanH * Math.sin(lean) + 0.1, SHELF.top, sz0), turn(0, 0, lean)), () =>
    fill(0, U, FLOOR, FLOOR + leanH, 0, 12, C.books[5], { studs: 'none' }));
  // Three more lying flat.
  for (let i = 0, y = SHELF.top; i < 3; i++, y += 2 * HP) {
    xf(frame(58, sz0 + 12, (rnd() - 0.5) * 0.3), () =>
      fill(-8, i === 2 ? 4 : 8, y, y + 2 * HP, -8, 4, C.books[(i * 3 + 2) % C.books.length], { plates: true, studs: i === 2 ? 'top' : 'none' }));
  }
  // Pot plant: leaves are studded plates fanned out from the pot. The ones
  // that point at the wall stand steeper so they stay in front of it.
  const potX = 76, potZ = sz0 + 8, potTop = SHELF.top + 9.6;
  fill(potX - U, potX + U, SHELF.top, potTop, potZ - U, potZ + U, C.pot, { studs: 'none' });
  fill(potX - U, potX + U, potTop, potTop + HP, potZ - U, potZ + U, C.soil, { plates: true, studs: 'none' });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rnd() * 0.4, back = Math.cos(a) < 0.1;
    const tilt = back ? 1.1 + rnd() * 0.3 : 0.25 + rnd() * 0.8;
    const len = (back ? 2 : 2 + Math.floor(rnd() * 3)) * U;
    xf(pose(V(potX, potTop + 1, potZ), turn(-tilt, a, 0, 'YXZ'), -U / 2, 0), () =>
      fill(0, U, FLOOR, FLOOR + HP, 0, len, C.leaf, { plates: true, studs: 'all', vary: 0.1 }));
  }

  // ---- framed print: a small landscape mosaic of 1-wide plates, seen edge on ----
  const AX = -40, AY = 56, AW = 5, AH = 21;
  const ridgeA = [5, 6, 7, 6, 4], ridgeB = [10, 9, 8, 10, 11];
  const art = (c, r) => {
    if (r < ridgeA[c]) return '#3d5a45';
    if (r < ridgeB[c]) return '#2f6f78';
    if ((c === 1 || c === 2) && r >= 13 && r <= 16) return '#c9a24a';
    return r >= 17 ? '#9fb8c0' : '#d8cfbd';
  };
  for (let r = 0; r < AH; r++) {
    for (let c = 0, e; c < AW; c = e) {
      for (e = c + 1; e < AW && art(e, r) === art(c, r);) e++;
      fill(AX + c * U, AX + e * U, AY + r * HP, AY + (r + 1) * HP, ZB, ZB + U, art(c, r), { plates: true, studs: 'none', vary: 0.03 });
    }
  }
  const ax1 = AX + AW * U, ay1 = AY + AH * HP, fo = { studs: 'none', vary: 0.03 };
  fill(AX - U, ax1 + U, AY - 4.8, AY, ZB, ZB + U, C.oak, fo);
  fill(AX - U, ax1 + U, ay1, ay1 + 4.8, ZB, ZB + U, C.oak, fo);
  fill(AX - U, AX, AY, ay1, ZB, ZB + U, C.oak, fo);
  fill(ax1, ax1 + U, AY, ay1, ZB, ZB + U, C.oak, fo);

  // ================= the bench =================
  br.at('desk');
  fill(-76, 76, -6.4, -HP, -40, 40, C.wood, { studs: 'none', solid: true });
  fill(-76, 76, -HP, 0, -40, 40, C.wood, { plates: true, wide: true, studs: 'none' });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) fill(sx * 64, sx * 72, FLOOR, -6.4, sz * 28, sz * 36, C.steel, { studs: 'none' });
    fill(sx * 68, sx * 72, -11.2, -6.4, -28, 28, C.steel, { studs: 'none' });
  }
  fill(-64, 64, -11.2, -6.4, -36, -32, C.steel, { studs: 'none' });

  // ---- desk lamp: plate base, two-part arm, green shade with a glowing brick inside ----
  const lampBase = V(-58, 0, -26), elbow = V(-66, 27, -27), headPos = V(-41, 40, -17), lampTarget = V(-14, 0, 2);
  fill(-64, -52, 0, HP, -32, -20, C.steel, { plates: true, studs: 'all' });
  solid(lampBase.x, HP / 2, lampBase.z, 12, HP, 12);
  strut(V(lampBase.x, HP, lampBase.z), elbow, C.steel);
  strut(elbow, headPos, C.steel);
  // The shade is built mouth-first along the beam, studs pointing back up the arm.
  const beam = lampTarget.clone().sub(headPos).normalize();
  const mouth = headPos.clone().addScaledVector(beam, 6);
  xf(pose(mouth, new THREE.Quaternion().setFromUnitVectors(UP_Y, beam.clone().negate())), () => {
    const F = FLOOR, so = { studs: 'none', vary: 0.04 };
    for (const z of [-8, 4]) fill(-8, 8, F, F + 4.8, z, z + U, C.shade, so);
    for (const x of [-8, 4]) fill(x, x + U, F, F + 4.8, -4, 4, C.shade, so);
    fill(-4, 4, F + HP, F + 2 * HP, -4, 4, WARM, { plates: true, studs: 'none', mat: 'glow', gain: 2.2 });
    fill(-4, 4, F + 4.8, F + 9.6, -4, 4, C.shade, { vary: 0.04 });
  });

  // ---- mug of pencils (half-scale bricks for the pencils and the handle) ----
  const mug = V(60, 0, -24), mugH = 9.6;
  fill(mug.x - U, mug.x + U, 0, mugH, mug.z - U, mug.z + U, C.ceramic, { studs: 'none' });
  for (const y of [2.4, 6.4]) fill(mug.x + U, mug.x + 2 * U, y, y + 0.8, mug.z - UP, mug.z + UP, C.ceramic, { u: UP, plates: true, studs: 'none' });
  fill(mug.x + U + UP, mug.x + 2 * U, 3.2, 6.4, mug.z - UP, mug.z + UP, C.ceramic, { u: UP, studs: 'none' });
  solid(mug.x, mugH / 2, mug.z, 8, mugH, 8);
  C.pencils.forEach((col, i, arr) => {
    const a = (i / arr.length) * Math.PI * 2 + 0.4, cx = Math.cos(a), cz = Math.sin(a);
    const foot = V(mug.x + cx * 1.6, 3, mug.z + cz * 1.6), end = V(mug.x + cx * 4.4, 17.4, mug.z + cz * 4.4);
    strut(foot, end, col, { u: UP, vary: 0.04 });
    strut(end, end.clone().addScaledVector(end.clone().sub(foot).normalize(), 1.6), C.tip, { u: UP, plates: true, studs: 'top' });
  });

  // ---- book stack: white pages under a coloured cover, each a little askew ----
  let by = 0;
  for (const [x0, x1, z0, z1, col, rot] of [[-12, 12, -8, 8, '#23485c', 0.12], [-12, 8, -8, 8, '#b4532a', -0.08], [-8, 8, -8, 4, '#d8cfbd', 0.2]]) {
    xf(frame(-12, -28, rot), () => {
      fill(x0, x1, by, by + HP, z0, z1, C.white, { plates: true, wide: true, studs: 'none' });
      fill(x0, x1, by + HP, by + 2 * HP, z0, z1, col, { plates: true, wide: true, studs: 'none' });
    });
    by += 2 * HP;
  }
  solid(-12, by / 2, -28, 24, by, 16);

  // ---- sketch pad: a sheet of white plates with a dark binding strip ----
  xf(frame(62, 14, -0.22), () => {
    fill(-8, 8, 0, HP, -12, -8, '#2b2d33', { plates: true, studs: 'all' });
    fill(-8, 8, 0, HP, -8, 8, '#f4f2ec', { plates: true, wide: true, studs: 'none', vary: 0.02 });
  });
  solid(62, HP / 2, 12, 16, HP, 20);

  // ================= the garden outside, in micro-scale =================
  br.at('garden');
  const G = FLOOR - 19.2, GX0 = -1280, GX1 = 640, CG = 4.8 * (UG / U); // lawn level, extent, garden course
  fill(GX0, GX1, G - HP * (UG / U), G, -480, ZB - WT - 8, C.grass, { u: UG, plates: true, wide: true, studs: 'all', vary: 0.12 });
  // Three ridges of stepped hills, paler with distance.
  [[-280, 44, 18, 0.5, 0.011], [-340, 92, 30, 2.1, 0.007], [-400, 150, 44, 4.0, 0.0045]].forEach(([z, base, amp, ph, f], i) => {
    for (let x = GX0; x < GX1; x += 4 * UG) {
      const hgt = Math.max(1, Math.round((base + amp * Math.sin(x * f + ph) + (rnd() - 0.5) * 12) / CG)) * CG;
      fill(x, x + 4 * UG, G, G + hgt, z - 2 * UG, z, C.hills[i], { u: UG, vary: 0.1 });
    }
  });
  // Trees and a cottage on the lawn in front of them.
  const go = { u: UG, vary: 0.1 };
  for (const [x, z] of [[-992, -224], [-848, -192], [-720, -240], [-592, -208], [-480, -176], [-208, -224], [-112, -192], [16, -240], [160, -208], [336, -224]]) {
    fill(x, x + UG, G, G + 2 * CG, z, z + UG, C.trunk, { ...go, studs: 'none' });
    fill(x - UG, x + 2 * UG, G + 2 * CG, G + 4 * CG, z - UG, z + 2 * UG, C.hills[1], go);
    fill(x, x + UG, G + 4 * CG, G + 5 * CG, z, z + UG, C.hills[0], go);
  }
  fill(-384, -288, G, G + 3 * CG, -256, -192, C.white, { ...go, studs: 'none' });
  fill(-400, -272, G + 3 * CG, G + 4 * CG, -272, -176, C.roof, go);
  fill(-384, -288, G + 4 * CG, G + 5 * CG, -240, -208, C.roof, go);
  // The sky is a wall of big glowing bricks, pale at the horizon, with a few clouds in front.
  const skyLo = new THREE.Color('#eef3f0'), skyHi = new THREE.Color('#8fbfe6'), CS = 4.8 * (US / U), SKY_N = 17;
  for (let c = 0; c < SKY_N; c++) {
    const y = FLOOR - CS + c * CS, t = Math.min(1, c / 9);
    fill(GX0, GX1, y, y + CS, -544, -480, `#${skyLo.clone().lerp(skyHi, t).getHexString()}`, { u: US, studs: 'none', mat: 'glow', gain: 1.2, vary: 0.04 });
  }
  for (const [x, y, w] of [[-432, 124, 128], [-304, 172, 96], [-688, 162, 160], [-160, 140, 96], [-960, 128, 128], [96, 156, 128], [-560, 258, 160], [-240, 300, 128]]) {
    const co = { u: UG, studs: 'none', mat: 'glow', gain: 1.5, vary: 0.03 };
    fill(x, x + w, y, y + CG, -480, -448, '#ffffff', co);
    fill(x + 2 * UG, x + w - 2 * UG, y + CG, y + 2 * CG, -480, -448, '#ffffff', co);
  }

  // ---------- materials: the play bricks' plastic, tinted per instance ----------
  const stats = br.build(group, brickMats(), new Set(['furn', 'desk']));
  group.userData.brickStats = stats;

  // ---------- glazing: the one surface that is not a brick ----------
  add(
    new THREE.PlaneGeometry(WIN.x1 - WIN.x0, WIN.y1 - WIN.y0),
    new THREE.MeshPhysicalMaterial({ color: '#dfeaf2', transparent: true, opacity: 0.08, roughness: 0.04, depthWrite: false }),
    mx, (WIN.y0 + WIN.y1) / 2, ZB - U / 2, { cast: false, receive: false },
  ).renderOrder = 5;

  // Physics for the wall behind the desk (desk and floor belong to the bench itself).
  solid(0, (CEIL + FLOOR_Y) / 2, ZB - 5, X1 - X0, CEIL - FLOOR_Y, 10);

  // ---------- light ----------
  // Daylight from over the left shoulder is the one shadow caster; the walls do
  // not cast, so it reaches the bench as it does in the original study.
  group.add(new THREE.HemisphereLight('#dfe9f5', '#6b5440', 0.45));
  const sun = benchSun('#fff1dc', 2.3, V(-70, 95, 23), { dist: 120, far: 260 });
  group.add(sun, sun.target);
  const lamp = new THREE.SpotLight('#ffd9a6', 5200, 0, 0.62, 0.55, 2);
  lamp.position.copy(headPos).addScaledVector(beam, 5);
  lamp.target.position.copy(lampTarget);
  group.add(lamp, lamp.target);
  const glow = (color, intensity, dist, x, y, z) => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z);
    group.add(l);
  };
  glow('#e6eefc', 16000, 600, mx, 64, ZB + 24);       // sky through the window
  glow('#ffe9cc', 26000, 900, 20, 150, 130);          // bounce that fills the room behind the bench

  return {
    group,
    colliders: k.colliders,
    background: new THREE.Color('#1b1612'),
    fog: null,
    envIntensity: 0.6,
    exposure: 1,
    bloom: { strength: 0.12, radius: 0.5, threshold: 1.1 },
    mat: '#1f5a47',
    tray: { color: '#ffffff', roughness: 0.7 },
    vignette: 'rgba(10, 6, 2, 0.42)',
    ready: k.ready(),
    dispose: k.dispose,
  };
}
