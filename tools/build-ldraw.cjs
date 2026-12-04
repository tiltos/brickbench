// Swaps a part's hand-built shape for the real mesh from the LDraw parts
// library (https://library.ldraw.org/updates — complete.zip, unzipped).
//
//   npm run ldraw -- <part>            convert one part and rebuild src/ldraw.js
//   npm run ldraw                      rebuild every part already converted
//   npm run ldraw -- --remove <part>   go back to the hand-built shape
//   npm run ldraw -- --list            what is converted
//   npm run ldraw -- --audit           compare every part in the catalogue with
//                                      its LDraw file and report what differs
//
// <part> is a Brickbench part id (tsIngot) or a catalogue part number (99563).
// Options, remembered per part in tools/ldraw-parts.json:
//   --num <number>   LDraw file to use, when it differs from the part number.
//   --turn <0-3>     quarter turns about the vertical axis, for when the mesh
//                    comes out facing the wrong way.
//   --tip <0-3>      quarter turns forwards, and
//   --roll <0-3>     quarter turns sideways, for a part LDraw models standing
//                    up that the bench has lying down.
//   --ok             the size difference reported is how the part really is
//                    (a clip or bar reaching past its footprint): stop flagging it.
// And once:
//   --lib <folder>   the unzipped library, if it is not in tools/ldraw-complete
//                    (which git ignores). Remembered in .ldraw-path.
//
// The app picks a converted mesh up by part id (getPartGeometry in
// src/partGeometry.js). The recipe in src/parts.js stays as the fallback and
// still supplies the size and collision boxes.
//
// Connections: converting a part also writes how it joins to others to
// src/snaps.js, which src/parts.js uses in place of the recipe's own. Its
// studs are read from the LDraw file. LDraw files hold shapes only, so its
// sockets, bars, clips and bar holes come from the LDCad shadow library
// (https://github.com/RolandMelkert/LDCadShadowLibrary, CC BY-SA 4.0), cloned
// into tools/ldraw-shadow. Without the folder that file is left alone.
//
// Lining a mesh up with its recipe: where the part has studs on top, the
// mesh's studs are laid over the recipe's, which fixes its place and its
// facing. A part with none sits on its lowest point, at LDraw's own origin if
// its body then fits the footprint and otherwise centred.
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const root = path.join(__dirname, '..');
const LIST = path.join(__dirname, 'ldraw-parts.json'), WHERE = path.join(root, '.ldraw-path');
const SHADOW = path.join(__dirname, 'ldraw-shadow');

const LDU = 0.04;       // cm: 20 to a stud, 8 to a plate, 2 to a tick
const SMOOTH = Math.cos((35 * Math.PI) / 180); // faces meeting flatter than this shade as one curve
const SOFT = 0.6;       // LDraw units: how far in from a sharp outside edge the shading is rounded off
// LDraw's stud files, told apart by their titles: 'solid' ones the bench draws
// itself when they point up; 'open' ones (hollow or cut away) are studs too but
// keep LDraw's shape; the rest (tubes and pegs on the underside) are just part
// of the body.
const studKinds = new Map();
function studKind(base) {
  if (!base.startsWith('stud')) return null;
  if (!studKinds.has(base)) {
    const title = (load(base)[0] || []).slice(1).join(' ');
    studKinds.set(base, !/^Stud/.test(title) || /Tube|Underside|Duplo|Quatro|Scala|Extension/.test(title) ? null
      : /Open|Truncated|Hollow/.test(title) ? 'open' : 'solid');
  }
  return studKinds.get(base);
}

const FLAGS = ['list', 'ok', 'audit'];
const args = process.argv.slice(2), opt = {}, words = [];
for (let i = 0; i < args.length; i++) {
  if (!args[i].startsWith('--')) words.push(args[i]);
  else if (FLAGS.includes(args[i].slice(2))) opt[args[i].slice(2)] = true;
  else opt[args[i].slice(2)] = args[++i];
}
const fail = (msg) => { console.error(msg); process.exit(1); };

let dir = opt.lib || (fs.existsSync(WHERE) ? fs.readFileSync(WHERE, 'utf8').trim() : path.join(__dirname, 'ldraw-complete'));
if (dir && fs.existsSync(path.join(dir, 'ldraw', 'parts'))) dir = path.join(dir, 'ldraw');
const needLib = () => {
  if (!dir || !fs.existsSync(path.join(dir, 'parts'))) {
    fail('The LDraw library was not found' + (dir ? ' at ' + dir : '') + '.\nUnzip complete.zip into tools/ldraw-complete, or pass its folder once:  npm run ldraw -- <part> --lib <folder>');
  }
  if (opt.lib) fs.writeFileSync(WHERE, path.resolve(dir) + '\n');
};

const files = new Map();
const clean = (name) => name.toLowerCase().split('\\').join('/');
function find(name) {
  return [path.join(dir, 'parts', clean(name)), path.join(dir, 'p', clean(name))].find((f) => fs.existsSync(f));
}
function load(name) {
  name = clean(name);
  if (!files.has(name)) {
    const at = find(name);
    if (!at) throw new Error('LDraw file not found: ' + name);
    files.set(name, fs.readFileSync(at, 'utf8').split(/\r?\n/).map((l) => l.trim().split(/\s+/)));
  }
  return files.get(name);
}

// m is [x y z a b c d e f g h i]: a point p goes to (abc·p + x, def·p + y, ghi·p + z).
const apply = (m, p) => [
  m[3] * p[0] + m[4] * p[1] + m[5] * p[2] + m[0],
  m[6] * p[0] + m[7] * p[1] + m[8] * p[2] + m[1],
  m[9] * p[0] + m[10] * p[1] + m[11] * p[2] + m[2],
];
const mul = (m, n) => {
  const out = apply(m, [n[0], n[1], n[2]]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    out[3 + r * 3 + c] = m[3 + r * 3] * n[3 + c] + m[4 + r * 3] * n[6 + c] + m[5 + r * 3] * n[9 + c];
  }
  return out;
};
const det = (m) => m[3] * (m[7] * m[11] - m[8] * m[10]) - m[4] * (m[6] * m[11] - m[8] * m[9]) + m[5] * (m[6] * m[10] - m[7] * m[9]);
const IDENT = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
const TIP = [0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 1, 0];  // a quarter turn about x
const ROLL = [0, 0, 0, 0, -1, 0, 1, 0, 0, 0, 0, 1]; // a quarter turn about z

// Flattens a file and everything it refers to into triangles wound
// anticlockwise seen from outside, each [a, b, c, isStud]. Upright studs are
// noted in `tops` as [x, y, z, open]: solid ones are left out of the mesh,
// open ones kept. Studs facing any other way stay in the mesh and are noted in
// `sides` as [x, y, z, dx, dy, dz].
function flatten(name, m, invert, tris, tops, sides, stud) {
  let cw = false, next = false;
  for (const t of load(name)) {
    if (t[0] === '0' && t[1] === 'BFC') {
      if (t.includes('CW')) cw = true;
      if (t.includes('CCW')) cw = false;
      if (t.includes('INVERTNEXT')) next = true;
      continue;
    }
    if (t[0] === '1') {
      const sub = t.slice(14).join(' '), base = path.basename(clean(sub));
      const sm = mul(m, t.slice(2, 14).map(Number)), kind = studKind(base), top = !!kind;
      // An upright stud: its own up (LDraw -y) still points straight up.
      if (top && sm[7] > 0 && Math.abs(sm[4]) < 1e-6 && Math.abs(sm[10]) < 1e-6) {
        const at = [sm[0], sm[1], sm[2], kind === 'open'];
        tops.push(at);
        if (kind === 'open') flatten(sub, sm, invert !== next, tris, tops, sides, true);
        else { at.tris = []; flatten(sub, sm, invert !== next, at.tris, [], [], true); } // put back if the bench has no stud there
      } else {
        if (top) { const l = Math.hypot(sm[4], sm[7], sm[10]) || 1; sides.push([sm[0], sm[1], sm[2], -sm[4] / l, -sm[7] / l, -sm[10] / l]); }
        flatten(sub, sm, invert !== next, tris, tops, sides, stud || top);
      }
      next = false;
    } else if (t[0] === '3' || t[0] === '4') {
      const n = +t[0], pts = [];
      for (let i = 0; i < n; i++) pts.push(apply(m, [+t[2 + i * 3], +t[3 + i * 3], +t[4 + i * 3]]));
      const flip = (invert !== cw) !== (det(m) < 0);
      for (let i = 1; i < n - 1; i++) {
        tris.push([...(flip ? [pts[0], pts[i + 1], pts[i]] : [pts[0], pts[i], pts[i + 1]]).map((p) => p.slice()), stud]);
      }
    }
  }
}

const spin = (p, k) => { for (let i = 0; i < k; i++) [p[0], p[2]] = [p[2], -p[0]]; return p; };

// What the shadow library says about a file: its own lines, then whatever the
// files it is built from say. Each bar (a 4-unit-radius rod), and each clip or
// hole that takes one, comes back as { kind, c: centre, a: axis, len } in the
// same LDraw space flatten() works in.
const shadowOf = (name) => {
  const f = [path.join(SHADOW, 'parts', clean(name)), path.join(SHADOW, 'p', clean(name))].find((x) => fs.existsSync(x));
  return f ? fs.readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => /^0 !LDCAD SNAP_/.test(l.trim())) : [];
};
function snaps(name, m, out, depth = 0) {
  if (depth > 12 || !find(name)) return;
  let cleared = false;
  for (const line of shadowOf(name)) {
    const kind = line.trim().split(/\s+/)[2], prop = {};
    for (const [, k, v] of line.matchAll(/\[\s*(\w+)\s*=\s*([^\]]*)\]/g)) prop[k.toLowerCase()] = v.trim();
    if (kind === 'SNAP_CLEAR') { cleared = true; continue; }
    const nums = (s, d) => (s ? s.split(/\s+/).map(Number) : d);
    const local = [...nums(prop.pos, [0, 0, 0]), ...nums(prop.ori, [1, 0, 0, 0, 1, 0, 0, 0, 1])];
    // grid=[C] nx [C] nz dx dz repeats the entry over a grid in x and z.
    const spots = [];
    if (prop.grid) {
      const g = prop.grid.split(/\s+/), take = () => { const c = g[0] === 'C'; if (c) g.shift(); return [c, +g.shift()]; };
      const [cx, nx] = take(), [cz, nz] = take(), dx = +g[0], dz = +g[1];
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) spots.push([(i - (cx ? (nx - 1) / 2 : 0)) * dx, (j - (cz ? (nz - 1) / 2 : 0)) * dz]);
    } else spots.push([0, 0]);
    for (const [gx, gz] of spots) {
      const at = mul(m, [local[0] + gx, local[1], local[2] + gz, ...local.slice(3)]);
      if (kind === 'SNAP_INCL' && prop.ref) { snaps(prop.ref, at, out, depth + 1); continue; }
      let from = 0, to = 0, total = 0, what = null;
      if (kind === 'SNAP_CLP') {
        if (+(prop.radius || 4) !== 4) continue;
        total = to = +(prop.length || 8); what = 'clip';
      } else if (kind === 'SNAP_CYL') {
        // secs is a run of shape, radius, length triples; the stretch of radius 4 is the bar.
        const secs = (prop.secs || '').split(/\s+/);
        // A stud-sized opening (radius 6) is a socket: where it opens, and which way it runs in.
        if (/^f/i.test(prop.gender || '') && +secs[1] === 6 && !/true/i.test(prop.center || '')) {
          const a = [at[4], at[7], at[10]], l = Math.hypot(...a) || 1;
          out.push({ kind: 'sock', c: apply(at, [0, 0, 0]), a: a.map((v) => -v / l), len: 0 });
          continue;
        }
        let seen = false;
        for (let i = 0; i + 2 < secs.length; i += 3) {
          const r = +secs[i + 1], len = +secs[i + 2];
          if (r === 4 && secs[i] === 'R') { if (!seen) from = total; to = total + len; seen = true; }
          total += len;
        }
        if (!seen) continue;
        what = /^m/i.test(prop.gender || 'M') ? 'bar' : 'clip';
        if (to - from < 8) continue; // the dimple in a hollow stud or the peg under a plate, not a bar or hole
      } else continue;
      // The entry runs from its origin along local -y, or straddles it when centred.
      const shift = /true/i.test(prop.center || '') ? total / 2 : 0;
      const c = apply(at, [0, shift - (from + to) / 2, 0]);
      const a = [at[4], at[7], at[10]], scale = Math.hypot(...a) || 1;
      out.push({ kind: what, c, a: a.map((v) => v / scale), len: (to - from) * scale });
    }
  }
  if (cleared) return;
  for (const t of load(name)) if (t[0] === '1') snaps(t.slice(14).join(' '), mul(m, t.slice(2, 14).map(Number)), out, depth + 1);
}

// One part: its triangles in cm, laid over the bench's part (footprint centred
// on the origin, underside on y = 0). Returns the mesh and what to tell the user.
function bake(def, entry, dry) {
  let m0 = IDENT;
  for (let i = 0; i < (entry.tip || 0); i++) m0 = mul(TIP, m0);
  for (let i = 0; i < (entry.roll || 0); i++) m0 = mul(ROLL, m0);
  const tris = [], tops = [], sides = [];
  flatten(entry.num + '.dat', m0, false, tris, tops, sides, false);
  if (!tris.length) throw new Error(entry.num + '.dat holds no surfaces');

  // LDraw has y pointing down: turn it over (half a turn about x). From here
  // on everything is in LDraw units with y up.
  const over = (p) => { p[1] = -p[1]; p[2] = -p[2]; };
  for (const t of tris) for (let i = 0; i < 3; i++) over(t[i]);
  tops.forEach(over);
  for (const s of sides) { over(s); s[4] = -s[4]; s[5] = -s[5]; }
  const extent = (k) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) if (!t[3]) for (let i = 0; i < 3; i++) {
      const p = spin(t[i].slice(), k);
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); }
    }
    return { lo, hi };
  };
  const want = def.studList.map(([i, j, y]) => [(i + 0.5 - def.w / 2) * 20, y * 2, (j + 0.5 - def.d / 2) * 20]);
  const hx = def.w * 10, hz = def.d * 10;
  // The room the recipe gives the part: its footprint, or its own collision boxes.
  const room = { x0: -hx, x1: hx, z0: -hz, z1: hz, top: def.h };
  for (const [x0, x1, , y1, z0, z1] of def.boxes || []) {
    room.x0 = Math.min(room.x0, x0 * 2 - hx); room.x1 = Math.max(room.x1, x1 * 2 - hx);
    room.z0 = Math.min(room.z0, z0 * 2 - hz); room.z1 = Math.max(room.z1, z1 * 2 - hz);
    room.top = Math.max(room.top, y1 / 4);
  }
  const over2 = (b, t) => Math.max(0, room.x0 - (b.lo[0] + t[0])) + Math.max(0, b.hi[0] + t[0] - room.x1)
    + Math.max(0, room.z0 - (b.lo[2] + t[2])) + Math.max(0, b.hi[2] + t[2] - room.z1);
  // Studs on the recipe's sides, as the mesh's are noted. DIRS in src/orient.js: 0 +x, 1 -x, 4 +z, 5 -z.
  const AXIS = { 0: [1, 0, 0], 1: [-1, 0, 0], 2: [0, 1, 0], 3: [0, -1, 0], 4: [0, 0, 1], 5: [0, 0, -1] };
  const wantSides = (def.sideStuds || []).map(([x, y, z, d]) => [x * 2 - hx, y * 2, z * 2 - hz, ...AXIS[d]]);
  const same = (a, b) => Math.abs(a[0] - b[0]) < 0.6 && Math.abs(a[1] - b[1]) < 0.6 && Math.abs(a[2] - b[2]) < 0.6;

  // Every facing allowed, each with its best placement; then the best of those.
  const byStuds = tops.length > 0 && want.length > 0;
  let best = null;
  for (const k of entry.turn !== undefined ? [entry.turn] : [0, 1, 2, 3]) {
    const b = extent(k), tries = [];
    if (byStuds) {
      const s = tops.map((p) => spin(p.slice(), k));
      for (const w of want) {
        const t = [w[0] - s[0][0], w[1] - s[0][1], w[2] - s[0][2]];
        const tops = s.filter((p) => want.some((q) => same([p[0] + t[0], p[1] + t[1], p[2] + t[2]], q))).length;
        let hit = tops;
        // Side studs in the right place, facing the right way, settle which way round it goes.
        for (const o of sides) {
          const p = spin(o.slice(0, 3), k), n = spin(o.slice(3), k);
          if (wantSides.some((q) => Math.abs(p[0] + t[0] - q[0]) < 1.1 && Math.abs(p[1] + t[1] - q[1]) < 1.1 && Math.abs(p[2] + t[2] - q[2]) < 1.1
            && n[0] * q[3] + n[1] * q[4] + n[2] * q[5] > 0.9)) hit += 0.5;
        }
        tries.push({ k, t, hit, tops });
      }
    } else {
      const fits = Math.max(-b.lo[0], b.hi[0]) <= hx + 0.5 && Math.max(-b.lo[2], b.hi[2]) <= hz + 0.5;
      tries.push({ k, hit: 0, t: [fits ? 0 : -(b.lo[0] + b.hi[0]) / 2, -b.lo[1], fits ? 0 : -(b.lo[2] + b.hi[2]) / 2] });
    }
    for (const c of tries) {
      c.b = b; c.out = over2(b, c.t);
      if (!best || c.hit > best.hit || (c.hit === best.hit && c.out < best.out - 0.01)) best = c;
    }
  }
  const { k: turn, t: off, b } = best;
  for (const t of tris) for (let i = 0; i < 3; i++) { spin(t[i], turn); for (let a = 0; a < 3; a++) t[i][a] += off[a]; }
  // A solid stud the recipe has no stud for (inside a crate, between grid
  // cells) is only there to be looked at: it goes back into the mesh.
  for (const p of tops) {
    if (p[3]) continue;
    const q = spin(p.slice(0, 3), turn).map((v, a) => v + off[a]);
    if (want.some((w) => same(q, w))) continue;
    for (const t of p.tris) for (let i = 0; i < 3; i++) { over(t[i]); spin(t[i], turn); for (let a = 0; a < 3; a++) t[i][a] += off[a]; }
    tris.push(...p.tris);
  }

  // Sockets, bars and clips, carried through the same moves and written the
  // way the recipe counts: sockets as [i, j, ticks up] by stud cell, bars and
  // clips as [x, y, z, axis, length] in ticks from the part's low corner.
  const joints = { bars: [], clips: [], socks: [], studs: [], sideStuds: [] };
  let askew = 0;
  if (fs.existsSync(SHADOW)) {
    const found = [];
    snaps(entry.num + '.dat', m0, found);
    for (const s of found) {
      over(s.c); s.a = [s.a[0], -s.a[1], -s.a[2]];
      spin(s.c, turn); spin(s.a, turn);
      if (s.kind === 'sock') {
        // Only sockets that open downward on the stud grid are ones the bench can use.
        const i = (s.c[0] + off[0] + hx) / 20 - 0.5, j = (s.c[2] + off[2] + hz) / 20 - 0.5, y = (s.c[1] + off[1]) / 2;
        const whole = (v) => Math.abs(v - Math.round(v)) < 0.03;
        if (s.a[1] > 0.995 && whole(i) && whole(j) && whole(y)) {
          const row = [Math.round(i), Math.round(j), Math.round(y)];
          if (!joints.socks.some((r) => r.join() === row.join())) joints.socks.push(row);
        }
        continue;
      }
      const axis = s.a.findIndex((v) => Math.abs(v) > 0.995);
      if (axis < 0) { askew++; continue; }
      const row = [Math.round((s.c[0] + off[0] + hx) / 2), Math.round((s.c[1] + off[1]) / 2), Math.round((s.c[2] + off[2] + hz) / 2), axis, Math.round(s.len / 2)];
      const list = s.kind === 'bar' ? joints.bars : joints.clips;
      if (!list.some((r) => r.join() === row.join())) list.push(row);
    }
  }

  // What looks wrong. A check is something to fix; a note is only worth knowing.
  const checks = [], notes = [];
  const size = [(b.hi[0] - b.lo[0]) / 20, (b.hi[1] - b.lo[1]) / 8, (b.hi[2] - b.lo[2]) / 20], top = (b.hi[1] + off[1]) / 8, low = (b.lo[1] + off[1]) / 8;
  if (byStuds && (best.tops < tops.length || tops.length !== want.length)) {
    checks.push(`the mesh has ${tops.length} stud${tops.length === 1 ? '' : 's'} on top and the recipe ${want.length}; ${best.tops} line up. The recipe's studs need correcting`);
  } else if (tops.length !== want.length && !(entry.ok && !want.length)) { // --ok: studs that are only for show
    checks.push(`the mesh has ${tops.length} studs on top and the recipe ${want.length}. The recipe's studs need correcting`);
  }
  if (byStuds && wantSides.length && sides.length !== wantSides.length) {
    checks.push(`the mesh has ${sides.length} studs on its sides and the recipe ${wantSides.length}. The recipe's sideStuds need correcting`);
  }
  const wide = best.out > 2, tall = Math.abs(top - room.top) > 0.13, sunk = low < -0.06;
  if (!entry.ok) {
    if (wide) checks.push(`it reaches ${(best.out / 20).toFixed(2)} studs past its ${def.w} × ${def.d} footprint (body ${size[0].toFixed(2)} × ${size[2].toFixed(2)})`);
    if (tall) checks.push(`its top is ${top.toFixed(2)} plates up but the recipe says ${room.top}`);
    if (sunk) checks.push(`it hangs ${(-low).toFixed(2)} plates below its underside`);
    if (wide || tall || sunk) checks.push('if that is how the real part is, add --ok; otherwise the recipe in src/parts.js (or --turn / --tip / --roll) needs changing');
  }
  if (def.glass) notes.push('the part has a glass section, so it keeps its hand-built shape');
  if (askew) notes.push(`${askew} bar or clip point${askew === 1 ? ' sits' : 's sit'} at an angle the bench cannot use and ${askew === 1 ? 'was' : 'were'} left out`);

  // Open studs stay as LDraw has them, so the bench must not draw its own there.
  const own = [];
  for (const p of tops) if (p[3]) { const q = spin(p.slice(0, 3), turn); own.push(+((q[0] + off[0]) * LDU).toFixed(3), +((q[2] + off[2]) * LDU).toFixed(3)); }
  // LDraw's studs the way a recipe writes them: top studs as [i, j, height in
  // ticks], side studs as [x, y, z, direction] in ticks from the low corner.
  const r2 = (v) => +v.toFixed(2);
  const studsAt = tops.map((p) => { const q = spin(p.slice(0, 3), turn); return [r2((q[0] + off[0] + hx) / 20 - 0.5), r2((q[2] + off[2] + hz) / 20 - 0.5), r2((q[1] + off[1]) / 2)]; })
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const sidesAt = sides.map((o) => {
    const p = spin(o.slice(0, 3), turn), n = spin(o.slice(3), turn);
    const d = Object.keys(AXIS).find((k) => AXIS[k][0] * n[0] + AXIS[k][1] * n[1] + AXIS[k][2] * n[2] > 0.9);
    return [r2((p[0] + off[0] + hx) / 2), r2((p[1] + off[1]) / 2), r2((p[2] + off[2] + hz) / 2), d === undefined ? '?' : +d];
  });
  const box = [0, 1, 2].map((a) => [r2((b.lo[a] + off[a] + [hx, 0, hz][a]) / 2), r2((b.hi[a] + off[a] + [hx, 0, hz][a]) / 2)]);
  // The studs the bench can build on: whole cells on top, whole ticks on the sides.
  const whole = (v) => Math.abs(v - Math.round(v)) < 0.03;
  joints.studs = studsAt.filter((r) => r.every(whole)).map((r) => r.map(Math.round));
  joints.sideStuds = sidesAt.filter((r) => r[3] !== '?' && r.slice(0, 3).every(whole)).map((r) => r.map(Math.round));
  const info = { tops: tops.length, open: own.length / 2, sides: sides.length, wantSides: wantSides.length, joints, checks, notes, turn, studsAt, sidesAt, box };
  if (dry) return info;

  // Face normals, then a normal per corner blended across neighbouring faces
  // that meet at a shallow angle.
  const faces = [], around = new Map();
  const key = (p) => p.map((v) => Math.round(v * 1000)).join(',');
  for (const t of tris) {
    const u = [0, 1, 2].map((i) => t[1][i] - t[0][i]), v = [0, 1, 2].map((i) => t[2][i] - t[0][i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n);
    if (len < 1e-9) continue;
    const f = { t, n, unit: n.map((x) => x / len) };
    faces.push(f);
    for (let i = 0; i < 3; i++) { const q = key(t[i]); if (!around.has(q)) around.set(q, []); around.get(q).push(f); }
  }
  const P = [], N = [], T = [], pAt = new Map(), nAt = new Map();
  const index = (list, at, vals, dp) => {
    const r = vals.map((v) => +v.toFixed(dp) || 0), q = r.join(',');
    if (!at.has(q)) { at.set(q, list.length / 3); list.push(...r); }
    return at.get(q);
  };
  // Soft edges. LDraw corners are razor sharp, where the bench's own bricks
  // have a small bevel that catches the light. The shape is left alone: each
  // face is cut along a line just inside every sharp outside edge, and across
  // that strip the normal leans over towards the face round the corner.
  const dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
  const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
  const cross = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
  const CELL = 8, cells = new Map();
  const cellOf = (v) => Math.floor(v / CELL);
  faces.forEach((f) => {
    for (let e = 0; e < 3; e++) {
      const a = f.t[e], c = f.t[(e + 1) % 3], seg = { f, a, c };
      for (let x = cellOf(Math.min(a[0], c[0]) - 0.1); x <= cellOf(Math.max(a[0], c[0]) + 0.1); x++) {
        for (let y = cellOf(Math.min(a[1], c[1]) - 0.1); y <= cellOf(Math.max(a[1], c[1]) + 0.1); y++) {
          for (let z = cellOf(Math.min(a[2], c[2]) - 0.1); z <= cellOf(Math.max(a[2], c[2]) + 0.1); z++) {
            const q = x + ',' + y + ',' + z;
            if (!cells.has(q)) cells.set(q, []);
            cells.get(q).push(seg);
          }
        }
      }
    }
  });
  // The face on the other side of a sharp outside edge of f, found from the
  // middle of the edge so that edges split differently on each side still meet.
  const across = (f, a, c, inward) => {
    const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
    for (const s of cells.get(cellOf(m[0]) + ',' + cellOf(m[1]) + ',' + cellOf(m[2])) || []) {
      if (s.f === f) continue;
      const d = sub(s.c, s.a), len2 = dot(d, d);
      if (len2 < 1e-9) continue;
      const u = Math.max(0, Math.min(1, dot(sub(m, s.a), d) / len2));
      const off = sub(m, [s.a[0] + d[0] * u, s.a[1] + d[1] * u, s.a[2] + d[2] * u]);
      if (dot(off, off) > 4e-4) continue;
      const bend = dot(s.f.unit, f.unit);
      // Sharp, not folded back on itself, and bending away from this face (an outside corner).
      if (bend < SMOOTH && bend > -0.7 && dot(s.f.unit, inward) < -1e-3) return s.f.unit;
    }
    return null;
  };
  const smoothAt = (f, p) => {
    const n = [0, 0, 0];
    for (const g of around.get(key(p))) if (dot(g.unit, f.unit) >= SMOOTH) for (let i = 0; i < 3; i++) n[i] += g.n[i];
    const len = Math.hypot(...n) || 1;
    return n.map((v) => v / len);
  };
  const emit = (p, n) => {
    const len = Math.hypot(...n) || 1;
    T.push(index(P, pAt, p.map((v) => v * LDU), 4), index(N, nAt, n.map((v) => v / len), 3));
  };
  for (const f of faces) {
    const corner = [0, 1, 2].map((c) => smoothAt(f, f.t[c]));
    const edges = [];
    for (let e = 0; e < 3; e++) {
      const a = f.t[e], c = f.t[(e + 1) % 3], third = f.t[(e + 2) % 3];
      let inward = cross(f.unit, sub(c, a));
      const len = Math.hypot(...inward);
      if (len < 1e-9) continue;
      inward = inward.map((v) => v / len);
      if (dot(inward, sub(third, a)) < 0) inward = inward.map((v) => -v);
      const other = across(f, a, c, inward);
      if (other) edges.push({ a, inward, other });
    }
    if (!edges.length) { for (let c = 0; c < 3; c++) emit(f.t[c], corner[c]); continue; }
    // Cut the face along each edge's line, keeping the pieces on both sides.
    let pieces = [[f.t[0], f.t[1], f.t[2]].map((p) => p.slice(0, 3))];
    for (const h of edges) {
      const next = [];
      for (const poly of pieces) {
        const d = poly.map((p) => dot(sub(p, h.a), h.inward) - SOFT), near = [], far = [];
        for (let i = 0; i < poly.length; i++) {
          const j = (i + 1) % poly.length;
          if (d[i] <= 0) near.push(poly[i]);
          if (d[i] >= 0) far.push(poly[i]);
          if ((d[i] < 0 && d[j] > 0) || (d[i] > 0 && d[j] < 0)) {
            const u = d[i] / (d[i] - d[j]), x = [0, 1, 2].map((q) => poly[i][q] + (poly[j][q] - poly[i][q]) * u);
            near.push(x); far.push(x);
          }
        }
        if (near.length > 2) next.push(near);
        if (far.length > 2) next.push(far);
      }
      pieces = next;
    }
    const area = Math.hypot(...f.n);
    const normalAt = (p) => {
      // The face's own shading here, then the lean towards each neighbour.
      const w = [0, 1, 2].map((c) => dot(cross(sub(f.t[(c + 1) % 3], p), sub(f.t[(c + 2) % 3], p)), f.unit) / area);
      const n = [0, 1, 2].map((q) => w[0] * corner[0][q] + w[1] * corner[1][q] + w[2] * corner[2][q]);
      for (const h of edges) {
        const lean = Math.max(0, 1 - Math.max(0, dot(sub(p, h.a), h.inward)) / SOFT);
        for (let q = 0; q < 3; q++) n[q] += h.other[q] * lean;
      }
      return n;
    };
    for (const poly of pieces) {
      for (let i = 1; i < poly.length - 1; i++) {
        const tri = [poly[0], poly[i], poly[i + 1]];
        if (Math.hypot(...cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]))) < 1e-6) continue;
        for (const p of tri) emit(p, normalAt(p));
      }
    }
  }
  return { ...info, mesh: { p: P, n: N, t: T, s: own }, tris: T.length / 6, how: byStuds ? 'lined up by its studs' : off[0] || off[2] ? 'centred' : 'at its LDraw origin' };
}

(async () => {
  const list = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, 'utf8')) : {};
  const show = (e) => `LDraw ${e.num}` + ['turn', 'tip', 'roll'].filter((k) => e[k] !== undefined).map((k) => `, ${k} ${e[k]}`).join('') + (e.ok ? ', size accepted' : '');
  if (opt.list) {
    for (const id of Object.keys(list).sort()) console.log(`${id}  ${show(list[id])}`);
    if (!Object.keys(list).length) console.log('Nothing converted yet.');
    return;
  }
  const at = (f) => pathToFileURL(path.join(root, 'src', f)).href;
  globalThis.BRICKBENCH_RECIPES = true; // the recipes as written, without what an earlier run of this tool found
  const { PARTS } = await import(at('parts.js'));
  const { PART_NUMS } = await import(at('catalog.js'));
  const idOf = (word) => {
    if (PARTS[word]) return word;
    const w = String(word).toLowerCase(), bare = (n) => String(n).toLowerCase().replace(/(\d)[a-z]+\d*$/, '$1');
    const hits = Object.keys(PART_NUMS).filter((id) => PARTS[id] && (String(PART_NUMS[id]).toLowerCase() === w || bare(PART_NUMS[id]) === bare(w)));
    if (!hits.length) fail(`No part called "${word}". Use a part id from src/parts.js or a catalogue part number.`);
    if (hits.length > 1) console.log(`"${word}" matches ${hits.join(', ')}; using ${hits[0]}.`);
    return hits[0];
  };

  if (opt.audit) {
    // Every part with a catalogue number, laid against its LDraw file exactly
    // as a conversion would be, without writing anything.
    needLib();
    const shadow = fs.existsSync(SHADOW), rows = [], missing = [], none = [];
    let fine = 0;
    for (const id of Object.keys(PARTS).sort()) {
      const def = PARTS[id], entry = list[id] || { num: String(PART_NUMS[id] || '') };
      if (!entry.num) { none.push(id); continue; }
      if (!find(entry.num + '.dat')) { missing.push(`${id} (${entry.num})`); continue; }
      let r;
      try { r = bake(def, entry, true); } catch (e) { rows.push([id, entry.num, ['could not be read: ' + e.message]]); continue; }
      const said = r.checks.filter((c) => !c.startsWith('if that is how'));
      if (r.sides !== r.wantSides && !said.some((c) => c.includes('on its sides'))) said.push(`the mesh has ${r.sides} studs on its sides and the recipe ${r.wantSides}`);
      if (r.open && !list[id]) said.push(`${r.open} of its top studs ${r.open === 1 ? 'is' : 'are'} hollow; the bench draws ${r.open === 1 ? 'it' : 'them'} solid until the part is converted`);
      if (r.sides && !list[id] && !said.length) said.push('its side studs are drawn by hand; converting gives LDraw\'s');
      for (const k of ['bars', 'clips']) {
        const have = (def[k] || []).length, there = r.joints[k].length;
        if (shadow && there !== have) said.push(`the shadow library gives it ${there} ${k.slice(0, -1)} point${there === 1 ? '' : 's'} and the bench has ${have}` + (def.boxes ? ' (its recipe sets its own)' : ' (run "npm run ldraw" to pick them up)'));
      }
      // What LDraw has, in the recipe's own terms, to correct the recipe from.
      if (said.some((c) => /studs? on top|on its sides/.test(c))) {
        if (r.studsAt.length) said.push('LDraw top studs [i, j, ticks up]: ' + JSON.stringify(r.studsAt));
        if (r.sidesAt.length) said.push('LDraw side studs [x, y, z, dir] in ticks: ' + JSON.stringify(r.sidesAt));
      }
      if (said.some((c) => /footprint|its top is/.test(c))) said.push('LDraw body in ticks from the low corner, x y z: ' + JSON.stringify(r.box));
      if (said.length) rows.push([id, entry.num, said]); else fine++;
    }
    for (const [id, num, said] of rows) {
      console.log(`${id} (${num})${list[id] ? ' [converted]' : ''} — ${PARTS[id].label}`);
      for (const s of said) console.log('   ' + s);
    }
    if (missing.length) console.log(`\nNo LDraw file of that number (${missing.length}): ${missing.join(', ')}`);
    if (none.length) console.log(`\nNo catalogue number (${none.length}): ${none.join(', ')}`);
    console.log(`\n${fine} parts agree with LDraw, ${rows.length} differ` + (shadow ? '' : '. tools/ldraw-shadow not found, so bars and clips were not compared') + '.');
    return;
  }
  if (opt.remove) {
    const id = idOf(opt.remove);
    if (!list[id]) fail(id + ' is not converted.');
    delete list[id];
    console.log(id + ': back to the hand-built shape');
  }
  needLib();
  let added = null;
  if (words[0]) {
    const id = idOf(words[0]), was = list[id] || {};
    const entry = { num: String(opt.num || was.num || PART_NUMS[id] || '') };
    if (!entry.num) fail(`${id} has no catalogue part number. Pass the LDraw file with --num <number>.`);
    if (!find(entry.num + '.dat')) fail(`The library has no ${entry.num}.dat. Find the part on ldraw.org and pass its number with --num.`);
    for (const k of ['turn', 'tip', 'roll']) {
      if (opt[k] !== undefined) entry[k] = ((+opt[k] % 4) + 4) % 4;
      else if (was[k] !== undefined && !opt.num) entry[k] = was[k];
    }
    if (opt.ok || (was.ok && !opt.num)) entry.ok = true;
    list[id] = entry;
    added = id;
  }

  const out = [], joints = {};
  let flagged = 0;
  for (const id of Object.keys(list).sort()) {
    if (!PARTS[id]) { console.log(`${id}: no such part any more, skipped`); continue; }
    const r = bake(PARTS[id], list[id]);
    out.push(`  ${id}: { p: [${r.mesh.p}], n: [${r.mesh.n}], t: [${r.mesh.t}]${r.mesh.s.length ? `, s: [${r.mesh.s}]` : ''} },`);
    if (r.checks.length) flagged++;
    joints[id] = r.joints;
    // The part just converted is reported in full; the rest only if all are being rebuilt.
    if (added && id !== added) continue;
    console.log(`${id}: ${show(list[id])} — ${r.tris} triangles, ${r.how}, facing ${r.turn}`);
    console.log('   joins: ' + ([['studs', 'stud'], ['sideStuds', 'side stud'], ['socks', 'socket'], ['bars', 'bar'], ['clips', 'clip or bar hole']]
      .filter(([k]) => r.joints[k].length).map(([k, name]) => `${r.joints[k].length} ${name}${r.joints[k].length === 1 ? '' : 's'}`).join(', ') || 'none found')
      + (r.joints.socks.length ? '' : '; sockets stay as the recipe has them'));
    for (const n of r.checks) console.log('   check: ' + n);
    for (const n of r.notes) console.log('   note: ' + n);
  }
  fs.writeFileSync(LIST, JSON.stringify(list, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'src', 'ldraw.js'), `// Generated by tools/build-ldraw.cjs — do not edit.
// Meshes from the LDraw parts library (https://www.ldraw.org), CC BY 4.0,
// keyed by part id. p: corner positions in cm (underside on y = 0, footprint
// centred), n: normals, t: triangles as position, normal index pairs,
// s: x, z of the studs the mesh already has (open ones), which the bench skips.
export const LDRAW = {
${out.join('\n')}
};
`);
  // How each converted part joins to others: its studs (from the LDraw file),
  // and its sockets, bars and clips (from the shadow library). src/parts.js
  // uses these in place of the recipe's own.
  const SNAPS = path.join(root, 'src', 'snaps.js');
  if (fs.existsSync(SHADOW)) {
    const rows = [];
    let count = 0;
    for (const id of Object.keys(joints).sort()) {
      const j = joints[id];
      const has = ['studs', 'sideStuds', 'socks', 'bars', 'clips'].filter((k) => j[k] && j[k].length);
      if (!has.length) continue;
      count++;
      rows.push(`  ${id}: { ${has.map((k) => `${k}: ${JSON.stringify(j[k])}`).join(', ')} },`);
    }
    fs.writeFileSync(SNAPS, `// Generated by tools/build-ldraw.cjs — do not edit.
// How each converted part joins to others. studs and socks: [i, j, ticks up]
// by stud cell; sideStuds: [x, y, z, direction] in ticks from the part's low
// corner; bars, and the clips and holes that take them: [x, y, z, axis (0 x,
// 1 y, 2 z), length] in ticks. Studs are read from the LDraw file; the rest is
// derived from the LDCad shadow library
// (https://github.com/RolandMelkert/LDCadShadowLibrary), CC BY-SA 4.0.
export const SNAPS = {
${rows.join('\n')}
};
`);
    console.log(`src/snaps.js: connections for ${count} part${count === 1 ? '' : 's'}.`);
  } else console.log('tools/ldraw-shadow not found: the connections in src/snaps.js were left as they are.');
  console.log(`src/ldraw.js: ${out.length} part${out.length === 1 ? '' : 's'}` + (flagged ? `, ${flagged} with something to check (run "npm run ldraw" to see them all)` : '') + '. Reload the bench to see ' + (added || 'them') + '.');
})().catch((e) => fail(e.message));
