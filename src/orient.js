import * as THREE from 'three';

// The 24 ways a brick can sit square to the grid. Orientations 0-3 are the
// upright quarter turns (the `rot` old saves carry); 4-23 lie on a side or
// stand upside down. Everything here works in ticks: a stud is 10 ticks wide
// and a plate 4 ticks tall, and a tick is the same length along every axis.

const RY = [0, 0, 1, 0, 1, 0, -1, 0, 0]; // quarter turn about +y, matching yaw
const RX = [1, 0, 0, 0, 0, -1, 0, 1, 0];
const RZ = [0, -1, 0, 1, 0, 0, 0, 0, 1];
const mul = (a, b) => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
};

export const ORI = [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
for (let i = 1; i < 4; i++) ORI.push(mul(RY, ORI[i - 1]));
const index = new Map(ORI.map((m, i) => [m.join(), i]));
for (let i = 0; i < ORI.length; i++) {
  for (const g of [RX, RZ, RY]) {
    const m = mul(g, ORI[i]);
    if (!index.has(m.join())) { index.set(m.join(), ORI.length); ORI.push(m); }
  }
}

// MUL[a][b] is orientation a applied after b; INV[a] undoes a.
export const MUL = ORI.map((a) => ORI.map((b) => index.get(mul(a, b).join())));
export const INV = ORI.map((a) => index.get([a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]].join()));
export const TURN = { y: index.get(RY.join()), x: index.get(RX.join()), z: index.get(RZ.join()) };
export const QUAT = ORI.map((m) => new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1),
));

export const turn = (o, x, y, z) => {
  const m = ORI[o];
  return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
};

// Directions a stud can point.
export const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const UP_DIR = 2;
const dirIndex = (v) => DIRS.findIndex((d) => d[0] === v[0] && d[1] === v[1] && d[2] === v[2]);

// Everything a part occupies and offers in orientation `o`, measured in ticks
// from the low corner of its bounding box:
//   sx, sy, sz  size of that box
//   boxes       [x0, x1, y0, y1, z0, z1, type] solid space
//   studs       [x, y, z, dir] centre of each stud's base
//   socks       [x, y, z, dir] where a stud pointing `dir` would seat
//   bars        [x, y, z, axis, length] centre of each bar, the axis it runs along (0 x, 1 y, 2 z)
//   clips       [x, y, z, axis, length] centre of each clip or bar hole, and the way a bar lies in it
//   off         where the mesh origin (centre of the part's underside) lands
export function frame(def, o) {
  const cache = def.frames || (def.frames = []);
  if (cache[o]) return cache[o];
  const W = def.w * 10, D = def.d * 10, H = def.H, f0 = def.r[0];
  const a = turn(o, 0, 0, 0), b = turn(o, W, H, D);
  const lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
  const at = (x, y, z) => { const p = turn(o, x, y, z); return [p[0] - lo[0], p[1] - lo[1], p[2] - lo[2]]; };
  const dir = (d) => dirIndex(turn(o, ...DIRS[d]));
  const axis = (a) => turn(o, a === 0 ? 1 : 0, a === 1 ? 1 : 0, a === 2 ? 1 : 0).findIndex((v) => v !== 0);
  const rods = (list) => (list || []).map(([x, y, z, a, len]) => [...at(x, y, z), axis(a), len]);
  const model = def.boxes || f0.cols.map(([i, j, y0, y1, t]) => [i * 10, i * 10 + 10, y0, y1, j * 10, j * 10 + 10, t]);
  const f = {
    sx: Math.abs(b[0] - a[0]), sy: Math.abs(b[1] - a[1]), sz: Math.abs(b[2] - a[2]),
    // A pin lying on its side no longer threads through upright holes. Bars
    // ('b') and the clips that take them ('c') work whichever way up they are.
    boxes: model.map(([x0, x1, y0, y1, z0, z1, t]) => {
      const p = at(x0, y0, z0), q = at(x1, y1, z1);
      return [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1]),
        Math.min(p[2], q[2]), Math.max(p[2], q[2]), o < 4 || t === 'b' || t === 'c' ? t : 's'];
    }),
    studs: [
      ...f0.studs.map(([i, j, y]) => [...at(i * 10 + 5, y, j * 10 + 5), dir(UP_DIR)]),
      ...(def.sideStuds || []).map(([x, y, z, d]) => [...at(x, y, z), dir(d)]),
    ],
    socks: f0.socks.map(([i, j, y]) => [...at(i * 10 + 5, y, j * 10 + 5), dir(UP_DIR)]),
    bars: rods(def.bars),
    clips: rods(def.clips),
    off: at(W / 2, 0, D / 2),
  };
  cache[o] = f;
  return f;
}
