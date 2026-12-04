import * as THREE from 'three';
import {
  P, PH, TICK, onGrid, BASE_ORIGIN, BASE_TOP, MAX_LEVEL, HOVER_Y, BRICK_TRAY,
  COLORS, STARTER_SET, STARTER_COLORS, elementId,
} from './constants.js';
import { PARTS, CATEGORIES } from './parts.js';
import { getPartGeometry } from './partGeometry.js';
import { plastic, settle } from './plastic.js';

const UP = new THREE.Vector3(0, 1, 0);
const STEP = 1 / 120;
const ORIGIN = new THREE.Vector3(BASE_ORIGIN.x, BASE_TOP, BASE_ORIGIN.z);
const IDENTITY = new THREE.Quaternion();
const key2 = (x, z) => `${x},${z}`;
const key3 = (x, y, z) => `${x},${y},${z}`;
const RIGID = /^t[A-Z]|hinges|baseplates/; // parts that have to stay dead square
const JQ = new THREE.Quaternion(), JE = new THREE.Euler();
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

// Occupancy and connection points for one rigid set of bricks. Space is kept
// as vertical intervals per stud column; studs and the sockets that take them
// are looked up by exact position.
class Grid {
  constructor() {
    this.cols = new Map();
    this.studs = new Map();
    this.socks = new Map();
  }

  add(b) {
    const f = b.def.r[b.rot];
    for (const [i, j, y0, y1, t] of f.cols) {
      const k = key2(b.gx + i, b.gz + j);
      let a = this.cols.get(k);
      if (!a) this.cols.set(k, (a = []));
      a.push({ y0: b.gy + y0, y1: b.gy + y1, t, b });
    }
    for (const [i, j, y] of f.studs) this.studs.set(key3(b.gx + i, b.gy + y, b.gz + j), b);
    for (const [i, j, y] of f.socks) this.socks.set(key3(b.gx + i, b.gy + y, b.gz + j), b);
  }

  remove(b) {
    const f = b.def.r[b.rot];
    for (const [i, j] of f.cols) {
      const k = key2(b.gx + i, b.gz + j);
      const a = this.cols.get(k);
      if (!a) continue;
      const rest = a.filter((e) => e.b !== b);
      if (rest.length) this.cols.set(k, rest);
      else this.cols.delete(k);
    }
    for (const [i, j, y] of f.studs) {
      const k = key3(b.gx + i, b.gy + y, b.gz + j);
      if (this.studs.get(k) === b) this.studs.delete(k);
    }
    for (const [i, j, y] of f.socks) {
      const k = key3(b.gx + i, b.gy + y, b.gz + j);
      if (this.socks.get(k) === b) this.socks.delete(k);
    }
  }

  blocked(x, z, y0, y1, t) {
    const a = this.cols.get(key2(x, z));
    if (!a) return false;
    for (const e of a) if (e.y0 < y1 && y0 < e.y1 && !threads(t, e.t)) return true;
    return false;
  }

  // Calls fn for each brick that a rod or hole in this span is threaded with.
  threaded(x, z, y0, y1, t, fn) {
    if (t === 's') return false;
    const a = this.cols.get(key2(x, z));
    if (!a) return false;
    let any = false;
    for (const e of a) {
      if (e.y0 < y1 && y0 < e.y1 && threads(t, e.t)) {
        any = true;
        if (fn) fn(e.b);
      }
    }
    return any;
  }

  inHole(x, z, y) {
    const a = this.cols.get(key2(x, z));
    return !!a && a.some((e) => e.t === 'h' && e.y0 <= y && y < e.y1);
  }

  neighbours(b, fn) {
    const f = b.def.r[b.rot];
    for (const [i, j, y] of f.studs) {
      const o = this.socks.get(key3(b.gx + i, b.gy + y, b.gz + j));
      if (o && o !== b) fn(o);
    }
    for (const [i, j, y] of f.socks) {
      const o = this.studs.get(key3(b.gx + i, b.gy + y, b.gz + j));
      if (o && o !== b) fn(o);
    }
    for (const [i, j, y0, y1, t] of f.cols) {
      this.threaded(b.gx + i, b.gz + j, b.gy + y0, b.gy + y1, t, (o) => { if (o !== b) fn(o); });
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
    const f = b.def.r[b.rot];
    b.lp.set((b.gx + f.fw / 2) * P, b.gy * TICK, (b.gz + f.fd / 2) * P);
    yawQuat(b.rot, b.lq);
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
          .setTranslation(b.lp.x, b.lp.y + c.hy, b.lp.z)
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

  // Take every assembly apart and send its bricks back to the tray.
  clearBuild() {
    this._cancelHeld();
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

  // Lay the loose bricks in the tray out in rows: by kind, then size, then
  // colour. Identical parts are piled up, only as high as it takes for
  // everything to fit. Returns how many were sorted, or -1 if they cannot fit.
  sortTray() {
    this._cancelHeld();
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
      const f = b.def.r[rot];
      let s = (Math.imul(gx + 131, 73856093) ^ Math.imul(gy + 17, 19349663) ^ Math.imul(gz + 257, 83492791) ^ Math.imul(b.type.length * 31 + b.type.charCodeAt(b.type.length - 1), 2654435761)) >>> 0;
      const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const j = settle((f.fw * P) / 2, (f.fd * P) / 2, b.def.h * PH, 0.008, rnd, { free: b.def.cat === 'tiles' });
      pos.x += j.dx; pos.y += j.dy; pos.z += j.dz;
      b.mesh.quaternion.premultiply(JQ.setFromEuler(JE.set(j.tx, j.yaw, j.tz)));
    }
    if (animate) b.anim = { from: b.mesh.position.clone(), to: pos, t: 0 };
    else { b.anim = null; b.mesh.position.copy(pos); }
  }

  // Pressed onto the mat's own grid.
  _grounded(b) {
    if (b.gy > 0) return false;
    for (const [i, j, y] of b.def.r[b.rot].socks) {
      const x = b.gx + i, z = b.gz + j;
      if (b.gy + y === 0 && onGrid(x, z)) return true;
    }
    return false;
  }

  // Every built brick still joined to the mat when `skip` is taken away.
  _anchored(skip) {
    const seen = new Set(), queue = [];
    for (const b of this.built.bricks) if (b !== skip && this._grounded(b)) { seen.add(b); queue.push(b); }
    while (queue.length) {
      this.built.grid.neighbours(queue.pop(), (o) => {
        if (o !== skip && !seen.has(o)) { seen.add(o); queue.push(o); }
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

  // What comes away when a brick is picked: the brick plus everything that
  // only it was holding up, or the whole of a loose assembly. `single` takes
  // just the one brick.
  _pickSet(brick, single) {
    if (brick.state === 'built') {
      if (single) return [brick];
      const keep = this._anchored(brick);
      const out = [brick];
      for (const b of this.built.bricks) if (b !== brick && !keep.has(b)) out.push(b);
      return out;
    }
    return single || !brick.clump ? [brick] : [...brick.clump.bricks];
  }

  _pickUp(brick, single) {
    const set = this._pickSet(brick, single);
    const quat = new THREE.Quaternion();
    let rot = brick.rot;
    brick.mesh.updateMatrixWorld();
    const pos = brick.mesh.position.clone();
    if (brick.state === 'built') {
      for (const b of set) this._detach(b);
      this._dropDisconnected();
      this._refreshBuilt();
    } else {
      const clump = brick.clump;
      const t = clump.body.translation(), r = clump.body.rotation(), v = clump.body.linvel();
      quat.set(r.x, r.y, r.z, r.w);
      const rest = [...clump.bricks].filter((b) => !set.includes(b));
      this._dissolve(clump);
      for (const comp of this._components(rest)) this._loose(comp, t, quat, v);
      const xAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(brick.mesh.quaternion);
      rot = mod4(Math.round(Math.atan2(-xAxis.z, xAxis.x) / (Math.PI / 2)));
    }
    const rel = new Map();
    for (const b of set) {
      b.state = 'held';
      b.anim = null;
      rel.set(b, b.lp.clone().sub(brick.lp));
    }
    this._wakeAll();
    this.held = {
      anchor: brick, bricks: set, rel, a0: brick.rot, rot, snap: null, shapes: {},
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
        if (!this.edgeCache.has(b.type)) this.edgeCache.set(b.type, new THREE.EdgesGeometry(b.mesh.geometry, 40));
        const line = new THREE.LineSegments(this.edgeCache.get(b.type), this.ghostLine);
        line.renderOrder = 3;
        g.add(line);
      }
      this.ghost.add(g);
      h.ghosts.set(b, g);
    }
  }

  // The held set laid out for a given facing of the anchor brick: where each
  // member sits relative to the anchor's corner, and everything it occupies.
  _shape(rot) {
    const h = this.held;
    if (h.shapes[rot]) return h.shapes[rot];
    const k = mod4(rot - h.a0);
    const A = h.anchor, fa0 = A.def.r[h.a0], fa = A.def.r[rot];
    const c0x = 2 * A.gx + fa0.fw, c0z = 2 * A.gz + fa0.fd;
    const s = { members: [], cols: [], studs: [], socks: [], minY: Infinity, maxY: -Infinity, fw: fa.fw, fd: fa.fd };
    for (const m of h.bricks) {
      const f0 = m.def.r[m.rot];
      let ox = 2 * m.gx + f0.fw - c0x, oz = 2 * m.gz + f0.fd - c0z;
      for (let i = 0; i < k; i++) [ox, oz] = [oz, -ox];
      const mrot = (m.rot + k) % 4, f = m.def.r[mrot];
      const dx = (fa.fw + ox - f.fw) / 2, dz = (fa.fd + oz - f.fd) / 2, dy = m.gy - A.gy;
      s.members.push({ b: m, dx, dy, dz, rot: mrot });
      for (const [i, j, y0, y1, t] of f.cols) {
        s.cols.push([dx + i, dz + j, dy + y0, dy + y1, t]);
        s.minY = Math.min(s.minY, dy + y0);
        s.maxY = Math.max(s.maxY, dy + y1);
      }
      for (const [i, j, y] of f.studs) s.studs.push([dx + i, dy + y, dz + j]);
      for (const [i, j, y] of f.socks) s.socks.push([dx + i, dy + y, dz + j]);
    }
    h.shapes[rot] = s;
    return s;
  }

  _fits(s, gx, gy, gz) {
    if (gy + s.minY < 0 || gy + s.maxY > MAX_LEVEL) return false;
    const g = this.built.grid;
    for (const [dx, dz, y0, y1, t] of s.cols) if (g.blocked(gx + dx, gz + dz, gy + y0, gy + y1, t)) return false;
    return true;
  }

  // Held by studs: on the mat, on built studs, or under built sockets.
  _studJoin(s, gx, gy, gz) {
    const g = this.built.grid;
    for (const [dx, dy, dz] of s.socks) {
      const x = gx + dx, y = gy + dy, z = gz + dz;
      if (y === 0 && onGrid(x, z)) return true;
      if (g.studs.has(key3(x, y, z))) return true;
    }
    for (const [dx, dy, dz] of s.studs) if (g.socks.has(key3(gx + dx, gy + dy, gz + dz))) return true;
    return false;
  }

  // Held by a pin or axle running through a hole.
  _threadJoin(s, gx, gy, gz) {
    const g = this.built.grid;
    for (const [dx, dz, y0, y1, t] of s.cols) if (g.threaded(gx + dx, gz + dz, gy + y0, gy + y1, t)) return true;
    return false;
  }

  _computeSnap(hit) {
    const h = this.held;
    const s = this._shape(h.rot);
    const { fw, fd } = s;
    const n = hit.face.normal.clone().applyQuaternion(hit.object.quaternion);
    const target = hit.object.userData.brick;
    let side = false;
    if (target && Math.abs(n.y) < 0.5) {
      const top = target.mesh.position.y + target.def.H * TICK;
      side = hit.point.y < top - 1e-3; // above that it's the side of a stud
    }
    const px = hit.point.x + n.x * 0.02, py = hit.point.y + n.y * 0.02, pz = hit.point.z + n.z * 0.02;
    const lx = (px - BASE_ORIGIN.x) / P, lz = (pz - BASE_ORIGIN.z) / P;
    let gx = Math.round(lx - fw / 2), gz = Math.round(lz - fd / 2);
    if (side) {
      // Hug the face being pointed at rather than centring into it.
      if (n.x > 0.5) gx = Math.floor(lx);
      else if (n.x < -0.5) gx = Math.floor(lx) - fw + 1;
      if (n.z > 0.5) gz = Math.floor(lz);
      else if (n.z < -0.5) gz = Math.floor(lz) - fd + 1;
    }
    let gy = (target ? Math.max(0, Math.floor((py - BASE_TOP) / TICK + 0.05)) : 0) - s.minY;
    while (!this._fits(s, gx, gy, gz)) {
      if (++gy > MAX_LEVEL) return null;
    }
    const def = h.anchor.def;
    if (def.kind === 'rod' && h.bricks.length === 1) {
      // A pin or axle slides down through holes until it is home.
      const g = this.built.grid;
      let sunk = 0;
      while (sunk < def.insert && g.inHole(gx, gz, gy - 1) && this._fits(s, gx, gy - 1, gz)) { gy--; sunk++; }
      if (!this._threadJoin(s, gx, gy, gz)) return null;
    } else {
      // Settle downward until studs bite or something is in the way.
      while (!this._studJoin(s, gx, gy, gz) && this._fits(s, gx, gy - 1, gz)) gy--;
      if (!this._studJoin(s, gx, gy, gz) && !this._threadJoin(s, gx, gy, gz)) return null;
    }
    return { gx, gy, gz };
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
        const f = m.b.def.r[m.rot], g = h.ghosts.get(m.b);
        g.position.set(
          ORIGIN.x + (h.snap.gx + m.dx + f.fw / 2) * P,
          ORIGIN.y + (h.snap.gy + m.dy) * TICK,
          ORIGIN.z + (h.snap.gz + m.dz + f.fd / 2) * P,
        );
        yawQuat(m.rot, g.quaternion);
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
        p.y -= Math.min(0, this._shape(h.rot).minY) * TICK;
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
      for (const m of s.members) this._placeBuilt(m.b, h.snap.gx + m.dx, h.snap.gy + m.dy, h.snap.gz + m.dz, m.rot, true);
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
    this.held.rot = mod4(this.held.rot + dir);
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
    this._setShift(e.shiftKey);
  }

  _setShift(on) {
    if (on === this.shift) return;
    this.shift = on;
    if (this.hover) this._setHover(this.hover);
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
      if (this.held) {
        this._release();
        this.press = { placed: true };
        return;
      }
      const brick = this._pickAt();
      if (brick) {
        this._pickUp(brick, e.shiftKey);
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

    window.addEventListener('keyup', (e) => { if (e.key === 'Shift') this._setShift(false); });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Shift') this._setShift(true);
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!this.held) return;
      const k = e.key.toLowerCase();
      if (k === 'r' || k === 'e' || k === ' ') { this.rotateHeld(1); e.preventDefault(); }
      else if (k === 'q') this.rotateHeld(-1);
      else if (k === 'delete' || k === 'backspace') { this.deleteHeld(); e.preventDefault(); }
      else if (k === 'escape') this._cancelHeld();
    });
  }

  // Lights up everything that would come away with the brick under the cursor.
  _setHover(brick) {
    this.hover = brick;
    this.hoverSet = brick ? this._pickSet(brick, this.shift).slice(0, 400) : [];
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
      h.quat.slerp(yawQuat(mod4(h.rot - h.a0)), 1 - Math.exp(-dt * 26));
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
      this.dom.style.cursor = this.hover ? 'grab' : '';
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
    const cell = (b) => ({ t: b.type, c: b.color, ...el(b), g: [b.gx, b.gy, b.gz, b.rot] });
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

    const cellOf = (e) => ({
      gx: Math.round(e.g[0]), gy: Math.round(e.g[1] * ys), gz: Math.round(e.g[2]), rot: mod4(Math.round(e.g[3])),
    });
    const inRange = (def, g) => g.gy >= 0 && g.gy + def.H <= MAX_LEVEL && Math.abs(g.gx) < 200 && Math.abs(g.gz) < 200;
    const free = (grid, def, g) => def.r[g.rot].cols
      .every(([i, j, y0, y1, t]) => !grid.blocked(g.gx + i, g.gz + j, g.gy + y0, g.gy + y1, t));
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
