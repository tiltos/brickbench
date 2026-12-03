import * as THREE from 'three';
import { P, PH } from '../constants.js';
import { buildSceneryBrickGeometry } from '../brickGeometry.js';
import { plastic, settle } from '../plastic.js';

const GAP = 0.011; // clearance moulded into each side of a scenery brick, in play-brick cm

// Shared voxeliser for the brick-built workshops. Scenery bricks are play
// bricks at 5x: one stud is 4 cm and a brick course is 4.8 cm.
export const U = 4;              // scenery stud pitch, cm
export const HP = (U * PH) / P;  // scenery plate height, cm
export const FLOOR = -46 * HP;   // -73.6: floor on the plate grid, with the desk top landing on y = 0

// Collects bricks, then turns them into one InstancedMesh per shape, material and region.
export function makeBricks(rnd) {
  const list = [];
  let M = new THREE.Matrix4();
  let region = 'shell';

  const put = (wx, wz, h, cx, y, cz, col, { mat = 'solid', studs = false, u = U, vary = 0.05, gain = 1 } = {}) => {
    list.push({ wx, wz, h, cx, y, cz, col, mat, studs, u, m: M, region, k: gain * (1 + (rnd() - 0.5) * 2 * vary) });
  };

  // Lengths for one row of bricks, `w` studs wide. Mostly four-long with the odd
  // six, three or two, and a half-brick start on alternate rows: a running bond.
  const tileRow = (L, w, plate, off, maxLen) => {
    const opts = (plate ? (w === 4 ? [8, 4] : w === 2 ? [6, 4, 2, 1] : [4, 2, 1]) : [6, 4, 3, 2, 1]).filter((l) => l <= maxLen);
    const out = [];
    let s = 0;
    if (off && L > 2 && w < 4) { out.push(2); s = 2; } else if (off && w === 4 && L >= 4 && maxLen > 4) { out.push(4); s = 4; }
    while (s < L) {
      const rem = L - s;
      let want = w === 4 ? 8 : 4;
      const r = rnd();
      if (w < 4) {
        if (r < 0.14) want = 6;
        else if (r < 0.2) want = 2;
        else if (!plate && r < 0.26) want = 3;
      }
      const len = opts.find((l) => l <= Math.min(want, rem));
      if (len === undefined) break;
      out.push(len);
      s += len;
    }
    return { lens: out, left: L - s };
  };

  // Fill a box (cm, world or current local frame) with courses of bricks.
  //   studs: 'top' (default) only the top course, 'all', or 'none'
  //   face:  'lo' / 'hi' when only one long side is ever seen: the rows behind it are skipped
  //   plates: build from plates only; wide: allow 4-wide plates; maxLen: longest piece
  const fill = (xa, xb, ya, yb, za, zb, col, o = {}) => {
    const u = o.u || U, hp = (u * PH) / P;
    const snap = (a, b, s, org = 0) => {
      const i0 = Math.round((Math.min(a, b) - org) / s);
      return [i0, Math.max(i0 + 1, Math.round((Math.max(a, b) - org) / s))];
    };
    const [ix0, ix1] = snap(xa, xb, u);
    const [iz0, iz1] = snap(za, zb, u);
    const [iy0, iy1] = snap(ya, yb, hp, FLOOR);
    const nx = ix1 - ix0, nz = iz1 - iz0;
    const alongX = o.along ? o.along === 'x' : nx >= nz;
    const L = alongX ? nx : nz, Wd = alongX ? nz : nx;
    const studsMode = o.studs || 'top';
    const maxLen = o.maxLen || 8;
    const cols = Array.isArray(col) ? col : null;
    let iy = iy0, first = true;
    while (iy < iy1) {
      const onGrid = ((iy % 3) + 3) % 3 === 0;
      const h = o.plates || !onGrid || iy1 - iy < 3 ? 1 : 3;
      const top = iy + h >= iy1;
      const studded = studsMode === 'all' || (studsMode === 'top' && top);
      const ci = Math.floor(iy / 3) + (h === 1 ? iy : 0);
      const y = FLOOR + iy * hp;
      const rows = [];
      let t = 0, rem = Wd;
      const maxW = h === 1 && o.wide ? 4 : 2;
      if (Wd % 2 === 1 && Wd > 1 && ci % 2 !== 0) { rows.push([0, 1]); t = 1; rem -= 1; }
      while (rem > 0) {
        const w = rem >= maxW ? maxW : rem >= 2 ? 2 : 1;
        rows.push([t, w]);
        t += w;
        rem -= w;
      }
      const full = o.solid || first || top;
      const hollow = !full && (rows.length >= 3 || (o.face && rows.length >= 2));
      const emit = (s, len, tt, w) => {
        const a = (alongX ? ix0 : iz0) + s + len / 2, c = (alongX ? iz0 : ix0) + tt + w / 2;
        put(alongX ? len : w, alongX ? w : len, h, (alongX ? a : c) * u, y, (alongX ? c : a) * u,
          cols ? cols[Math.floor(rnd() * cols.length)] : col,
          { mat: o.mat, studs: studded, u, vary: o.vary, gain: o.gain });
      };
      rows.forEach(([tt, w], r) => {
        const seen = (r === 0 && o.face !== 'hi') || (r === rows.length - 1 && o.face !== 'lo');
        const inner = hollow && !seen;
        const { lens, left } = tileRow(L, w, h === 1, (ci + r) % 2 === 1, maxLen);
        let s = 0;
        lens.forEach((len, i) => {
          if (!inner || i === 0 || (i === lens.length - 1 && !left)) emit(s, len, tt, w);
          s += len;
        });
        if (left) { // a 4-wide row that ran out of 4x4s: finish with two 2-wide strips
          for (const dt of [0, 2]) {
            let s2 = s;
            for (const len of tileRow(left, 2, true, false, maxLen).lens) { emit(s2, len, tt + dt, 2); s2 += len; }
          }
        }
      });
      iy += h;
      first = false;
    }
  };

  // Run `fn` with bricks placed in a moved / turned local frame.
  const xf = (matrix, fn) => {
    const prev = M;
    M = prev.clone().multiply(matrix);
    fn();
    M = prev;
  };
  const frame = (x, z, ry = 0) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
  // A one-stud bar of stacked 1x1s between two points (arms, struts).
  const bar = (a, b, col, o = {}) => {
    const dir = b.clone().sub(a), len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(a, q, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(0, -FLOOR, 0));
    xf(m, () => fill(-U / 2, U / 2, FLOOR, FLOOR + len, -U / 2, U / 2, col, { studs: 'none', ...o }));
  };

  const build = (group, mats, casters) => {
    const buckets = new Map();
    for (const b of list) {
      const key = `${b.wx}|${b.wz}|${b.h}|${b.studs ? 1 : 0}|${b.mat}|${b.region}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(b);
    }
    const geos = new Map(), colors = new Map();
    const m4 = new THREE.Matrix4(), c = new THREE.Color();
    // Which cells have a brick resting on them, per local frame: only a brick
    // with a clear top may lean or ride up.
    const frames = new Map();
    const cells = (b) => {
      const hp = (b.u * PH) / P;
      return [Math.round(b.cx / b.u - b.wx / 2), Math.round(b.cz / b.u - b.wz / 2), Math.round((b.y - FLOOR) / hp)];
    };
    const key = (x, z, y) => ((x + 4096) * 8192 + (z + 4096)) * 2048 + (y + 512);
    for (const b of list) {
      let f = frames.get(b.m);
      if (!f) frames.set(b.m, (f = new Map()));
      let s = f.get(b.u);
      if (!s) f.set(b.u, (s = new Set()));
      const [x0, z0, y0] = cells(b);
      for (let i = 0; i < b.wx; i++) for (let j = 0; j < b.wz; j++) s.add(key(x0 + i, z0 + j, y0));
    }
    const clearTop = (b) => {
      const s = frames.get(b.m).get(b.u), [x0, z0, y0] = cells(b);
      for (let i = 0; i < b.wx; i++) for (let j = 0; j < b.wz; j++) if (s.has(key(x0 + i, z0 + j, y0 + b.h))) return false;
      return true;
    };
    const rot = new THREE.Matrix4(), eul = new THREE.Euler();
    let tris = 0;
    for (const arr of buckets.values()) {
      const b0 = arr[0];
      const gk = `${b0.wx}|${b0.wz}|${b0.h}|${b0.studs ? 1 : 0}`;
      if (!geos.has(gk)) geos.set(gk, buildSceneryBrickGeometry(b0.wx, b0.wz, b0.h, { studs: b0.studs, gap: GAP }));
      const geo = geos.get(gk);
      const mesh = new THREE.InstancedMesh(geo, mats[b0.mat], arr.length);
      arr.forEach((b, i) => {
        const s = b.u / P;
        const j = settle((b.wx * P) / 2, (b.wz * P) / 2, b.h * PH, GAP, rnd, { free: clearTop(b) });
        m4.makeScale(s, s, s).premultiply(rot.makeRotationFromEuler(eul.set(j.tx, j.yaw, j.tz)))
          .setPosition(b.cx + j.dx * s, b.y + j.dy * s, b.cz + j.dz * s).premultiply(b.m);
        mesh.setMatrixAt(i, m4);
        if (!colors.has(b.col)) colors.set(b.col, new THREE.Color(b.col));
        mesh.setColorAt(i, c.copy(colors.get(b.col)).multiplyScalar(b.k));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      mesh.castShadow = casters.has(b0.region) && b0.mat === 'solid';
      mesh.receiveShadow = b0.mat === 'solid';
      mesh.name = `bricks:${b0.region}`;
      group.add(mesh);
      tris += (geo.index.count / 3) * arr.length;
    }
    return { bricks: list.length, meshes: buckets.size, tris };
  };

  return { put, fill, xf, frame, bar, build, at: (name) => { region = name; } };
}

// The three materials every brick workshop draws with. Instance colours tint them.
export function brickMats() {
  return {
    solid: plastic('#ffffff', { scale: U / P }),
    trans: plastic('#ffffff', { trans: true, opacity: 0.62, scale: U / P }),
    glow: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
  };
}
