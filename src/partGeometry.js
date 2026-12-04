import * as THREE from 'three';
import { P, PH, TICK, STUD_R, STUD_H } from './constants.js';
import { Builder, sweep, cap, bevel, addStud, addShell } from './brickGeometry.js';
import { LDRAW } from './ldraw.js';

const GAP = 0.008;

// ------------------------------------------------------------- primitives
// Everything below works in world units (cm) with the part's footprint centred
// on the origin and its underside at y = 0.

// Bevelled closed box.
function rbox(b, x0, x1, y0, y1, z0, z1, { bv = 0.02, r = 0.03 } = {}) {
  const hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  bv = Math.min(bv, (y1 - y0) * 0.3, hx * 0.5, hz * 0.5);
  const path = { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx, hz, r: Math.min(r, hx, hz), seg: 2 };
  sweep(b, path, [
    ...bevel(y0, bv, -1, 1),
    [0, y0 + bv, 0, y1 - bv, 1, 0, 1, 0],
    ...bevel(y1, bv, 1, 1),
  ]);
  cap(b, path, bv, y1, 1);
  cap(b, path, bv, y0, -1);
}

// Surface of revolution about a vertical axis. pts is the outline as [r, y],
// listed so the solid is on the left (bottom outer edge upward, then back down
// any inner wall).
function lathe(b, cx, cz, pts, seg = 6) {
  const rmax = Math.max(...pts.map((p) => p[0]));
  if (rmax <= 0) return;
  const path = { cx, cz, hx: rmax, hz: rmax, r: rmax, seg };
  const sn = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dr = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dr, dy) || 1;
    sn.push([dy / len, -dr / len]);
  }
  const blend = (a, c) => {
    if (!c || a[0] * c[0] + a[1] * c[1] < 0.75) return a;
    const x = a[0] + c[0], y = a[1] + c[1], l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  const rows = [];
  for (let i = 0; i < sn.length; i++) {
    const n0 = blend(sn[i], sn[i - 1]), n1 = blend(sn[i], sn[i + 1]);
    rows.push([rmax - pts[i][0], pts[i][1], rmax - pts[i + 1][0], pts[i + 1][1], n0[0], n0[1], n1[0], n1[1]]);
  }
  sweep(b, path, rows);
}

// Cylinder between two arbitrary points.
function rod(b, p0, p1, r, seg = 8) {
  const a = new THREE.Vector3(...p0), c = new THREE.Vector3(...p1);
  const dir = c.clone().sub(a).normalize();
  const u = new THREE.Vector3(0, 1, 0);
  if (Math.abs(dir.y) > 0.9) u.set(1, 0, 0);
  u.cross(dir).normalize();
  const v = dir.clone().cross(u);
  const ring = [];
  for (let i = 0; i < seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    ring.push(u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)));
  }
  const at = (o, n) => [o.x + n.x * r, o.y + n.y * r, o.z + n.z * r];
  const arr = (n) => [n.x, n.y, n.z];
  for (let i = 0; i < seg; i++) {
    const n0 = ring[i], n1 = ring[(i + 1) % seg];
    b.quad(at(a, n0), at(a, n1), at(c, n1), at(c, n0), arr(n0), arr(n1), arr(n1), arr(n0));
  }
  for (const [o, s] of [[a, -1], [c, 1]]) {
    const nrm = [dir.x * s, dir.y * s, dir.z * s];
    const centre = b.vert([o.x, o.y, o.z], nrm);
    const vs = ring.map((n) => b.vert(at(o, n), nrm));
    for (let i = 0; i < seg; i++) b.tri(centre, vs[i], vs[(i + 1) % seg], nrm);
  }
}

const AXES = {
  x: (u, v, a) => [a, v, u], // outline in (z, y), pushed along x
  y: (u, v, a) => [u, a, v], // outline in (x, z), pushed along y
  z: (u, v, a) => [u, v, a], // outline in (x, y), pushed along z
};

function clean(loop) {
  const out = [];
  for (const p of loop) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p);
  }
  const f = out[0], l = out[out.length - 1];
  if (out.length > 1 && Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) out.pop();
  return out;
}

// Straight extrusion of an outline (with optional holes). Edges that meet at a
// shallow angle are shaded smooth, so arcs read as curves.
function prism(b, axis, contour, holes, a0, a1) {
  const M = AXES[axis];
  if (a1 < a0) [a0, a1] = [a1, a0];
  contour = clean(contour);
  holes = (holes || []).map(clean);

  const wall = (pts, flip) => {
    const n = pts.length;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      area += p[0] * q[1] - q[0] * p[1];
    }
    const s = (area > 0 ? 1 : -1) * (flip ? -1 : 1);
    const en = pts.map((p, i) => {
      const q = pts[(i + 1) % n];
      const du = q[0] - p[0], dv = q[1] - p[1], len = Math.hypot(du, dv) || 1;
      return [(s * dv) / len, (-s * du) / len];
    });
    const blend = (e, o) => {
      const A = en[e], B = en[o];
      if (A[0] * B[0] + A[1] * B[1] < 0.75) return A;
      const x = A[0] + B[0], y = A[1] + B[1], l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    for (let e = 0; e < n; e++) {
      const p = pts[e], q = pts[(e + 1) % n];
      const np = blend(e, (e + n - 1) % n), nq = blend(e, (e + 1) % n);
      const Np = M(np[0], np[1], 0), Nq = M(nq[0], nq[1], 0);
      b.quad(M(p[0], p[1], a0), M(q[0], q[1], a0), M(q[0], q[1], a1), M(p[0], p[1], a1), Np, Nq, Nq, Np);
    }
  };
  wall(contour, false);
  for (const h of holes) wall(h, true);

  const v2 = (p) => new THREE.Vector2(p[0], p[1]);
  const tris = THREE.ShapeUtils.triangulateShape(contour.map(v2), holes.map((h) => h.map(v2)));
  const all = contour.concat(...holes);
  for (const [a, s] of [[a0, -1], [a1, 1]]) {
    const nrm = M(0, 0, s);
    const vs = all.map((p) => b.vert(M(p[0], p[1], a), nrm));
    for (const t of tris) b.tri(vs[t[0]], vs[t[1]], vs[t[2]], nrm);
  }
}

// Flat-shaded convex solid. faces are lists of vertex indices.
function poly(b, verts, faces) {
  const c = [0, 0, 0];
  for (const v of verts) { c[0] += v[0] / verts.length; c[1] += v[1] / verts.length; c[2] += v[2] / verts.length; }
  for (const f of faces) {
    const A = verts[f[0]], B = verts[f[1]], C = verts[f[2]];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    n = n.map((x) => x / len);
    if (n[0] * (A[0] - c[0]) + n[1] * (A[1] - c[1]) + n[2] * (A[2] - c[2]) < 0) n = n.map((x) => -x);
    const vs = f.map((i) => b.vert(verts[i], n));
    for (let i = 1; i < vs.length - 1; i++) b.tri(vs[0], vs[i], vs[i + 1], n);
  }
}

// -------------------------------------------------------------------- kit
// Part recipes speak in studs (x, z, measured from the footprint's corner) and
// plates (y). The kit turns those into world units; the footprint's outer
// edges are pulled in by the usual hair of clearance.
function kit(b, def) {
  const { w, d } = def;
  const X = (i) => (i - w / 2) * P + (i <= 1e-6 ? GAP : i >= w - 1e-6 ? -GAP : 0);
  const Z = (j) => (j - d / 2) * P + (j <= 1e-6 ? GAP : j >= d - 1e-6 ? -GAP : 0);
  const Y = (p) => p * PH;
  const xz = (l) => l.map(([x, z]) => [X(x), Z(z)]);
  const zy = (l) => l.map(([z, y]) => [Z(z), Y(y)]);
  const xy = (l) => l.map(([x, y]) => [X(x), Y(y)]);
  return {
    b,
    glass: () => b.glass(),
    shell: (h = def.h, o) => addShell(b, w, d, h * PH, o),
    box: (x0, x1, y0, y1, z0, z1, o) => rbox(b, X(x0), X(x1), Y(y0), Y(y1), Z(z0), Z(z1), o),
    px: (c, holes, x0 = 0, x1 = w) => prism(b, 'x', zy(c), (holes || []).map(zy), X(x0), X(x1)),
    py: (c, holes, y0 = 0, y1 = def.h) => prism(b, 'y', xz(c), (holes || []).map(xz), Y(y0), Y(y1)),
    pz: (c, holes, z0 = 0, z1 = d) => prism(b, 'z', xy(c), (holes || []).map(xy), Z(z0), Z(z1)),
    // pts as [radius in studs, height in plates]
    lathe: (cx, cz, pts, seg) => lathe(b, (cx - w / 2) * P, (cz - d / 2) * P,
      pts.map(([r, y]) => [Math.max(0, r * P - (r > 0 ? GAP : 0)), Y(y)]), seg),
    rod: (p0, p1, r, seg) => rod(b, [X(p0[0]), Y(p0[1]), Z(p0[2])], [X(p1[0]), Y(p1[1]), Z(p1[2])], r, seg),
    poly: (verts, faces) => poly(b, verts.map(([x, y, z]) => [X(x), Y(y), Z(z)]), faces),
    stud: (x, z, y, seg = 6) => addStud(b, (x - w / 2) * P, (z - d / 2) * P, Y(y), seg),
    // Stud poking out of a side face. dir is [dx, dz].
    sideStud: (x, y, z, dir) => {
      const p = [(x - w / 2) * P, Y(y), (z - d / 2) * P];
      rod(b, p, [p[0] + dir[0] * (STUD_H + GAP), p[1], p[2] + dir[1] * (STUD_H + GAP)], STUD_R, 14);
    },
  };
}

// Circle that stays round in an outline whose axes use different units.
export function ring(cu, cv, r, n = 20, su = 1, sv = 1) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    out.push([cu + (Math.cos(t) * r) / su, cv + (Math.sin(t) * r) / sv]);
  }
  return out;
}

// Elliptical arc as [u, v] points, angles in degrees.
export function arc(cu, cv, ru, rv, a0, a1, n = 10) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([cu + Math.cos(t) * ru, cv + Math.sin(t) * rv]);
  }
  return out;
}

// A mesh converted from the LDraw library (tools/build-ldraw.cjs), drawn in a
// hair at the sides for the usual clearance.
function ldraw(b, def, m) {
  const sx = 1 - (2 * GAP) / (def.w * P), sz = 1 - (2 * GAP) / (def.d * P), seen = new Map();
  for (let i = 0; i < m.t.length; i += 2) {
    const k = m.t[i] + '|' + m.t[i + 1];
    if (!seen.has(k)) {
      const p = m.t[i] * 3, n = m.t[i + 1] * 3;
      seen.set(k, b.vert([m.p[p] * sx, m.p[p + 1], m.p[p + 2] * sz], [m.n[n], m.n[n + 1], m.n[n + 2]]));
    }
    b.idx.push(seen.get(k));
  }
}

const cache = new Map();
export function getPartGeometry(def) {
  if (!cache.has(def.id)) {
    const b = new Builder();
    const seg = def.studList.length > 64 ? 3 : 6;
    // A converted mesh brings its own hollow studs; the bench draws the rest.
    const own = (LDRAW[def.id] && !def.glass && LDRAW[def.id].s) || [];
    for (const [i, j, y] of def.studList) {
      const x = (i + 0.5 - def.w / 2) * P, z = (j + 0.5 - def.d / 2) * P;
      let mine = true;
      for (let k = 0; k < own.length; k += 2) if (Math.abs(own[k] - x) < 0.05 && Math.abs(own[k + 1] - z) < 0.05) mine = false;
      if (mine) addStud(b, x, z, y * TICK, seg);
    }
    // A converted mesh, where there is one, stands in for the hand-built shape.
    if (LDRAW[def.id] && !def.glass) ldraw(b, def, LDRAW[def.id]);
    else def.build(kit(b, def), def);
    cache.set(def.id, b.build());
  }
  return cache.get(def.id);
}

// The outline of a converted mesh: only where two faces meet at a real corner.
// LDraw meshes are assembled from primitives whose edges need not meet corner
// to corner, so THREE.EdgesGeometry (which pairs edges by their end points)
// outlines every such seam. Here edges are paired along the line they lie on,
// and a stretch is drawn where faces at more than `deg` to each other overlap.
export function creaseEdges(geometry, deg = 40) {
  const pos = geometry.attributes.position.array, idx = geometry.index.array;
  const lines = new Map(), cos = Math.cos((deg * Math.PI) / 180), q = (v, s) => Math.round(v * s);
  const P3 = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let f = 0; f < idx.length; f += 3) {
    const v = [P3(idx[f]), P3(idx[f + 1]), P3(idx[f + 2])];
    const e1 = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], e2 = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const nl = Math.hypot(n[0], n[1], n[2]);
    if (nl < 1e-10) continue;
    n[0] /= nl; n[1] /= nl; n[2] /= nl;
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3];
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]);
      if (l < 1e-5) continue;
      d[0] /= l; d[1] /= l; d[2] /= l;
      // One direction per line, whichever way the edge was wound.
      const lead = Math.abs(d[0]) > 1e-4 ? d[0] : Math.abs(d[1]) > 1e-4 ? d[1] : d[2];
      if (lead < 0) { d[0] = -d[0]; d[1] = -d[1]; d[2] = -d[2]; }
      const ta = a[0] * d[0] + a[1] * d[1] + a[2] * d[2], tb = b[0] * d[0] + b[1] * d[1] + b[2] * d[2];
      const o = [a[0] - d[0] * ta, a[1] - d[1] * ta, a[2] - d[2] * ta];
      const key = q(d[0], 100) + ',' + q(d[1], 100) + ',' + q(d[2], 100) + '|' + q(o[0], 250) + ',' + q(o[1], 250) + ',' + q(o[2], 250);
      let g = lines.get(key);
      if (!g) lines.set(key, g = { d, o, e: [] });
      g.e.push([Math.min(ta, tb), Math.max(ta, tb), n]);
    }
  }
  const out = [];
  for (const { d, o, e } of lines.values()) {
    const cut = [];
    for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) {
      const lo = Math.max(e[i][0], e[j][0]), hi = Math.min(e[i][1], e[j][1]);
      if (hi - lo < 1e-4) continue;
      if (e[i][2][0] * e[j][2][0] + e[i][2][1] * e[j][2][1] + e[i][2][2] * e[j][2][2] < cos) cut.push([lo, hi]);
    }
    cut.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < cut.length;) {
      let [lo, hi] = cut[i++];
      while (i < cut.length && cut[i][0] <= hi + 1e-4) hi = Math.max(hi, cut[i++][1]);
      out.push(o[0] + d[0] * lo, o[1] + d[1] * lo, o[2] + d[2] * lo, o[0] + d[0] * hi, o[1] + d[1] * hi, o[2] + d[2] * hi);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}
