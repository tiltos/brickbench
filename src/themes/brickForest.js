import * as THREE from 'three';
import { P, PH } from '../constants.js';
import { makeBricks, brickMats, U, HP, FLOOR } from './brickKit.js';
import { softDotTexture } from '../themeTextures.js';
import { makeKit, benchSun } from './kit.js';

// The lakeside clearing as a brick diorama. Same layout as forest.js (the bench
// on the bank, the lake behind it, a wall of forest on the far shore), but the
// land is terraced plates, the lake is a sheet of blue tiles and every tree,
// rock and reed is stacked from bricks.
//
// Scale: around the bench the scenery is the giant-brick scale of the other
// brick workshops (one stud is 4 cm). The landscape coarsens in nested rings as
// it recedes, 12 cm, 48 cm and finally 96 cm studs, so the hills behind the far
// shore read as a micro-scale model fading into the haze.
const hpOf = (u) => (u * PH) / P;     // plate height at stud pitch u
const brickOf = (u) => 3 * hpOf(u);   // brick course at stud pitch u
const WATER = FLOOR - 6 * HP;         // lake surface, on every ring's own grid or below it
const UG = 12;                        // stud pitch of the old tree leaning over the bench

// Nested rings of terrain. Each ring's bounds are multiples of the next ring's
// 4-stud cell, so the rings meet without gaps or overlaps.
const ZONES = [
  { u: 4, x0: -240, x1: 240, z0: -192, z1: 192 },
  { u: 12, x0: -768, x1: 768, z0: -768, z1: 768 },
  { u: 48, x0: -3072, x1: 3072, z0: -4608, z1: 1536 },
  { u: 96, x0: -5376, x1: 5376, z0: -6912, z1: 3072 },
].map((q) => ({ ...q, cell: 4 * q.u, hp: hpOf(q.u) }));

export function buildBrickForest() {
  const k = makeKit(17);
  const { group, solid, rnd } = k;
  const br = makeBricks(rnd);
  const { fill, put, xf, frame, bar } = br;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  const sunDir = V(-0.35, 0.78, -0.52).normalize();
  const HAZE = new THREE.Color('#bfe0e8');

  const C = {
    grass: ['#4d7c36', '#568540', '#467231'],
    moss: ['#3a6230', '#33582b'],
    earth: ['#6f5a3a', '#665234', '#78623f'],
    sand: ['#b3a074', '#a8956a', '#bda97c'],
    // The far rings are paler and fresher, so the opposite shore reads through the haze.
    meadow: ['#6aa24a', '#74ac52', '#5f9642'],
    beach: ['#d6c48e', '#cdbb85', '#dfcd98'],
    wood: ['#4f8a45', '#478040', '#58944c'],        // forest floor on the slopes
    crag: ['#8a9a8a', '#93a393', '#819181'],
    water: ['#2b6c8a', '#2f7896', '#28748a', '#3583a0', '#2a7f88'], glint: '#a8d8e4',
    bark: ['#6b4a2c', '#614226', '#755232'],
    limb: ['#7a6d5c', '#6f6253', '#857765'],
    pine: [['#2f7d3a', '#35883f', '#2a7235'], ['#3f9548', '#479e4f', '#388a41'], ['#2a7a5a', '#308462', '#256f52'], ['#56a03c', '#5faa43', '#4d9435']],
    leaf: [['#6fae3a', '#79b842', '#64a233'], ['#8cbf3f', '#96c848', '#80b338'], ['#4f9a3a', '#58a442', '#468e33'], ['#a9c244', '#b3cb4d', '#9db63c']],
    crown: ['#5e9136', '#6a9c3c', '#538430', '#7aa843'],
    bush: ['#3f7030', '#487a36', '#37652a'],
    tuft: ['#5f9a3c', '#6aa544', '#548d35'],
    reed: ['#7c9a48', '#88a551', '#6f8c40'],
    rock: ['#8a8b82', '#7f8078', '#95968d', '#75766e'],
    petal: ['#f1eee6', '#f0c21c', '#ee8aa6', '#b48ad6'],
    cloud: ['#f4f6f2', '#eceff0', '#ffffff'],
    plank: ['#8a6844', '#7d5d3c', '#94714c'], post: ['#6f5638', '#66502f'],
    enamel: '#2c5f86', tin: '#34503f', cone: '#5a4028',
  };

  // ---------- the lie of the land (as forest.js, in cm) ----------
  // The near bank follows the original lake. The far shore is pulled in to a
  // smaller oval (COVE), so the treeline opposite is close enough to read as bricks.
  const LAKE = { x: -150, z: -1780, rx: 2100, rz: 1620 };
  const COVE = { x: -150, z: -720, rx: 1300, rz: 660 };
  const oval = (o, x, z) => {
    const dx = x - o.x, dz = z - o.z;
    const th = Math.atan2(dz, dx);
    return Math.hypot(dx / o.rx, dz / o.rz) + 0.045 * Math.sin(th * 3 + 0.7) + 0.03 * Math.sin(th * 7 + 2);
  };
  const lakeE = (x, z) => Math.max(oval(LAKE, x, z), oval(COVE, x, z));
  const lump = (x, z) => Math.sin(x * 0.013 + 1.3) * Math.cos(z * 0.011 + 0.4) * 5
    + Math.sin(x * 0.031 + z * 0.027) * 2.4 + Math.sin(x * 0.071 - z * 0.063 + 2) * 1.1;
  const height = (x, z) => {
    const e = lakeE(x, z);
    const flat = smooth(110, 260, Math.hypot(x, z));
    // Hills climb away from whichever shore is nearer; gently behind the cove.
    const rise = Math.max(0, oval(LAKE, x, z) - 1.22, (oval(COVE, x, z) - 1.22) * 0.5 * smooth(-200, -700, z));
    const land = FLOOR + lump(x, z) * 1.3 * flat + Math.min(3400, rise ** 1.35 * 950);
    return THREE.MathUtils.lerp(land, FLOOR - 90, smooth(1.03, 0.9, e));
  };

  // What stands at a point: the top of the terrace (or the lake) in whichever ring owns it.
  const zoneAt = (x, z) => ZONES.find((q) => x >= q.x0 && x < q.x1 && z >= q.z0 && z < q.z1);
  const ground = (x, z) => {
    const q = zoneAt(x, z);
    if (!q) return null;
    const cx = (Math.floor(x / q.cell) + 0.5) * q.cell, cz = (Math.floor(z / q.cell) + 0.5) * q.cell;
    const h = height(cx, cz);
    if (h < WATER) return { y: WATER, water: true, q, h };
    return { y: FLOOR + Math.round((h - FLOOR) / q.hp) * q.hp, water: false, q, h };
  };
  const kindOf = (x, z, h, far) => {
    if (far && lakeE(x, z) < 1.1) return 'beach';
    if (h < FLOOR - 1.2 && lakeE(x, z) < 1.06) return 'sand';
    if (h > FLOOR + 1500) return 'crag';
    if (h > FLOOR + 260) return 'wood';
    if (far) return 'meadow';
    if (Math.hypot(x, z) < 95) return 'earth';       // trodden ground round the bench
    const n = Math.sin(x * 0.011 + z * 0.017) + Math.sin(x * 0.023 - z * 0.019 + 1.7);
    return n > 1.15 ? 'earth' : n < -1.2 ? 'moss' : 'grass';
  };

  // ================= terrain and lake =================
  // Each ring is a grid of 4x4-stud cells. A cell is one plate at its terrace
  // height (two neighbours of the same height share a 4x8), with bricks under it
  // down to the lowest terrace it touches. Lake cells in the nearest ring are smooth tiles at one level.
  ZONES.forEach((q, qi) => {
    br.at(qi < 2 ? 'ground' : 'far');
    const emit = (run, cz) => {
      const w = run.n * 4, xc = run.x0 + (w * q.u) / 2, o = { u: q.u, vary: 0.07 };
      if (run.kind === 'water') {
        // Only the nearest ring tiles its own water; the rest of the lake is laid below.
        if (qi === 0) put(w, 4, 1, xc, WATER - q.hp, cz, pick(C.water), o);
        return;
      }
      // Studs where the desk looks: round the bench, the near bank and the shore opposite.
      const studs = qi === 0 || (qi === 1 && ((cz < 250 && Math.abs(xc) < 620) || Math.hypot(xc, cz) < 420))
        || (qi === 2 && cz < 0 && lakeE(xc, cz) < 2);
      put(w, 4, 1, xc, run.y - q.hp, cz, pick(C[run.kind]), { ...o, studs });
      let n = Math.ceil((run.y - q.hp - run.low) / q.hp - 1e-6), y = run.y - q.hp;
      const side = run.kind === 'grass' || run.kind === 'moss' ? C.earth : C[run.kind];
      while (n > 0) {
        // Bricks and plates close by; out on the hills one tall block per step.
        const h = qi >= 2 ? Math.min(n, 12) : n >= 3 ? 3 : 1;
        y -= h * q.hp;
        put(w, 4, h, xc, y, cz, pick(side), { ...o, gain: 0.86 });
        n -= h;
      }
    };
    for (let cz = q.z0 + q.cell / 2; cz < q.z1; cz += q.cell) {
      let run = null;
      let cap = Math.round(cz / q.cell - 0.5) & 1 ? 1 : 2;   // running bond: odd rows start on a half piece
      const flush = () => { if (run) { emit(run, cz); run = null; cap = 2; } };
      for (let cx = q.x0 + q.cell / 2; cx < q.x1; cx += q.cell) {
        if (zoneAt(cx, cz) !== q) { flush(); continue; }
        const g = ground(cx, cz);
        let low = g.y;
        if (!g.water) {
          // Sample just past each edge: this finds every neighbouring terrace, in this ring or the next.
          const d = q.cell / 2 + 1;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            for (const t of [-0.375, -0.125, 0.125, 0.375]) {
              const nb = ground(cx + dx * d + dz * t * q.cell, cz + dz * d + dx * t * q.cell);
              if (nb) low = Math.min(low, nb.y);
            }
          }
        }
        const kind = g.water ? 'water' : kindOf(cx, cz, g.h, qi >= 2);
        if (run && run.kind === kind && run.y === g.y && run.n < cap) {
          run.n++;
          run.low = Math.min(run.low, low);
        } else {
          flush();
          run = { kind, y: g.y, low, x0: cx - q.cell / 2, n: 1 };
        }
      }
      flush();
    }
  });

  // ---- the lake beyond the nearest ring: smooth 12 cm tiles in mixed sizes ----
  // Mostly 4x8 and 4x4 in a handful of close blues, with the odd pair of 2x4s
  // and a cell of 2x2s carrying one pale glint.
  br.at('lake');
  {
    const LU = 12, LC = 4 * LU, y = WATER - hpOf(LU), o = { u: LU, vary: 0.06 };
    const wet = (x, z) => {
      const g = ground(x, z);
      return !!g && g.water && g.q !== ZONES[0];
    };
    for (let cz = -2400 + LC / 2; cz < 0; cz += LC) {
      for (let cx = -2400 + LC / 2; cx < 2400; cx += LC) {
        if (!wet(cx, cz)) continue;
        const r = rnd();
        if (r < 0.035) {
          const lit = Math.floor(rnd() * 4);
          for (let i = 0; i < 4; i++) {
            put(2, 2, 1, cx + (i % 2 ? LU : -LU), y, cz + (i < 2 ? -LU : LU), i === lit ? C.glint : pick(C.water), o);
          }
        } else if (r < 0.17) {
          for (const s of [-1, 1]) put(4, 2, 1, cx, y, cz + s * LU, pick(C.water), o);
        } else if (r < 0.75 && wet(cx + LC, cz)) {
          put(8, 4, 1, cx + LC / 2, y, cz, pick(C.water), o);
          cx += LC;
        } else {
          put(4, 4, 1, cx, y, cz, pick(C.water), o);
        }
      }
    }
  }

  // ================= shapes =================
  const snapB = (y, u) => FLOOR + Math.floor((y - FLOOR) / brickOf(u)) * brickOf(u);

  // A stepped ellipsoid: brick courses of two-stud strips, hollow where nothing shows.
  //   floor: nothing is built below this height (rocks and bushes sit in the ground)
  //   lump:  0..1, how knobbly the outline is
  const blob = (cx, cy, cz, rx, ry, rz, col, o = {}) => {
    const u = o.u || U, B = brickOf(u);
    const j0 = Math.max(Math.round((cy - ry - FLOOR) / B), o.floor === undefined ? -1e9 : Math.round((o.floor - FLOOR) / B));
    const j1 = Math.max(j0 + 1, Math.round((cy + ry - FLOOR) / B));
    const k0 = Math.round((cz - rz) / (2 * u)), k1 = Math.max(k0 + 1, Math.round((cz + rz) / (2 * u)));
    const xs = Math.round(cx / u);
    const half = (j, kk) => {
      if (j < j0) return o.floor === undefined ? 0 : 99;
      if (j >= j1 || kk < k0 || kk >= k1) return 0;
      const ny = (FLOOR + (j + 0.5) * B - cy) / ry, nz = ((kk + 0.5) * 2 * u - cz) / rz;
      const q = 1 - ny * ny - nz * nz;
      if (q <= 0) return 0;
      const bump = o.lump ? 1 + o.lump * Math.sin(j * 2.1 + kk * 1.7 + cx) : 1;
      return Math.max(1, Math.round((rx * Math.sqrt(q) * bump) / u));
    };
    for (let j = j0; j < j1; j++) {
      for (let kk = k0; kk < k1; kk++) {
        const hx = half(j, kk);
        if (!hx) continue;
        const up = half(j + 1, kk);
        const core = Math.min(hx, up, half(j - 1, kk), half(j, kk + 1), half(j, kk - 1)) - 1;
        const y = FLOOR + j * B, za = kk * 2 * u, zb = za + 2 * u;
        const opt = { u, along: 'x', studs: o.studs || (up < hx ? 'top' : 'none'), mat: o.mat, vary: o.vary, gain: o.gain };
        if (core >= 2) {
          fill((xs - hx) * u, (xs - core) * u, y, y + B, za, zb, col, opt);
          fill((xs + core) * u, (xs + hx) * u, y, y + B, za, zb, col, opt);
        } else {
          fill((xs - hx) * u, (xs + hx) * u, y, y + B, za, zb, col, opt);
        }
      }
    }
  };

  // A square bar of bricks between two points (the old tree's limbs).
  const beam = (a, b, w, col, u) => {
    const dir = b.clone().sub(a), len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(a, q, V(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(0, -FLOOR, 0));
    xf(m, () => fill((-w * u) / 2, (w * u) / 2, FLOOR, FLOOR + len, (-w * u) / 2, (w * u) / 2, col, { u, studs: 'none' }));
  };

  // A brick spruce: 2x2 trunk, then tiers that shrink by two studs. Each tier is
  // a studded rim of 2-wide bricks with a narrower core course on top of it.
  const pine = (x, z, u, n, ry, tone, studs, trunk = 3) => {
    const g = ground(x, z);
    if (!g || g.water) return;
    xf(frame(x, z, ry), () => {
      const B = brickOf(u), o = { u, vary: 0.1, gain: 0.88 + rnd() * 0.3 }, top = { ...o, studs };
      let y = g.y - (0.4 + rnd() * 0.5) * B;        // uneven footing, so brushing crowns never share a face
      for (let i = 0; i < trunk; i++, y += B) put(2, 2, 3, 0, y, 0, pick(C.bark), { u, vary: 0.1 });
      for (let i = 0; i < n; i++) {
        const W = 2 * (n - i) + 2;
        if (W === 4) { put(4, 4, 3, 0, y, 0, pick(tone), top); y += B; continue; }
        const off = (W / 2 - 1) * u;
        for (const s of [-1, 1]) {
          put(W, 2, 3, 0, y, s * off, pick(tone), top);
          put(2, W - 4, 3, s * off, y, 0, pick(tone), top);
        }
        if (i === 0) put(W - 4, W - 4, 1, 0, y, 0, pick(tone), o);   // closes the lowest tier from below
        y += B;
        put(W - 4, W - 4, 3, 0, y, 0, pick(tone), o);
        y += B;
      }
      put(2, 2, 3, 0, y, 0, pick(tone), top);
      put(1, 1, 3, 0, y + B, 0, pick(tone), top);
    });
  };

  // A leafy tree: trunk and one knobbly stepped crown, `r` studs in radius.
  const oak = (x, z, u, r, ry, tone, studs, trunk = 3) => {
    const g = ground(x, z);
    if (!g || g.water) return;
    xf(frame(x, z, ry), () => {
      const B = brickOf(u), y0 = snapB(g.y - 0.5 * B, u), ryy = 0.85 * r * u;
      fill(-u, u, y0, y0 + (trunk + 1) * B, -u, u, C.limb, { u, studs: 'none', vary: 0.1 });
      blob(0, y0 + trunk * B + ryy * 0.9, 0, r * u, ryy, r * u, tone,
        { u, lump: 0.2, vary: 0.1, gain: 0.9 + rnd() * 0.25, studs: studs ? undefined : 'none' });
    });
  };

  // ================= trees =================
  br.at('trees');
  const trees = [];
  // A point at oval distance e, crowded towards the stretch of shore straight across from the desk.
  const onCove = (e, spread) => {
    const th = -Math.PI / 2 + (rnd() + rnd() - 1) * spread;
    return [COVE.x + Math.cos(th) * COVE.rx * e, COVE.z + Math.sin(th) * COVE.rz * e];
  };
  // Plants a spruce or a leafy tree if there is room: crowns may brush, not merge.
  const plant = (x, z, u, studs) => {
    const leafy = rnd() < 0.3, size = leafy ? 3 + Math.floor(rnd() * 2) : 3 + Math.floor(rnd() * 2.3);
    const r = (leafy ? size : size + 1) * u;
    if (lakeE(x, z) < 1.07 || Math.hypot(x, z) < 620) return false;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.62 * (t.r + r))) return false;
    trees.push({ x, z, r });
    const ry = rnd() * Math.PI * 2;
    if (leafy) oak(x, z, u, size, ry, pick(C.leaf), studs);
    else pine(x, z, u, size, ry, pick(C.pine), studs, 2 + Math.floor(rnd() * 2));
    return true;
  };
  // The treeline on the shore opposite: studded, at 24 to 40 cm studs.
  for (let tries = 0, n = 0; n < 112 && tries < 6000; tries++) {
    const [x, z] = onCove(1.09 + rnd() ** 1.1 * 0.95, 1.4);
    if (z < -150 && plant(x, z, pick([24, 32, 32, 40]), true)) n++;
  }
  // The forest climbing the slopes behind it, larger and plainer as it recedes.
  for (let tries = 0, n = 0; n < 110 && tries < 6000; tries++) {
    const [x, z] = onCove(2.1 + rnd() * 1.8, 2.4);
    if (z < 60 && plant(x, z, 56 + Math.floor(rnd() * 4) * 8, false)) n++;
  }
  // A thin scatter to the sides of the clearing and behind the camera.
  for (let tries = 0, n = 0; n < 30 && tries < 2000; tries++) {
    const x = (rnd() - 0.5) * 3800, z = 80 + rnd() * 1300;
    if (Math.hypot(x, z) > 820 && plant(x, z, 64, false)) n++;
  }
  // A few hand-placed trunks framing the clearing.
  pine(640, -60, 64, 5, 1, C.pine[0], true, 6);
  pine(-700, 160, 64, 5, 2, C.pine[2], true, 6);
  oak(820, -150, 64, 5, 3, C.leaf[0], true, 5);

  // ---- the old tree that leans out over the bench ----
  // Its trunk steps back over the water a stud at a time; the crown is a loose
  // cloud of leaf pads between the sun and the desk, so it dapples the build.
  br.at('gobo');
  const BG = brickOf(UG);
  const crownC = V(0, 0, 2).addScaledVector(sunDir, 560).add(V(-30, 0, 20));
  const TRUNK = 22;
  let fork = null;
  for (let c = 0; c < TRUNK; c++) {
    const t = c / (TRUNK - 1), y = FLOOR - BG + c * BG;
    const xs = Math.round((-288 - 6 * t) / UG), zs = Math.round((-72 - 80 * t) / UG), w = c < 2 ? 3 : 2;
    fill((xs - w) * UG, (xs + w) * UG, y, y + BG, (zs - w) * UG, (zs + w) * UG, C.limb, { u: UG, vary: 0.1 });
    fork = V(xs * UG, y + BG, zs * UG);
  }
  const tips = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const tip = crownC.clone().add(V(Math.cos(a) * 210, (rnd() - 0.3) * 150, Math.sin(a) * 210));
    const mid = fork.clone().lerp(tip, 0.5);
    beam(fork, mid, 2, C.limb, UG);
    bar(mid, tip, C.limb, { u: UG, vary: 0.1 });
    tips.push(tip.sub(crownC));
  }
  // The crown is its own set of bricks in its own group, so it can sway.
  const leaves = makeBricks(rnd);
  leaves.at('crown');
  const pad = (p) => {
    const S = rnd() < 0.5 ? 8 : 6;
    leaves.xf(frame(p.x, p.z, rnd() * Math.PI), () => {
      let y = p.y;
      [[S - 4, 1], [S - 2, 1], [S, 3], [S - 2, 1], [S - 4, 1]].forEach(([w, h], i) => {
        leaves.put(w, w, h, 0, y, 0, pick(C.crown), { u: UG, studs: i > 3, vary: 0.12 });
        y += h * hpOf(UG);
      });
    });
  };
  for (const tip of tips) pad(tip);
  for (let i = 0; i < 36; i++) {
    const dir = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    pad(dir.multiply(V(330, 200, 330)).multiplyScalar(0.45 + 0.55 * rnd() ** 0.5));
  }

  // ================= the bank =================
  // ---- rocks: grey stepped stacks, the big ones at double scale ----
  br.at('rocks');
  for (const [x, z, s] of [[-190, -150, 60], [-120, -185, 34], [210, -130, 48], [300, -40, 26], [-330, 60, 40], [150, -200, 30], [-40, -170, 22], [380, 170, 70], [-260, 250, 30]]) {
    const g = ground(x, z), u = s >= 40 ? 8 : U;
    const rx = s * (1 + rnd() * 0.5), ry = s * (0.5 + rnd() * 0.3), rz = s * (0.9 + rnd() * 0.4);
    const base = Math.max(height(x, z), WATER - 14);
    xf(frame(x, z, rnd() * Math.PI), () => blob(0, base + s * 0.15, 0, rx, ry, rz, C.rock, { u, floor: Math.min(g.y, base) - brickOf(u), vary: 0.1 }));
  }

  br.at('bank');
  // ---- the fallen log, with pale cut ends ----
  {
    const g = ground(255, 120), yb = snapB(g.y, U), B = brickOf(U);
    xf(frame(255, 120, -0.5), () => {
      fill(-8, 8, yb, yb + B, -168, 168, C.bark, { studs: 'none' });
      fill(-16, 16, yb + B, yb + 5 * B, -168, 168, C.bark, { studs: 'none' });
      fill(-8, 8, yb + 5 * B, yb + 6 * B, -168, 168, C.bark);
      for (const s of [-1, 1]) {
        fill(-12, 12, yb + 2 * B, yb + 4 * B, s * 168, s * 172, '#b08a58', { studs: 'none' });
        fill(-4, 4, yb + B, yb + 5 * B, s * 168, s * 172, '#b08a58', { studs: 'none' });
      }
    });
  }

  // ---- bushes ----
  for (const [x, z, r] of [[-150, 112, 26], [128, 150, 22], [204, 40, 24], [-92, 172, 20], [-212, -16, 28]]) {
    const g = ground(x, z);
    xf(frame(x, z, rnd() * Math.PI), () => blob(0, g.y + r * 0.3, 0, r, r * 0.75, r * 0.9, C.bush, { floor: g.y - brickOf(U), lump: 0.2, vary: 0.1 }));
  }
  for (const [x, z, r] of [[-420, 300, 60], [470, -20, 70], [-560, -40, 64], [360, 420, 56], [-330, 620, 70], [620, 560, 76], [-640, 380, 60], [80, 520, 52]]) {
    const g = ground(x, z);
    if (g.water) continue;
    xf(frame(x, z, rnd() * Math.PI), () => blob(0, g.y + r * 0.3, 0, r, r * 0.75, r * 0.9, C.bush, { u: 12, floor: g.y - brickOf(12), lump: 0.2, vary: 0.1 }));
  }

  // ---- undergrowth: 1x1 stacks on the studs of the two nearest rings ----
  // Each plant stands on a stud of whichever terrace is under it, clear of the bench.
  const plantAt = (x, z, fn) => {
    const g = ground(x, z);
    if (!g || g.water || g.q.u > 12 || (Math.abs(x) < 84 && Math.abs(z) < 46)) return;
    const u = g.q.u;
    fn((Math.floor(x / u) + 0.5) * u, g.y, (Math.floor(z / u) + 0.5) * u, u, hpOf(u));
  };
  const around = (rMax, pow = 1.4) => {
    const a = rnd() * Math.PI * 2, r = 40 + rnd() ** pow * (rMax - 40);
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  for (let i = 0; i < 460; i++) {               // grass tufts
    plantAt(...around(900), (x, y, z, u, hp) => {
      put(1, 1, 3, x, y, z, pick(C.tuft), { u, studs: true, vary: 0.12 });
      if (rnd() < 0.3) put(1, 1, 1, x, y + 3 * hp, z, pick(C.tuft), { u, studs: true, vary: 0.12 });
    });
  }
  for (let i = 0; i < 90; i++) {                // flowers
    plantAt(...around(640), (x, y, z, u, hp) => {
      put(1, 1, 3, x, y, z, pick(C.tuft), { u, vary: 0.1 });
      put(1, 1, 1, x, y + 3 * hp, z, pick(C.petal), { u, studs: true });
    });
  }
  for (let i = 0; i < 70; i++) {                // ferns: two crossed 1x4 plates on a stem
    plantAt(...around(760, 1), (x, y, z, u, hp) => {
      put(1, 1, 3, x, y, z, pick(C.bush), { u });
      put(4, 1, 1, x, y + 3 * hp, z, pick(C.bush), { u, studs: true, vary: 0.1 });
      put(1, 4, 1, x, y + 4 * hp, z, pick(C.bush), { u, studs: true, vary: 0.1 });
      put(1, 1, 1, x, y + 5 * hp, z, pick(C.tuft), { u, studs: true });
    });
  }
  for (const [x, z] of [[236, 150], [278, 96], [-262, -38], [-306, -92], [222, 182], [-140, 150], [150, -52], [296, 140]]) {
    plantAt(x, z, (gx, y, gz, u, hp) => {       // toadstools by the log and the old tree's roots
      put(1, 1, 3, gx, y, gz, '#e8e2d0', { u });
      put(2, 2, 1, gx, y + 3 * hp, gz, '#b3140c', { u, studs: true });
    });
  }

  // ---- reeds standing in the shallows, either side of the open water behind the bench ----
  for (let i = 0, made = 0; i < 4000 && made < 44; i++) {
    const x = (rnd() - 0.5) * 1700, z = -40 - rnd() * 300, e = lakeE(x, z);
    if (Math.abs(x) < 190 || e < 0.985 || e > 1.012) continue;
    const g = ground(x, z), gx = Math.floor(x / U) * U, gz = Math.floor(z / U) * U;
    const y = snapB(g.y, U), n = 8 + Math.floor(rnd() * 8), B = brickOf(U);
    fill(gx, gx + U, y, y + n * B, gz, gz + U, C.reed, { studs: 'none', vary: 0.12 });
    if (rnd() < 0.6) fill(gx, gx + U, y + n * B, y + (n + 2) * B, gz, gz + U, '#5a3d24');
    made++;
  }

  // ---- lily pads ----
  for (let i = 0; i < 46; i++) {
    const x = Math.round(((rnd() - 0.5) * 1000) / U) * U, z = Math.round((-210 - rnd() * 340) / U) * U;
    if (lakeE(x, z) > 0.975) continue;
    const w = rnd() < 0.4 ? 4 : 2;
    put(w, w, 1, x, WATER, z, '#3f7a34', { studs: true, vary: 0.12 });
    if (rnd() < 0.3) put(1, 1, 1, x + U / 2, WATER + HP, z + U / 2, pick(C.petal), { studs: true });
  }

  // ---- brick clouds over the far shore ----
  br.at('far');
  for (const [x, y, z, rx, ry, rz] of [
    [-1500, 1500, -3000, 520, 150, 300], [600, 1750, -3400, 640, 170, 340], [1900, 1350, -2700, 460, 130, 280],
    [-2700, 1650, -2200, 500, 150, 300], [2800, 1700, -1500, 520, 150, 300], [-300, 2100, -3800, 700, 180, 360],
  ]) blob(x, y, z, rx, ry, rz, C.cloud, { u: 96, floor: y - ry * 0.35, studs: 'none', lump: 0.25, vary: 0.04, gain: 1.15 });

  // ================= the bench =================
  br.at('desk');
  fill(-76, 76, -6.4, -HP, -40, 40, C.plank, { studs: 'none', solid: true });
  fill(-76, 76, -HP, 0, -40, 40, C.plank, { plates: true, wide: true, studs: 'none' });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) fill(sx * 64, sx * 72, FLOOR, -6.4, sz * 28, sz * 36, C.post, { studs: 'none' });
    fill(sx * 64, sx * 68, -16, -6.4, -28, 28, C.post, { studs: 'none' });
    fill(sx * 64, sx * 68, FLOOR + 19.2, FLOOR + 24, -28, 28, C.post, { studs: 'none' });
  }
  for (const sz of [-1, 1]) fill(-64, 64, -16, -6.4, sz * 32, sz * 36, C.post, { studs: 'none' });
  fill(-64, 64, FLOOR + 19.2, FLOOR + 24, -4, 4, C.post);

  br.at('props');
  // Enamel mug.
  fill(56, 64, 0, 8, -28, -20, C.enamel, { studs: 'none' });
  fill(56, 64, 8, 9.6, -28, -20, '#3a2414', { plates: true, studs: 'none' });
  fill(64, 68, 3.2, 6.4, -28, -24, C.enamel, { plates: true, studs: 'none' });
  solid(61, 4.8, -24, 12, 9.6, 8);
  // Storm lantern: a flame brick inside clear ones.
  fill(-64, -52, 0, 3.2, -32, -20, C.tin, { plates: true, studs: 'none' });
  fill(-60, -56, 3.2, 8, -28, -24, '#ffcf7a', { mat: 'glow', gain: 2.2, studs: 'none' });
  fill(-64, -52, 3.2, 12.8, -32, -20, '#e8f1ee', { mat: 'trans', studs: 'none' });
  fill(-64, -52, 12.8, 14.4, -32, -20, C.tin, { plates: true, studs: 'none' });
  fill(-60, -56, 14.4, 19.2, -28, -24, C.tin, { plates: true });
  solid(-58, 9.6, -26, 12, 19.2, 12);
  // Field notebook and pencil.
  xf(frame(64, 10, -0.25), () => {
    fill(-8, 4, 0, HP, -8, 12, '#2f4a36', { plates: true, studs: 'none' });
    fill(4, 8, 0, HP, -8, 12, '#15181a', { plates: true, studs: 'none' });
    fill(-4, 0, HP, 2 * HP, -4, 12, '#d9a520', { plates: true, studs: 'none' });
  });
  solid(64, 1.6, 12, 18, 3.2, 22);
  // Pine cones and a few fallen leaves on the boards.
  for (const [x, z, tall] of [[-18, -30, true], [-10, -26, false], [-22, -22, false]]) {
    put(1, 1, 3, x, 0, z, C.cone, { studs: true, vary: 0.1 });
    if (tall) put(1, 1, 1, x, 3 * HP, z, '#4a3320', { studs: true });
    const h = tall ? 4 * HP : 3 * HP;
    solid(x, h / 2, z, U, h, U);
  }
  for (const [x, z, col] of [[-66, 22, '#c98f2a'], [30, -34, '#a8632a'], [70, -10, '#d2a53a'], [-30, 30, '#8f6a2a'], [-70, -10, '#b9762c'], [14, 30, '#c9a13a']]) {
    put(1, 1, 1, x, 0, z, col);
    solid(x, HP / 2, z, U, HP, U);
  }

  // ---------- build ----------
  const mats = brickMats();
  const casters = new Set(['desk', 'props', 'gobo', 'crown']);
  const stats = br.build(group, mats, casters);
  const crown = new THREE.Group();
  crown.position.copy(crownC);
  group.add(crown);
  const crownStats = leaves.build(crown, mats, casters);
  group.userData.brickStats = {
    bricks: stats.bricks + crownStats.bricks, meshes: stats.meshes + crownStats.meshes, tris: stats.tris + crownStats.tris,
  };

  // ---------- pollen and midges catching the light ----------
  const MOTES = 420;
  const motePos = new Float32Array(MOTES * 3), moteSeed = [];
  for (let i = 0; i < MOTES; i++) {
    moteSeed.push([(rnd() - 0.5) * 900, -50 + rnd() * 420, (rnd() - 0.5) * 800 - 60, rnd() * 6.28, 0.3 + rnd()]);
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({
    map: softDotTexture(), size: 3.2, transparent: true, opacity: 0.55, depthWrite: false,
    blending: THREE.AdditiveBlending, color: '#fff4cf', fog: false,
  }));
  motes.frustumCulled = false;
  group.add(motes);

  // ---------- light ----------
  const sun = benchSun('#fff0d2', 3.6, sunDir, { dist: 900, far: 1300, half: [100, 80] });
  sun.shadow.camera.near = 60;
  group.add(sun, sun.target);
  group.add(new THREE.HemisphereLight('#d4e8f4', '#8a9a68', 1.0));
  // The sun is behind the far shore, so an unshadowed fill from the camera side
  // lights the faces of the treeline that look back at the desk.
  const fillLight = new THREE.DirectionalLight('#f2f6ff', 1.2);
  fillLight.position.set(350, 450, 820);
  group.add(fillLight);

  const update = (dt, t) => {
    crown.rotation.set(Math.sin(t * 0.7) * 0.022, Math.sin(t * 0.31) * 0.03, Math.sin(t * 0.53 + 1) * 0.02);
    for (let i = 0; i < MOTES; i++) {
      const [x, y, z, ph, sp] = moteSeed[i];
      motePos[i * 3] = x + Math.sin(t * 0.21 * sp + ph) * 26;
      motePos[i * 3 + 1] = y + Math.sin(t * 0.33 * sp + ph * 2) * 14;
      motePos[i * 3 + 2] = z + Math.cos(t * 0.17 * sp + ph) * 26;
    }
    moteGeo.attributes.position.needsUpdate = true;
  };

  return {
    group,
    colliders: k.colliders,
    background: HAZE,
    fog: new THREE.FogExp2(HAZE, 0.0002),
    envIntensity: 0.75,
    exposure: 0.95,
    bloom: { strength: 0.2, radius: 0.7, threshold: 1.4 },
    mat: '#7a6a48',
    tray: { color: '#ffffff', roughness: 0.75 },
    vignette: 'rgba(8, 14, 6, 0.36)',
    ready: k.ready(),
    dispose: k.dispose,
    update,
  };
}
