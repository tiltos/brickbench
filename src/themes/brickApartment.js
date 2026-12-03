import * as THREE from 'three';
import { FLOOR_Y, P, PH } from '../constants.js';
import { makeBricks, brickMats, U, HP, FLOOR } from './brickKit.js';
import { rainGlassTexture } from '../themeTextures.js';
import { makeKit, shadowSpot } from './kit.js';

// K's apartment as a brick diorama around the bench. Same layout as the baked
// version (blender/apartment_layout.py), but every surface is voxelised into
// studded bricks and plates and drawn as instanced meshes.
//
// Scale: the room is a giant-brick build. Scenery bricks are play bricks at 5x,
// so one stud is 4 cm and a brick course is 4.8 cm; the 4.8 m room is 121 studs
// wide. The city outside is micro-scale: the same bricks at 30x, far fewer per
// building, so it reads as a skyline model standing behind the window.
const UC = 24;            // city stud pitch, cm

export function buildBrickApartment() {
  const k = makeKit(31);
  const { group, add, solid, rnd } = k;
  const br = makeBricks(rnd);
  const { fill, put, xf, frame, bar } = br;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // The plan, snapped to the 4 cm stud grid.
  const X0 = -232, X1 = 252, ZB = -56, ZF = 332, CEIL = 168;
  const WT = 32, LT = 16, BAY = 56;               // window recess depth, wall thickness, sofa bay
  const WIN = { x: 164, y0: 1.6, y1: 132.8 };
  const XR = X1 + BAY;                            // back wall of the bay
  const HAZE = new THREE.Color('#4a807a');

  const C = {
    wall: ['#a9b8ad', '#a2b2a7', '#b0beb3'],
    trim: ['#b9c6bc', '#b3c1b7'],
    wallDark: ['#5d6d67', '#566660'],
    dado: ['#25404b', '#213a45'],
    winframe: '#3a3524',
    slate: ['#2a3030', '#252b2b', '#2f3635'],
    white: '#dfe1da', linen: '#c9cdc7', tan: ['#a08c62', '#a8946a'], mattress: ['#69726f', '#646d6a'],
    sofa: ['#8a8470', '#837d69'], black: '#17191a', velvet: ['#3d2147', '#44264f'],
    chrome: '#b9c0c0', tile: ['#c9bb97', '#c1b38f', '#d0c29e'], tileDark: '#5a5646',
    appliance: ['#c4c5ba', '#bcbdb2'], door: '#4a5552', desk: ['#3f4744', '#3a4240'],
    books: ['#bdb49c', '#2c3438', '#6b4b28', '#dfe1da', '#a08c62', '#7a2f25', '#27404a', '#8e9499'],
    city: ['#1f2d2f', '#2a3a3b', '#34464a'],
  };
  const WARM = '#fff0d6';

  // A wall slab with rectangular openings, like wall() in the Blender layout.
  // axis 'x': the slab spans x in [f0, f1] and runs along z; holes are [a0, a1, y0, y1].
  const wall = (axis, f0, f1, a0, a1, holes, col, o = {}) => {
    const y0 = o.y0 ?? FLOOR, y1 = o.y1 ?? CEIL;
    const piece = (u0, u1, v0, v1) => {
      if (u1 - u0 < 1 || v1 - v0 < 1) return;
      const opt = { studs: 'none', ...o };
      if (axis === 'x') fill(f0, f1, v0, v1, u0, u1, col, opt);
      else fill(u0, u1, v0, v1, f0, f1, col, opt);
    };
    const spans = new Map();
    for (const [h0, h1, hy0, hy1] of holes) {
      const key = `${h0},${h1}`;
      if (!spans.has(key)) spans.set(key, { h0, h1, ys: [] });
      spans.get(key).ys.push([hy0, hy1]);
    }
    let u = a0;
    for (const { h0, h1, ys } of [...spans.values()].sort((a, b) => a.h0 - b.h0)) {
      piece(u, h0, y0, y1);
      let v = y0;
      for (const [hy0, hy1] of ys.sort((a, b) => a[0] - b[0])) { piece(h0, h1, v, hy0); v = hy1; }
      piece(h0, h1, v, y1);
      u = h1;
    }
    piece(u, a1, y0, y1);
  };

  // Frosted light panel: a dark frame of bricks with glowing transparent ones inside.
  const fixture = (x, y, z, facing, vertical, { col = WARM, gain = 2.6, L = 56, Wd = 16 } = {}) => {
    const h = vertical ? L : Wd, w = vertical ? Wd : L;
    const d = facing[0] === '+' ? 1 : -1;
    if (facing[1] === 'x') {
      fill(x, x + d * U, y - h / 2 - 4.8, y + h / 2 + 4.8, z - w / 2 - U, z + w / 2 + U, C.black, { studs: 'none' });
      fill(x + d * U, x + d * 2 * U, y - h / 2, y + h / 2, z - w / 2, z + w / 2, col, { studs: 'none', mat: 'glow', gain, vary: 0.12 });
    } else {
      fill(x - w / 2 - U, x + w / 2 + U, y - h / 2 - 4.8, y + h / 2 + 4.8, z, z + d * U, C.black, { studs: 'none' });
      fill(x - w / 2, x + w / 2, y - h / 2, y + h / 2, z + d * U, z + d * 2 * U, col, { studs: 'none', mat: 'glow', gain, vary: 0.12 });
    }
  };

  // ================= shell =================
  br.at('shell');
  fill(X0 - LT, XR + LT, FLOOR - HP, FLOOR, ZB - WT, ZF + LT, C.slate, { plates: true, wide: true, maxLen: 4, studs: 'all', vary: 0.1 });
  fill(X0 - LT, XR + LT, CEIL, CEIL + HP, ZB - WT, ZF + LT, C.wall, { plates: true, wide: true, studs: 'none' });
  // Coved junction of wall and ceiling, corbelled out in three courses.
  for (let i = 0; i < 3; i++) {
    const d = (3 - i) * U, ya = CEIL - (i + 1) * 3 * HP, yb = CEIL - i * 3 * HP, o = { studs: 'none' };
    fill(X0, XR, ya, yb, ZB, ZB + d, C.wall, o);
    fill(X0, XR, ya, yb, ZF - d, ZF, C.wall, o);
    fill(X0, X0 + d, ya, yb, ZB, ZF, C.wall, o);
    fill(X1 - d, X1, ya, yb, ZB, 140, C.wall, o);
    fill(XR - d, XR, ya, yb, 196, ZF, C.wall, o);
  }

  // ---- window wall: deep recess, painted band, four-column frame ----
  wall('z', ZB - WT, ZB, X0 - LT, XR + LT, [[-WIN.x, WIN.x, 0, WIN.y1]], C.wall, { face: 'hi' });
  fill(-WIN.x, WIN.x, 0, HP, ZB - WT, ZB + 2 * U, C.dado, { plates: true, studs: 'all' });           // sill
  fill(-WIN.x - 16, WIN.x + 16, -30.4, 0, ZB, ZB + U, C.dado, { studs: 'none' });                    // band under it
  for (const s of [-1, 1]) {
    fill(s * WIN.x, s * (WIN.x + 16), HP, 40, ZB, ZB + U, C.dado, { studs: 'none' });
    fill(s * WIN.x, s * (WIN.x + 16), 40, WIN.y1, ZB, ZB + U, C.trim, { studs: 'none' });
    fill(s * (WIN.x - U), s * WIN.x, HP, 40, ZB - WT, ZB, C.dado, { studs: 'none' });                // painted lower reveal
  }
  fill(-WIN.x - 16, WIN.x + 16, WIN.y1, 147.2, ZB, ZB + U, C.trim);
  const gz0 = ZB - WT + U, gz1 = gz0 + 2 * U;
  const posts = [[-160, -156], [-112, -108], [-4, 4], [108, 112], [156, 160]];
  for (const [a, b] of posts) fill(a, b, HP, WIN.y1, gz0, gz1, C.winframe, { studs: 'none', vary: 0.08 });
  posts.slice(0, -1).forEach(([, a], i) => {
    const b = posts[i + 1][0];
    const bars = i === 0 || i === 3 ? [36.8, 68.8, 100.8] : [51.2, 92.8];
    for (const y of [HP, WIN.y1 - 4.8, ...bars]) fill(a, b, y, y + 4.8, gz0, gz1, C.winframe, { studs: 'none', vary: 0.08 });
  });

  // ---- right wall: light panel, book niches, then the facet out to the sofa bay ----
  const niches = [[40, 76, 62.4, 92.8], [84, 120, 62.4, 92.8], [40, 76, 22.4, 52.8]];
  wall('x', X1, X1 + LT, ZB - WT, 140, niches, C.wall, { face: 'lo' });
  niches.forEach(([z0, z1, y0, y1], i) => {
    fill(X1 + LT, X1 + LT + U, y0 - 4.8, y1 + 4.8, z0 - U, z1 + U, C.wallDark, { studs: 'none' });
    let z = z0 + U;
    for (let j = 0; j < 4 - (i % 2); j++) {
      const hgt = (3 + Math.floor(rnd() * 3)) * 3 * HP;
      fill(X1 + U, X1 + LT, y0, y0 + hgt, z, z + U, C.books[(i * 3 + j) % C.books.length], { studs: 'none' });
      z += U;
    }
    fill(X1 + U, X1 + 3 * U, y0, y0 + 4.8, z1 - 3 * U, z1 - U, C.black);
  });
  xf(frame(X1 + 28, 168, Math.PI / 4), () => fill(0, LT, FLOOR, CEIL, -40, 40, C.wall, { studs: 'none', face: 'lo' }));
  wall('x', XR, XR + LT, 196, ZF + LT, [], C.wall, { face: 'lo' });

  // ---- left wall, and the wall behind you with the corridor and kitchen openings ----
  wall('x', X0 - LT, X0, ZB - WT, ZF + LT, [], C.wall, { face: 'hi' });
  wall('z', ZF, ZF + LT, X0 - LT, XR + LT, [[-152, -52, FLOOR, 150.4], [40, 112, FLOOR, 128]], C.wall, { face: 'lo' });
  for (const x of [36, 112]) fill(x, x + U, FLOOR, 128, ZF - U, ZF, C.trim, { studs: 'none' });      // door jambs
  fill(36, 116, 128, 132.8, ZF - U, ZF, C.trim);
  fill(16, 28, 38.4, 51.2, ZF - U, ZF, '#1c4a38', { studs: 'none' });                                // wall console
  fill(20, 24, 41.6, 48, ZF - 2 * U, ZF - U, '#4dffb0', { studs: 'none', mat: 'glow', gain: 1.8 });

  // ================= behind you: corridor and kitchen =================
  br.at('back');
  const K = { x0: -4, x1: 156, z0: ZF + LT, z1: 628, top: 150.4 };
  const R = { x0: -152, x1: -52, z0: ZF + LT, z1: 600, top: 150.4 };
  fill(R.x0 - 8, K.x1 + 8, FLOOR - HP, FLOOR, K.z0, K.z1 + 16, C.slate, { plates: true, wide: true, maxLen: 4, studs: 'none', vary: 0.1 });
  fill(R.x0 - 8, R.x1 + 8, R.top, R.top + HP, R.z0, R.z1 + 8, C.wall, { plates: true, wide: true, studs: 'none' });
  fill(K.x0 - 8, K.x1 + 8, K.top, K.top + HP, K.z0, K.z1 + 8, C.tileDark, { plates: true, wide: true, studs: 'none' });
  wall('x', R.x0 - 8, R.x0, R.z0, R.z1, [], C.wall, { y1: R.top });
  wall('x', R.x1, R.x1 + 8, R.z0, R.z1, [], C.wall, { y1: R.top });
  wall('z', R.z1, R.z1 + 8, R.x0 - 8, R.x1 + 8, [], C.wall, { y1: R.top });
  fill(-140, -64, FLOOR, 118.4, R.z1 - U, R.z1, C.door, { studs: 'none' });                          // front door
  fill(-148, -56, 118.4, 123.2, R.z1 - U, R.z1, C.wallDark, { studs: 'none' });
  for (const x of [-148, -64]) fill(x, x + 8, FLOOR, 118.4, R.z1 - U, R.z1, C.wallDark, { studs: 'none' });
  fixture(R.x1, 96, 444, '-x', false);

  wall('x', K.x0 - 8, K.x0, K.z0, K.z1, [], C.tile, { y1: K.top });
  wall('x', K.x1, K.x1 + 8, K.z0, K.z1, [], C.tile, { y1: K.top });
  wall('z', K.z1, K.z1 + 8, K.x0 - 8, K.x1 + 8, [[44, 108, 12.8, 128]], C.tile, { y1: K.top });
  // The barred window that floods the galley.
  fill(40, 112, 8, 132.8, K.z1 + 12, K.z1 + 16, '#fff0cc', { studs: 'none', mat: 'glow', gain: 3.4, vary: 0.15 });
  for (let x = 48; x < 108; x += 8) fill(x, x + U, 12.8, 128, K.z1, K.z1 + U, C.black, { studs: 'none' });
  for (const [s, xa, xb] of [[-1, K.x0, K.x0 + 44], [1, K.x1 - 44, K.x1]]) {
    const face = s < 0 ? xb : xa;
    fill(xa, xb, FLOOR, FLOOR + 86.4, K.z0 + 20, K.z1 - 8, C.tile, { face: s < 0 ? 'hi' : 'lo' });   // counter
    fill(s < 0 ? xa : xa + 8, s < 0 ? xb - 8 : xb, 91.2, 148.8, K.z0 + 20, K.z1 - 8, C.appliance, { studs: 'none', face: s < 0 ? 'hi' : 'lo' });
    for (let i = 0; i < 4; i++) {
      const z = K.z0 + 44 + i * 60;
      fill(face, face - s * U, FLOOR + 9.6, FLOOR + 67.2, z - 24, z + 24, C.appliance, { studs: 'none' });
    }
    fill(face + s * 12, face + s * 16, 89.6, 91.2, K.z0 + 40, K.z1 - 28, '#ffd9a0', { plates: true, studs: 'none', mat: 'glow', gain: 3 });
  }
  fill(K.x0 + 8, K.x0 + 36, FLOOR + 86.4, FLOOR + 88, 500, 556, C.chrome, { plates: true, studs: 'none' });   // sink
  fill(K.x1 - 36, K.x1 - 8, FLOOR + 86.4, FLOOR + 88, 430, 478, C.black, { plates: true });                  // hob
  for (const [z, hgt] of [[392, 9.6], [412, 4.8], [540, 14.4]]) fill(K.x1 - 28, K.x1 - 20, FLOOR + 86.4, FLOOR + 86.4 + hgt, z, z + 8, C.chrome);

  // ================= furniture =================
  br.at('furn');
  fixture(X1, 104, 4, '-x', true);
  fixture(XR, 104, 262, '-x', false);
  fixture(X0, 112, 20, '+x', false);
  fixture(X0, 96, 284, '+x', false);
  fixture(-8, 98, ZF, '-z', false);

  // ---- right wall: shelf with bottles, two stools ----
  fill(X1 - 24, X1, 28.8, 30.4, 82, 122, C.white, { plates: true, studs: 'all' });
  for (let i = 0; i < 4; i++) {
    const x = X1 - 12 - Math.floor(rnd() * 2) * U, z = 84 + i * 8;
    fill(x, x + U, 30.4, 30.4 + (2 + Math.floor(rnd() * 3)) * 4.8, z, z + U, i % 2 ? '#9fc4b4' : '#c4d6cf', { mat: 'trans' });
  }
  for (const z of [56, 116]) {
    fill(X1 - 56, X1 - 12, FLOOR, FLOOR + 38.4, z - 22, z + 22, C.white, { studs: 'none' });
    fill(X1 - 52, X1 - 16, FLOOR + 38.4, FLOOR + 44.8, z - 18, z + 18, C.tan);
    solid(X1 - 34, FLOOR + 22, z, 44, 44, 44);
  }

  // ---- sofa in the bay, and the low table in front of it ----
  fill(XR - 88, XR, FLOOR, FLOOR + 24, 208, 316, C.sofa, { studs: 'none' });
  fill(XR - 20, XR, FLOOR + 24, FLOOR + 67.2, 208, 316, C.sofa);
  for (const z of [196, 316]) fill(XR - 88, XR, FLOOR, FLOOR + 48, z, z + 12, C.sofa);
  for (const z of [208, 264]) {
    fill(XR - 84, XR - 20, FLOOR + 24, FLOOR + 33.6, z, z + 52, C.sofa);
    fill(XR - 32, XR - 20, FLOOR + 33.6, FLOOR + 62.4, z + U, z + 48, C.sofa);
  }
  fill(144, 192, FLOOR, FLOOR + 30.4, 216, 284, C.white);
  fill(160, 168, FLOOR + 30.4, FLOOR + 32, 240, 248, C.black, { plates: true });
  fill(160, 168, FLOOR + 32, FLOOR + 33.6, 240, 248, C.black, { plates: true, maxLen: 1 });

  // ---- bed alcove on the left wall ----
  const AL = { z0: 96, z1: 236, top: 118.4 };
  fill(X0, X0 + U, FLOOR, AL.top, AL.z0, AL.z1, C.wallDark, { studs: 'none' });
  for (const z of [AL.z0 - 16, AL.z1]) fill(X0, X0 + 12, FLOOR, AL.top, z, z + 16, C.wall, { studs: 'none' });
  fill(X0, X0 + 12, AL.top, AL.top + 14.4, AL.z0 - 16, AL.z1 + 16, C.wall);
  for (const z of [AL.z0, AL.z1 - 8]) fill(X0, X0 + 12, AL.top - 9.6, AL.top, z, z + 8, C.wall, { studs: 'none' });   // haunches
  for (let i = 0; i < 3; i++) {                                                                       // padded headboard
    const y = FLOOR + 35.2 + i * 22.4;
    fill(X0 + U, X0 + 2 * U, y, y + 20.8, AL.z0 + 12, AL.z1 - 12, C.tan, { studs: 'none', vary: 0.07 });
  }
  // Low platform with white drawer fronts.
  fill(X0 + U, X0 + 164, FLOOR, FLOOR + 19.2, AL.z0, AL.z1, C.white);
  for (let i = 0; i < 3; i++) fill(X0 + 12 + i * 52, X0 + 56 + i * 52, FLOOR + 3.2, FLOOR + 16, AL.z0 - U, AL.z0, C.linen, { studs: 'none' });
  for (const z of [104, 172]) fill(X0 + 164, X0 + 168, FLOOR + 3.2, FLOOR + 16, z, z + 56, C.linen, { studs: 'none' });
  fill(X0 + 8, X0 + 156, FLOOR + 19.2, FLOOR + 33.6, AL.z0 + 8, AL.z1 - 8, C.mattress);
  for (const z of [124, 180]) fill(X0 + 12, X0 + 48, FLOOR + 33.6, FLOOR + 41.6, z, z + 28, C.linen);
  solid(X0 + 84, FLOOR + 17, 166, 164, 34, 140);
  // Bedside cube with its reading light.
  fill(X0 + U, X0 + 48, FLOOR, FLOOR + 41.6, 258, 302, C.white, { studs: 'none' });
  fill(X0 + 8, X0 + 44, FLOOR + 41.6, FLOOR + 44.8, 262, 298, C.linen);
  fill(X0, X0 + 24, 22.4, 24, 272, 276, C.black, { plates: true, studs: 'none' });
  fill(X0 + 20, X0 + 32, 20.8, 22.4, 272, 276, '#fff0cf', { plates: true, studs: 'none', mat: 'glow', gain: 2.4 });

  // ---- bookshelf by the window, and the piles that no longer fit on it ----
  fill(X0, X0 + 28, FLOOR, FLOOR + 43.2, -24, 64, C.white, { studs: 'none' });
  for (const z of [0, 40]) fill(X0 + 28, X0 + 32, FLOOR + 6.4, FLOOR + 36.8, z - 18, z + 18, C.linen, { studs: 'none' });
  for (const z of [-24, 60]) fill(X0, X0 + 24, -30.4, 86.4, z, z + U, C.white, { studs: 'none' });
  for (const y of [-8, 22.4, 52.8, 83.2]) {
    fill(X0, X0 + 24, y, y + HP, -20, 60, C.white, { plates: true, studs: y > 80 ? 'all' : 'none' });
    for (let z = -20; z < 56; z += U) {
      if (rnd() < 0.14) continue;
      const hgt = (3 + Math.floor(rnd() * 3)) * 3 * HP;
      fill(X0 + U, X0 + 16, y + HP, y + HP + hgt, z, z + U, C.books[Math.floor(rnd() * C.books.length)], { studs: 'none' });
    }
  }
  for (const [x, z, n] of [[X0 + 52, 66, 9], [X0 + 44, 88, 14], [X0 + 72, 80, 6], [-20, ZF - 24, 12], [8, ZF - 18, 7]]) {
    let y = FLOOR;
    for (let i = 0; i < n; i++) {
      const t = (1 + Math.floor(rnd() * 2)) * HP;
      xf(frame(x + (rnd() - 0.5) * 3, z + (rnd() - 0.5) * 3, (rnd() - 0.5) * 0.5), () =>
        fill(-8, 8, y, y + t, -12, 12, C.books[Math.floor(rnd() * C.books.length)], { plates: true, studs: 'all' }));
      y += t;
    }
  }

  // ---- ceiling rail and projector arm ----
  fill(-180, 200, CEIL - 4.8, CEIL, 22, 30, C.black, { studs: 'none' });
  fill(56, 64, CEIL - 4.8, CEIL, 30, 212, C.black, { studs: 'none' });
  fill(-46, -22, CEIL - 14.4, CEIL - 4.8, 18, 34, C.black, { studs: 'none' });
  const car = V(-34, CEIL - 14, 26), elbow = V(0, 144, 20), head = V(-16, 126, 8);
  bar(car, elbow, C.black);
  bar(elbow, head, C.black);
  fill(-24, -8, 118.4, 124.8, 0, 12, C.white, { studs: 'none' });
  for (const x of [-20, -12]) fill(x - 2, x + 2, 116.8, 118.4, 4, 8, '#f2fff8', { plates: true, studs: 'none', mat: 'glow', gain: 3.2 });

  // ---- the chair, pushed back from the table ----
  xf(frame(-116, 62, 0.5), () => {
    const F = FLOOR;
    fill(-24, 24, F + 40, F + 51.2, -22, 22, C.velvet);
    fill(-24, 24, F + 56, F + 102.4, -28, -20, C.velvet);
    for (const s of [-1, 1]) {
      for (const z of [-24, 16]) fill(s * 24, s * 28, F, F + 62.4, z, z + U, C.chrome, { studs: 'none' });
      fill(s * 24, s * 28, F + 62.4, F + 65.6, -24, 20, C.chrome, { plates: true, studs: 'none' });
      fill(s * 24, s * 28, F + 65.6, F + 67.2, -16, 12, C.black, { plates: true });
      fill(s * 24, s * 28, F, F + HP, -20, 16, C.chrome, { plates: true, studs: 'none' });
    }
    for (const z of [-20, 12]) fill(-24, 24, F + 35.2, F + 40, z, z + U, C.chrome, { studs: 'none' });
  });

  // ================= the bench =================
  br.at('desk');
  fill(-76, 76, -6.4, -HP, -40, 40, C.desk, { studs: 'none', solid: true });
  fill(-76, 76, -HP, 0, -40, 40, C.desk, { plates: true, wide: true, studs: 'none' });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) fill(sx * 64, sx * 72, FLOOR, -6.4, sz * 28, sz * 36, C.chrome, { studs: 'none' });
    fill(sx * 64, sx * 72, FLOOR + 14.4, FLOOR + 19.2, -28, 28, C.chrome, { studs: 'none' });
  }
  // Tumbler of water.
  fill(-60, -52, 0, 9.6, -36, -28, '#dfeceb', { mat: 'trans', studs: 'none' });
  solid(-56, 4.8, -32, 8, 9.6, 8);
  // Open instrument case with its stylus.
  fill(40, 64, 0, 3.2, -32, -20, C.black, { plates: true });
  fill(40, 64, 3.2, 14.4, -36, -32, C.black, { studs: 'none' });
  solid(52, 5, -28, 24, 10, 16);
  fill(24, 36, 0, HP, -24, -20, C.chrome, { plates: true, studs: 'none' });
  fill(20, 24, 0, HP, -24, -20, '#bfe9ff', { plates: true, studs: 'none', mat: 'glow', gain: 3 });
  // Bowl of noodles.
  fill(-24, -8, 0, HP, -36, -20, '#27414a', { plates: true, studs: 'none' });
  fill(-24, -8, HP, 6.4, -36, -32, '#27414a');
  fill(-24, -8, HP, 6.4, -24, -20, '#27414a');
  fill(-24, -20, HP, 6.4, -32, -24, '#27414a');
  fill(-12, -8, HP, 6.4, -32, -24, '#27414a');
  fill(-20, -12, HP, 2 * HP, -32, -24, '#d9cfae', { plates: true, studs: 'all' });
  solid(-16, 3.2, -28, 16, 6.4, 16);

  // ================= the city opposite, in micro-scale =================
  br.at('city');
  const CB = (UC * 3 * PH) / P; // city brick course, cm
  const LIT = ['#ffb84d', '#6bd9c7', '#f2e6b3', '#ff8c38', '#8ccce6'];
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
        // A storey of rooms: piers with transparent bricks between, some of them lit.
        brick(1, tone());
        while (s < n) {
          if (rnd() > 0.68) brick(2, LIT[Math.floor(rnd() * LIT.length)], { mat: 'glow', gain: 0.4 + rnd() * 1.8, vary: 0.2 });
          else brick(2, '#0b1517', { vary: 0.3 });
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
  };
  // The block across the light well steps down in the middle, so the towers behind show over it.
  tower(-888, -240, -600, 240, 38, 1);
  tower(-240, 504, -540, 240, 30);
  tower(504, 1104, -620, 240, 44, -1);
  tower(-1704, -984, -720, 360, 60, 1);
  tower(1200, 1920, -760, 360, 56, -1);
  tower(-360, 264, -1000, 240, 54, 1);
  tower(-936, -408, -1300, 240, 72);
  tower(312, 912, -1500, 240, 82);
  tower(-2424, -1800, -1100, 240, 52, 1);
  tower(2016, 2616, -1200, 240, 66, -1);

  // ---------- materials: the play bricks' plastic, tinted per instance ----------
  const mats = brickMats();
  const stats = br.build(group, mats, new Set(['furn', 'desk']));
  group.userData.brickStats = stats;

  // ---------- glazing and weather ----------
  const winW = 2 * WIN.x, winH = WIN.y1 - WIN.y0, winY = (WIN.y0 + WIN.y1) / 2, glassZ = gz0 + U;
  const pane = (mat, z, order) => {
    const m = add(new THREE.PlaneGeometry(winW, winH), mat, 0, winY, z, { cast: false, receive: false });
    m.renderOrder = order;
    return m;
  };
  pane(new THREE.MeshBasicMaterial({ color: '#6f9a92', transparent: true, opacity: 0.16, depthWrite: false, fog: false }), glassZ - 0.6, 4);
  pane(new THREE.MeshPhysicalMaterial({ color: '#b9c8e2', transparent: true, opacity: 0.08, roughness: 0.04, depthWrite: false }), glassZ - 0.4, 5);
  const wet = (tex, o, z, order, size) => {
    tex.repeat.set(winW / size, winH / size);
    return pane(new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: o, depthWrite: false, fog: false, color: new THREE.Color(0.85, 0.95, 1.1),
    }), z, order);
  };
  wet(rainGlassTexture('drops', 4), 0.3, glassZ - 0.2, 6, 95);
  const runs = wet(rainGlassTexture('runs', 8), 0.22, glassZ, 7, 120);

  const N = 1800;
  const pos = new Float32Array(N * 6);
  const flakes = [];
  for (let i = 0; i < N; i++) {
    flakes.push({ x: (rnd() - 0.5) * 2600, y: (rnd() - 0.5) * 1500, z: ZB - 90 - rnd() ** 1.5 * 1300, len: 14 + rnd() * 30, speed: 520 + rnd() * 420 });
  }
  const sleetGeo = new THREE.BufferGeometry();
  sleetGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sleet = new THREE.LineSegments(sleetGeo, new THREE.LineBasicMaterial({ color: '#d8ece6', transparent: true, opacity: 0.2, depthWrite: false, fog: false }));
  sleet.frustumCulled = false;
  group.add(sleet);
  const stepSleet = (dt) => {
    for (let i = 0; i < N; i++) {
      const f = flakes[i];
      f.y -= f.speed * dt;
      f.x += f.speed * 0.55 * dt;
      if (f.y < -750) f.y += 1500;
      if (f.x > 1300) f.x -= 2600;
      const o = i * 6;
      pos[o] = f.x; pos[o + 1] = f.y; pos[o + 2] = f.z;
      pos[o + 3] = f.x - f.len * 0.55; pos[o + 4] = f.y + f.len; pos[o + 5] = f.z;
    }
    sleetGeo.attributes.position.needsUpdate = true;
  };
  stepSleet(0);

  // Physics for the parts of the room a stray brick can reach.
  solid(0, FLOOR_Y / 2, ZB - WT / 2, winW, -FLOOR_Y, WT);
  solid((X0 + XR) / 2, (CEIL + FLOOR_Y) / 2, ZB - WT - 4, XR - X0, CEIL - FLOOR_Y, 8);
  solid(X0 - 4, (CEIL + FLOOR_Y) / 2, 140, 8, CEIL - FLOOR_Y, 400);
  solid(X1 + 4, (CEIL + FLOOR_Y) / 2, 42, 8, CEIL - FLOOR_Y, 196);

  // ---------- light ----------
  const key = shadowSpot(new THREE.SpotLight('#e9f6ef', 30000, 0, 0.7, 0.85, 2), { near: 20, far: 300 });
  key.position.set(-16, 116, 8);
  key.target.position.set(0, 0, 3);
  group.add(key, key.target);
  const winLight = new THREE.RectAreaLight('#7fb5ad', 3.2, winW, winH);
  winLight.position.set(0, winY, glassZ + 6);
  winLight.lookAt(0, 20, 200);
  group.add(winLight);
  const lamp = (color, intensity, dist, x, y, z) => {
    const l = new THREE.PointLight(color, intensity, dist, 2);
    l.position.set(x, y, z);
    group.add(l);
    return l;
  };
  lamp('#ffeccc', 30000, 700, X1 - 44, 104, 4);       // frosted panel by the window
  lamp('#ffeccc', 18000, 600, X0 + 44, 110, 24);      // over the bookshelf
  lamp('#ffeccc', 20000, 600, XR - 48, 104, 262);     // sofa bay
  lamp('#ffe2b8', 14000, 600, X0 + 44, 96, 284);      // bedside
  lamp('#ffc880', 60000, 520, 76, 96, 470);           // kitchen
  lamp('#ffeccc', 26000, 420, -90, 96, 444);          // corridor
  group.add(new THREE.HemisphereLight('#bcd3cc', '#3a4743', 0.42));

  return {
    group,
    colliders: k.colliders,
    background: HAZE,
    fog: new THREE.Fog(HAZE, 440, 1900),
    envIntensity: 0.7,
    exposure: 1.0,
    bloom: { strength: 0.32, radius: 0.75, threshold: 1.5 },
    mat: '#3d4a4c',
    tray: { color: '#b9bdb6', roughness: 0.6 },
    vignette: 'rgba(4, 12, 10, 0.55)',
    ready: k.ready(),
    dispose: k.dispose,
    update(dt) {
      stepSleet(dt);
      runs.material.map.offset.y += dt * 0.03;
    },
  };
}
