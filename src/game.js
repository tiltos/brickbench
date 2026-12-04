import * as THREE from 'three';
import {
  P, PH, TICK, onGrid, BASE_ORIGIN, BASE_TOP, MAX_LEVEL, HOVER_Y, BRICK_TRAY,
  COLORS, STARTER_SET, STARTER_COLORS, elementId,
} from './constants.js';
import { PARTS, CATEGORIES } from './parts.js';
import { getPartGeometry, creaseEdges } from './partGeometry.js';
import { LDRAW } from './ldraw.js';
import { plastic, settle } from './plastic.js';
import { frame, turn, MUL, INV, TURN, QUAT, DIRS, UP_DIR } from './orient.js';

const UP = new THREE.Vector3(0, 1, 0);
const STEP = 1 / 120;
const ORIGIN = new THREE.Vector3(BASE_ORIGIN.x, BASE_TOP, BASE_ORIGIN.z);
const IDENTITY = new THREE.Quaternion();
const key2 = (x, z) => `${x},${z}`;
const key4 = (x, y, z, d) => `${x},${y},${z},${d}`;
// Bricks keep gx / gz in studs, in steps of a tenth for ones lying on a side;
// T turns that into whole ticks.
const T = (v) => Math.round(v * 10);
// A stretch of floor (in ticks) that lies wholly on the mat.
const overMat = (x0, x1, z0, z1) => onGrid(Math.floor(x0 / 10 + 1e-6), Math.floor(z0 / 10 + 1e-6))
  && onGrid(Math.ceil(x1 / 10 - 1e-6) - 1, Math.ceil(z1 / 10 - 1e-6) - 1);
const cellOf = (t) => Math.floor(t / 10);
const eachCell = (x0, x1, z0, z1, fn) => {
  for (let cx = cellOf(x0); cx <= cellOf(x1 - 1); cx++) for (let cz = cellOf(z0); cz <= cellOf(z1 - 1); cz++) fn(key2(cx, cz));
};
// A socket at this spot (in ticks) is over one of the mat's own grid points.
const onMat = (x, z) => (((x - 5) % 10) + 10) % 10 === 0 && (((z - 5) % 10) + 10) % 10 === 0 && onGrid((x - 5) / 10, (z - 5) / 10);
// The four studs a round 1 × 1 sits between when it is pressed in off the grid.
const AROUND = [[-5, -5], [5, -5], [-5, 5], [5, 5]];
const RIGID = /^t[A-Z]|hinges|baseplates/; // parts that have to stay dead square
const JQ = new THREE.Quaternion(), JE = new THREE.Euler(), V1 = new THREE.Vector3();
// Depth-only pass for see-through bricks, drawn after everything opaque.
const SHELL = new THREE.MeshBasicMaterial({
  colorWrite: false, transparent: true,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
});
const NO_DRAW = new THREE.MeshBasicMaterial({ visible: false });
const INSIDE = 0.16; // how strongly a see-through brick's own underside shows: about a fifth of full
const yawQuat = (rot, out = new THREE.Quaternion()) => out.setFromAxisAngle(UP, (rot * Math.PI) / 2);
const mod4 = (n) => ((n % 4) + 4) % 4;
// A pin or axle ('r') may share space with a hole ('h'); nothing else overlaps.
const threads = (a, b) => (a === 'r' && b === 'h') || (a === 'h' && b === 'r');
// A bar ('b') may also lie in the jaws of a clip or the bore of a bar hole ('c').
const passes = (a, b) => threads(a, b) || (a === 'b' && b === 'c') || (a === 'c' && b === 'b');
// A clip (or hole) holds a bar that runs the same way, straight through its centre.
const grips = (c, r) => {
  if (c.a !== r.a) return false;
  for (let i = 0; i < 3; i++) {
    if (i === c.a ? Math.abs(c.p[i] - r.p[i]) > r.len / 2 : c.p[i] !== r.p[i]) return false;
  }
  return true;
};

// Occupancy and connection points for one rigid set of bricks, in ticks (a
// tenth of a stud, a quarter of a plate). Solid space is kept as boxes, indexed
// by the stud columns they touch; studs and the sockets that take them are
// looked up by exact position and the way the stud points.
class Grid {
  constructor() {
    this.cols = new Map();
    this.studs = new Map();
    this.socks = new Map();
    this.nests = new Map(); // the underside of each round 1 × 1, which also holds between four studs
    this.bars = [];  // { p: [x, y, z], a: axis, len, b }
    this.clips = [];
  }

  add(b) {
    const f = frame(b.def, b.rot), X = T(b.gx), Y = b.gy, Z = T(b.gz);
    for (const [x0, x1, y0, y1, z0, z1, t] of f.boxes) {
      const e = { x0: X + x0, x1: X + x1, y0: Y + y0, y1: Y + y1, z0: Z + z0, z1: Z + z1, t, b };
      eachCell(e.x0, e.x1, e.z0, e.z1, (k) => {
        const a = this.cols.get(k);
        if (a) a.push(e); else this.cols.set(k, [e]);
      });
    }
    for (const [x, y, z, d] of f.studs) this.studs.set(key4(X + x, Y + y, Z + z, d), b);
    for (const [x, y, z, d] of f.socks) this.socks.set(key4(X + x, Y + y, Z + z, d), b);
    if (b.def.nest && b.rot < 4) for (const [x, y, z, d] of f.socks) this.nests.set(key4(X + x, Y + y, Z + z, d), b);
    for (const [x, y, z, a, len] of f.bars) this.bars.push({ p: [X + x, Y + y, Z + z], a, len, b });
    for (const [x, y, z, a, len] of f.clips) this.clips.push({ p: [X + x, Y + y, Z + z], a, len, b });
  }

  remove(b) {
    const f = frame(b.def, b.rot), X = T(b.gx), Y = b.gy, Z = T(b.gz);
    for (const [x0, x1, , , z0, z1] of f.boxes) {
      eachCell(X + x0, X + x1, Z + z0, Z + z1, (k) => {
        const a = this.cols.get(k);
        if (!a) return;
        const rest = a.filter((e) => e.b !== b);
        if (rest.length) this.cols.set(k, rest);
        else this.cols.delete(k);
      });
    }
    for (const [x, y, z, d] of f.studs) {
      const k = key4(X + x, Y + y, Z + z, d);
      if (this.studs.get(k) === b) this.studs.delete(k);
    }
    for (const [x, y, z, d] of f.socks) {
      const k = key4(X + x, Y + y, Z + z, d);
      if (this.socks.get(k) === b) this.socks.delete(k);
      if (this.nests.get(k) === b) this.nests.delete(k);
    }
    if (f.bars.length) this.bars = this.bars.filter((e) => e.b !== b);
    if (f.clips.length) this.clips = this.clips.filter((e) => e.b !== b);
  }

  // The brick whose bar this clip would hold, or whose clip would hold this bar.
  barIn(clip) {
    const r = this.bars.find((e) => grips(clip, e));
    return r ? r.b : null;
  }

  clipOn(bar) {
    const c = this.clips.find((e) => grips(e, bar));
    return c ? c.b : null;
  }

  // Calls fn(entry) for every box overlapping this one; stops when fn returns true.
  _overlaps(x0, x1, y0, y1, z0, z1, fn) {
    let hit = false;
    eachCell(x0, x1, z0, z1, (k) => {
      const a = !hit && this.cols.get(k);
      if (!a) return;
      for (const e of a) {
        if (e.x0 < x1 && x0 < e.x1 && e.y0 < y1 && y0 < e.y1 && e.z0 < z1 && z0 < e.z1 && fn(e)) { hit = true; return; }
      }
    });
    return hit;
  }

  blocked(x0, x1, y0, y1, z0, z1, t) {
    return this._overlaps(x0, x1, y0, y1, z0, z1, (e) => !passes(t, e.t));
  }

  // Calls fn for each brick that a rod or hole in this box is threaded with.
  threaded(x0, x1, y0, y1, z0, z1, t, fn) {
    if (t === 's') return false;
    let any = false;
    this._overlaps(x0, x1, y0, y1, z0, z1, (e) => {
      if (threads(t, e.t)) { any = true; if (fn) fn(e.b); }
      return false;
    });
    return any;
  }

  // Is there an open hole at this height in stud column (cx, cz)?
  inHole(cx, cz, y) {
    const a = this.cols.get(key2(cx, cz));
    return !!a && a.some((e) => e.t === 'h' && e.y0 <= y && y < e.y1);
  }

  neighbours(b, fn) {
    const f = frame(b.def, b.rot), X = T(b.gx), Y = b.gy, Z = T(b.gz);
    const nest = b.def.nest && b.rot < 4;
    for (const [x, y, z, d] of f.studs) {
      const o = this.socks.get(key4(X + x, Y + y, Z + z, d));
      if (o && o !== b) fn(o);
      if (d === UP_DIR && this.nests.size) {
        for (const [ax, az] of AROUND) { const n = this.nests.get(key4(X + x + ax, Y + y, Z + z + az, d)); if (n && n !== b) fn(n); }
      }
    }
    for (const [x, y, z, d] of f.socks) {
      const o = this.studs.get(key4(X + x, Y + y, Z + z, d));
      if (o && o !== b) fn(o);
      if (nest) for (const [ax, az] of AROUND) { const n = this.studs.get(key4(X + x + ax, Y + y, Z + z + az, d)); if (n && n !== b) fn(n); }
    }
    for (const [x0, x1, y0, y1, z0, z1, t] of f.boxes) {
      this.threaded(X + x0, X + x1, Y + y0, Y + y1, Z + z0, Z + z1, t, (o) => { if (o !== b) fn(o); });
    }
    for (const [x, y, z, a, len] of f.bars) {
      for (const c of this.clips) if (c.b !== b && grips(c, { p: [X + x, Y + y, Z + z], a, len })) fn(c.b);
    }
    for (const [x, y, z, a, len] of f.clips) {
      for (const r of this.bars) if (r.b !== b && grips({ p: [X + x, Y + y, Z + z], a, len }, r)) fn(r.b);
    }
  }
}

// Owns every brick. Bricks live in clumps: rigid sets that share one grid
// frame. The build on the mat is one fixed clump; every loose brick or
// loose assembly is a dynamic clump of its own; whatever is in hand is a
// clump with no body that follows the cursor.
export class Game {
  constructor({ scene, camera, dom, controls, RAPIER, world, room, sfx, onChange }) {
    Object.assign(this, { scene, camera, dom, controls, RAPIER, world, room, sfx });
    this.onChange = onChange || (() => {});
    this.bricks = new Map();
    this.meshes = [];
    this.builtMeshes = [];
    this.clumps = new Set();
    this.undos = [];
    this.redos = [];
    this.built = {
      grid: new Grid(),
      bricks: new Set(),
      body: world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(ORIGIN.x, ORIGIN.y, ORIGIN.z)),
    };
    this.nextId = 1;
    this.held = null;
    this.hover = null;
    this.hoverSet = [];
    this.shift = false;
    this.acc = 0;
    this.spawnCount = 0;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(0, 0);
    this.pointerDirty = false;
    this.buttons = 0;
    this.press = null;
    this.hoverPlane = new THREE.Plane(UP, -HOVER_Y);
    this.materials = new Map();
    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: '#cfe6f2', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false,
    });

    this.ghost = new THREE.Group();
    this.ghost.visible = false;
    scene.add(this.ghost);
    this.ghostMat = new THREE.MeshStandardMaterial({
      transparent: true, opacity: 0.5, depthWrite: false, roughness: 0.4, emissiveIntensity: 0.45,
    });
    // Bright outline so the ghost reads clearly against any colour.
    this.ghostLine = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
    this.edgeCache = new Map();

    this.hoverMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.hoverMeshes = [];

    this._bind();
  }

  // ---------------------------------------------------------------- bricks

  _material(color) {
    if (!this.materials.has(color)) {
      const c = COLORS[color];
      this.materials.set(color, plastic(c.hex, { trans: !!c.trans, metal: c.metal || 0 }));
    }
    return this.materials.get(color);
  }

  _create(type, color) {
    const def = PARTS[type];
    const mat = this._material(color);
    const mesh = new THREE.Mesh(getPartGeometry(def), def.glass ? [mat, this.glassMat] : mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (mat.transparent) {
      // See-through plastic mostly shows the world behind it. Its outer
      // surface claims the depth buffer (and marks the stencil) so the main
      // pass draws only that surface; then its own tubes and inner walls are
      // laid over it as a faint hint, wherever a see-through surface is in front.
      const key = `${color}:inside`;
      if (!this.materials.has(key)) {
        const m = plastic(COLORS[color].hex, { trans: true, opacity: INSIDE });
        m.userData.solid = false;
        m.depthFunc = THREE.GreaterDepth;
        m.stencilWrite = true; // turns the stencil test on; the ops below leave it untouched
        m.stencilFunc = THREE.EqualStencilFunc;
        m.stencilRef = 1;
        this.materials.set(key, m);
      }
      const inside = new THREE.Mesh(mesh.geometry, def.glass ? [this.materials.get(key), NO_DRAW] : this.materials.get(key));
      inside.renderOrder = 1;
      const shell = new THREE.Mesh(mesh.geometry, def.glass ? [SHELL, NO_DRAW] : SHELL);
      shell.renderOrder = -1;
      mesh.add(inside, shell);
    }
    this.scene.add(mesh);
    const brick = {
      id: this.nextId++, type, color, element: elementId(type, color), def, mesh, state: 'loose', clump: null, collider: null,
      gx: 0, gy: 0, gz: 0, rot: 0, lp: new THREE.Vector3(), lq: new THREE.Quaternion(), anim: null,
    };
    mesh.userData.brick = brick;
    this.bricks.set(brick.id, brick);
    this.meshes.push(mesh);
    return brick;
  }

  // Where the brick sits inside its clump's frame.
  _local(b) {
    const f = frame(b.def, b.rot);
    b.lp.set((T(b.gx) + f.off[0]) * TICK, (b.gy + f.off[1]) * TICK, (T(b.gz) + f.off[2]) * TICK);
    b.lq.copy(QUAT[b.rot]);
  }

  _attach(b, clump) {
    b.clump = clump;
    clump.bricks.add(b);
    this._local(b);
    if (clump.grid) clump.grid.add(b);
    if (clump.body) {
      const c = b.def.col;
      b.collider = this.world.createCollider(
        this.RAPIER.ColliderDesc.cuboid(c.hx, c.hy, c.hz)
          .setTranslation(...V1.set(0, c.hy, 0).applyQuaternion(b.lq).add(b.lp).toArray())
          .setRotation({ x: b.lq.x, y: b.lq.y, z: b.lq.z, w: b.lq.w })
          .setFriction(0.6)
          .setRestitution(0.06)
          .setDensity(1),
        clump.body,
      );
    }
  }

  _detach(b) {
    const c = b.clump;
    if (!c) return;
    c.bricks.delete(b);
    if (c.grid) c.grid.remove(b);
    if (b.collider && c.body) this.world.removeCollider(b.collider, false);
    b.collider = null;
    b.clump = null;
  }

  // Frees a loose clump's body. Its bricks are left unowned.
  _dissolve(clump) {
    this.clumps.delete(clump);
    if (clump.body) this.world.removeRigidBody(clump.body);
    clump.body = null;
    for (const b of clump.bricks) { b.collider = null; b.clump = null; }
    clump.bricks.clear();
  }

  // Turns bricks (already carrying coordinates in a shared frame) into a loose
  // rigid assembly whose frame sits at pos / quat.
  _loose(bricks, pos, quat, vel) {
    const body = this.world.createRigidBody(
      this.RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
        .setLinearDamping(0.25)
        .setAngularDamping(0.6)
        .setCcdEnabled(true),
    );
    const clump = { body, bricks: new Set(), grid: null };
    for (const b of bricks) {
      b.state = 'loose';
      b.anim = null;
      this._attach(b, clump);
    }
    if (vel) body.setLinvel(vel, true);
    const spin = bricks.length > 1 ? 0.4 : 1.5;
    body.setAngvel({ x: (Math.random() - 0.5) * spin, y: (Math.random() - 0.5) * spin, z: (Math.random() - 0.5) * spin }, true);
    this.clumps.add(clump);
    this._sync(clump);
    return clump;
  }

  // One loose brick with its mesh at pos / quat.
  _single(b, pos, quat, vel) {
    b.gx = b.gy = b.gz = 0;
    b.rot = 0;
    this._local(b);
    const frame = b.lp.clone().applyQuaternion(quat).negate().add(pos);
    return this._loose([b], frame, quat, vel);
  }

  _sync(clump) {
    const t = clump.body.translation(), r = clump.body.rotation();
    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    for (const b of clump.bricks) {
      b.mesh.position.copy(b.lp).applyQuaternion(q);
      b.mesh.position.x += t.x; b.mesh.position.y += t.y; b.mesh.position.z += t.z;
      b.mesh.quaternion.copy(q).multiply(b.lq);
    }
  }

  _destroy(b) {
    const c = b.clump;
    this._detach(b);
    if (c && c !== this.built && c.bricks.size === 0) this._dissolve(c);
    this.scene.remove(b.mesh);
    this.bricks.delete(b.id);
    this.meshes.splice(this.meshes.indexOf(b.mesh), 1);
  }

  _traySlot(i, layerOffset = 0) {
    const col = i % 4, row = Math.floor(i / 4) % 5, layer = Math.floor(i / 20) + layerOffset;
    return new THREE.Vector3(
      BRICK_TRAY.x + (col - 1.5) * 5.1 + (Math.random() - 0.5) * 0.4,
      3.6 + layer * 2.4,
      BRICK_TRAY.z + (row - 2) * 5.1 + (Math.random() - 0.5) * 0.4,
    );
  }

  _randomQuat() {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(
      (Math.random() - 0.5) * 1.2, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 1.2,
    ));
  }

  // Drop a new brick into the tray.
  spawn(type, color) {
    if (!PARTS[type] || !COLORS[color]) return null;
    this.mark();
    const brick = this._create(type, color);
    // Big parts would not fit in the tray, so they land in front of the mat.
    const big = Math.max(brick.def.w, brick.def.d) > 8;
    const pos = big
      ? new THREE.Vector3(-4 + Math.random() * 8, 6 + (this.spawnCount++ % 3) * 2, 26)
      : this._traySlot(Math.floor(Math.random() * 20), 1 + (this.spawnCount++ % 3));
    this._single(brick, pos, big ? new THREE.Quaternion() : this._randomQuat());
    this._changed();
    return brick;
  }

  // Start carrying a brand new brick straight from the palette. The press that
  // began on the palette is treated as a drag, so letting go puts it down.
  grab(type, color, e) {
    if (!PARTS[type] || !COLORS[color] || this.held) return null;
    this._setPointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const pos = this.raycaster.ray.intersectPlane(this.hoverPlane, new THREE.Vector3())
      || new THREE.Vector3(0, HOVER_Y, 0);
    this.mark();
    const brick = this._create(type, color);
    this._single(brick, pos, new THREE.Quaternion());
    this._pickUp(brick, true);
    this.press = { x: e.clientX, y: e.clientY, moved: true, picked: true };
    return brick;
  }

  starterSet() {
    const list = [];
    for (const [type, n] of STARTER_SET) for (let i = 0; i < n; i++) list.push(type);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    list.forEach((type, i) => {
      const color = STARTER_COLORS[Math.floor(Math.random() * STARTER_COLORS.length)];
      this._single(this._create(type, color), this._traySlot(i), this._randomQuat());
    });
    this._changed();
  }

  clearAll() {
    this._cancelHeld();
    this._setHover(null);
    for (const b of [...this.bricks.values()]) this._destroy(b);
    this.builtMeshes = [];
    this.spawnCount = 0;
  }

  reset() {
    this.clearAll();
    this.starterSet();
  }

  // A bench with nothing on it.
  empty() {
    this.clearAll();
    this._changed();
  }

  // A fresh bench holding the bricks in a parts list ([{ type, color, qty }]),
  // laid out sorted in the tray. Returns how many bricks it made.
  fromList(list) {
    this.clearAll();
    let n = 0;
    for (const { type, color, qty } of list) {
      if (!PARTS[type] || !COLORS[color]) continue;
      for (let i = 0; i < qty && n < 3000; i++, n++) {
        const b = this._create(type, color);
        const big = Math.max(b.def.w, b.def.d) > 8; // would not fit in the tray
        const pos = big ? new THREE.Vector3(-4 + Math.random() * 8, 6 + (n % 3) * 2, 26) : this._traySlot(n);
        this._single(b, pos, big ? new THREE.Quaternion() : this._randomQuat());
      }
    }
    if (this.sortTray() <= 0) this._changed(); // too many to lay out: they stay as a pile
    return n;
  }

  // Take every assembly apart and send its bricks back to the tray.
  clearBuild() {
    this._cancelHeld();
    this.mark();
    this._setHover(null);
    const list = [...this.built.bricks];
    for (const c of [...this.clumps]) {
      if (c.bricks.size < 2) continue;
      list.push(...c.bricks);
      this._dissolve(c);
    }
    list.forEach((b, i) => {
      this._detach(b);
      this._single(b, this._traySlot(i, 1), this._randomQuat());
    });
    this._refreshBuilt();
    this._changed();
  }

  // Tip every stray brick back into the tray: the ones pressed onto the mat
  // on their own, joined to nothing, and the loose ones lying outside the
  // tray. Anything of two or more bricks stays, pressed down or loose.
  // Returns how many were moved.
  clearMat() {
    this._cancelHeld();
    this.mark();
    this._setHover(null);
    const T = BRICK_TRAY, list = [];
    for (const b of this.built.bricks) {
      let joined = false;
      this.built.grid.neighbours(b, () => { joined = true; });
      if (!joined) list.push(b);
    }
    const alone = list.length;
    for (const c of this.clumps) {
      if (c.bricks.size !== 1) continue;
      const [b] = c.bricks, p = b.mesh.position;
      if (Math.abs(p.x - T.x) < T.w / 2 && Math.abs(p.z - T.z) < T.d / 2) continue;
      list.push(b);
    }
    list.forEach((b, i) => {
      if (i < alone) this._detach(b); else this._dissolve(b.clump);
      this._single(b, this._traySlot(i, 1), this._randomQuat());
    });
    if (alone) this._refreshBuilt();
    if (list.length) this._changed();
    return list.length;
  }

  // Lay the loose bricks in the tray out in rows: by kind, then size, then
  // colour. Identical parts are piled up, only as high as it takes for
  // everything to fit. Returns how many were sorted, or -1 if they cannot fit.
  sortTray() {
    this._cancelHeld();
    this.mark();
    this._setHover(null);
    const T = BRICK_TRAY, edge = 0.6 + 0.35, floor = 0.4;
    const x0 = T.x - T.w / 2 + edge, x1 = T.x + T.w / 2 - edge;
    const z0 = T.z - T.d / 2 + edge, z1 = T.z + T.d / 2 - edge;
    const list = [];
    for (const c of this.clumps) {
      if (c.bricks.size !== 1) continue;
      const [b] = c.bricks, p = b.mesh.position;
      const fits = Math.max(b.def.w, b.def.d) * P <= z1 - z0 && Math.min(b.def.w, b.def.d) * P <= x1 - x0;
      if (fits && Math.abs(p.x - T.x) < T.w / 2 && Math.abs(p.z - T.z) < T.d / 2) list.push(b);
    }
    if (!list.length) return 0;

    const kind = (def) => CATEGORIES.findIndex((c) => c.id === def.cat);
    const tones = new Map();
    const tone = (color) => {
      if (!tones.has(color)) {
        const { h, s, l } = new THREE.Color(COLORS[color].hex).getHSL({});
        tones.set(color, s < 0.12 ? 2 + l : h + (1 - l) * 0.001); // hues first, then the greys, dark to light
      }
      return tones.get(color);
    };
    list.sort((a, b) => kind(a.def) - kind(b.def)
      || a.def.w * a.def.d - b.def.w * b.def.d
      || a.def.H - b.def.H
      || (a.type < b.type ? -1 : a.type > b.type ? 1 : 0)
      || tone(a.color) - tone(b.color));
    const groups = [];
    for (const b of list) {
      const g = groups[groups.length - 1];
      if (g && g[0].type === b.type) g.push(b); else groups.push([b]);
    }

    // Shelf packing, far edge to near; `cap` is how tall a pile may get.
    const pack = (cap) => {
      const out = [];
      let x = x0, z = z0, row = 0;
      for (const g of groups) {
        const def = g[0].def, h = def.H * TICK, turn = def.w > def.d;
        const fw = Math.min(def.w, def.d) * P, fd = Math.max(def.w, def.d) * P;
        const per = def.kind === 'rod' ? 1 : Math.max(1, Math.floor(cap / h + 1e-6));
        for (let i = 0; i < g.length; i += per) {
          if (x + fw > x1 + 1e-6) { x = x0; z += row + 0.2; row = 0; }
          if (z + fd > z1 + 1e-6) return null;
          for (let k = 0; k < per && i + k < g.length; k++) out.push([g[i + k], x + fw / 2, floor + 0.01 + k * h, z + fd / 2, turn]);
          x += fw + 0.12;
          row = Math.max(row, fd);
        }
        x += 0.3;
      }
      return out;
    };
    let placed = null;
    for (const cap of [0, 1, 2, 3, 4.5, 6, 9, 14, 20, 40]) if ((placed = pack(cap))) break;
    if (!placed) return -1;

    const still = { x: 0, y: 0, z: 0 };
    for (const [b, x, y, z, turn] of placed) {
      this._dissolve(b.clump);
      const c = this._single(b, new THREE.Vector3(x, y, z), yawQuat(turn ? 1 : 0, new THREE.Quaternion()));
      c.body.setLinvel(still, false);
      c.body.setAngvel(still, false);
      c.body.sleep();
    }
    this._changed();
    return placed.length;
  }

  // ------------------------------------------------------------------ grid

  _refreshBuilt() {
    this.builtMeshes = [];
    for (const b of this.built.bricks) this.builtMeshes.push(b.mesh);
  }

  _worldPos(b, out = new THREE.Vector3()) {
    return out.copy(b.lp).add(ORIGIN);
  }

  _placeBuilt(b, gx, gy, gz, rot, animate) {
    Object.assign(b, { gx, gy, gz, rot, state: 'built' });
    this._attach(b, this.built);
    const pos = this._worldPos(b);
    b.mesh.quaternion.copy(b.lq);
    // Pressed on by hand: a hair off true, within the clearance moulded into
    // the part. The same brick in the same place always settles the same way.
    if (!RIGID.test(b.def.cat)) {
      const f = frame(b.def, rot);
      let s = (Math.imul(gx + 131, 73856093) ^ Math.imul(gy + 17, 19349663) ^ Math.imul(gz + 257, 83492791) ^ Math.imul(b.type.length * 31 + b.type.charCodeAt(b.type.length - 1), 2654435761)) >>> 0;
      const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const j = settle((f.sx * TICK) / 2, (f.sz * TICK) / 2, f.sy * TICK, 0.008, rnd, { free: b.def.cat === 'tiles' && rot < 4 });
      pos.x += j.dx; pos.z += j.dz;
      if (rot < 4) { // a brick on its side only shuffles sideways
        pos.y += j.dy;
        b.mesh.quaternion.premultiply(JQ.setFromEuler(JE.set(j.tx, j.yaw, j.tz)));
      }
    }
    if (animate) b.anim = { from: b.mesh.position.clone(), to: pos, t: 0 };
    else { b.anim = null; b.mesh.position.copy(pos); }
  }

  // Pressed onto the mat's own grid, or (tipped over) standing on it.
  _grounded(b) {
    if (b.gy > 0) return false;
    const X = T(b.gx), Z = T(b.gz);
    if (b.rot >= 4) {
      for (const [x0, x1, y0, , z0, z1] of frame(b.def, b.rot).boxes) {
        if (b.gy + y0 === 0 && overMat(X + x0, X + x1, Z + z0, Z + z1)) return true;
      }
    }
    for (const [x, y, z, d] of frame(b.def, b.rot).socks) {
      if (d === UP_DIR && b.gy + y === 0 && onMat(X + x, Z + z)) return true;
      if (b.def.nest && b.rot < 4 && b.gy + y === 0 && AROUND.every(([ax, az]) => onMat(X + x + ax, Z + z + az))) return true;
    }
    return false;
  }

  // Every built brick still joined to the mat when `skip` is taken away.
  _anchored(skip) {
    const out = skip instanceof Set ? (b) => skip.has(b) : (b) => b === skip;
    const seen = new Set(), queue = [];
    for (const b of this.built.bricks) if (!out(b) && this._grounded(b)) { seen.add(b); queue.push(b); }
    while (queue.length) {
      this.built.grid.neighbours(queue.pop(), (o) => {
        if (!out(o) && !seen.has(o)) { seen.add(o); queue.push(o); }
      });
    }
    return seen;
  }

  // Splits bricks sharing one frame into the sets that actually hold together.
  _components(bricks) {
    if (bricks.length < 2) return bricks.length ? [bricks] : [];
    const grid = new Grid();
    for (const b of bricks) grid.add(b);
    const seen = new Set(), out = [];
    for (const start of bricks) {
      if (seen.has(start)) continue;
      const comp = [], queue = [start];
      seen.add(start);
      while (queue.length) {
        const b = queue.pop();
        comp.push(b);
        grid.neighbours(b, (o) => { if (!seen.has(o)) { seen.add(o); queue.push(o); } });
      }
      out.push(comp);
    }
    return out;
  }

  // Anything no longer joined to the mat falls loose, still assembled.
  _dropDisconnected() {
    const keep = this._anchored(null);
    const fall = [...this.built.bricks].filter((b) => !keep.has(b));
    for (const b of fall) this._detach(b);
    for (const comp of this._components(fall)) this._loose(comp, ORIGIN, IDENTITY);
    return fall.length;
  }

  _wakeAll() {
    for (const c of this.clumps) c.body.wakeUp();
  }

  // --------------------------------------------------------------- holding

  // What comes away when a brick is picked: the whole assembly it is part of,
  // on the mat or loose. A brick with nothing on its studs comes off on its
  // own (with anything hanging from it), so a build can still be taken apart
  // from the top. `single` takes just the one brick.
  _pickSet(brick, single) {
    if (brick.state === 'built') {
      if (single === true) return [brick];
      const grid = this.built.grid, X = T(brick.gx), Z = T(brick.gz);
      if (single === 'above') {
        // The brick, whatever stands on it, on up to the top; and with them
        // anything that would be left hanging in the air.
        const up = new Set([brick]), queue = [brick];
        while (queue.length) {
          const b = queue.pop();
          grid.neighbours(b, (o) => { if (!up.has(o) && o.gy > b.gy) { up.add(o); queue.push(o); } });
        }
        const keep = this._anchored(up);
        const out = [...up];
        for (const b of this.built.bricks) if (!up.has(b) && !keep.has(b)) out.push(b);
        return out;
      }
      const covered = frame(brick.def, brick.rot).studs.some(([x, y, z, d]) => {
        const o = grid.socks.get(key4(X + x, brick.gy + y, Z + z, d));
        return o && o !== brick;
      });
      if (covered) {
        const seen = new Set([brick]), queue = [brick];
        while (queue.length) grid.neighbours(queue.pop(), (o) => { if (!seen.has(o)) { seen.add(o); queue.push(o); } });
        return [...seen];
      }
      const keep = this._anchored(brick);
      const out = [brick];
      for (const b of this.built.bricks) if (b !== brick && !keep.has(b)) out.push(b);
      return out;
    }
    return single === true || !brick.clump ? [brick] : [...brick.clump.bricks];
  }

  // The next click on a brick hands its colour to `done` instead of picking
  // the brick up (null if the click misses). pickColor(null) calls it off.
  pickColor(done) {
    this._cancelHeld();
    this.dropper = done || null;
  }

  // Undo. The bench is noted down just before each thing the user does (a
  // brick picked up, a button pressed), while it is still at rest; undo puts
  // the last note back, and redo the one undo replaced.
  mark() {
    const now = performance.now();
    if (this._restoring || now - (this._markAt || 0) < 50) return; // one note per action
    this._markAt = now;
    const s = this.getState();
    delete s.savedAt;
    const json = JSON.stringify(s);
    if (this.undos[this.undos.length - 1] === json) return;
    this.undos.push(json);
    if (this.undos.length > 60) this.undos.shift();
    this.redos.length = 0;
  }

  _restore(from, to) {
    if (!from.length) return false;
    const s = this.getState();
    delete s.savedAt;
    to.push(JSON.stringify(s));
    this._restoring = true;
    try { this.loadState(JSON.parse(from.pop())); } finally { this._restoring = false; }
    return true;
  }

  undo() { return this._restore(this.undos, this.redos); }
  redo() { return this._restore(this.redos, this.undos); }

  _pickUp(brick, single, at) {
    this.mark();
    const set = this._pickSet(brick, single);
    const quat = new THREE.Quaternion();
    let rot = brick.rot;
    brick.mesh.updateMatrixWorld();
    // Where on the brick it was taken hold of, in the brick's own frame.
    const grab = at ? brick.mesh.worldToLocal(at.clone()) : null;
    const pos = brick.mesh.position.clone();
    if (brick.state === 'built') {
      for (const b of set) this._detach(b);
      this._dropDisconnected();
      this._refreshBuilt();
    } else {
      if (this.onPick) this.onPick(brick.type);
      const clump = brick.clump;
      const t = clump.body.translation(), r = clump.body.rotation(), v = clump.body.linvel();
      quat.set(r.x, r.y, r.z, r.w);
      const rest = [...clump.bricks].filter((b) => !set.includes(b));
      this._dissolve(clump);
      for (const comp of this._components(rest)) this._loose(comp, t, quat, v);
      // Stood upright, facing the nearest quarter turn to how it was lying.
      const up = brick.rot < 4 ? brick.rot : 0;
      const xAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(quat).applyQuaternion(QUAT[up]);
      rot = MUL[mod4(Math.round(Math.atan2(-xAxis.z, xAxis.x) / (Math.PI / 2)) - up)][brick.rot];
    }
    const rel = new Map();
    for (const b of set) {
      b.state = 'held';
      b.anim = null;
      rel.set(b, b.lp.clone().sub(brick.lp));
    }
    this._wakeAll();
    this.held = {
      anchor: brick, bricks: set, rel, a0: brick.rot, rot, snap: null, shapes: {}, grab,
      pos, quat, target: pos.clone(), vel: new THREE.Vector3(),
    };
    this._buildGhost();
    this._setHover(null);
    this.controls.mouseButtons.LEFT = null;
    this.sfx.pick();
    this._updateHeld();
    this._changed();
  }

  _buildGhost() {
    const h = this.held;
    this.ghost.clear();
    const hex = COLORS[h.anchor.color].hex;
    this.ghostMat.color.set(hex);
    this.ghostMat.emissive.set(hex);
    const edges = h.bricks.length <= 40;
    h.ghosts = new Map();
    for (const b of h.bricks) {
      const g = new THREE.Mesh(b.mesh.geometry, this.ghostMat);
      g.renderOrder = 2;
      if (edges) {
        if (!this.edgeCache.has(b.type)) this.edgeCache.set(b.type, LDRAW[b.type] && !b.def.glass ? creaseEdges(b.mesh.geometry, 40) : new THREE.EdgesGeometry(b.mesh.geometry, 40));
        const line = new THREE.LineSegments(this.edgeCache.get(b.type), this.ghostLine);
        line.renderOrder = 3;
        g.add(line);
      }
      this.ghost.add(g);
      h.ghosts.set(b, g);
    }
  }

  // The held set laid out for a given orientation of the anchor brick: where
  // each member sits relative to the low corner of the anchor's box (in
  // ticks), and everything the set occupies and offers.
  _shape(rot) {
    const h = this.held;
    if (h.shapes[rot]) return h.shapes[rot];
    const k = MUL[rot][INV[h.a0]]; // the turn that takes the set from how it was picked up
    const A = h.anchor, fa0 = frame(A.def, h.a0), fa = frame(A.def, rot);
    const c0 = [2 * T(A.gx) + fa0.sx, 2 * A.gy + fa0.sy, 2 * T(A.gz) + fa0.sz];
    const s = { members: [], boxes: [], studs: [], socks: [], nests: [], bars: [], clips: [], minY: Infinity, maxY: -Infinity, sx: fa.sx, sy: fa.sy, sz: fa.sz, off: fa.off };
    for (const m of h.bricks) {
      const f0 = frame(m.def, m.rot);
      const o = turn(k, 2 * T(m.gx) + f0.sx - c0[0], 2 * m.gy + f0.sy - c0[1], 2 * T(m.gz) + f0.sz - c0[2]);
      const mrot = MUL[k][m.rot], f = frame(m.def, mrot);
      const dx = (fa.sx + o[0] - f.sx) / 2, dy = (fa.sy + o[1] - f.sy) / 2, dz = (fa.sz + o[2] - f.sz) / 2;
      s.members.push({ b: m, dx, dy, dz, rot: mrot });
      for (const [x0, x1, y0, y1, z0, z1, t] of f.boxes) {
        s.boxes.push([dx + x0, dx + x1, dy + y0, dy + y1, dz + z0, dz + z1, t, m]);
        s.minY = Math.min(s.minY, dy + y0);
        s.maxY = Math.max(s.maxY, dy + y1);
      }
      for (const [x, y, z, d] of f.studs) s.studs.push([dx + x, dy + y, dz + z, d]);
      for (const [x, y, z, d] of f.socks) s.socks.push([dx + x, dy + y, dz + z, d]);
      if (m.def.nest && mrot < 4) for (const [x, y, z] of f.socks) s.nests.push([dx + x, dy + y, dz + z]);
      for (const [x, y, z, a, len] of f.bars) s.bars.push([dx + x, dy + y, dz + z, a, len, m]);
      for (const [x, y, z, a, len] of f.clips) s.clips.push([dx + x, dy + y, dz + z, a, len, m]);
    }
    h.shapes[rot] = s;
    return s;
  }

  // x, y, z: where the low corner of the anchor's box would go, in ticks.
  _fits(s, x, y, z) {
    if (y + s.minY < 0 || y + s.maxY > MAX_LEVEL) return false;
    const g = this.built.grid;
    // Two bricks joined here by a bar in a clip or hole may share space when
    // either has only its rough footprint to go by: the bar is in the hole.
    // Parts whose recipes give exact boxes are held to them.
    let free = null;
    if ((s.clips.length && g.bars.length) || (s.bars.length && g.clips.length)) {
      const note = (m, o) => { if (o && (!m.def.boxes || !o.def.boxes || m.def.lap || o.def.lap)) (free || (free = [])).push(m, o); };
      for (const [dx, dy, dz, a, len, m] of s.clips) note(m, g.barIn({ p: [x + dx, y + dy, z + dz], a, len }));
      for (const [dx, dy, dz, a, len, m] of s.bars) note(m, g.clipOn({ p: [x + dx, y + dy, z + dz], a, len }));
    }
    const joined = (m, o) => { for (let i = 0; i < free.length; i += 2) if (free[i] === m && free[i + 1] === o) return true; return false; };
    for (const [x0, x1, y0, y1, z0, z1, t, m] of s.boxes) {
      if (free ? g._overlaps(x + x0, x + x1, y + y0, y + y1, z + z0, z + z1, (e) => !passes(t, e.t) && !joined(m, e.b))
        : g.blocked(x + x0, x + x1, y + y0, y + y1, z + z0, z + z1, t)) return false;
    }
    return true;
  }

  // Held by studs: on the mat, on built studs, or with its own studs in built sockets.
  _studJoin(s, x, y, z) {
    const g = this.built.grid;
    for (const [dx, dy, dz, d] of s.socks) {
      if (d === UP_DIR && y + dy === 0 && onMat(x + dx, z + dz)) return true;
      if (g.studs.has(key4(x + dx, y + dy, z + dz, d))) return true;
    }
    for (const [dx, dy, dz, d] of s.studs) if (g.socks.has(key4(x + dx, y + dy, z + dz, d))) return true;
    return false;
  }

  // A round 1 × 1 pressed in between four studs (or four of the mat's).
  _nestJoin(s, x, y, z) {
    const g = this.built.grid;
    return s.nests.some(([dx, dy, dz]) => AROUND.every(([ax, az]) => (y + dy === 0 && onMat(x + dx + ax, z + dz + az))
      || g.studs.has(key4(x + dx + ax, y + dy, z + dz + az, UP_DIR))));
  }

  // Tipped over and stood on the mat: nothing clicks in, but it stays where it
  // is put and can be built onto, so a wall made flat can be stood up.
  _restJoin(s, x, y, z) {
    if (y + s.minY !== 0) return false;
    let stands = false;
    for (const m of s.members) {
      if (m.rot < 4) continue;
      for (const [x0, x1, y0, , z0, z1] of frame(m.b.def, m.rot).boxes) {
        if (y + m.dy + y0 !== 0) continue;
        if (!overMat(x + m.dx + x0, x + m.dx + x1, z + m.dz + z0, z + m.dz + z1)) return false;
        stands = true;
      }
    }
    return stands;
  }

  // Held by a pin or axle running through a hole.
  _threadJoin(s, x, y, z) {
    const g = this.built.grid;
    for (const [x0, x1, y0, y1, z0, z1, t] of s.boxes) {
      if (g.threaded(x + x0, x + x1, y + y0, y + y1, z + z0, z + z1, t)) return true;
    }
    return false;
  }

  // Held by a clip closed on a bar, or a bar pushed into a clip or bar hole.
  _barJoin(s, x, y, z) {
    const g = this.built.grid;
    for (const [dx, dy, dz, a, len] of s.clips) if (g.barIn({ p: [x + dx, y + dy, z + dz], a, len })) return true;
    for (const [dx, dy, dz, a, len] of s.bars) if (g.clipOn({ p: [x + dx, y + dy, z + dz], a, len })) return true;
    return false;
  }

  // Clipping on: a clip in hand goes onto a bar of the brick under the cursor
  // at the point along it being pointed at; a bar in hand goes into a clip or
  // hole, sliding through it the further along the cursor is. Both have to be
  // turned to run the same way first (R, T, G).
  _barSnap(s, target, hp) {
    const f = frame(target.def, target.rot), o = [T(target.gx), target.gy, T(target.gz)];
    const cands = [];
    const offer = (theirs, mine, place) => {
      for (const [x, y, z, a, len] of theirs) {
        const p = [o[0] + x, o[1] + y, o[2] + z];
        for (const m of mine) {
          if (m[3] !== a) continue;
          const at = p.slice();
          at[a] += place(hp[a] - p[a], len, m[4]);
          const dist = Math.hypot(hp[0] - at[0], hp[1] - at[1], hp[2] - at[2]);
          if (dist <= 12) cands.push({ dist, pos: [at[0] - m[0], at[1] - m[1], at[2] - m[2]] });
        }
      }
    };
    const clamp = (v, lim) => Math.round(Math.max(-lim, Math.min(lim, v)));
    offer(f.bars, s.clips, (along, bar, clip) => clamp(along, Math.max(0, (bar - clip) / 2)));
    offer(f.clips, s.bars, (along, clip, bar) => clamp((along * bar) / 8, Math.max(0, (bar - clip) / 2)));
    cands.sort((a, b) => a.dist - b.dist);
    for (const c of cands) {
      const [x, y, z] = c.pos;
      if (this._fits(s, x, y, z) && this._barJoin(s, x, y, z)) return { x, y, z };
    }
    return null;
  }

  // Building sideways: studs that point out of the side of the brick under the
  // cursor (or its sockets, if it is itself lying over) take whatever in hand
  // faces the same way.
  _sideSnap(s, target, hp, n) {
    const f = frame(target.def, target.rot), X = T(target.gx), Y = target.gy, Z = T(target.gz);
    const cands = [];
    const consider = (list, mine, sign) => {
      for (const [x, y, z, d] of list) {
        if (d === UP_DIR && target.rot < 4) continue; // ordinary stacking is handled by the caller
        const p = [X + x, Y + y, Z + z], v = DIRS[d];
        const r = [hp[0] - p[0], hp[1] - p[1], hp[2] - p[2]];
        const dist = Math.hypot(r[0], r[1], r[2]);
        if (dist > 9) continue;
        // Pointing at the face the stud comes out of, or at the stud itself.
        const facing = (n.x * v[0] + n.y * v[1] + n.z * v[2]) * sign, out = (r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) * sign;
        if (facing > 0.5 || out > 0.5) cands.push({ p, d, r, dist, mine });
      }
    };
    consider(f.studs, s.socks, 1);
    consider(f.socks, s.studs, -1);
    cands.sort((a, b) => a.dist - b.dist);
    for (const c of cands) {
      // Aim a little off the stud to slide a longer part along it.
      const want = [c.p[0] + c.r[0] * 3, c.p[1] + c.r[1] * 3, c.p[2] + c.r[2] * 3];
      let best = null, bestScore = Infinity;
      for (const [x, y, z, d] of c.mine) {
        if (d !== c.d) continue;
        const pos = [c.p[0] - x, c.p[1] - y, c.p[2] - z];
        if (!this._fits(s, pos[0], pos[1], pos[2])) continue;
        const score = Math.hypot(pos[0] + s.sx / 2 - want[0], pos[1] + s.sy / 2 - want[1], pos[2] + s.sz / 2 - want[2]);
        if (score < bestScore) { bestScore = score; best = pos; }
      }
      if (best) return { x: best[0], y: best[1], z: best[2] };
    }
    return null;
  }

  // Held off-centre (Ctrl-click): how far the spot that was grabbed is from the
  // anchor brick's own origin, in the world, once turned to the current facing.
  _grabOffset() {
    const h = this.held;
    return h.grab.clone().applyQuaternion(h.anchor.lq).applyQuaternion(QUAT[MUL[h.rot][INV[h.a0]]]);
  }

  _computeSnap(hit) {
    const h = this.held;
    const s = this._shape(h.rot);
    const fw = s.sx / 10, fd = s.sz / 10;
    const n = hit.face.normal.clone().applyQuaternion(hit.object.quaternion);
    const target = hit.object.userData.brick;
    if (target) {
      const hp = [(hit.point.x - ORIGIN.x) / TICK, (hit.point.y - ORIGIN.y) / TICK, (hit.point.z - ORIGIN.z) / TICK];
      const snap = this._sideSnap(s, target, hp, n) || this._barSnap(s, target, hp);
      if (snap) return snap;
    }
    let side = false;
    if (target && Math.abs(n.y) < 0.5) {
      const top = BASE_TOP + (target.gy + frame(target.def, target.rot).sy) * TICK;
      side = hit.point.y < top - 1e-3; // above that it's the side of a stud
    }
    const px = hit.point.x + n.x * 0.02, py = hit.point.y + n.y * 0.02, pz = hit.point.z + n.z * 0.02;
    let lx = (px - BASE_ORIGIN.x) / P, lz = (pz - BASE_ORIGIN.z) / P;
    if (h.grab) {
      // Put the grabbed spot under the cursor instead of the middle of the brick.
      const g = this._grabOffset();
      lx -= (s.off[0] - s.sx / 2) / 10 + g.x / P;
      lz -= (s.off[2] - s.sz / 2) / 10 + g.z / P;
    }
    let gx = Math.round(lx - fw / 2), gz = Math.round(lz - fd / 2);
    if (side) {
      // Hug the face being pointed at rather than centring into it.
      if (n.x > 0.5) gx = Math.floor(lx);
      else if (n.x < -0.5) gx = Math.ceil(Math.floor(lx) - fw + 1);
      if (n.z > 0.5) gz = Math.floor(lz);
      else if (n.z < -0.5) gz = Math.ceil(Math.floor(lz) - fd + 1);
    }
    const y0 = (target ? Math.max(0, Math.floor((py - BASE_TOP) / TICK + 0.05)) : 0) - s.minY;
    if (s.nests.length && !side) {
      // Pointing nearer the gap between four studs than the top of one: try pressing it in there.
      const hx = Math.round(lx - fw / 2 - 0.5) + 0.5, hz = Math.round(lz - fd / 2 - 0.5) + 0.5;
      if (Math.hypot(lx - fw / 2 - hx, lz - fd / 2 - hz) < Math.hypot(lx - fw / 2 - gx, lz - fd / 2 - gz)) {
        const nx = hx * 10, nz = hz * 10;
        let ny = y0;
        while (ny <= MAX_LEVEL && !this._fits(s, nx, ny, nz)) ny++;
        if (ny <= MAX_LEVEL) {
          while (!this._nestJoin(s, nx, ny, nz) && this._fits(s, nx, ny - 1, nz)) ny--;
          if (this._nestJoin(s, nx, ny, nz)) return { x: nx, y: ny, z: nz };
        }
      }
    }
    const x = gx * 10, z = gz * 10;
    let y = y0;
    while (!this._fits(s, x, y, z)) {
      if (++y > MAX_LEVEL) return null;
    }
    const def = h.anchor.def;
    if (def.kind === 'rod' && h.bricks.length === 1 && h.rot < 4) {
      // A pin or axle slides down through holes until it is home.
      const g = this.built.grid;
      let sunk = 0;
      while (sunk < def.insert && g.inHole(gx, gz, y - 1) && this._fits(s, x, y - 1, z)) { y--; sunk++; }
      if (!this._threadJoin(s, x, y, z)) return null;
    } else {
      // Settle downward until studs bite or something is in the way.
      while (!this._studJoin(s, x, y, z) && this._fits(s, x, y - 1, z)) y--;
      if (!this._studJoin(s, x, y, z) && !this._threadJoin(s, x, y, z) && !this._barJoin(s, x, y, z) && !this._restJoin(s, x, y, z)) return null;
    }
    return { x, y, z };
  }

  _updateHeld() {
    const h = this.held;
    if (!h) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects([this.room.baseRay, ...this.builtMeshes], false)[0];
    h.snap = hit ? this._computeSnap(hit) : null;
    if (h.snap) {
      const s = this._shape(h.rot);
      for (const m of s.members) {
        const f = frame(m.b.def, m.rot), g = h.ghosts.get(m.b);
        g.position.set(
          ORIGIN.x + (h.snap.x + m.dx + f.off[0]) * TICK,
          ORIGIN.y + (h.snap.y + m.dy + f.off[1]) * TICK,
          ORIGIN.z + (h.snap.z + m.dz + f.off[2]) * TICK,
        );
        g.quaternion.copy(QUAT[m.rot]);
        if (m.b === h.anchor) h.target.copy(g.position);
      }
      this.ghost.visible = true;
      h.target.y += 1.5;
    } else {
      this.ghost.visible = false;
      const p = this.raycaster.ray.intersectPlane(this.hoverPlane, new THREE.Vector3());
      if (p) {
        p.x = THREE.MathUtils.clamp(p.x, -130, 130);
        p.z = THREE.MathUtils.clamp(p.z, -34, 110);
        // Keep whatever hangs below the brick in hand clear of the desk.
        const s = this._shape(h.rot);
        p.y -= Math.min(0, s.minY - s.off[1]) * TICK;
        if (h.grab) { const g = this._grabOffset(); p.x -= g.x; p.z -= g.z; }
        h.target.copy(p);
      }
    }
  }

  _release() {
    const h = this.held;
    if (!h) return;
    const s = h.snap && this._shape(h.rot);
    this.held = null;
    this.ghost.visible = false;
    this.ghost.clear();
    if (h.snap) {
      for (const m of s.members) this._placeBuilt(m.b, (h.snap.x + m.dx) / 10, h.snap.y + m.dy, (h.snap.z + m.dz) / 10, m.rot, true);
      this._refreshBuilt();
      this.sfx.snap();
    } else {
      // Drop where the cursor is, even if the brick was still catching up.
      const v = h.vel.clone().clampLength(0, 45);
      const frame = h.anchor.lp.clone().applyQuaternion(h.quat).negate().add(h.target);
      this._loose(h.bricks, frame, h.quat, { x: v.x, y: Math.min(v.y, 15), z: v.z });
      this.sfx.drop();
    }
    this.pointerDirty = true;
    this._changed();
  }

  _cancelHeld() {
    if (!this.held) return;
    this.held.snap = null;
    this._release();
    this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
  }

  rotateHeld(dir = 1) {
    if (!this.held) return;
    this.held.rot = MUL[dir > 0 ? TURN.y : INV[TURN.y]][this.held.rot];
    this._updateHeld();
  }

  // Tip what is in hand over a quarter turn: away from the viewer, or (roll)
  // over to the viewer's right.
  tiltHeld(roll = false) {
    if (!this.held) return;
    const v = this.camera.getWorldDirection(new THREE.Vector3());
    let fx = Math.abs(v.x) > Math.abs(v.z) ? Math.sign(v.x) : 0, fz = fx ? 0 : Math.sign(v.z) || -1;
    if (roll) [fx, fz] = [-fz, fx];
    const k = fz > 0 ? TURN.x : fz < 0 ? INV[TURN.x] : fx > 0 ? INV[TURN.z] : TURN.z; // takes "up" to (fx, fz)
    this.held.rot = MUL[k][this.held.rot];
    this._updateHeld();
  }

  deleteHeld() {
    if (!this.held) return;
    const h = this.held;
    this.held = null;
    this.ghost.visible = false;
    this.ghost.clear();
    for (const b of h.bricks) this._destroy(b);
    this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    this._changed();
  }

  // ----------------------------------------------------------------- input

  _setPointer(e) {
    const r = this.dom.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.pointerDirty = true;
    this._setShift(e.shiftKey, e.altKey);
  }

  // Shift takes one brick; Alt takes a brick and everything standing on it.
  _setShift(on, alt = this.alt) {
    if (on === this.shift && alt === this.alt) return;
    this.shift = on;
    this.alt = alt;
    if (this.hover) this._setHover(this.hover);
  }

  _pickMode() {
    return this.shift ? true : this.alt ? 'above' : false;
  }

  _pickAt() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.meshes, false)[0];
    return hit ? hit.object.userData.brick : null;
  }

  _bind() {
    // Capture phase so we can claim the left button before OrbitControls sees it.
    this.dom.addEventListener('pointerdown', (e) => {
      this.buttons = e.buttons;
      this._setPointer(e);
      if (e.button !== 0) return;
      // The eyedropper: this click reads a brick's colour and does nothing else.
      if (this.dropper) {
        const done = this.dropper;
        this.dropper = null;
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hit = this.raycaster.intersectObjects(this.meshes, false)[0];
        this.press = { placed: true };
        done(hit ? hit.object.userData.brick.color : null);
        return;
      }
      if (this.held) {
        this._release();
        this.press = { placed: true };
        return;
      }
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hit = this.raycaster.intersectObjects(this.meshes, false)[0];
      const brick = hit ? hit.object.userData.brick : null;
      if (brick) {
        // Ctrl: hold it by the spot that was clicked, not by its middle.
        this._pickUp(brick, e.shiftKey ? true : e.altKey ? 'above' : false, e.ctrlKey || e.metaKey ? hit.point : null);
        this.press = { x: e.clientX, y: e.clientY, moved: false, picked: true };
      } else {
        this.press = null;
      }
    }, { capture: true });

    window.addEventListener('pointermove', (e) => {
      this.buttons = e.buttons;
      this._setPointer(e);
      if (this.press && this.press.picked && !this.press.moved) {
        if (Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 6) this.press.moved = true;
      }
      if (this.held) this._updateHeld();
    });

    window.addEventListener('pointerup', (e) => {
      this.buttons = e.buttons;
      if (e.button !== 0) return;
      // Press-drag-release drops on release; a plain click keeps carrying.
      if (this.held && this.press && this.press.picked && this.press.moved) this._release();
      this.press = null;
      if (!this.held) this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    });

    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keyup', (e) => {
      if (e.key === 'Shift') this._setShift(false);
      if (e.key === 'Alt') { this._setShift(this.shift, false); e.preventDefault(); } // or the browser's menu takes the keyboard
    });
    window.addEventListener('blur', () => this._setShift(false, false));
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Shift') this._setShift(true);
      if (e.key === 'Alt') { this._setShift(this.shift, true); e.preventDefault(); }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!this.held) return;
      const k = e.key.toLowerCase();
      if (k === 'r' || k === 'e' || k === ' ') { this.rotateHeld(1); e.preventDefault(); }
      else if (k === 'q') this.rotateHeld(-1);
      else if (k === 't') this.tiltHeld(false);
      else if (k === 'g') this.tiltHeld(true);
      else if (k === 'delete' || k === 'backspace') { this.deleteHeld(); e.preventDefault(); }
      else if (k === 'escape') this._cancelHeld();
    });
  }

  // Lights up everything that would come away with the brick under the cursor.
  _setHover(brick) {
    this.hover = brick;
    this.hoverSet = brick ? this._pickSet(brick, this._pickMode()).slice(0, 400) : [];
    while (this.hoverMeshes.length < this.hoverSet.length) {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), this.hoverMat);
      m.matrixAutoUpdate = false;
      m.visible = false;
      this.scene.add(m);
      this.hoverMeshes.push(m);
    }
    this.hoverMeshes.forEach((m, i) => {
      m.visible = i < this.hoverSet.length;
      if (m.visible) m.geometry = this.hoverSet[i].mesh.geometry;
    });
  }

  // ---------------------------------------------------------------- update

  update(dt) {
    this.acc += Math.min(dt, 0.05);
    while (this.acc >= STEP) {
      this.world.step();
      this.acc -= STEP;
    }

    for (const c of this.clumps) {
      if (c.body.isSleeping()) continue;
      const t = c.body.translation();
      if (t.y < -30 || Math.abs(t.x) > 250 || Math.abs(t.z) > 280) {
        // Fell off the desk: hand it back via the tray.
        const p = this._traySlot(Math.floor(Math.random() * 20), 2);
        c.body.setTranslation({ x: p.x, y: p.y + 4, z: p.z }, true);
        c.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        c.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      this._sync(c);
    }
    for (const b of this.built.bricks) {
      if (!b.anim) continue;
      b.anim.t = Math.min(1, b.anim.t + dt / 0.085);
      b.mesh.position.lerpVectors(b.anim.from, b.anim.to, b.anim.t * b.anim.t);
      if (b.anim.t >= 1) b.anim = null;
    }

    const h = this.held;
    if (h) {
      const prev = h.pos.clone();
      h.pos.lerp(h.target, 1 - Math.exp(-dt * 22));
      h.quat.slerp(QUAT[MUL[h.rot][INV[h.a0]]], 1 - Math.exp(-dt * 26));
      for (const [b, rel] of h.rel) {
        b.mesh.position.copy(rel).applyQuaternion(h.quat).add(h.pos);
        b.mesh.quaternion.copy(h.quat).multiply(b.lq);
      }
      if (dt > 0) h.vel.lerp(h.pos.clone().sub(prev).divideScalar(dt), 0.35);
      this.ghostMat.opacity = 0.5 + Math.sin(performance.now() / 180) * 0.12;
      this.dom.style.cursor = 'grabbing';
    } else {
      if (this.pointerDirty && this.buttons === 0) {
        this.pointerDirty = false;
        const brick = this._pickAt();
        if (brick !== this.hover) this._setHover(brick);
      }
      this.hoverSet.forEach((b, i) => {
        const m = this.hoverMeshes[i];
        b.mesh.updateMatrixWorld();
        m.matrix.copy(b.mesh.matrixWorld);
        m.matrixWorld.copy(b.mesh.matrixWorld);
      });
      this.dom.style.cursor = this.dropper ? 'crosshair' : this.hover ? 'grab' : '';
    }
  }

  // ----------------------------------------------------------------- state

  _changed() {
    this.onChange({ total: this.bricks.size, built: this.built.bricks.size });
  }

  getState() {
    const bricks = [], clumps = [];
    const r = (n) => Math.round(n * 1000) / 1000;
    const vec = (p) => [r(p.x), r(p.y), r(p.z)];
    const quat = (q) => [r(q.x), r(q.y), r(q.z), r(q.w)];
    const el = (b) => (b.element ? { e: b.element } : {}); // catalogue element id, where one exists
    const cell = (b) => ({ t: b.type, c: b.color, ...el(b), g: [T(b.gx) / 10, b.gy, T(b.gz) / 10, b.rot] });
    const loose = (list, p, q) => {
      if (list.length === 1) {
        const b = list[0];
        bricks.push({ t: b.type, c: b.color, ...el(b), p: vec(b.mesh.position), q: quat(b.mesh.quaternion) });
      } else {
        clumps.push({ p: vec(p), q: quat(q), b: list.map(cell) });
      }
    };
    for (const b of this.built.bricks) bricks.push(cell(b));
    for (const c of this.clumps) loose([...c.bricks], c.body.translation(), c.body.rotation());
    if (this.held) {
      const h = this.held;
      loose(h.bricks, h.anchor.lp.clone().applyQuaternion(h.quat).negate().add(h.pos), h.quat);
    }
    return { app: 'brickbench', version: 2, layout: 2, savedAt: new Date().toISOString(), bricks, clumps };
  }

  // Throws on files that aren't ours; individual bad bricks are skipped.
  loadState(state) {
    if (!state || state.app !== 'brickbench' || !Array.isArray(state.bricks)) {
      throw new Error('Not a Brickbench creation file');
    }
    const ok = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
    const known = (e) => e && PARTS[e.t] && COLORS[e.c];
    // Version 1 files counted height in plates; the grid is now in quarter plates.
    const ys = (state.version || 1) < 2 ? 4 : 1;
    // Before layout 2 the brick tray was on the right of the mat; carry loose
    // bricks from there over to where it is now.
    const moved = (p) => {
      if ((state.layout || 1) < 2 && p.x > 24 && p.x < 50 && p.z > -11 && p.z < 19) p.x += BRICK_TRAY.x - 37;
      return p;
    };
    let budget = 3000;
    const valid = state.bricks.filter(known).slice(0, budget);
    budget -= valid.length;
    this.clearAll();

    // g is [x, y, z, orientation]: x and z in studs (tenths for bricks on their
    // side), y in ticks, orientation 0-3 upright or 4-23 (see orient.js).
    const cellOf = (e) => ({
      gx: T(e.g[0]) / 10, gy: Math.round(e.g[1] * ys), gz: T(e.g[2]) / 10, rot: THREE.MathUtils.clamp(Math.round(e.g[3]), 0, 23),
    });
    const inRange = (def, g) => g.gy >= 0 && g.gy + frame(def, g.rot).sy <= MAX_LEVEL && Math.abs(g.gx) < 200 && Math.abs(g.gz) < 200;
    const free = (grid, def, g) => frame(def, g.rot).boxes.every(([x0, x1, y0, y1, z0, z1, t]) => !grid
      .blocked(T(g.gx) + x0, T(g.gx) + x1, g.gy + y0, g.gy + y1, T(g.gz) + z0, T(g.gz) + z1, t));
    let stray = 0;
    const toTray = (b) => this._single(b, this._traySlot(stray++, 1), this._randomQuat());

    const built = valid.filter((e) => ok(e.g, 4)).sort((a, b) => a.g[1] - b.g[1]);
    for (const e of built) {
      const b = this._create(e.t, e.c), g = cellOf(e);
      if (inRange(b.def, g) && free(this.built.grid, b.def, g)) this._placeBuilt(b, g.gx, g.gy, g.gz, g.rot, false);
      else toTray(b);
    }
    for (const e of valid) {
      if (ok(e.g, 4)) continue;
      const b = this._create(e.t, e.c);
      if (ok(e.p, 3) && ok(e.q, 4)) {
        const q = new THREE.Quaternion(...e.q);
        if (q.lengthSq() < 1e-6) q.identity();
        this._single(b, moved(new THREE.Vector3(...e.p)), q.normalize());
      } else {
        toTray(b);
      }
    }
    for (const c of Array.isArray(state.clumps) ? state.clumps : []) {
      if (!c || !Array.isArray(c.b) || !ok(c.p, 3) || !ok(c.q, 4)) continue;
      const q = new THREE.Quaternion(...c.q);
      if (q.lengthSq() < 1e-6) q.identity();
      q.normalize();
      const grid = new Grid(), members = [];
      for (const e of c.b) {
        if (!known(e) || !ok(e.g, 4) || budget-- <= 0) continue;
        const b = this._create(e.t, e.c), g = cellOf(e);
        if (Math.abs(g.gx) < 200 && Math.abs(g.gz) < 200 && Math.abs(g.gy) < 2000 && free(grid, b.def, g)) {
          Object.assign(b, g);
          grid.add(b);
          members.push(b);
        } else {
          toTray(b);
        }
      }
      for (const comp of this._components(members)) this._loose(comp, moved(new THREE.Vector3(...c.p)), q);
    }
    this._dropDisconnected();
    this._refreshBuilt();
    this._changed();
  }
}
