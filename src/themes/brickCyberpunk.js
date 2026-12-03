import * as THREE from 'three';
import { FLOOR_Y, P, PH } from '../constants.js';
import { makeBricks, brickMats, U, HP, FLOOR } from './brickKit.js';
import { rainGlassTexture } from '../themeTextures.js';
import { makeKit, shadowSpot } from './kit.js';

// The cyberpunk high-rise apartment (cyberpunk.js) as a brick diorama: neon
// wall to the left, a wall of glass onto a misty city to the right, rain
// outside. Same plan as the original, snapped to the 4 cm stud grid; every
// surface is voxelised into bricks and plates and drawn as instanced meshes.
//
// Neon tubes and screens are glowing bricks (pixel signs, one stud by one
// course per pixel) backed by real coloured lights. The city is micro-scale,
// the same bricks at 30x, standing in the mist behind the window.
const UC = 24;            // city stud pitch, cm
const BH = 3 * HP;        // one brick course, cm

export function buildBrickCyberpunk() {
  const k = makeKit(11);
  const { group, add, solid, rnd } = k;
  const br = makeBricks(rnd);
  const { fill, put, xf, frame, bar } = br;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const Y = (n) => FLOOR + n * BH;                 // height of course n above the floor

  // The plan. The back wall is solid from X0 to GX0 and glazed from GX0 to X1;
  // the glass leans in over the sill from KNEE up to the ceiling at SLOPE_Z.
  const X0 = -152, X1 = 260, GX0 = -40, ZB = -72, ZF = 296, CEIL = Y(55);
  const SILL = -6.4, KNEE = Y(40), SLOPE_Z = 8, WT = 8, SILL_D = 28;
  const roomH = CEIL - FLOOR_Y, midY = (CEIL + FLOOR_Y) / 2;
  const glassW = X1 - GX0, glassX = (X1 + GX0) / 2;
  const sillTop = SILL + HP;
  const MIST = new THREE.Color('#2f7a87');

  const C = {
    wall: ['#8fa2a4', '#889b9d', '#96a8aa'],
    wallDark: ['#59676a', '#526063'],
    ceil: ['#3d4648', '#384143'],
    floor: ['#4e5a5d', '#485457', '#556164'],
    metal: ['#1b1f23', '#171b1e'],
    duct: ['#2a3033', '#30373a'],
    black: '#101214', cable: '#0c0d0e',
    desk: ['#2c2621', '#28221d', '#312a24'],
    beige: ['#4a4842', '#45433d'],
    paper: ['#8a6a4a', '#5f7f86', '#8a8f8c', '#7a4a3a', '#4f6a70', '#9a8a5a'],
    crate: ['#2f3a3d', '#4c3a2a', '#23282c', '#4a4f52'],
    city: ['#0f1b1f', '#14242a', '#1a2e34'],
  };
  const AMBER = ['#ff7a1f', '#ffb347', '#ff3d2e'];
  const CYAN = ['#5fe0ff', '#a6f6ff', '#ff9a3c'];

  // A wall slab with rectangular openings, as in brickApartment.js.
  // axis 'x': the slab spans x in [f0, f1] and runs along z; holes are [a0, a1, y0, y1].
  const wall = (axis, f0, f1, a0, a1, holes, col, o = {}) => {
    const y0 = o.y0 ?? FLOOR, y1 = o.y1 ?? CEIL;
    const piece = (u0, u1, v0, v1) => {
      if (u1 - u0 < 1 || v1 - v0 < 1) return;
      const opt = { studs: 'none', vary: 0.08, ...o };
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

  // Things hung on a wall. `a` runs along the wall (x on the back wall, z on the
  // side walls) and `d` counts studs out from its face into the room.
  const onWall = {
    back: (a0, a1, d0, d1) => [a0, a1, ZB + d0 * U, ZB + d1 * U],
    left: (a0, a1, d0, d1) => [X0 + d0 * U, X0 + d1 * U, a0, a1],
    right: (a0, a1, d0, d1) => [X1 - d1 * U, X1 - d0 * U, a0, a1],
  };
  const slab = (w, a0, a1, y0, y1, d0, d1, col, o) => {
    const [xa, xb, za, zb] = onWall[w](a0, a1, d0, d1);
    fill(xa, xb, y0, y1, za, zb, col, o);
  };
  // Neon sign: a dark backing with the lit pixels standing one stud proud.
  // `rows` are strings of '#', read top to bottom; `top` is the course above the first row.
  const neon = (w, a, top, rows, col, { gain = 3.4, region = 'neon' } = {}) => {
    const n = rows[0].length;
    slab(w, a - U, a + (n + 1) * U, Y(top - rows.length - 1), Y(top + 1), 0, 1, C.black, { studs: 'none' });
    br.at(region);
    rows.forEach((row, j) => {
      for (let i = 0; i < n; i++) {
        if (row[i] !== '#') continue;
        let e = i;
        while (row[e + 1] === '#') e++;
        slab(w, a + i * U, a + (e + 1) * U, Y(top - j - 1), Y(top - j), 1, 2, col, { studs: 'none', mat: 'glow', gain, vary: 0.1 });
        i = e;
      }
    });
    br.at('neon');
  };
  // Backlit art panel: a dark frame around bands of glowing bricks, brightest colour on top.
  const art = (w, a0, a1, n0, n1, cols, gain = 1.4) => {
    slab(w, a0 - U, a1 + U, Y(n0 - 1), Y(n1 + 1), 0, 1, C.black, { studs: 'none' });
    for (let n = n0; n < n1; n++) {
      const band = Math.floor(((n1 - 1 - n) / (n1 - n0)) * cols.length);
      slab(w, a0, a1, Y(n), Y(n + 1), 1, 2, [cols[band], cols[band], cols[(band + 1) % cols.length]],
        { studs: 'none', mat: 'glow', gain: gain * (0.7 + rnd() * 0.6), vary: 0.2, maxLen: 3 });
    }
  };
  // Unlit paper poster with a printed band across it.
  const poster = (w, a0, a1, n0, n1) => {
    const mid = n0 + 1 + Math.floor(rnd() * (n1 - n0 - 2));
    const pick = () => C.paper[Math.floor(rnd() * C.paper.length)];
    const body = pick(), o = { studs: 'none', vary: 0.1 };
    slab(w, a0, a1, Y(n0), Y(mid), 0, 1, body, o);
    slab(w, a0, a1, Y(mid), Y(mid + 1), 0, 1, pick(), o);
    slab(w, a0, a1, Y(mid + 1), Y(n1), 0, 1, body, o);
  };
  // Lines of terminal text, one plate high: a bright run of random length on every other line.
  const terminal = (n, lines, emit) => {
    for (let j = 0; j < lines; j++) {
      const len = j % 2 ? 0 : 1 + Math.floor(rnd() * (n - 1));
      if (len) emit(0, len, j, 2.4);
      emit(len, n, j, 0.22);
    }
  };
  // A slack cable: one-stud bars strung along a sagging curve.
  const cable = (a, b, sag, n = 6) => {
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= sag;
    const pts = new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(n);
    for (let i = 0; i < n; i++) bar(pts[i], pts[i + 1], C.cable);
  };

  // ================= shell =================
  br.at('shell');
  // Studded floor, left out under the sill where it is never seen.
  const floorOpt = { plates: true, wide: true, maxLen: 4, studs: 'all', vary: 0.1 };
  fill(X0, X1, FLOOR - HP, FLOOR, ZB + SILL_D, ZF, C.floor, floorOpt);
  fill(X0, GX0, FLOOR - HP, FLOOR, ZB, ZB + SILL_D, C.floor, floorOpt);
  fill(X0, X1, CEIL, CEIL + HP, SLOPE_Z, ZF, C.ceil, { plates: true, wide: true, studs: 'none' });
  fill(X0, GX0, CEIL, CEIL + HP, ZB, SLOPE_Z, C.ceil, { plates: true, wide: true, studs: 'none' });
  wall('x', X0 - WT, X0, ZB - WT, ZF + WT, [], C.wall);
  wall('x', X1, X1 + WT, ZB - WT, ZF + WT, [], C.wall);
  wall('z', ZF, ZF + WT, X0, X1, [], C.wall);
  wall('z', ZB - WT, ZB, X0, GX0, [], C.wall);                 // solid part of the back wall, where the neon hangs
  // Cheek wall closing the side of the sloped glazing, stepped back a course at a time.
  for (let c = 0; c < 15; c++) {
    const n = Math.max(1, Math.round(((c + 1) * (SLOPE_Z - ZB)) / (15 * U)));
    fill(GX0 - U, GX0, KNEE + c * BH, KNEE + (c + 1) * BH, ZB, ZB + n * U, C.wallDark, { studs: 'none' });
  }
  // Deep sill running under the glass, capped in dark plates.
  fill(GX0, X1, FLOOR, SILL, ZB, ZB + SILL_D, C.wall, { studs: 'none', face: 'hi', vary: 0.08 });
  fill(GX0, X1, SILL, sillTop, ZB, ZB + SILL_D, C.metal, { plates: true, wide: true, studs: 'all' });

  // ---- glazing frame: posts, a low rail, the knee beam, raking mullions up the slope ----
  const frameOpt = { studs: 'none', vary: 0.08 };
  const posts = [GX0, 32, 108, 184, X1 - U];
  for (const x of posts) {
    fill(x, x + U, sillTop, KNEE - BH, ZB - U, ZB + U, C.metal, frameOpt);
    bar(V(x, KNEE + BH, ZB), V(x, CEIL - BH, SLOPE_Z), C.metal[0]);
  }
  posts.slice(0, -1).forEach((x, i) => fill(x + U, posts[i + 1], Y(27), Y(28), ZB, ZB + U, C.metal, frameOpt));
  fill(GX0, X1, KNEE - BH, KNEE + BH, ZB - U, ZB + U, C.metal, frameOpt);
  fill(GX0, X1, CEIL - BH, CEIL, SLOPE_Z - U, SLOPE_Z + U, C.metal, frameOpt);
  fill(GX0, X1, Y(47), Y(48), -36, -28, C.metal, frameOpt);     // rail halfway up the slope

  // ---- loose cabling slung across the glass, and the ceiling services ----
  cable(V(GX0, 150, ZB + 6), V(X1, 172, ZB + 20), 26, 8);
  cable(V(GX0, 168, ZB + 30), V(180, 186, -10), 18);
  cable(V(60, 186, -4), V(X1, 140, ZB + 8), 30);
  cable(V(X0 + 2, 150, 40), V(GX0 - 4, 176, ZB + 4), 22, 4);
  fill(X0, X1, CEIL - 2 * BH, CEIL, 48, 56, C.metal, frameOpt);
  fill(X0, X1, CEIL - BH, CEIL, 60, 64, C.metal, frameOpt);
  fill(X0, X1, CEIL - BH, CEIL, 208, 216, C.metal, frameOpt);
  fill(X1 - 48, X1 - 32, CEIL - 3 * BH, CEIL, 16, 288, C.duct, { studs: 'none', vary: 0.1 });
  for (let z = 40; z < 288; z += 48) fill(X1 - 52, X1 - 28, CEIL - 4 * BH, CEIL, z, z + U, C.metal, frameOpt);   // duct collars

  // ================= neon wall =================
  br.at('neon');
  art('back', -120, -76, 28, 35, AMBER, 1.5);
  art('back', -68, -44, 32, 37, CYAN, 1.2);
  art('back', -68, -44, 40, 48, AMBER, 1.3);
  art('back', -116, -84, 38, 43, AMBER, 1.1);
  neon('back', -120, 26, [
    '##...#..##.',
    '#.#.#.#.#.#',
    '##..###.##.',
    '#.#.#.#.#.#',
    '##..#.#.#.#',
  ], '#ff8a2a');
  // This one never quite settles: it gets its own region so update() can dim it.
  neon('back', -64, 29, [
    '.#..#',
    '#.#.#',
    '###.#',
    '#.#.#',
    '#.#.#',
  ], '#ff4a2a', { region: 'buzz' });
  neon('back', -148, 43, [
    '#...#', '.#.#.', '..#..', '.....',
    '#...#', '.#.#.', '..#..', '.....',
    '#...#', '.#.#.', '..#..',
  ], '#ffb347', { gain: 3 });
  // Wall terminal under the chevrons.
  slab('back', -152, -124, Y(22), Y(28), 0, 1, C.black, { studs: 'none' });
  terminal(5, 12, (i0, i1, j, gain) => slab('back', -148 + i0 * U, -148 + i1 * U, Y(27) - (j + 1) * HP, Y(27) - j * HP, 1, 2,
    '#6ff0ff', { plates: true, studs: 'none', mat: 'glow', gain }));
  // Around the corner, down the side wall.
  art('left', -20, 40, 30, 39, AMBER, 1.4);
  neon('left', 56, 30, [
    '..###..',
    '.##....',
    '##.....',
    '##.....',
    '##.....',
    '.##...#',
    '..####.',
  ], '#ff8a2a');
  art('left', 76, 116, 36, 42, CYAN, 1.1);
  art('left', 132, 168, 27, 37, AMBER, 1.2);
  neon('right', 188, 43, [
    '##..#.#.#.#',
    '..#.#.#.#.#',
    '.#..###.###',
    '#.....#.#.#',
    '###...#.#.#',
  ], '#5ff0ff', { gain: 3 });
  // Unlit paper posters filling the gaps.
  for (const [a0, a1, n0, n1] of [
    [-148, -132, 46, 52], [-116, -100, 46, 51], [-96, -80, 47, 53], [-144, -128, 8, 14],
    [-116, -100, 10, 16], [-92, -76, 6, 12], [-64, -48, 12, 18], [-148, -136, 16, 20],
  ]) poster('back', a0, a1, n0, n1);
  for (const [a0, a1, n0, n1] of [[-60, -44, 28, 34], [180, 196, 30, 36], [200, 216, 40, 47], [-56, -40, 42, 48]]) poster('left', a0, a1, n0, n1);

  // ================= furniture =================
  br.at('furn');
  const F = FLOOR;
  // ---- on the sill: lantern, bottles, a pile of books ----
  const st = sillTop;
  fill(84, 100, st, st + HP, -64, -48, C.metal, { plates: true, wide: true, studs: 'none' });
  fill(88, 96, st + HP, st + 9 * HP, -60, -52, '#ff9a3a', { studs: 'none', mat: 'glow', gain: 2.6, vary: 0.12 });
  for (const x of [84, 96]) for (const z of [-64, -52]) fill(x, x + U, st + HP, st + 9 * HP, z, z + U, C.metal, { studs: 'none' });
  fill(84, 100, st + 9 * HP, st + 10 * HP, -64, -48, C.metal, { plates: true, wide: true, studs: 'none' });
  fill(88, 96, st + 10 * HP, st + 12 * HP, -60, -52, C.metal, { plates: true });
  ['#2f7a48', '#8a5a26', '#2f7a48', '#3d6a8c'].forEach((col, i) => {
    const x = 148 + i * 8, z = -64 + Math.floor(rnd() * 3) * U;
    fill(x, x + U, st, st + (3 + Math.floor(rnd() * 3)) * BH, z, z + U, col, { mat: 'trans' });
  });
  let sy = st;
  for (let i = 0; i < 4; i++) {
    const t = (1 + Math.floor(rnd() * 2)) * HP;
    xf(frame(22 + (rnd() - 0.5) * 3, -58, (rnd() - 0.5) * 0.4), () =>
      fill(-8, 8, sy, sy + t, -4, 8, C.crate[i], { plates: true, studs: 'all' }));
    sy += t;
  }

  // ---- bed along the side wall: pallets, mattress, rucked duvet, two pillows ----
  fill(X0, X0 + 120, F, F + 6 * HP, 112, 292, '#4a3a2a', { studs: 'none', vary: 0.1 });
  fill(X0 + 4, X0 + 116, F + 6 * HP, F + 16 * HP, 116, 148, '#cfd3d0');
  fill(X0 + 4, X0 + 116, F + 6 * HP, F + 16 * HP, 148, 292, '#cfd3d0', { studs: 'none' });
  fill(X0 + 4, X0 + 116, F + 16 * HP, F + 18 * HP, 148, 292, '#c79a1c', { plates: true, wide: true, vary: 0.08 });
  fill(X0 + 116, X0 + 120, F + 6 * HP, F + 18 * HP, 148, 292, '#c79a1c', { vary: 0.08 });
  for (let i = 0; i < 12; i++) {
    const x = X0 + 8 + Math.floor(rnd() * 24) * U, z = 152 + Math.floor(rnd() * 30) * U;
    fill(x, x + (2 + Math.floor(rnd() * 3)) * U, F + 18 * HP, F + 19 * HP, z, z + (2 + Math.floor(rnd() * 4)) * U, '#c79a1c',
      { plates: true, studs: 'all', vary: 0.08 });
  }
  fill(X0 + 8, X0 + 56, F + 16 * HP, F + 21 * HP, 120, 144, '#27323c');
  fill(X0 + 64, X0 + 112, F + 16 * HP, F + 21 * HP, 120, 144, '#39424a');
  // ---- old TV on a crate at the foot of the wall ----
  fill(X0, X0 + 44, F, F + 14 * HP, 76, 112, '#2b2f33', { studs: 'none' });
  fill(X0 + 4, X0 + 40, F + 14 * HP, F + 34 * HP, 80, 108, C.beige);
  for (const [ya, yb, za, zb] of [[14, 17, 80, 108], [31, 34, 80, 108], [17, 31, 80, 84], [17, 31, 104, 108]]) {
    fill(X0 + 40, X0 + 44, F + ya * HP, F + yb * HP, za, zb, C.black, { studs: 'none' });
  }
  fill(X0 + 40, X0 + 44, F + 17 * HP, F + 31 * HP, 84, 104, CYAN, { plates: true, studs: 'none', mat: 'glow', gain: 1.4, vary: 0.3, maxLen: 2 });
  // ---- steel shelving against the far wall ----
  for (const z of [56, 152]) for (const x of [X1 - 32, X1 - U]) fill(x, x + U, F, F + 35 * BH, z, z + U, C.metal, { studs: 'none' });
  for (let i = 0; i < 4; i++) {
    const y = F + (12 + i * 30) * HP;
    fill(X1 - 32, X1, y, y + HP, 56, 156, C.metal, { plates: true, wide: true, studs: 'all' });
    for (let j = 0; j < 3; j++) {
      if (rnd() > 0.8) continue;
      const z = 64 + j * 32;
      fill(X1 - 28, X1 - U, y + HP, y + HP + (3 + Math.floor(rnd() * 4)) * BH, z, z + (5 + Math.floor(rnd() * 2)) * U,
        C.crate[Math.floor(rnd() * 4)], { vary: 0.1 });
    }
  }

  // ================= the bench =================
  br.at('desk');
  fill(-76, 76, -6.4, -HP, -40, 40, C.desk, { studs: 'none', solid: true, vary: 0.08 });
  fill(-76, 76, -HP, 0, -40, 40, C.desk, { plates: true, wide: true, studs: 'none', vary: 0.08 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) fill(sx * 64, sx * 68, FLOOR, -6.4, sz * 28, sz * 32, C.metal, { studs: 'none' });
    fill(sx * 64, sx * 68, FLOOR + 14 * HP, FLOOR + 17 * HP, -28, 28, C.metal, { studs: 'none' });
  }
  // CRT monitor, back left, turned towards the bench.
  const CRT = '#58f0c8';
  xf(frame(-50, -24, 0.3), () => {
    fill(-12, 12, 0, HP, -8, 8, C.beige, { plates: true, wide: true, studs: 'none' });
    fill(-16, 16, HP, 16 * HP, -12, 8, C.beige);
    for (const [xa, xb, ya, yb] of [[-16, 16, 1, 3], [-16, 16, 14, 16], [-16, -12, 3, 14], [12, 16, 3, 14]]) {
      fill(xa, xb, ya * HP, yb * HP, 8, 12, C.black, { studs: 'none' });
    }
    terminal(6, 11, (i0, i1, j, gain) => fill(-12 + i0 * U, -12 + i1 * U, (13 - j) * HP, (14 - j) * HP, 8, 12,
      CRT, { plates: true, studs: 'none', mat: 'glow', gain }));
  });
  solid(-50, 12.5, -24, 32, 25, 25);
  // LED task lamp, back right: weighted base, two-part arm, light bar aimed at the baseplate.
  const lampBase = V(58, 0, -26), elbow = V(66, 30, -30), headPos = V(38, 38.4, -16), lampTarget = V(6, 0, 4);
  fill(52, 64, 0, HP, -32, -20, C.metal, { plates: true, wide: true });
  solid(lampBase.x, HP / 2, lampBase.z, 12, HP, 12);
  bar(V(lampBase.x, HP, lampBase.z), elbow, C.metal[0]);
  bar(elbow, headPos, C.metal[0]);
  xf(frame(headPos.x, headPos.z, -Math.atan2(32, 20)), () => {
    fill(-12, 12, 38.4, 38.4 + 2 * HP, -4, 4, C.metal, { plates: true });
    fill(-8, 8, 38.4 - HP, 38.4, -4, 4, '#ffe2bd', { plates: true, studs: 'none', mat: 'glow', gain: 3.2 });
  });
  // Noodle cup with chopsticks, and a drinks can.
  fill(-20, -12, 0, 3 * HP, -36, -28, '#e8e2d6', { studs: 'none' });
  fill(-20, -12, 3 * HP, 5 * HP, -36, -28, '#c8281e', { plates: true, studs: 'none' });
  fill(-20, -12, 5 * HP, 6 * HP, -36, -28, '#f1ede4', { plates: true, studs: 'all' });
  bar(V(-19, 6 * HP, -32), V(-13, 19, -37), '#b98a52', { plates: true });
  bar(V(-15, 6 * HP, -32), V(-9, 19, -37), '#b98a52', { plates: true });
  solid(-16, 4.8, -32, 8, 9.6, 8);
  fill(20, 28, 0, 7 * HP, -36, -28, '#1f8f9c', { studs: 'none' });
  fill(20, 28, 7 * HP, 8 * HP, -36, -28, '#b8bcc0', { plates: true, studs: 'all' });
  solid(24, 6.4, -32, 8, 12.8, 8);

  // ================= the city in the mist, in micro-scale =================
  br.at('city');
  const CB = (UC * 3 * PH) / P; // city brick course, cm
  const LIT = ['#5ff0ff', '#ffb347', '#ff3d5a', '#fff2d0', '#63ff9a', '#ff8c38'];
  let masts = 0;
  const tower = (x0, x1, zf, depth, courses, side = 0) => {
    const y0 = FLOOR - 22 * CB, n = Math.round((x1 - x0) / UC);
    const tones = C.city.slice(Math.floor(rnd() * 2), 3);
    const tone = () => tones[Math.floor(rnd() * tones.length)];
    for (let c = 0; c < courses; c++) {
      const y = y0 + c * CB;
      let s = c % 4 === 0 ? -2 : 0;
      const brick = (len, col, o) => {
        const a = Math.max(s, 0), b = Math.min(s + len, n);
        if (b > a) put(b - a, 2, 3, x0 + ((a + b) / 2) * UC, y, zf - UC, col, { u: UC, vary: 0.14, ...o });
        s += len;
      };
      if (c % 2 === 1 && c < courses - 1) {
        // A storey of rooms: piers with dark bricks between, some of them lit.
        brick(1, tone());
        while (s < n) {
          if (rnd() > 0.7) brick(2, LIT[Math.floor(rnd() * LIT.length)], { mat: 'glow', gain: 0.4 + rnd() * 1.8, vary: 0.2 });
          else brick(2, '#060d0f', { vary: 0.3 });
          brick(2, tone());
        }
      } else {
        while (s < n) brick(rnd() < 0.2 ? 6 : 4, tone());
      }
    }
    const y1 = y0 + courses * CB;
    fill(x0, x1, y1, y1 + CB / 3, zf - depth, zf, tones[0], { u: UC, plates: true, wide: true, studs: 'all' });
    if (side) {
      const xa = side < 0 ? x0 : x1 - 2 * UC;
      fill(xa, xa + 2 * UC, y0, y1, zf - depth, zf - 2 * UC, tones, { u: UC, studs: 'none', face: side < 0 ? 'lo' : 'hi', vary: 0.14 });
    }
    if (rnd() > 0.45) {
      // Roof mast with a red beacon; the beacons blink in two groups.
      const mx = x0 + (2 + Math.floor(rnd() * (n - 4)) + 0.5) * UC, h = 3 + Math.floor(rnd() * 4);
      for (let i = 0; i < h; i++) put(1, 1, 3, mx, y1 + CB / 3 + i * CB, zf - 3.5 * UC, C.city[0], { u: UC });
      br.at(`beacon${masts++ % 2}`);
      put(1, 1, 3, mx, y1 + CB / 3 + h * CB, zf - 3.5 * UC, '#ff2a1a', { u: UC, mat: 'glow', gain: 5 });
      br.at('city');
    }
    return { x0, n, zf, y1 };
  };
  // Neon running down a tower front: a dark spine with lit bricks, a gap between each "character".
  const strip = (t, off, len, col, drop) => {
    const x = t.x0 + Math.round(t.n * (0.5 + off) - 2) * UC;
    for (let c = 0; c < len; c++) {
      const y = t.y1 - (drop + c + 1) * CB;
      put(4, 1, 3, x + 2 * UC, y, t.zf + UC / 2, '#04090b', { u: UC });
      if (c % 4 !== 3) put(2, 1, 3, x + 2 * UC, y, t.zf + 1.5 * UC, col, { u: UC, mat: 'glow', gain: 3.2, vary: 0.15 });
    }
  };
  // The block straight across is low, so the towers behind show over it.
  const heroes = [
    tower(-768, -168, -624, 240, 46, 1),
    tower(-120, 504, -552, 240, 28),
    tower(552, 1152, -600, 240, 52, -1),
    tower(-240, 360, -1032, 240, 50, 1),
    tower(408, 936, -1104, 240, 70, -1),
    tower(984, 1560, -1512, 240, 86),
  ];
  tower(-1560, -864, -768, 360, 62, 1);
  tower(1272, 1968, -720, 360, 58, -1);
  tower(-864, -336, -1344, 240, 76);
  tower(96, 648, -1632, 240, 92);
  tower(2064, 2664, -1152, 240, 66, -1);
  tower(-2304, -1680, -1152, 240, 54, 1);
  strip(heroes[0], 0.3, 15, '#ff3d5a', 3);
  strip(heroes[0], -0.32, 11, '#5ff0ff', 6);
  strip(heroes[1], 0.0, 7, '#ff9a3c', 2);
  strip(heroes[2], -0.3, 15, '#ff3d5a', 4);
  strip(heroes[3], 0.25, 11, '#ffb347', 3);
  strip(heroes[4], 0.1, 11, '#5ff0ff', 5);
  strip(heroes[5], 0.2, 7, '#63ff9a', 4);
  // Air traffic drifting between the towers: one lit plate per region, so each mesh can be slid along x.
  const traffic = [];
  for (let i = 0; i < 6; i++) {
    br.at(`fly${i}`);
    put(2, 1, 1, 0, 60 + rnd() * 1100, -700 - rnd() * 900, i % 3 === 0 ? '#ff4030' : '#fff2d0', { u: UC, mat: 'glow', gain: 4, vary: 0 });
    traffic.push({ x: (rnd() - 0.5) * 5200, speed: (90 + rnd() * 160) * (rnd() > 0.5 ? 1 : -1) });
  }

  // ---------- materials: the play bricks' plastic, tinted per instance ----------
  const mats = brickMats();
  const stats = br.build(group, mats, new Set(['furn', 'desk']));
  group.userData.brickStats = stats;
  const region = (name) => group.children.filter((m) => m.name === `bricks:${name}`);
  // The restless sign gets its own copy of the glow material so it can be dimmed on its own.
  const buzzMat = mats.glow.clone();
  for (const m of region('buzz')) if (m.material === mats.glow) m.material = buzzMat;
  const beacons = [region('beacon0'), region('beacon1')];
  traffic.forEach((f, i) => { f.mesh = region(`fly${i}`)[0]; f.mesh.position.x = f.x; });

  // ---------- glazing and weather: clear panes with rain running down them ----------
  const slopeLen = Math.hypot(CEIL - KNEE, SLOPE_Z - ZB), slopeRot = Math.atan2(SLOPE_Z - ZB, CEIL - KNEE);
  const vertH = KNEE - sillTop, vertY = (KNEE + sillTop) / 2;
  const slopeY = (CEIL + KNEE) / 2, slopeZ = (SLOPE_Z + ZB) / 2;
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#a8dbe2', transparent: true, opacity: 0.1, roughness: 0.04, depthWrite: false });
  const dropsTex = rainGlassTexture('drops', 2), runsTex = rainGlassTexture('runs', 5);
  const wet = (tex, rx, ry, opacity) => {
    const t = tex.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity, depthWrite: false, fog: false, color: new THREE.Color(0.75, 1.0, 1.06) });
  };
  const runMats = [];
  const pane = (h, y, z, rotX) => {
    const layers = [glassMat, wet(dropsTex, glassW / 95, h / 95, 0.4), wet(runsTex, glassW / 120, h / 120, 0.5)];
    runMats.push(layers[2]);
    layers.forEach((mat, i) => {
      const m = add(new THREE.PlaneGeometry(glassW, h), mat, glassX, y, z, { cast: false, receive: false });
      m.rotation.x = rotX;
      m.translateZ(0.25 * i);
      m.renderOrder = 5 + i;
    });
  };
  pane(vertH, vertY, ZB, 0);
  pane(slopeLen, slopeY, slopeZ, slopeRot);
  dropsTex.dispose();
  runsTex.dispose();

  const N = 2200;
  const rainPos = new Float32Array(N * 6);
  const drops = [];
  for (let i = 0; i < N; i++) {
    drops.push({ x: glassX + (rnd() - 0.5) * 2600, y: (rnd() - 0.5) * 1500, z: ZB - 40 - rnd() ** 1.6 * 1300, len: 20 + rnd() * 36, speed: 800 + rnd() * 500 });
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#c4eef4', transparent: true, opacity: 0.2, depthWrite: false, fog: false }));
  rain.frustumCulled = false;
  group.add(rain);
  const stepRain = (dt) => {
    for (let i = 0; i < N; i++) {
      const d = drops[i];
      d.y -= d.speed * dt;
      if (d.y < -750) d.y += 1500;
      const o = i * 6;
      rainPos[o] = d.x; rainPos[o + 1] = d.y; rainPos[o + 2] = d.z;
      rainPos[o + 3] = d.x - d.len * 0.1; rainPos[o + 4] = d.y - d.len; rainPos[o + 5] = d.z;
    }
    rainGeo.attributes.position.needsUpdate = true;
  };
  stepRain(0);

  // Physics for the parts of the room a stray brick can reach (desk clutter is added above).
  solid((X0 + GX0) / 2, midY, ZB - 5, GX0 - X0, roomH, 10);
  solid(glassX, (sillTop + FLOOR_Y) / 2, ZB + SILL_D / 2, glassW, sillTop - FLOOR_Y, SILL_D);

  // ---------- light ----------
  const lamp = shadowSpot(new THREE.SpotLight('#ffd0a0', 3600, 0, 0.72, 0.6, 2), { far: 170 });
  lamp.position.copy(headPos).add(lampTarget.clone().sub(headPos).normalize().multiplyScalar(5));
  lamp.target.position.copy(lampTarget);
  group.add(lamp, lamp.target);
  const point = (color, intensity, dist, x, y, z) => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z);
    group.add(l);
    return l;
  };
  const wallX = (X0 + GX0) / 2;
  const neonLow = point('#ff7a2a', 26000, 520, wallX - 10, 50, ZB + 26);    // the signs over the bench
  point('#ff9440', 16000, 520, wallX + 10, 108, ZB + 30);                    // panels higher up
  point('#ff8a3a', 20000, 520, X0 + 30, 80, 80);                             // side wall
  point('#48d8f0', 9000, 420, X1 - 40, 118, 210);                            // 24H
  point('#ffa24a', 7000, 420, 92, sillTop + 9, ZB + 19);                     // lantern on the sill
  const crtLight = point(CRT, 900, 120, -43.5, 14, -3);
  const winLight = new THREE.RectAreaLight('#63c6d8', 1.5, glassW, vertH);
  winLight.position.set(glassX, vertY, ZB + 4);
  winLight.lookAt(glassX - 60, 10, 200);
  const skyLight = new THREE.RectAreaLight('#5ab8cc', 0.9, glassW, slopeLen);
  skyLight.position.set(glassX, slopeY, slopeZ + 4);
  skyLight.lookAt(glassX - 80, 0, slopeZ + 90);
  group.add(winLight, skyLight);
  group.add(new THREE.HemisphereLight('#4c9fae', '#0b1215', 0.2));

  return {
    group,
    colliders: k.colliders,
    background: MIST,
    fog: new THREE.Fog(MIST, 500, 2400),
    envIntensity: 0.45,
    exposure: 1.0,
    bloom: { strength: 0.45, radius: 0.8, threshold: 1.25 },
    mat: '#2b2440',
    tray: { color: '#6a6f76', roughness: 0.55 },
    vignette: 'rgba(1, 8, 12, 0.6)',
    ready: k.ready(),
    dispose: k.dispose,
    update(dt, t) {
      stepRain(dt);
      for (const m of runMats) m.map.offset.y += dt * 0.035;
      beacons.forEach((set, i) => {
        const on = Math.sin(t * 2.2 + i * 2.4) > 0.25;
        for (const m of set) m.visible = on;
      });
      for (const f of traffic) {
        f.x += f.speed * dt;
        if (f.x > 2800) f.x = -2800; else if (f.x < -2800) f.x = 2800;
        f.mesh.position.x = f.x;
      }
      // One tube on the wall never quite settles, and the light it throws dips with it.
      const buzz = Math.sin(t * 31) * Math.sin(t * 7.3) > 0.82 ? 0.55 : 1;
      buzzMat.color.setScalar(buzz);
      neonLow.intensity = 26000 * (0.85 + 0.15 * buzz) * (1 + Math.sin(t * 3.1) * 0.02);
      crtLight.intensity = 900 * (1 + Math.sin(t * 50) * 0.04);
    },
  };
}
