import { P, TICK } from './constants.js';
import { ring, arc } from './partGeometry.js';
import { SNAPS } from './snaps.js';

// The part catalogue. Each part has a footprint of w × d studs and a height of
// h plates, and is always built studs-up. On top of that box a part can say:
//   mask(i, j)   which footprint cells it really covers
//   studs        'none', a list of [i, j] (or [i, j, tick]) or a test (i, j)
//   socks        the same, for the cells underneath that accept a stud
//   cols(def)    custom occupied columns [i, j, tick0, tick1, type]
//   kind         'hole' (slides over a pin or axle) or 'rod' (pin or axle)
//   build(k, def) draws the body with the kit from partGeometry.js
// A vertical tick is a quarter plate.

export const PARTS = {};
export const CATEGORIES = [
  ['bricks', 'Bricks'],
  ['plates', 'Plates'],
  ['tiles', 'Tiles'],
  ['tilesRound', 'Tiles Round & Curved'],
  ['tilesSpecial', 'Tiles Special'],
  ['sloped', 'Bricks Sloped'],
  ['curved', 'Bricks Curved'],
  ['round', 'Bricks Round & Cones'],
  ['wedged', 'Bricks Wedged'],
  ['special', 'Bricks Special'],
  ['panels', 'Panels'],
  ['windows', 'Windows & Doors'],
  ['windscreens', 'Windscreens'],
  ['fences', 'Bars, Ladders & Fences'],
  ['containers', 'Containers'],
  ['hinges', 'Hinges & Turntables'],
  ['baseplates', 'Baseplates'],
  ['tBricks', 'Technic Bricks'],
  ['tBeams', 'Technic Beams'],
  ['tPins', 'Technic Pins'],
  ['tAxles', 'Technic Axles'],
  ['tBushes', 'Technic Bushes'],
].map(([id, label]) => ({ id, label, parts: [] }));

function add(cat, id, label, short, w, d, h, build, extra = {}) {
  PARTS[id] = { id, cat, label, short, w, d, h, build, ...extra };
}

const shell = (k) => k.shell();
const none = 'none';
const rect = (w, d) => [[0, 0], [w, 0], [w, d], [0, d]];

function inside(poly, x, z) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
// True when a whole stud at cell (i, j) sits inside the outline.
const studFits = (poly) => (i, j) => [[0, 0], [0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]]
  .every(([a, c]) => inside(poly, i + 0.5 + a, j + 0.5 + c));
const cellIn = (poly) => (i, j) => inside(poly, i + 0.5, j + 0.5);
const mirror = (poly, w) => poly.map(([x, z]) => [w - x, z]).reverse();

// ----------------------------------------------------------------- bricks
for (const [w, d] of [[1, 1], [1, 2], [1, 3], [1, 4], [1, 6], [1, 8], [1, 10], [1, 12], [1, 16],
  [2, 2], [2, 3], [2, 4], [2, 6], [2, 8], [2, 10], [4, 6], [4, 10]]) {
  add('bricks', `b${w}x${d}`, `Brick ${w} × ${d}`, `${w}×${d}`, w, d, 3, shell);
}
for (const [w, d, h] of [[1, 1, 3], [1, 2, 2], [1, 4, 3], [1, 1, 5], [1, 2, 5], [2, 2, 3], [2, 4, 3]]) {
  add('bricks', `b${w}x${d}x${h}`, `Brick ${w} × ${d} × ${h}`, `${w}×${d}×${h}`, w, d, h * 3, shell);
}
const ell = (n, a) => [[0, 0], [n, 0], [n, a], [a, a], [a, n], [0, n]];
add('bricks', 'bCorner2', 'Brick corner 2 × 2', 'Corner 2×2', 2, 2, 3,
  (k) => k.py(ell(2, 1)), { mask: (i, j) => i < 1 || j < 1 });

// ----------------------------------------------------------------- plates
for (const [w, d] of [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 8], [1, 10], [1, 12],
  [2, 2], [2, 3], [2, 4], [2, 6], [2, 8], [2, 10], [2, 12], [2, 16], [3, 3],
  [4, 4], [4, 6], [4, 8], [4, 10], [4, 12], [6, 6], [6, 8], [6, 10], [6, 12], [6, 16], [8, 8], [8, 16]]) {
  add('plates', `p${w}x${d}`, `Plate ${w} × ${d}`, `${w}×${d}`, w, d, 1, (k) => k.shell(1, { hollow: w * d <= 64 }));
}
add('plates', 'pCorner2', 'Plate corner 2 × 2', 'Corner 2×2', 2, 2, 1,
  (k) => k.py(ell(2, 1)), { mask: (i, j) => i < 1 || j < 1 });
add('plates', 'pCorner4', 'Plate corner 4 × 4', 'Corner 4×4', 4, 4, 1,
  (k) => k.py(ell(4, 2)), { mask: (i, j) => i < 2 || j < 2 });

// ------------------------------------------------------------------ tiles
for (const [w, d] of [[1, 1], [1, 2], [1, 3], [1, 4], [1, 6], [1, 8], [2, 2], [2, 3], [2, 4], [2, 6], [3, 3], [4, 4], [6, 6], [8, 16]]) {
  add('tiles', `t${w}x${d}`, `Tile ${w} × ${d}`, `${w}×${d}`, w, d, 1, (k) => k.shell(1, { hollow: w * d <= 64 }), { studs: none });
}

// ------------------------------------------------- tiles round and curved
const roundMask = (n) => (i, j) => n < 4 || Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) <= n / 2 - 0.4;
for (const n of [1, 2, 3, 4]) {
  add('tilesRound', `tr${n}`, `Tile round ${n} × ${n}`, `Round ${n}×${n}`, n, n, 1,
    (k) => k.lathe(n / 2, n / 2, [[0, 0], [n / 2, 0], [n / 2, 1], [0, 1]], n > 2 ? 10 : 7),
    { studs: none, socks: roundMask(n) });
}
const quarter = (r, r0 = 0) => (r0
  ? [...arc(0, 0, r, r, 0, 90, 12), ...arc(0, 0, r0, r0, 90, 0, 8)]
  : [[0, 0], ...arc(0, 0, r, r, 0, 90, 12)]);
const ringMask = (r, r0) => (i, j) => {
  const m = Math.hypot(i + 0.5, j + 0.5);
  return m >= r0 + 0.35 && m <= r - 0.35;
};
add('tilesRound', 'trQ1', 'Tile round 1 × 1 quarter', 'Quarter 1×1', 1, 1, 1, (k) => k.py(quarter(1)), { studs: none });
add('tilesRound', 'trQ4', 'Tile round corner 4 × 4', 'Quarter 4×4', 4, 4, 1, (k) => k.py(quarter(4)),
  { studs: none, mask: (i, j) => Math.hypot(i + 0.5, j + 0.5) <= 3.7 });
add('tilesRound', 'trMac2', 'Tile round corner 2 × 2 macaroni', 'Macaroni 2×2', 2, 2, 1, (k) => k.py(quarter(2, 1)),
  { studs: none, socks: ringMask(2, 1), mask: (i, j) => i + j > 0 });
add('tilesRound', 'trHalf1', 'Tile round 1 × 1 half circle extended', 'Half 1×1', 1, 1, 1,
  (k) => k.py([[0, 0], [1, 0], ...arc(0.5, 0.5, 0.5, 0.5, 0, 180, 10)]), { studs: none });
add('tilesRound', 'trHalf2', 'Tile round 1 × 2 half circle', 'Half 1×2', 2, 1, 1,
  (k) => k.py([[0, 0], [2, 0], ...arc(1, 0, 1, 1, 0, 180, 14)]), { studs: none });

// ---------------------------------------------------------- tiles special
add('tilesSpecial', 'tsGrille', 'Tile special 1 × 2 grille', 'Grille 1×2', 1, 2, 1, (k) => {
  k.box(0, 1, 0, 0.5, 0, 2);
  for (let i = 0; i < 5; i++) k.box(0, 1, 0.5, 1, 0.12 + i * 0.37, 0.12 + i * 0.37 + 0.2, { bv: 0.012 });
}, { studs: none });
add('tilesSpecial', 'tsCorner', 'Tile special 2 × 2 corner', 'Corner 2×2', 2, 2, 1,
  (k) => k.py(ell(2, 1)), { studs: none, mask: (i, j) => i < 1 || j < 1 });
const penta = [[0, 0], [2, 0], [2, 2], [1, 3], [0, 2]];
add('tilesSpecial', 'tsPenta', 'Tile special 2 × 3 pentagonal', 'Pentagon 2×3', 2, 3, 1, (k) => k.py(penta), { studs: none });
const tri2 = [[0, 0], [2, 0], [0, 2]];
add('tilesSpecial', 'tsTri', 'Tile special 2 × 2 triangular', 'Triangle 2×2', 2, 2, 1, (k) => k.py(tri2),
  { studs: none, mask: (i, j) => i + j < 2 });
const frustum = (k, w, d, h, base, inset) => k.poly([
  [0, 0, 0], [w, 0, 0], [w, 0, d], [0, 0, d], [0, base, 0], [w, base, 0], [w, base, d], [0, base, d],
  [inset, h, inset], [w - inset, h, inset], [w - inset, h, d - inset], [inset, h, d - inset],
], [[0, 1, 2, 3], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
  [4, 5, 9, 8], [5, 6, 10, 9], [6, 7, 11, 10], [7, 4, 8, 11], [8, 9, 10, 11]]);
add('tilesSpecial', 'tsPyramid', 'Tile special 1 × 1 pyramid', 'Pyramid 1×1', 1, 1, 2, (k) => frustum(k, 1, 1, 2, 0.4, 0.46), { studs: none });
add('tilesSpecial', 'tsIngot', 'Tile special 1 × 2 ingot', 'Ingot 1×2', 1, 2, 1, (k) => frustum(k, 1, 2, 1, 0.12, 0.12), { studs: none });
add('tilesSpecial', 'tsHandle', 'Tile special 1 × 2 with handle', 'Handle 1×2', 1, 2, 4, (k) => {
  k.shell(1);
  k.rod([0.5, 1, 0.4], [0.5, 3.6, 0.4], 0.13);
  k.rod([0.5, 1, 1.6], [0.5, 3.6, 1.6], 0.13);
  k.rod([0.5, 3.6, 0.25], [0.5, 3.6, 1.75], 0.13);
}, { studs: none, boxes: [[0, 10, 0, 4, 0, 20, 's'], [0, 4, 4, 16, 0, 2, 's'], [0, 4, 4, 16, 18, 20, 's'], [0, 4, 12, 16, 2, 18, 'b']] });

// ----------------------------------------------------------- bricks sloped
// Slopes fall away along +z. flat is how many stud rows stay level on top.
const slopeLine = (d, h, flat, lip = 0.45) => [[0, 0], [d, 0], [d, lip], [flat, h], [0, h]];
function slope(id, label, short, w, d, h, flat) {
  add('sloped', id, label, short, w, d, h, (k) => k.px(slopeLine(d, h, flat)),
    { studs: flat ? (i, j) => j < flat : none });
}
slope('s30_1x1', 'Slope 30° 1 × 1 × ⅔', '30° 1×1', 1, 1, 2, 0);
slope('s30_1x2', 'Slope 30° 1 × 2 × ⅔', '30° 1×2', 2, 1, 2, 0);
for (const w of [1, 2, 4]) slope(`s33_3x${w}`, `Slope 33° 3 × ${w}`, `33° 3×${w}`, w, 3, 3, 1);
for (const w of [1, 2, 3, 4, 8]) slope(`s45_2x${w}`, `Slope 45° 2 × ${w}`, `45° 2×${w}`, w, 2, 3, 1);
slope('s18_4x1', 'Slope 18° 4 × 1', '18° 4×1', 1, 4, 3, 1);
slope('s18_4x2', 'Slope 18° 4 × 2', '18° 4×2', 2, 4, 3, 1);
slope('s65_2x1x2', 'Slope 65° 2 × 1 × 2', '65° 2×1×2', 1, 2, 6, 1);
slope('s75_2x1x3', 'Slope 75° 2 × 1 × 3', '75° 2×1×3', 1, 2, 9, 1);
slope('s75_2x2x3', 'Slope 75° 2 × 2 × 3', '75° 2×2×3', 2, 2, 9, 1);
slope('s55_6x1x5', 'Slope 55° 6 × 1 × 5', '55° 6×1×5', 1, 6, 15, 2);
function inverted(id, label, short, w, d, flat) {
  add('sloped', id, label, short, w, d, 3,
    (k) => k.px([[0, 0], [flat, 0], [d, 2.4], [d, 3], [0, 3]]), { socks: (i, j) => j < flat });
}
inverted('si45_2x1', 'Slope inverted 45° 2 × 1', 'Inv 45° 2×1', 1, 2, 1);
inverted('si45_2x2', 'Slope inverted 45° 2 × 2', 'Inv 45° 2×2', 2, 2, 1);
inverted('si33_3x1', 'Slope inverted 33° 3 × 1', 'Inv 33° 3×1', 1, 3, 1);
inverted('si33_3x2', 'Slope inverted 33° 3 × 2', 'Inv 33° 3×2', 2, 3, 1);
for (const w of [2, 4]) {
  add('sloped', `sd45_2x${w}`, `Slope 45° 2 × ${w} double`, `Ridge 2×${w}`, w, 2, 3,
    (k) => k.px([[0, 0], [2, 0], [2, 0.45], [1.12, 3], [0.88, 3], [0, 0.45]]), { studs: none });
}
add('sloped', 'sOut45', 'Slope 45° 2 × 2 outside corner', 'Corner out', 2, 2, 3, (k) => {
  const l = 0.45;
  k.poly([
    [0, 0, 0], [2, 0, 0], [2, 0, 2], [0, 0, 2], // 0-3 base
    [2, l, 0], [2, l, 2], [0, l, 2], // 4-6 lip
    [0, 3, 0], [1, 3, 0], [1, 3, 1], [0, 3, 1], // 7-10 top
  ], [[0, 1, 2, 3], [0, 1, 4, 8, 7], [0, 3, 6, 10, 7], [1, 2, 5, 4], [3, 2, 5, 6],
    [8, 4, 5, 9], [10, 9, 5, 6], [7, 8, 9, 10]]);
}, { studs: [[0, 0]] });
add('sloped', 'sIn45', 'Slope 45° 2 × 2 inside corner', 'Corner in', 2, 2, 3, (k) => {
  k.px(slopeLine(2, 3, 1));
  k.pz(slopeLine(2, 3, 1));
}, { studs: (i, j) => i < 1 || j < 1 });

// ----------------------------------------------------------- bricks curved
const bow = (d, h, flat, lip = 0.4) => [[0, 0], [d, 0], ...arc(flat, lip, d - flat, h - lip, 0, 90, 12), [0, h]];
function curved(id, label, short, w, d, h, flat) {
  add('curved', id, label, short, w, d, h, (k) => k.px(bow(d, h, flat)), { studs: flat ? (i, j) => j < flat : none });
}
curved('c2x1', 'Slope curved 2 × 1', 'Curved 2×1', 1, 2, 2, 0);
curved('c2x2', 'Slope curved 2 × 2', 'Curved 2×2', 2, 2, 2, 0);
curved('c3x1', 'Slope curved 3 × 1', 'Curved 3×1', 1, 3, 3, 0);
curved('c3x2', 'Slope curved 3 × 2', 'Curved 3×2', 2, 3, 3, 0);
curved('c4x1', 'Slope curved 4 × 1', 'Curved 4×1', 1, 4, 3, 0);
curved('c4x2', 'Slope curved 4 × 2', 'Curved 4×2', 2, 4, 3, 0);
curved('c2x2s', 'Slope curved 2 × 2 with studs', 'Curved 2×2 studs', 2, 2, 3, 1);
// The studs sit a brick up; the curve behind them rises a plate higher.
add('curved', 'c2x4s', 'Brick curved 2 × 4 × 1⅓ with studs', 'Bonnet 2×4', 4, 2, 4, (k) => k.px(bow(2, 4, 1)), {
  studs: [0, 1, 2, 3].map((i) => [i, 0, 12]),
  cols: () => [0, 1, 2, 3].flatMap((i) => [[i, 0, 0, 12, 's'], [i, 1, 0, 16, 's']]),
});
curved('c3x1s', 'Slope curved 3 × 1 with stud', 'Curved 3×1 stud', 1, 3, 3, 1);
add('curved', 'c4x1d', 'Slope curved 4 × 1 double', 'Double 4×1', 1, 4, 2,
  (k) => k.px([[0, 0], [4, 0], ...arc(3, 0.4, 1, 1.6, 0, 90, 8), ...arc(1, 0.4, 1, 1.6, 90, 180, 8)]),
  { studs: none });
function arch(id, label, d, h, rise) {
  const a = d / 2 - 1; // half the opening
  add('curved', id, label, label.replace('Brick arch ', 'Arch ').replace(/ × /g, '×'), 1, d, h,
    (k) => k.px([[0, 0], [1, 0], ...arc(d / 2, 0, a, rise, 180, 0, 16), [d, 0], [d, h], [0, h]]),
    {
      socks: (i, j) => j < 1 || j >= d - 1,
      cols: (def) => {
        const out = [];
        for (let j = 0; j < d; j++) {
          const e = Math.max(Math.abs(j - d / 2), Math.abs(j + 1 - d / 2));
          const free = e >= a ? 0 : Math.floor(rise * 4 * Math.sqrt(1 - (e / a) ** 2));
          out.push([0, j, j < 1 || j >= d - 1 ? 0 : free, def.H, 's']);
        }
        return out;
      },
    });
}
arch('a1x3', 'Brick arch 1 × 3', 3, 3, 2);
arch('a1x4', 'Brick arch 1 × 4', 4, 3, 2);
arch('a1x6', 'Brick arch 1 × 6', 6, 3, 2);
arch('a1x4x2', 'Brick arch 1 × 4 × 2', 4, 6, 5);
arch('a1x6x2', 'Brick arch 1 × 6 × 2', 6, 6, 5);
arch('a1x8x2', 'Brick arch 1 × 8 × 2', 8, 6, 5);
// Half arches: a foot at one end, sweeping up and over to a studded top at
// the other. spans is each stud row's solid stretch, in ticks.
function halfArch(id, label, h, spans, studs) {
  add('curved', id, label, label.replace('Brick arch ', 'Arch ').replace(/ × /g, '×'), 1, spans.length, h,
    (k) => spans.forEach(([y0, y1], j) => k.box(0, 1, y0 / 4, y1 / 4, j, j + 1)),
    {
      studs,
      socks: spans.map(([y0], j) => [0, j, y0]).filter(([, , y0]) => y0 === 0),
      cols: () => spans.map(([y0, y1], j) => [0, j, y0, y1, 's']),
    });
}
halfArch('a1x3x2', 'Brick arch 1 × 3 × 2', 6, [[15, 24], [0, 24], [0, 12]], [[0, 0, 24], [0, 1, 24], [0, 2, 12]]);
halfArch('a1x3x3', 'Brick arch 1 × 3 × 3', 9, [[26, 36], [0, 36], [0, 24]], [[0, 0, 36], [0, 1, 36], [0, 2, 24]]);
halfArch('a1x6x3', 'Brick arch 1 × 6 × 3', 10, [[32, 36], [32, 36], [30, 40], [24, 40], [0, 36], [0, 26]], [[0, 0, 36], [0, 1, 36]]);

// ------------------------------------------------- bricks round and cones
const can = (n, h) => (k) => k.lathe(n / 2, n / 2, [[0, 0], [n / 2, 0], [n / 2, h], [0, h]], n > 2 ? 10 : 7);
add('round', 'r1', 'Brick round 1 × 1', 'Round 1×1', 1, 1, 3,
  (k) => k.lathe(0.5, 0.5, [[0, 0], [0.38, 0], [0.38, 0.5], [0.5, 0.5], [0.5, 3], [0, 3]], 7));
add('round', 'r2', 'Brick round 2 × 2', 'Round 2×2', 2, 2, 3, can(2, 3));
add('round', 'r2x2', 'Brick round 2 × 2 × 2', 'Round 2×2×2', 2, 2, 6, can(2, 6));
add('round', 'r4', 'Brick round 4 × 4', 'Round 4×4', 4, 4, 3, can(4, 3), { studs: roundMask(4), socks: roundMask(4) });
add('round', 'cone1', 'Cone 1 × 1', 'Cone 1×1', 1, 1, 3,
  (k) => k.lathe(0.5, 0.5, [[0, 0], [0.5, 0], [0.5, 0.5], [0.34, 3], [0, 3]], 7));
add('round', 'cone2', 'Cone 2 × 2 × 2', 'Cone 2×2×2', 2, 2, 6, (k) => {
  k.lathe(1, 1, [[0, 0], [1, 0], [1, 1], [0.42, 6], [0, 6]], 8);
  k.stud(1, 1, 6);
}, { studs: none });
add('round', 'cone3', 'Cone 3 × 3 × 2', 'Cone 3×3×2', 3, 3, 6,
  (k) => k.lathe(1.5, 1.5, [[0, 0], [1.5, 0], [1.5, 1], [0.5, 6], [0, 6]], 10),
  { studs: [[1, 1]], socks: (i, j) => i === 1 || j === 1 });
add('round', 'cone4', 'Cone 4 × 4 × 2', 'Cone 4×4×2', 4, 4, 6,
  (k) => k.lathe(2, 2, [[0, 0], [2, 0], [2, 1], [1, 6], [0, 6]], 10),
  { studs: (i, j) => i > 0 && i < 3 && j > 0 && j < 3, socks: roundMask(4) });
const domeLine = (r, h) => [[0, 0], [r, 0], ...arc(0, 0.6, r, h - 0.6, 0, 90, 8)];
add('round', 'dome2', 'Brick round 2 × 2 dome top', 'Dome 2×2', 2, 2, 3, (k) => {
  k.lathe(1, 1, domeLine(1, 3), 8);
  k.stud(1, 1, 2.8);
}, { studs: none });
add('round', 'dome3', 'Brick round 3 × 3 dome top', 'Dome 3×3', 3, 3, 4,
  (k) => k.lathe(1.5, 1.5, [[0, 0], [1.5, 0], ...arc(0, 0.6, 1.5, 3.4, 0, 70, 8), [0, 4]], 10),
  { studs: [[1, 1]], socks: (i, j) => i === 1 || j === 1 });
// The ring only reaches the two end studs; the far corner cell holds the bulge
// of the curve and nothing to build on.
add('round', 'mac2', 'Brick round corner 2 × 2 macaroni', 'Macaroni 2×2', 2, 2, 3, (k) => k.py(quarter(2, 1)),
  { studs: ringMask(2, 1), socks: ringMask(2, 1), mask: (i, j) => i + j > 0 });
add('round', 'mac4', 'Brick round corner 4 × 4 macaroni', 'Macaroni 4×4', 4, 4, 3, (k) => k.py(quarter(4, 2)),
  { mask: ringMask(4, 2), studs: [[0, 3], [2, 2], [3, 0]] });

// ----------------------------------------------------------- bricks wedged
// studs: where the real part has them, when that is fewer than would fit.
function wedge(id, label, short, w, d, outline, studs) {
  add('wedged', id, label, short, w, d, 3, (k) => k.py(outline), { studs: studs || studFits(outline), socks: studFits(outline) });
}
function wedgePair(id, label, short, w, d, outline, studs) {
  wedge(`${id}R`, `${label} right`, `${short} R`, w, d, outline, studs);
  wedge(`${id}L`, `${label} left`, `${short} L`, w, d, mirror(outline, w), studs && ((i, j) => studs(w - 1 - i, j)));
}
wedgePair('w3x2', 'Wedge 3 × 2', 'Wedge 3×2', 2, 3, [[0, 0], [2, 0], [2, 1], [1, 3], [0, 3]], (i) => i === 0);
wedgePair('w4x2', 'Wedge 4 × 2', 'Wedge 4×2', 2, 4, [[0, 0], [2, 0], [2, 1], [1, 4], [0, 4]], (i) => i === 0);
wedgePair('w2x1', 'Wedge 2 × 1 with 45° cut', 'Wedge 2×1', 1, 2, [[0, 0], [1, 0], [1, 1], [0.3, 2], [0, 2]]);
wedge('wf2', 'Brick facet 2 × 2', 'Facet 2×2', 2, 2, [[0, 0], [2, 0], [2, 1], [1, 2], [0, 2]], (i, j) => i + j === 1);
wedge('wf3', 'Brick facet 3 × 3', 'Facet 3×3', 3, 3, [[0, 0], [3, 0], [3, 1], [1, 3], [0, 3]], (i, j) => i + j === 2);
wedge('wf4', 'Brick facet 4 × 4', 'Facet 4×4', 4, 4, [[0, 0], [4, 0], [4, 2], [2, 4], [0, 4]], (i, j) => i + j === 3);
wedge('w4x4', 'Wedge 4 × 4 taper', 'Taper 4×4', 4, 4, [[0, 0], [4, 0], [3, 4], [1, 4]]);
// Two full-height wings with a stud each, and a 2 × 2 deck a plate lower between them.
const bowWedge = [[0, 0], [4, 0], [4, 1], [3, 3], [1, 3], [0, 1]];
add('wedged', 'w3x4', 'Wedge 3 × 4 bow', 'Bow 3×4', 4, 3, 3, (k) => k.py(bowWedge), {
  studs: [[0, 0, 12], [3, 0, 12], [1, 1, 8], [1, 2, 8], [2, 1, 8], [2, 2, 8]],
  socks: studFits(bowWedge),
  cols: () => [0, 1, 2, 3].flatMap((i) => [0, 1, 2].map((j) => [i, j, 0, i % 3 ? 8 : 12, 's'])),
});
wedge('w6x4', 'Wedge 6 × 4 taper', 'Taper 6×4', 4, 6, [[0, 0], [4, 0], [4, 2], [3, 6], [1, 6], [0, 2]]);

// ---------------------------------------------------------- bricks special
function sideStuds(id, label, short, w, d, faces) {
  add('special', id, label, short, w, d, 3, (k) => {
    k.shell();
    for (const f of faces) {
      if (f === '+x' || f === '-x') for (let j = 0; j < d; j++) k.sideStud(f === '+x' ? w : 0, 1.5, j + 0.5, [f === '+x' ? 1 : -1, 0]);
      else for (let i = 0; i < w; i++) k.sideStud(i + 0.5, 1.5, f === '+z' ? d : 0, [0, f === '+z' ? 1 : -1]);
    }
  }, {
    // Where those studs are for building on: [x, y, z, direction] in ticks
    // (see orient.js; directions 0 1 4 5 are +x -x +z -z).
    sideStuds: faces.flatMap((f) => (f === '+x' || f === '-x'
      ? Array.from({ length: d }, (_, j) => [f === '+x' ? w * 10 : 0, 6, j * 10 + 5, f === '+x' ? 0 : 1])
      : Array.from({ length: w }, (_, i) => [i * 10 + 5, 6, f === '+z' ? d * 10 : 0, f === '+z' ? 4 : 5]))),
  });
}
sideStuds('x1s1', 'Brick special 1 × 1 with stud on 1 side', '1×1 1 side', 1, 1, ['+x']);
sideStuds('x1s2a', 'Brick special 1 × 1 with studs on 2 adjacent sides', '1×1 2 adj', 1, 1, ['+x', '+z']);
sideStuds('x1s2o', 'Brick special 1 × 1 with studs on 2 opposite sides', '1×1 2 opp', 1, 1, ['+x', '-x']);
sideStuds('x1s4', 'Brick special 1 × 1 with studs on 4 sides', '1×1 4 sides', 1, 1, ['+x', '-x', '+z', '-z']);
sideStuds('x2s1', 'Brick special 1 × 2 with studs on 1 side', '1×2 1 side', 1, 2, ['+x']);
sideStuds('x2s2', 'Brick special 1 × 2 with studs on 2 sides', '1×2 2 sides', 1, 2, ['+x', '-x']);
sideStuds('x4s1', 'Brick special 1 × 4 with studs on 1 side', '1×4 1 side', 1, 4, ['+x']);
add('special', 'xHead', 'Brick special 1 × 1 headlight', 'Headlight', 1, 1, 3, (k) => {
  k.box(0, 0.78, 0, 3, 0, 1);
  k.box(0.78, 1, 0, 0.9, 0, 1);
  k.sideStud(0.78, 1.7, 0.5, [1, 0]);
}, {
  // The stud sits in a recess, and is hollow: a bar goes in, through to the hole in the back.
  sideStuds: [[8, 7, 5, 0]], clips: [[8, 7, 5, 0, 4]],
  boxes: [[0, 8, 0, 5, 0, 10, 's'], [0, 8, 9, 12, 0, 10, 's'], [0, 8, 5, 9, 0, 3, 's'], [0, 8, 5, 9, 7, 10, 's']],
});
// Relief on both long faces: a slightly narrower core with raised blocks.
const relief = (rows, stagger) => (k, def) => {
  const { d } = def, rh = 3 / rows;
  k.box(0.06, 0.94, 0, 3, 0, d);
  for (let r = 0; r < rows; r++) {
    const cuts = [0];
    if (stagger) for (let z = r % 2 ? 0.5 : 1; z < d; z += 1) cuts.push(z);
    cuts.push(d);
    for (let c = 0; c < cuts.length - 1; c++) {
      const z0 = cuts[c] + (c ? 0.03 : 0), z1 = cuts[c + 1] - (c < cuts.length - 2 ? 0.03 : 0);
      for (const [x0, x1] of [[0, 0.1], [0.9, 1]]) k.box(x0, x1, r * rh + 0.07, (r + 1) * rh - 0.07, z0, z1, { bv: 0.012, r: 0.012 });
    }
  }
};
add('special', 'xMas2', 'Brick special 1 × 2 masonry profile', 'Masonry 1×2', 1, 2, 3, relief(3, true));
add('special', 'xMas4', 'Brick special 1 × 4 masonry profile', 'Masonry 1×4', 1, 4, 3, relief(3, true));
add('special', 'xGrille', 'Brick special 1 × 2 with grille', 'Grille 1×2', 1, 2, 3, relief(5, false));
const logLine = () => {
  const ry = 0.5 / Math.sin(Math.PI / 3), out = [];
  for (let i = 0; i < 3; i++) out.push(...arc(0.5, i + 0.5, 0.5, ry, -60, 60, 6));
  for (let i = 2; i >= 0; i--) out.push(...arc(0.5, i + 0.5, 0.5, ry, 120, 240, 6));
  return out;
};
for (const d of [1, 2, 4]) {
  add('special', `xLog${d}`, `Brick special 1 × ${d} log`, `Log 1×${d}`, 1, d, 3, (k) => k.pz(logLine()));
}

// ------------------------------------------------------------------ panels
// The wall stands on the -x edge. Tall panels carry a studded top rail.
function panel(id, label, short, d, h, corner) {
  const tall = h >= 6 && !corner;
  add('panels', id, label, short, corner || 1, d, h, (k, def) => {
    const { w } = def;
    k.box(0, w, 0, 0.5, 0, d);
    k.box(0, 0.2, 0.3, h, 0, d);
    if (corner) k.box(0, w, 0.3, h, 0, 0.2);
    if (tall) {
      k.box(0, w, h - 1, h, 0, d);
      k.box(0, w, 0.3, h - 0.5, 0, 0.14);
      k.box(0, w, 0.3, h - 0.5, d - 0.14, d);
    }
  }, { studs: tall ? undefined : none });
}
panel('pn1x1c', 'Panel 1 × 1 × 1 corner', '1×1×1 corner', 1, 3, 1);
panel('pn1x2', 'Panel 1 × 2 × 1', '1×2×1', 2, 3);
panel('pn1x3', 'Panel 1 × 3 × 1', '1×3×1', 3, 3);
panel('pn1x4', 'Panel 1 × 4 × 1', '1×4×1', 4, 3);
panel('pn2x2c', 'Panel 2 × 2 × 1 corner', '2×2×1 corner', 2, 3, 2);
panel('pn1x2x2', 'Panel 1 × 2 × 2', '1×2×2', 2, 6);
panel('pn1x4x2', 'Panel 1 × 4 × 2', '1×4×2', 4, 6);
panel('pn1x2x3', 'Panel 1 × 2 × 3', '1×2×3', 2, 9);
panel('pn1x4x3', 'Panel 1 × 4 × 3', '1×4×3', 4, 9);
panel('pn1x6x5', 'Panel 1 × 6 × 5', '1×6×5', 6, 15);
panel('pn3x3x6c', 'Panel 3 × 3 × 6 corner', '3×3×6 corner', 3, 18, 3);
{
  // A curved wall: its two ends stop a brick short of the top and carry a stud each.
  const low = [[0, 1], [0, 2], [1, 0], [2, 0]], high = [[1, 1], [1, 2], [2, 1]];
  Object.assign(PARTS.pn3x3x6c, {
    studs: [[0, 2, 60], [2, 0, 60]],
    mask: (i, j) => [...low, ...high].some(([a, b]) => a === i && b === j),
    cols: () => [...low.map(([i, j]) => [i, j, 0, 60, 's']), ...high.map(([i, j]) => [i, j, 0, 72, 's'])],
  });
}

// ------------------------------------------------------- windows and doors
function frame(id, label, short, w, d, h, { glass = true, door = false } = {}) {
  add('windows', id, label, short, w, d, h, (k) => {
    const t = 0.18;
    k.px(rect(d, h), [[[t, 0.7], [d - t, 0.7], [d - t, h - 1], [t, h - 1]]]);
    if (door) {
      k.box(w / 2 - 0.14, w / 2 + 0.14, 0.75, h - 1.05, t + 0.03, d - t - 0.03);
      k.rod([w / 2, h * 0.45, d - t - 0.3], [w / 2 + 0.34, h * 0.45, d - t - 0.3], 0.07);
    }
    if (glass) {
      k.glass();
      k.box(w / 2 - 0.07, w / 2 + 0.07, 0.7, h - 1, t, d - t, { bv: 0.01, r: 0.01 });
    }
  }, { glass });
}
frame('wn1x2x2', 'Window 1 × 2 × 2', '1×2×2', 1, 2, 6);
frame('wn1x2x3', 'Window 1 × 2 × 3', '1×2×3', 1, 2, 9);
frame('wn1x4x3', 'Window 1 × 4 × 3', '1×4×3', 1, 4, 9);
frame('wn1x4x5', 'Window 1 × 4 × 5', '1×4×5', 1, 4, 15);
frame('wn1x4x6', 'Window 1 × 4 × 6', '1×4×6', 1, 4, 18);
frame('wn2x4x3', 'Window 2 × 4 × 3', '2×4×3', 2, 4, 9);
frame('df1x4x6', 'Door frame 1 × 4 × 6', 'Frame 1×4×6', 1, 4, 18, { glass: false });
frame('dr1x4x6', 'Door 1 × 4 × 6 with frame', 'Door 1×4×6', 1, 4, 18, { glass: false, door: true });
frame('dr1x3x4', 'Door 1 × 3 × 4 with frame', 'Door 1×3×4', 1, 3, 12, { glass: false, door: true });
add('windows', 'wnArch', 'Window 1 × 2 × 2⅔ with rounded top', 'Arched 1×2×2⅔', 1, 2, 8, (k) => {
  const t = 0.18;
  k.px([[0, 0], [2, 0], ...arc(1, 5.5, 1, 2.5, 0, 180, 14)],
    [[[t, 0.7], [2 - t, 0.7], ...arc(1, 5.5, 1 - t, 2.05, 0, 180, 12)]]);
  k.glass();
  k.px([[t, 0.7], [2 - t, 0.7], ...arc(1, 5.5, 1 - t, 2.05, 0, 180, 12)], null, 0.43, 0.57);
}, { glass: true, studs: none });

// ------------------------------------------------------------- windscreens
// w is the width, d the depth; the glass leans back onto a studded top bar.
function windscreen(id, label, short, w, d, h, studs = (i, j) => j === 0) {
  add('windscreens', id, label, short, w, d, h, (k) => {
    const t = 0.16;
    k.py(rect(w, d), [[[t, t], [w - t, t], [w - t, d - t], [t, d - t]]], 0, 1);
    k.box(0, w, h - 1, h, 0, 1);
    k.px([[1, h], [d, 1], [d - 0.22, 1], [0.8, h]]);
    const side = [[0, 1], [d, 1], [1, h], [0, h]];
    k.px(side, null, 0, t);
    k.px(side, null, w - t, w);
  }, { studs });
}
const ends = (w) => (i, j) => j === 0 && (i === 0 || i === w - 1);
windscreen('ws2x4x2', 'Windscreen 2 × 4 × 2', '2×4×2', 4, 2, 6, (i, j) => j === 0 || i === 0 || i === 3);
windscreen('ws2x4x3', 'Windscreen 2 × 4 × 3', '2×4×3', 4, 2, 9);
windscreen('ws2x6x2', 'Windscreen 2 × 6 × 2', '2×6×2', 6, 2, 6);
windscreen('ws3x4x1', 'Windscreen 3 × 4 × 1⅓', '3×4×1⅓', 4, 3, 4, ends(4));
windscreen('ws3x6x2', 'Windscreen 3 × 6 × 2', '3×6×2', 6, 3, 6, ends(6));
windscreen('ws4x4x3', 'Windscreen 4 × 4 × 3', '4×4×3', 4, 4, 9, none);
windscreen('ws6x4x2', 'Windscreen 6 × 4 × 2 canopy', '6×4×2', 4, 6, 6, none);

// -------------------------------------------------- bars, ladders, fences
const slots = (n, z0, pitch, width, y0, y1) => Array.from({ length: n }, (_, i) => [
  [z0 + i * pitch, y0], [z0 + i * pitch + width, y0], [z0 + i * pitch + width, y1], [z0 + i * pitch, y1],
]);
add('fences', 'f1x4x1', 'Fence 1 × 4 × 1', 'Fence 1×4×1', 1, 4, 3, (k) => {
  k.box(0, 1, 0, 1, 0, 4);
  k.px([[0, 1], [4, 1], [4, 3], [0, 3]], slots(4, 0.18, 1, 0.64, 1.3, 2.6), 0.38, 0.62);
}, { studs: none });
add('fences', 'f1x4x2', 'Fence 1 × 4 × 2', 'Fence 1×4×2', 1, 4, 6, (k) => {
  k.box(0, 1, 0, 1, 0, 4);
  k.px([[0, 1], [4, 1], [4, 5.4], [0, 5.4]], slots(6, 0.2, 0.62, 0.42, 1.4, 4.9), 0.38, 0.62);
  k.box(0.1, 0.9, 5.2, 6, 0, 1);
  k.box(0.1, 0.9, 5.2, 6, 3, 4);
}, { studs: [[0, 0], [0, 3]] });
add('fences', 'f1x4x2s', 'Fence 1 × 4 × 2 spindled', 'Spindled 1×4×2', 1, 4, 6, (k) => {
  k.box(0, 1, 0, 1, 0, 4);
  k.box(0.15, 0.85, 5, 6, 0, 4);
  for (let i = 0; i < 6; i++) k.lathe(0.5, 0.45 + i * 0.62, [[0, 1], [0.12, 1], [0.2, 2], [0.1, 3.4], [0.16, 5], [0, 5]], 3);
}, { studs: [[0, 0], [0, 3]] });
// feet: the stud rows the posts stand on.
function rail(id, label, short, d, feet = [0, d - 1], studs = none) {
  add('fences', id, label, short, 1, d, 6, (k) => {
    for (const z of feet) {
      k.box(0, 1, 0, 1, z, z + 1);
      k.rod([0.5, 1, z + 0.5], [0.5, 5.6, z + 0.5], 0.14);
    }
    k.rod([0.5, 5.6, 0.32], [0.5, 5.6, d - 0.32], 0.14);
    k.rod([0.5, 3.3, 0.5], [0.5, 3.3, d - 0.5], 0.1);
  }, { studs, socks: (i, j) => feet.includes(j), col: { hx: 0.2, hz: (d * P) / 2 - 0.01 } });
}
rail('bar1x4x2', 'Bar 1 × 4 × 2', 'Bar 1×4×2', 4, [1, 2]);
rail('bar1x6x2', 'Bar 1 × 6 × 2', 'Bar 1×6×2', 6);
rail('bar1x8x2', 'Bar 1 × 8 × 2', 'Bar 1×8×2', 8, [1, 6], [[0, 1, 24], [0, 6, 24]]);
function ladder(id, label, short, h) {
  add('fences', id, label, short, 1, 2, h, (k) => {
    k.box(0, 1, 0, 1, 0, 2);
    k.px([[0.1, 1], [1.9, 1], [1.9, h], [0.1, h]],
      Array.from({ length: Math.floor((h - 1.4) / 1.6) }, (_, i) => [
        [0.36, 1.5 + i * 1.6], [1.64, 1.5 + i * 1.6], [1.64, 2.6 + i * 1.6], [0.36, 2.6 + i * 1.6],
      ]), 0.38, 0.62);
  }, { studs: none });
}
ladder('lad2', 'Ladder 1 × 2 × 2', 'Ladder 1×2×2', 6);
ladder('lad5', 'Ladder 1 × 2 × 5', 'Ladder 1×2×5', 15);

// -------------------------------------------------------------- containers
function crate(id, label, short, w, d, h, studs = none) {
  add('containers', id, label, short, w, d, h, (k) => {
    const t = 0.16;
    k.box(0, w, 0, 0.6, 0, d);
    k.py(rect(w, d), [[[t, t], [w - t, t], [w - t, d - t], [t, d - t]]], 0.4, h);
  }, { studs });
}
crate('ctBox1', 'Container box 2 × 2 × 1', 'Box 2×2×1', 2, 2, 3.5);
crate('ctBox2', 'Container box 2 × 2 × 2', 'Box 2×2×2', 2, 2, 6, () => true); // closed top, four studs
crate('ctCrate', 'Container crate 3 × 4 × 1⅔', 'Crate 3×4', 3, 4, 5.5);
crate('ctBox4', 'Container box 4 × 4 × 3', 'Box 4×4×3', 4, 4, 9);
add('containers', 'ctCup', 'Container cupboard 2 × 3 × 2', 'Cupboard 2×3×2', 3, 2, 6, (k) => {
  const t = 0.15;
  k.py([[0, 0], [3, 0], [3, 2], [3 - t, 2], [3 - t, t], [t, t], [t, 2], [0, 2]], null, 0, 6);
  k.box(0, 3, 0, 0.5, 0, 2);
  k.box(0, 3, 5.4, 6, 0, 2);
  k.box(t, 3 - t, 2.8, 3.1, t, 1.9);
});
add('containers', 'ctBarrel', 'Container barrel 2 × 2 × 2', 'Barrel 2×2×2', 2, 2, 5.5,
  (k) => k.lathe(1, 1, [[0, 0], [0.8, 0], [1, 2], [1, 3.6], [0.82, 5.5], [0.68, 5.5], [0.86, 3.6], [0.86, 2], [0.68, 0.5], [0, 0.5]], 9),
  { studs: none });
add('containers', 'ctChest', 'Container treasure chest 2 × 4', 'Chest 2×4', 4, 2, 5, (k) => {
  k.box(0, 4, 0, 3, 0, 2);
  k.px([[0, 3.05], [2, 3.05], ...arc(1, 3.05, 1, 1.95, 0, 180, 12)]);
  k.box(1.8, 2.2, 2.4, 3.4, 1.92, 2, { bv: 0.01 });
}, { studs: none });

// ------------------------------------------------- hinges and turntables
// Moulded in their straight, closed pose: they build like ordinary parts but
// do not swing.
// Base and top together are one plate high.
add('hinges', 'hgTurn2', 'Turntable 2 × 2 plate', 'Turntable 2×2', 2, 2, 1, (k) => {
  k.box(0, 2, 0, 0.4, 0, 2);
  k.lathe(1, 1, [[0, 0.4], [0.95, 0.4], [0.95, 1], [0, 1]], 9);
});
add('hinges', 'hgTurn4', 'Turntable 4 × 4', 'Turntable 4×4', 4, 4, 2, (k) => {
  k.box(0, 4, 0, 1, 0, 4);
  k.lathe(2, 2, [[0, 1], [1.95, 1], [1.95, 2], [0, 2]], 12);
}, { studs: roundMask(4) });
function swivel(id, label, short, h) {
  add('hinges', id, label, short, 1, 4, h, (k) => {
    k.box(0, 1, 0, h, 0, 1.94);
    k.box(0, 1, 0, h, 2.06, 4);
    k.lathe(0.5, 2, [[0, 0.1], [0.3, 0.1], [0.3, h - 0.1], [0, h - 0.1]], 5);
  });
}
swivel('hgSwB', 'Hinge brick 1 × 4 swivel', 'Swivel brick 1×4', 3);
swivel('hgSwP', 'Hinge plate 1 × 4 swivel', 'Swivel plate 1×4', 1);
add('hinges', 'hgBrick', 'Hinge brick 1 × 2 with top plate', 'Hinge brick 1×2', 1, 2, 3, (k) => {
  k.box(0, 1, 0, 2, 0, 2);
  k.box(0, 1, 2.08, 3, 0, 2);
  k.rod([0.06, 2.04, 0.1], [0.06, 2.04, 1.9], 0.07, 6);
});
add('hinges', 'hgBrick2', 'Hinge brick 2 × 2 with top plate', 'Hinge brick 2×2', 2, 2, 3, (k) => {
  k.box(0, 2, 0, 2, 0, 2);
  k.box(0, 2, 2.08, 3, 0, 2);
  k.rod([0.06, 2.04, 0.1], [0.06, 2.04, 1.9], 0.07, 6);
});

// -------------------------------------------------------------- baseplates
for (const [w, d] of [[8, 8], [8, 16], [16, 16]]) {
  add('baseplates', `bp${w}x${d}`, `Baseplate ${w} × ${d}`, `${w}×${d}`, w, d, 0.5, (k) => k.shell(0.5, { hollow: false }));
}

// ---------------------------------------------------------- technic bricks
const PIN_R = 0.3; // hole radius, in studs
const hole = (z, y = 1.8) => ring(z, y, PIN_R * P, 18, P, 0.32);
const crossHole = (z, y = 1.8) => {
  const a = 0.115, r = 0.3, ys = P / 0.32; // plates per stud
  return [[-a, -r], [a, -r], [a, -a], [r, -a], [r, a], [a, a], [a, r], [-a, r], [-a, a], [-r, a], [-r, -a], [-a, -a]]
    .map(([u, v]) => [z + u, y + v * ys]);
};
function tbrick(id, label, short, d, holes) {
  add('tBricks', id, label, short, 1, d, 3, (k) => k.px(rect(d, 3), holes));
}
tbrick('tb1x1', 'Technic brick 1 × 1 with hole', '1×1', 1, [hole(0.5)]);
tbrick('tb1x2', 'Technic brick 1 × 2 with hole', '1×2', 2, [hole(1)]);
tbrick('tb1x2b', 'Technic brick 1 × 2 with 2 holes', '1×2 2 holes', 2, [hole(0.5), hole(1.5)]);
tbrick('tb1x2x', 'Technic brick 1 × 2 with axle hole', '1×2 axle', 2, [crossHole(1)]);
for (const d of [4, 6, 8, 10, 12, 16]) {
  tbrick(`tb1x${d}`, `Technic brick 1 × ${d} with holes`, `1×${d}`, d, Array.from({ length: d - 1 }, (_, i) => hole(i + 1)));
}
for (const [w, d] of [[4, 4], [4, 6], [6, 8]]) {
  add('tBricks', `tb${w}x${d}`, `Technic brick ${w} × ${d} open centre`, `${w}×${d} open`, w, d, 3, (k) => {
    const hz = Array.from({ length: d - 1 }, (_, i) => hole(i + 1));
    k.px(rect(d, 3), hz, 0, 1);
    k.px(rect(d, 3), hz, w - 1, w);
    const hx = Array.from({ length: w - 3 }, (_, i) => ring(i + 2, 1.8, PIN_R * P, 18, P, 0.32));
    const bar = [[1, 0], [w - 1, 0], [w - 1, 3], [1, 3]];
    k.pz(bar, hx, 0, 1);
    k.pz(bar, hx, d - 1, d);
  }, { mask: (i, j) => i === 0 || j === 0 || i === w - 1 || j === d - 1 });
}

// ----------------------------------------------------------- technic beams
// Liftarms lie flat with their holes upright. Studs, pins and axles all go
// through the holes.
const capsule = (x0, z0, x1, z1, r = 0.46) => {
  const a = (Math.atan2(z1 - z0, x1 - x0) * 180) / Math.PI;
  return [...arc(x1, z1, r, r, a - 90, a + 90, 8), ...arc(x0, z0, r, r, a + 90, a + 270, 8)];
};
function beam(id, label, short, w, d, h, runs) {
  const cells = new Set();
  for (const [i0, j0, i1, j1] of runs) {
    const n = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0));
    for (let s = 0; s <= n; s++) cells.add(`${i0 + Math.sign(i1 - i0) * s},${j0 + Math.sign(j1 - j0) * s}`);
  }
  add('tBeams', id, label, short, w, d, h, (k) => {
    for (const [i0, j0, i1, j1] of runs) {
      const n = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0));
      const holes = [];
      for (let s = 0; s <= n; s++) holes.push(ring(i0 + 0.5 + Math.sign(i1 - i0) * s, j0 + 0.5 + Math.sign(j1 - j0) * s, PIN_R, 16));
      k.py(capsule(i0 + 0.5, j0 + 0.5, i1 + 0.5, j1 + 0.5), holes);
    }
  }, { kind: 'hole', mask: (i, j) => cells.has(`${i},${j}`) });
}
for (const n of [2, 3, 5, 7, 9, 11, 13, 15]) beam(`lb${n}`, `Technic beam 1 × ${n} thick`, `1×${n}`, 1, n, 2.5, [[0, 0, 0, n - 1]]);
for (const n of [2, 3, 4, 5]) beam(`lt${n}`, `Technic beam 1 × ${n} thin`, `1×${n} thin`, 1, n, 1.25, [[0, 0, 0, n - 1]]);
beam('lbL24', 'Technic beam 2 × 4 L-shape thick', 'L 2×4', 2, 4, 2.5, [[0, 0, 0, 3], [0, 0, 1, 0]]);
beam('lbL35', 'Technic beam 3 × 5 L-shape thick', 'L 3×5', 3, 5, 2.5, [[0, 0, 0, 4], [0, 0, 2, 0]]);
beam('lbT33', 'Technic beam 3 × 3 T-shape thick', 'T 3×3', 3, 3, 2.5, [[0, 0, 2, 0], [1, 0, 1, 2]]);
beam('lbF57', 'Technic beam frame 5 × 7 thick', 'Frame 5×7', 5, 7, 2.5,
  [[0, 0, 0, 6], [4, 0, 4, 6], [0, 0, 4, 0], [0, 6, 4, 6]]);
beam('lbF511', 'Technic beam frame 5 × 11 thick', 'Frame 5×11', 5, 11, 2.5,
  [[0, 0, 0, 10], [4, 0, 4, 10], [0, 0, 4, 0], [0, 10, 4, 10]]);

// ------------------------------------------------------------ technic pins
// Pins and axles stand upright and push down into holes. insert is how many
// ticks deep they go.
const ROD_COL = { hx: 0.23, hz: 0.23 };
const pinLine = (h) => [[0, 0], [0.26, 0], [0.285, 0.15], [0.285, h - 0.15], [0.26, h], [0, h]];
const plus = (r = 0.29, a = 0.11) => [[-a, -r], [a, -r], [a, -a], [r, -a], [r, a], [a, a], [a, r], [-a, r], [-a, a], [-r, a], [-r, -a], [-a, -a]]
  .map(([u, v]) => [0.5 + u, 0.5 + v]);
add('tPins', 'pin2', 'Technic pin', 'Pin', 1, 1, 5, (k) => k.lathe(0.5, 0.5, pinLine(5), 5),
  { kind: 'rod', insert: 10, col: ROD_COL });
add('tPins', 'pin3', 'Technic pin 3L', 'Pin 3L', 1, 1, 7.5, (k) => k.lathe(0.5, 0.5, pinLine(7.5), 5),
  { kind: 'rod', insert: 10, col: ROD_COL });
add('tPins', 'pinHalf', 'Technic pin ½ with stud', 'Pin ½', 1, 1, 1.25, (k) => k.lathe(0.5, 0.5, pinLine(1.25), 5),
  { kind: 'rod', insert: 5, studs: [[0, 0]], col: ROD_COL });
add('tPins', 'pinAxle', 'Technic axle pin', 'Axle pin', 1, 1, 5, (k) => {
  k.lathe(0.5, 0.5, pinLine(2.5), 5);
  k.py(plus(), null, 2.5, 5);
}, { kind: 'rod', insert: 10, col: ROD_COL });
add('tPins', 'pinAxle3', 'Technic axle pin 3L', 'Axle pin 3L', 1, 1, 7.5, (k) => {
  k.lathe(0.5, 0.5, pinLine(2.5), 5);
  k.py(plus(), null, 2.5, 7.5);
}, { kind: 'rod', insert: 10, col: ROD_COL });

// ----------------------------------------------------------- technic axles
for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 10, 12]) {
  add('tAxles', `ax${n}`, `Technic axle ${n}`, `Axle ${n}`, 1, 1, n * 2.5, (k) => k.py(plus()),
    { kind: 'rod', insert: Infinity, col: ROD_COL });
}

// ---------------------------------------------------------- technic bushes
add('tBushes', 'bush', 'Technic bush', 'Bush', 1, 1, 2.5,
  (k) => k.lathe(0.5, 0.5, [[0.3, 0], [0.47, 0], [0.47, 0.55], [0.4, 0.55], [0.4, 1.95], [0.47, 1.95], [0.47, 2.5], [0.3, 2.5], [0.3, 0]], 7),
  { kind: 'hole' });
add('tBushes', 'bushHalf', 'Technic bush ½', 'Bush ½', 1, 1, 1.25,
  (k) => k.lathe(0.5, 0.5, [[0.3, 0], [0.47, 0], [0.47, 1.25], [0.3, 1.25], [0.3, 0]], 7),
  { kind: 'hole' });
add('tBushes', 'bush2', 'Technic bush 2L', 'Bush 2L', 1, 1, 5,
  (k) => k.lathe(0.5, 0.5, [[0.3, 0], [0.47, 0], [0.47, 0.55], [0.4, 0.55], [0.4, 4.45], [0.47, 4.45], [0.47, 5], [0.3, 5], [0.3, 0]], 7),
  { kind: 'hole' });

// ------------------------------------------------------------ later additions
// Appended so the parts above keep their places in the menu.
add('plates', 'p2x14', 'Plate 2 × 14', '2×14', 2, 14, 1, (k) => k.shell(1, { hollow: true }));
const roundPlate = (k) => k.lathe(0.5, 0.5, [[0, 0], [0.38, 0], [0.38, 0.35], [0.5, 0.35], [0.5, 1], [0, 1]], 7);
add('plates', 'pr1', 'Plate round 1 × 1', 'Round 1×1', 1, 1, 1, roundPlate);
add('plates', 'pr1o', 'Plate round 1 × 1 with open stud', 'Round 1×1 open', 1, 1, 1, roundPlate);
add('plates', 'pr1bar', 'Plate round 1 × 1 with horizontal bar', 'Round 1×1 bar', 1, 1, 1, (k) => {
  roundPlate(k);
  k.rod([0.9, 0.5, 0.5], [2, 0.5, 0.5], 0.13);
});
// The hole is only axle-sized: the four studs around it are there.
const holeMask = (i, j) => Math.hypot(i - 2.5, j - 2.5) <= 2.6;
add('plates', 'pr6h', 'Plate round 6 × 6 with hole', 'Round 6×6 hole', 6, 6, 1,
  (k) => k.lathe(3, 3, [[0.3, 0], [3, 0], [3, 1], [0.3, 1], [0.3, 0]], 14), { studs: holeMask, socks: holeMask });

// A 1 × 2 tile with a quarter-round bite out of one corner, to sit around a stud.
const notch = [[0, 0], [1, 0], ...arc(1, 2, 0.5, 0.5, 270, 180, 8), [0, 2]];
add('tilesSpecial', 'tsNotchL', 'Tile 1 × 2 with stud notch left', 'Notch 1×2 L', 1, 2, 1, (k) => k.py(mirror(notch, 1)), { studs: none });
add('tilesSpecial', 'tsNotchR', 'Tile 1 × 2 with stud notch right', 'Notch 1×2 R', 1, 2, 1, (k) => k.py(notch), { studs: none });
add('tilesSpecial', 'tsClip', 'Tile special 1 × 1 with clip', 'Clip 1×1', 1, 1, 2.25, (k) => {
  k.shell(1);
  for (const x of [0.16, 0.68]) k.box(x, x + 0.16, 1, 2.2, 0.24, 0.76, { bv: 0.012 });
}, { studs: none, boxes: [[0, 10, 0, 4, 0, 10, 's'], [1, 9, 4, 9, 3, 7, 'c']] });
// The inner corner cell holds only a sliver of the ring: left free, so a 2 × 2
// macaroni nests inside.
const macMask3 = (i, j) => { const m = Math.hypot(i + 0.5, j + 0.5); return m >= 2.35 && m <= 3; };
add('tilesRound', 'trMac3', 'Tile round corner 3 × 3 macaroni', 'Macaroni 3×3', 3, 3, 1, (k) => k.py(quarter(3, 2)),
  { studs: none, socks: ringMask(3, 2), mask: macMask3 });
add('round', 'mac3', 'Brick round corner 3 × 3 macaroni', 'Macaroni 3×3', 3, 3, 3, (k) => k.py(quarter(3, 2)),
  { studs: ringMask(3, 2), socks: ringMask(3, 2), mask: macMask3 });
slope('s18_2x1', 'Slope 18° 2 × 1 × ⅔ with grille', '18° 2×1', 1, 2, 2, 0);

add('special', 'x2s4', 'Brick special 1 × 2 × 1⅔ with 4 studs on 1 side', '1×2×1⅔ 4 studs', 1, 2, 5, (k) => {
  k.shell();
  for (const j of [0.5, 1.5]) for (const y of [1.25, 3.75]) k.sideStud(1, y, j, [1, 0]);
}, { sideStuds: [[10, 5, 5, 0], [10, 15, 5, 0], [10, 5, 15, 0], [10, 15, 15, 0]] });
// Inverted bracket: a plate with a thin wall rising from one edge, its studs
// facing out. The wall stands just outside the plate's own footprint, so a
// brick can still sit on the plate's studs beside it.
for (const d of [1, 2]) {
  const cells = Array.from({ length: d }, (_, j) => j);
  add('special', `brInv${d}`, `Bracket 1 × ${d} – 1 × ${d} inverted`, `Bracket 1×${d} inv`, 1, d, 2.5, (k) => {
    k.shell(1);
    k.box(1, 1.2, 0, 2.5, 0, d);
    for (const j of cells) k.sideStud(1.2, 1.25, j + 0.5, [1, 0]);
  }, {
    studs: cells.map((j) => [0, j, 4]),
    sideStuds: cells.map((j) => [12, 5, j * 10 + 5, 0]),
    boxes: [[0, 10, 0, 4, 0, d * 10, 's'], [10, 12, 0, 10, 0, d * 10, 's']],
  });
}
add('special', 'xLight', 'Plate special 1 × 1 with clip light', 'Clip light', 1, 1, 1, (k) => {
  k.shell(1);
  k.rod([1, 1, 0.5], [1.28, 1, 0.5], 0.3, 14);
}, { sideStuds: [[15, 3, 3, 5], [15, 3, 7, 4]], boxes: [[0, 10, 0, 4, 0, 10, 's'], [11, 19, 0, 7, 3, 7, 'c']] });
add('special', 'xOct', 'Plate special 2 × 2 with octagonal bar frame', 'Bar frame 2×2', 2, 2, 1, (k) => {
  k.shell(1);
  const at = (a, r) => [1 + Math.cos(a) * r, 0.5, 1 + Math.sin(a) * r];
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * Math.PI) / 4;
    k.rod(at(a, 1.85), at(a + Math.PI / 4, 1.85), 0.13);
    if (i % 2 === 0) k.rod(at((i * Math.PI) / 4, 0.95), at((i * Math.PI) / 4, 1.71), 0.13);
  }
}, {
  // The four bars that run square to the plate take a clip. The four across
  // the corners would need a clip turned 45°, which the bench cannot place.
  bars: [[25, 3, 10, 2, 12], [-5, 3, 10, 2, 12], [10, 3, 25, 0, 12], [10, 3, -5, 0, 12]],
  // The ring is sunk into the plate's rounded top, so a clip held on it may
  // turn inward and lie over the plate (`lap`: a part clipped to this one may
  // share its space).
  lap: true,
  boxes: [[0, 20, 0, 4, 0, 20, 's'], [23, 27, 1, 5, 4, 16, 'b'], [-7, -3, 1, 5, 4, 16, 'b'], [4, 16, 1, 5, 23, 27, 'b'], [4, 16, 1, 5, -7, -3, 'b']],
});

// Bars and minifigure pieces. A bar stands in a stud; there is no clip or
// bar-in-hand connection, so the arm only ever lies loose.
const BAR_COL = { hx: 0.17, hz: 0.17 };
for (const n of [3, 4]) {
  add('fences', `bar${n}`, `Bar ${n}L`, `Bar ${n}L`, 1, 1, n * 2.5,
    (k) => k.rod([0.5, 0, 0.5], [0.5, n * 2.5, 0.5], 0.15),
    { studs: none, col: BAR_COL, bars: [[5, n * 5, 5, 1, n * 10]], boxes: [[3, 7, 0, n * 10, 3, 7, 'b']] });
}
add('fences', 'spear', 'Weapon spear tip with fins', 'Spear tip', 1, 1, 7, (k) => {
  k.rod([0.5, 0, 0.5], [0.5, 3, 0.5], 0.15);
  k.lathe(0.5, 0.5, [[0, 3], [0.3, 3], [0.22, 4.6], [0, 7]], 7);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    k.poly([[0.5, 2.6, 0.5], [0.5 + dx * 0.48, 2.6, 0.5 + dz * 0.48], [0.5, 4.4, 0.5]], [[0, 1, 2], [2, 1, 0]]);
  }
}, { studs: none, col: BAR_COL, boxes: [[3, 7, 0, 4, 3, 7, 'b'], [1, 9, 4, 28, 1, 9, 's']] });
add('fences', 'skArm', 'Arm skeleton, bent with 2 clips', 'Skeleton arm', 1, 2, 1.25, (k) => {
  k.rod([0.5, 0.6, 0.25], [0.5, 0.6, 1], 0.13);
  k.rod([0.5, 0.6, 1], [0.78, 0.6, 1.75], 0.13);
  k.box(0.3, 0.7, 0.15, 1.05, 0.05, 0.3, { bv: 0.012 });
  k.box(0.6, 0.98, 0.15, 1.05, 1.68, 1.95, { bv: 0.012 });
}, { studs: none, socks: none, boxes: [[0, 10, 0, 5, 0, 20, 'c']] });

// --------------------------------------------------------------- finishing
const ROT = [
  (i, j) => [i, j],
  (i, j, w) => [j, w - 1 - i],
  (i, j, w, d) => [w - 1 - i, d - 1 - j],
  (i, j, w, d) => [d - 1 - j, i],
];

// A converted part joins the way its LDraw file and the shadow library say
// (src/snaps.js, written by "npm run ldraw"), not the way its recipe guessed.
// (The converter itself asks for the recipes alone, to line meshes up against.)
for (const [id, s] of globalThis.BRICKBENCH_RECIPES ? [] : Object.entries(SNAPS)) {
  const def = PARTS[id];
  if (!def) continue;
  for (const k of ['studs', 'sideStuds', 'socks']) if (s[k]) def[k] = s[k];
}

// The tall end of the 3 × 1 curved slope stands a plate clear of what it sits on.
PARTS.c3x1.boxes = [[0, 10, 4, 12, 0, 10, 's'], [0, 10, 0, 12, 10, 30, 's']];
// The thin end of a notch tile is half a cell, cut on the diagonal around the
// stud it sits beside, so two of the same hand share that cell end to end.
PARTS.tsNotchL.boxes = [[0, 10, 0, 4, 10, 20, 's'], [8, 10, 0, 4, 2, 10, 's'], [6, 8, 0, 4, 4, 10, 's'], [4, 6, 0, 4, 6, 10, 's'], [2, 4, 0, 4, 8, 10, 's']];
PARTS.tsNotchR.boxes = PARTS.tsNotchL.boxes.map(([x0, x1, ...r]) => [10 - x1, 10 - x0, ...r]);
// The bar of the round plate with bar hangs out past its footprint.
PARTS.pr1bar.boxes = [[0, 10, 0, 4, 0, 10, 's'], [13, 21, 1, 5, 3, 7, 'b']];

// Round 1 × 1 parts also press in between four studs.
for (const id of ['pr1', 'pr1o', 'r1', 'cone1', 'tr1']) PARTS[id].nest = true;

for (const def of Object.values(PARTS)) {
  const { w, d } = def;
  def.H = Math.round(def.h * 4);
  const mask = def.mask || (() => true);
  const cells = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) if (mask(i, j)) cells.push([i, j]);
  const type = def.kind === 'rod' ? 'r' : def.kind === 'hole' ? 'h' : 's';
  const pick = (spec, y, fallback) => {
    if (spec === 'none') return [];
    if (typeof spec === 'function') return cells.filter(([i, j]) => spec(i, j)).map(([i, j]) => [i, j, y]);
    if (Array.isArray(spec)) return spec.map(([i, j, t = y]) => [i, j, t]);
    return fallback ? cells.map(([i, j]) => [i, j, y]) : [];
  };
  const cols = def.cols ? def.cols(def) : cells.map(([i, j]) => [i, j, 0, def.H, type]);
  const studs = pick(def.studs, def.H, !def.kind);
  const socks = pick(def.socks, 0, def.kind !== 'rod');
  def.studList = studs;
  // Bars, and the clips and holes that take them: the recipe's own, else what
  // the converter read for the part (src/snaps.js).
  const snap = SNAPS[def.id] || {};
  def.bars = def.bars || snap.bars || [];
  def.clips = def.clips || snap.clips || [];
  def.r = ROT.map((f, rot) => ({
    fw: rot % 2 ? d : w,
    fd: rot % 2 ? w : d,
    cols: cols.map(([i, j, y0, y1, t]) => [...f(i, j, w, d), y0, y1, t]),
    studs: studs.map(([i, j, y]) => [...f(i, j, w, d), y]),
    socks: socks.map(([i, j, y]) => [...f(i, j, w, d), y]),
  }));
  def.col = { hx: (w * P) / 2 - 0.01, hz: (d * P) / 2 - 0.01, ...def.col, hy: (def.H * TICK) / 2 };
  CATEGORIES.find((c) => c.id === def.cat).parts.push(def.id);
}
