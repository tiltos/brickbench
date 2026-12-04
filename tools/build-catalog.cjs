// Regenerates src/catalog.js from Rebrickable's catalogue downloads
// (https://rebrickable.com/downloads/ — colors.csv, parts.csv, elements.csv,
// unzipped into one folder):   node tools/build-catalog.cjs <folder>
const fs = require('fs'), path = require('path');
const dir = process.argv[2];
if (!dir) { console.error('usage: node tools/build-catalog.cjs <folder with csv files>'); process.exit(1); }

// Brickbench part id -> catalogue part number. Shapes with no close real
// counterpart are left out.
const NUMS = `
b1x1 3005, b1x2 3004, b1x3 3622, b1x4 3010, b1x6 3009, b1x8 3008, b1x10 6111, b1x12 6112, b1x16 2465,
b2x2 3003, b2x3 3002, b2x4 3001, b2x6 2456, b2x8 3007, b2x10 3006, b4x6 2356, b4x10 6212,
b1x1x3 14716, b1x2x2 3245c, b1x4x3 49311, b1x1x5 2453b, b1x2x5 2454b, b2x2x3 30145, b2x4x3 30144, bCorner2 2357,
p1x1 3024, p1x2 3023, p1x3 3623, p1x4 3710, p1x5 78329, p1x6 3666, p1x8 3460, p1x10 4477, p1x12 60479,
p2x2 3022, p2x3 3021, p2x4 3020, p2x6 3795, p2x8 3034, p2x10 3832, p2x12 2445, p2x16 4282, p3x3 11212,
p4x4 3031, p4x6 3032, p4x8 3035, p4x10 3030, p4x12 3029, p6x6 3958, p6x8 3036, p6x10 3033, p6x12 3028,
p6x16 3027, p8x8 41539, p8x16 92438, pCorner2 2420, pCorner4 2639,
t1x1 3070b, t1x2 3069b, t1x3 63864, t1x4 2431, t1x6 6636, t1x8 4162, t2x2 3068b, t2x3 26603, t2x4 87079,
t2x6 69729, t4x4 1751, t6x6 10202, t8x16 90498,
tr1 98138, tr2 14769, tr3 67095, tr4 7880, trQ1 25269, trMac2 27925, trHalf1 24246, trHalf2 1748,
tsGrille 2412b, tsCorner 14719, tsPenta 22385, tsTri 35787, tsPyramid 22388, tsIngot 99563, tsHandle 2432,
s30_1x1 54200, s30_1x2 85984, s33_3x1 4286, s33_3x2 3298, s33_3x4 3297,
s45_2x1 3040b, s45_2x2 3039, s45_2x3 3038, s45_2x4 3037, s45_2x8 4445,
s18_4x1 60477, s18_4x2 30363, s65_2x1x2 60481, s75_2x1x3 4460b, s75_2x2x3 98560, s55_6x1x5 30249,
si45_2x1 3665, si45_2x2 3660, si33_3x1 4287c, si33_3x2 3747b, sd45_2x2 3043, sd45_2x4 3041, sOut45 3045, sIn45 3046a,
c2x1 11477, c2x2 15068, c3x1 50950, c3x2 24309, c4x1 11153, c4x2 93606, c2x2s 30165, c2x4s 6081, c4x1d 93273,
a1x3 4490, a1x4 3659, a1x6 3455, a1x3x2 88292, a1x4x2 6182, a1x6x2 15254, a1x8x2 3308, a1x3x3 13965, a1x6x3 6060,
r1 3062b, r2 3941, r2x2 30361c, r4 87081, cone1 59900, cone2 3942c, cone3 6233, cone4 3943b,
dome2 30367c, dome3 49308, mac2 85080, mac4 48092,
w3x2R 6564, w3x2L 6565, w4x2R 41767, w4x2L 41768, wf2 87620, wf3 2462, wf4 14413, w3x4 50373,
x1s1 87087, x1s2a 26604, x1s2o 47905, x1s4 4733, x2s1 11211, x2s2 52107, x4s1 30414, xHead 4070,
xMas2 98283, xMas4 15533, xGrille 2877, xLog2 30136, xLog4 30137,
pn1x1c 6231, pn1x2 4865b, pn1x3 23950, pn1x4 15207, pn1x2x2 87552, pn1x4x2 14718, pn1x2x3 87544,
pn1x4x3 60581, pn1x6x5 59349, pn3x3x6c 87421,
wn1x2x2 60592, wn1x2x3 60593, wn1x4x3 60594, wn1x4x5 2493b, wn1x4x6 57894, wn2x4x3 4132, df1x4x6 60596,
dr1x4x6 60616b, dr1x3x4 58380, wnArch 30044,
ws2x4x2 4594, ws2x4x3 2352b, ws2x6x2 4176, ws3x4x1 2437, ws3x6x2 92583, ws4x4x3 2620, ws6x4x2 4474,
f1x4x1 3633, f1x4x2 3185, f1x4x2s 30055, bar1x4x2 6187, bar1x8x2 2486,
ctBox1 35700, ctBox2 4345b, ctCrate 30150, ctCup 4532, ctBarrel 2489, ctChest 4738b,
hgTurn2 3680, hgTurn4 3403, hgSwB 3830, hgSwP 73983, hgBrick 3937, hgBrick2 6134,
bp8x16 3865, bp16x16 3867,
tb1x1 6541, tb1x2 3700, tb1x2b 32000, tb1x2x 32064a, tb1x4 3701, tb1x6 3894, tb1x8 3702, tb1x10 2730,
tb1x12 3895, tb1x16 3703, tb4x4 32324, tb4x6 32531, tb6x8 32532,
lb2 43857, lb3 32523, lb5 32316, lb7 32524, lb9 40490, lb11 32525, lb13 41239, lb15 32278,
lt2 41677, lt3 6632, lt4 32449, lt5 32017, lbL24 32140, lbL35 32526, lbT33 60484, lbF57 64179, lbF511 64178,
pin2 2780, pin3 6558, pinHalf 4274, pinAxle 3749, pinAxle3 11214,
ax2 32062, ax3 4519, ax4 3705, ax5 32073, ax6 3706, ax7 44294, ax8 3707, ax9 60485, ax10 3737, ax12 3708,
bush 3713, bushHalf 32123b,
p2x14 91988, pr1 6141, pr1o 85861, pr1bar 32828, pr6h 11213, tsNotchL 5091, tsNotchR 5092, tsClip 15712,
trMac3 79393, mac3 5152, s18_2x1 61409, x2s4 22885, brInv1 36840, brInv2 99780, xLight 4081b, xOct 75937,
bar3 87994, bar4 30374, spear 24482, skArm 93609
`.split(',').map((s) => s.trim().split(/\s+/)).filter((p) => p.length === 2);

function csv(name) {
  const txt = fs.readFileSync(path.join(dir, name + '.csv'), 'utf8');
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  const head = rows.shift();
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const names = new Map(csv('parts').map((p) => [p.part_num, p.name]));
const colors = csv('colors').filter((c) => +c.id >= 0 && +c.id < 9999)
  .map((c) => [+c.id, c.name, c.rgb.toLowerCase(), c.is_trans === 'True' || c.is_trans === 't' ? 1 : 0]);
const want = new Set(NUMS.map((p) => p[1]));
const elements = {};
for (const e of csv('elements')) {
  if (!want.has(e.part_num) || !/^\d+$/.test(e.element_id)) continue;
  const m = (elements[e.part_num] ||= {});
  // A part and colour can have several element ids over the years; keep the newest.
  m[e.color_id] = Math.max(m[e.color_id] || 0, +e.element_id);
}
let bad = 0;
for (const [id, num] of NUMS) {
  const n = Object.keys(elements[num] || {}).length;
  if (!names.has(num)) { bad++; console.log(`MISSING ${id} ${num}`); }
  else if (process.argv[3] === '-v') console.log(`${id}\t${num}\t${n}\t${names.get(num)}`);
}
const out = `// Generated by tools/build-catalog.cjs from Rebrickable's catalogue downloads.
// Do not edit by hand.

// [catalogue colour id, name, rgb, transparent]
export const CATALOG_COLORS = ${JSON.stringify(colors)};

// Brickbench part id -> catalogue part number
export const PART_NUMS = ${JSON.stringify(Object.fromEntries(NUMS))};

// catalogue part number -> { catalogue colour id: element id }
export const ELEMENTS = ${JSON.stringify(elements)};
`;
fs.writeFileSync(path.join(__dirname, '..', 'src', 'catalog.js'), out);
console.log(`${NUMS.length} parts, ${colors.length} colours, ${Object.values(elements).reduce((a, m) => a + Object.keys(m).length, 0)} elements, ${bad} missing, ${(out.length / 1024).toFixed(0)} KB`);
