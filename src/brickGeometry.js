import * as THREE from 'three';
import { P, PH, STUD_R, STUD_H } from './constants.js';

// Minimal mesh builder: sweeps a 2D profile (inset, height) around a rounded
// rectangle. A circle is just a rounded rectangle whose radius equals its
// half extents, so studs, tubes and brick shells all share one code path.
export class Builder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.idx = [];
    this.split = null; // index count where the second material (glass) begins
  }

  glass() {
    this.split = this.idx.length;
  }

  vert(p, n) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    return this.pos.length / 3 - 1;
  }

  tri(a, b, c, want) {
    // Wind the triangle so its face normal agrees with the intended normal.
    const p = this.pos;
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
    const ux = p[b * 3] - ax, uy = p[b * 3 + 1] - ay, uz = p[b * 3 + 2] - az;
    const vx = p[c * 3] - ax, vy = p[c * 3 + 1] - ay, vz = p[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-14) return; // degenerate
    if (nx * want[0] + ny * want[1] + nz * want[2] < 0) this.idx.push(a, c, b);
    else this.idx.push(a, b, c);
  }

  quad(p0, p1, p2, p3, n0, n1, n2, n3) {
    const a = this.vert(p0, n0), b = this.vert(p1, n1);
    const c = this.vert(p2, n2), d = this.vert(p3, n3);
    const want = [n0[0] + n2[0], n0[1] + n2[1], n0[2] + n2[2]];
    this.tri(a, b, c, want);
    this.tri(a, c, d, want);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setIndex(this.idx);
    if (this.split !== null) {
      g.addGroup(0, this.split, 0);
      g.addGroup(this.split, this.idx.length - this.split, 1);
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const SX = [1, -1, -1, 1];
const SZ = [1, 1, -1, -1];

function perimeter(path) {
  const { seg } = path;
  const out = [];
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i <= seg; i++) {
      const a = (k + i / seg) * Math.PI * 0.5;
      out.push({ k, dx: Math.cos(a), dz: Math.sin(a) });
    }
  }
  return out;
}

function pointAt(path, pt, inset, y) {
  const { cx = 0, cz = 0, hx, hz, r } = path;
  const rr = Math.max(r - inset, 0);
  const m = Math.max(r, inset);
  return [
    cx + SX[pt.k] * (hx - m) + pt.dx * rr,
    y,
    cz + SZ[pt.k] * (hz - m) + pt.dz * rr,
  ];
}

// profile: array of [d0, y0, d1, y1, nr0, ny0, nr1, ny1]
export function sweep(b, path, profile) {
  const per = perimeter(path);
  const n = per.length;
  for (const [d0, y0, d1, y1, nr0, ny0, nr1, ny1] of profile) {
    for (let j = 0; j < n; j++) {
      const a = per[j], c = per[(j + 1) % n];
      b.quad(
        pointAt(path, a, d0, y0), pointAt(path, c, d0, y0),
        pointAt(path, c, d1, y1), pointAt(path, a, d1, y1),
        [a.dx * nr0, ny0, a.dz * nr0], [c.dx * nr0, ny0, c.dz * nr0],
        [c.dx * nr1, ny1, c.dz * nr1], [a.dx * nr1, ny1, a.dz * nr1],
      );
    }
  }
}

export function cap(b, path, inset, y, ny) {
  const per = perimeter(path);
  const n = per.length;
  const nrm = [0, ny, 0];
  const centre = b.vert([path.cx || 0, y, path.cz || 0], nrm);
  const ring = per.map((pt) => b.vert(pointAt(path, pt, inset, y), nrm));
  for (let j = 0; j < n; j++) b.tri(centre, ring[j], ring[(j + 1) % n], nrm);
}

// Quarter-round between a vertical wall (inset 0) and a horizontal face.
// dir = +1 rounds the top edge, -1 the bottom edge.
export function bevel(yEdge, size, dir, steps) {
  const out = [];
  for (let i = 0; i < steps; i++) {
    const a0 = (i / steps) * Math.PI * 0.5, a1 = ((i + 1) / steps) * Math.PI * 0.5;
    const yc = yEdge - dir * size;
    out.push([
      size - size * Math.cos(a0), yc + dir * size * Math.sin(a0),
      size - size * Math.cos(a1), yc + dir * size * Math.sin(a1),
      Math.cos(a0), dir * Math.sin(a0), Math.cos(a1), dir * Math.sin(a1),
    ]);
  }
  return out;
}

export function addStud(b, cx, cz, y, seg) {
  const path = { cx, cz, hx: STUD_R, hz: STUD_R, r: STUD_R, seg };
  const sb = 0.028;
  sweep(b, path, [
    [0, y, 0, y + STUD_H - sb, 1, 0, 1, 0],
    ...bevel(y + STUD_H, sb, 1, 2),
  ]);
  cap(b, path, sb, y + STUD_H, 1);
}

// Brick body without studs: bevelled shell, hollow underneath with tubes or
// posts, or closed when hollow is false. h is in world units.
export function addShell(b, w, d, h, { hollow = true } = {}) {
  const gap = 0.008; // real bricks leave a hair of clearance
  const wall = 0.15, roof = Math.min(0.1, h * 0.4), bv = Math.min(0.022, h * 0.3);
  const path = { hx: (w * P) / 2 - gap, hz: (d * P) / 2 - gap, r: 0.035, seg: 3 };
  const inner = h - roof;

  if (!hollow) {
    sweep(b, path, [
      ...bevel(0, bv, -1, 2),
      [0, bv, 0, h - bv, 1, 0, 1, 0],
      ...bevel(h, bv, 1, 3),
    ]);
    cap(b, path, bv, h, 1);
    cap(b, path, bv, 0, -1);
    return;
  }

  sweep(b, path, [
    [wall, inner, wall, 0, -1, 0, -1, 0], // inside wall
    [wall, 0, bv, 0, 0, -1, 0, -1], // bottom rim
    ...bevel(0, bv, -1, 2),
    [0, bv, 0, h - bv, 1, 0, 1, 0], // outside wall
    ...bevel(h, bv, 1, 3),
  ]);
  cap(b, path, bv, h, 1);
  cap(b, path, wall, inner, -1);

  // Underside: hollow tubes for 2-wide parts, solid posts for 1-wide parts.
  if (w >= 2 && d >= 2) {
    const R = 0.322, t = 0.082;
    for (let i = 1; i < w; i++) {
      for (let j = 1; j < d; j++) {
        const tube = { cx: (i - w / 2) * P, cz: (j - d / 2) * P, hx: R, hz: R, r: R, seg: 4 };
        sweep(b, tube, [
          [0, inner, 0, 0, 1, 0, 1, 0],
          [0, 0, t, 0, 0, -1, 0, -1],
          [t, 0, t, inner, -1, 0, -1, 0],
        ]);
      }
    }
  } else {
    const n = Math.max(w, d);
    const R = 0.155;
    for (let i = 1; i < n; i++) {
      const o = (i - n / 2) * P;
      const post = { cx: w > d ? o : 0, cz: w > d ? 0 : o, hx: R, hz: R, r: R, seg: 3 };
      sweep(b, post, [[0, inner, 0, 0, 1, 0, 1, 0]]);
      cap(b, post, 0, 0, -1);
    }
  }
}

// Lightweight brick for scenery built in the thousands: the same shell, bevels
// and studs as a play brick, but closed underneath (no tubes or inner walls)
// and with fewer segments. wx/wz are the footprint in studs along x and z.
export function buildSceneryBrickGeometry(wx, wz, hPlates, { studs = true, studSeg = 2, bv = 0.03, gap = 0.008 } = {}) {
  const b = new Builder();
  const h = hPlates * PH;
  const path = { hx: (wx * P) / 2 - gap, hz: (wz * P) / 2 - gap, r: 0.035, seg: 1 };
  sweep(b, path, [
    ...bevel(0, bv, -1, 1),
    [0, bv, 0, h - bv, 1, 0, 1, 0],
    ...bevel(h, bv, 1, 1),
  ]);
  cap(b, path, bv, h, 1);
  cap(b, path, bv, 0, -1);
  if (studs) {
    for (let i = 0; i < wx; i++) {
      for (let j = 0; j < wz; j++) {
        addStud(b, (i + 0.5 - wx / 2) * P, (j + 0.5 - wz / 2) * P, h, studSeg);
      }
    }
  }
  return b.build();
}

