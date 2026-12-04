import { CATALOG_COLORS, PART_NUMS, ELEMENTS } from './catalog.js';

// World units are centimetres. Desk top surface is y = 0.

export const P = 0.8; // stud pitch
export const PH = 0.32; // plate height (a brick is 3 plates)
export const TICK = PH / 4; // vertical grid step: a Technic half-stud is 5 ticks
export const STUD_R = 0.24;
export const STUD_H = 0.17;

export const MAT_T = 0.08; // cutting mat thickness
export const MAT = { x: 0, z: 4, w: 46, d: 34 }; // the working mat
// Bricks press straight onto the mat, on an unseen stud grid. Cell (0, 0) stays
// where the old baseplate's corner was, so earlier saves land in the same spot;
// the grid now runs past it to a centimetre inside the mat's edge.
export const BASE_ORIGIN = { x: MAT.x - 12.8, z: MAT.z - 12.8 };
export const GRID = { x0: -11, x1: 43, z0: -4, z1: 36 }; // cells x0 <= gx < x1
export const BASE_TOP = MAT_T;
export const onGrid = (x, z) => x >= GRID.x0 && x < GRID.x1 && z >= GRID.z0 && z < GRID.z1;
export const MAX_LEVEL = 360; // build height cap, in ticks

export const DESK = { w: 150, d: 75, t: 4 };
export const FLOOR_Y = -74;

// The unsorted bricks sit to the left of the mat; a row of six sorting bins
// runs along its far edge. Each bin has a low front `lip`, and its floor slopes
// up to the top of that lip over the last `ramp` centimetres. The slope is
// shallower than any normal viewing angle, so nothing can hide behind the lip.
export const BRICK_TRAY = { x: -37, z: 4, w: 24, d: 28, h: 3 };
export const SORT_TRAY = { x: 0, z: -19.25, w: 72, d: 10.5, h: 2.2, cols: 6, rows: 1, lip: 1, ramp: 3.6 };

export const HOVER_Y = 4.2; // carry height over the desk

// Colours come from the catalogue (src/catalog.js). The first set keep the
// short keys older saves use, and their bench-tuned shades; every other
// catalogue colour is keyed c<catalogue id>. rb is the catalogue colour id.
const CLASSIC = {
  red: ['#b3140c', 4], orange: ['#e8730f', 25], yellow: ['#f0c21c', 14], lime: ['#9bc21e', 27],
  green: ['#1c7a3c', 2], teal: ['#1a9aa6', 3], blue: ['#0b4fae', 1], purple: ['#6a3a9c', 85],
  pink: ['#ee8aa6', 29], brown: ['#5a3018', 70], tan: ['#d9c08e', 19], white: ['#eeeeea', 15],
  grey: ['#8e9499', 71], charcoal: ['#3c4146', 72], black: ['#141618', 0],
  transClear: ['#e9f1f4', 47], transBlue: ['#7cc4e8', 41], transGreen: ['#4cc36a', 34],
  transYellow: ['#f5d83a', 46], transRed: ['#d42a1c', 36], transSmoke: ['#4a4f52', 40],
};
const SPECIAL = /pearl|metallic|chrome|glitter|speckle|glow|milky|opal|satin/i;
const OTHER = /modulex|duplo|fabuland|clikits|vintage|^ho /i;

export const COLORS = {};
{
  const byId = new Map(CATALOG_COLORS.map((c) => [c[0], c]));
  const entry = ([rb, label, rgb, trans], hex) => ({
    hex: hex || `#${rgb}`,
    label,
    rb,
    ...(trans ? { trans: true } : {}),
    ...(/chrome|metallic/i.test(label) ? { metal: 0.85 } : /pearl|speckle|satin/i.test(label) ? { metal: 0.45 } : {}),
    group: OTHER.test(label) ? 'other' : SPECIAL.test(label) ? 'special' : trans ? 'trans' : 'solid',
  });
  const taken = new Set();
  for (const [key, [hex, rb]] of Object.entries(CLASSIC)) {
    COLORS[key] = entry(byId.get(rb), hex);
    taken.add(rb);
  }
  for (const c of CATALOG_COLORS) if (!taken.has(c[0])) COLORS[`c${c[0]}`] = entry(c);
}
export const CLASSIC_COLORS = Object.keys(CLASSIC);

// The catalogue's id for one shape in one colour, or null when that shape was
// never made in that colour (or has no catalogue counterpart).
export const partNumber = (type) => PART_NUMS[type] || null;
export function elementId(type, color) {
  const made = ELEMENTS[PART_NUMS[type]];
  const c = COLORS[color];
  return (made && c && made[c.rb]) || null;
}

// Reading a parts list: turns its rows into [{ type, color, qty }] for the
// parts this bench has, and counts the pieces it has no shape for. Two layouts
// are understood, told apart by their header row:
//   Rebrickable   Part,Color,Quantity,Is Spare   (catalogue part number and colour id)
//   Pick a Brick  elementId,quantity             (one id for a shape in a colour)
const bare = (num) => String(num).trim().toLowerCase().replace(/(\d)[a-z]+\d*$/, '$1'); // 3070b -> 3070
const BUILT_IN = new Set(['3679']); // turntable top: already part of the turntable (3680)
export function readBrickList(text) {
  const rows = String(text).split(/\r?\n/).map((l) => l.split(',').map((c) => c.trim().replace(/^"|"$/g, ''))).filter((r) => r.length > 1);
  if (!rows.length) throw new Error('That file is empty');
  const head = rows.shift().map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const qtyAt = col('quantity', 'qty');
  const elAt = col('elementid', 'element'), partAt = col('part', 'partnum'), colorAt = col('color', 'colour', 'colorid'), spareAt = col('isspare');
  if (qtyAt < 0 || (elAt < 0 && (partAt < 0 || colorAt < 0))) {
    throw new Error('Not a parts list: expected Part, Color, Quantity or elementId, quantity');
  }
  const typeOf = new Map(), colorOf = new Map(), ofElement = new Map();
  for (const [type, num] of Object.entries(PART_NUMS)) {
    typeOf.set(String(num).toLowerCase(), type);
    if (!typeOf.has(bare(num))) typeOf.set(bare(num), type);
  }
  for (const [key, c] of Object.entries(COLORS)) colorOf.set(c.rb, key);
  if (elAt >= 0) {
    for (const [num, made] of Object.entries(ELEMENTS)) {
      const type = typeOf.get(String(num).toLowerCase());
      if (type) for (const [rb, el] of Object.entries(made)) if (colorOf.has(+rb)) ofElement.set(String(el), [type, colorOf.get(+rb)]);
    }
  }
  const sum = new Map();
  let total = 0, missing = 0;
  for (const r of rows) {
    const qty = Math.floor(Number(r[qtyAt]));
    if (!(qty > 0) || (spareAt >= 0 && /^true$/i.test(r[spareAt] || ''))) continue;
    if (elAt < 0 && BUILT_IN.has(r[partAt])) continue;
    let hit = null;
    if (elAt >= 0) hit = ofElement.get(r[elAt]);
    else {
      const p = r[partAt].toLowerCase(), type = typeOf.get(p) || typeOf.get(bare(p)), color = colorOf.get(Number(r[colorAt]));
      if (type && color) hit = [type, color];
    }
    total += qty;
    if (!hit) { missing += qty; continue; }
    const k = hit.join('|');
    sum.set(k, (sum.get(k) || 0) + qty);
  }
  const list = [...sum].map(([k, qty]) => { const [type, color] = k.split('|'); return { type, color, qty }; });
  return { list, total, missing };
}

// Starter assortment tipped into the tray on a fresh bench.
export const STARTER_SET = [
  ['b2x4', 20],
  ['b2x2', 14],
  ['b2x3', 8],
  ['b2x6', 6],
  ['b1x2', 12],
  ['b1x4', 10],
  ['b1x1', 8],
  ['b1x3', 6],
  ['b1x6', 6],
  ['p2x4', 8],
  ['p2x2', 6],
  ['p1x2', 4],
  ['p1x4', 4],
  ['p2x6', 4],
  ['p4x4', 3],
  ['p4x8', 2],
];
export const STARTER_COLORS = [
  'red', 'red', 'blue', 'blue', 'yellow', 'yellow', 'green', 'white', 'white',
  'orange', 'teal', 'grey', 'charcoal', 'black', 'tan', 'lime',
];
