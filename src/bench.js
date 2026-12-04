import * as THREE from 'three';
import {
  DESK, MAT_T, MAT, GRID, BASE_ORIGIN, P, BRICK_TRAY, SORT_TRAY,
} from './constants.js';
import { woodTexture, matTexture } from './textures.js';

// The parts of the workbench that never change with the theme: the desk top's
// collision slab, the working mat and the two trays.
export function buildBench(scene) {
  const colliders = [];
  const solid = (x, y, z, w, h, d) => colliders.push({ x, y, z, hx: w / 2, hy: h / 2, hz: d / 2 });
  const box = (w, h, d, mat, x, y, z, cast = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };

  solid(0, -DESK.t / 2, 0, DESK.w, DESK.t, DESK.d);

  const matMat = new THREE.MeshStandardMaterial({ roughness: 0.78 });
  box(MAT.w, MAT_T, MAT.d, matMat, MAT.x, MAT_T / 2, MAT.z, false);
  solid(MAT.x, MAT_T / 2, MAT.z, MAT.w, MAT_T, MAT.d);
  let matColor = null;
  const setMat = (color = '#1f5a47') => {
    if (color === matColor) return;
    matColor = color;
    if (matMat.map) matMat.map.dispose();
    matMat.map = matTexture(MAT.w, MAT.d, color, {
      x: BASE_ORIGIN.x + GRID.x0 * P - (MAT.x - MAT.w / 2),
      z: BASE_ORIGIN.z + GRID.z0 * P - (MAT.z - MAT.d / 2),
      nx: GRID.x1 - GRID.x0, nz: GRID.z1 - GRID.z0, pitch: P,
    });
    matMat.needsUpdate = true;
  };
  setMat();

  // What the pointer hits when building: the part of the mat that has a grid.
  const gw = (GRID.x1 - GRID.x0) * P, gd = (GRID.z1 - GRID.z0) * P;
  const baseRay = new THREE.Mesh(
    new THREE.BoxGeometry(gw, MAT_T, gd),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  baseRay.position.set(BASE_ORIGIN.x + GRID.x0 * P + gw / 2, MAT_T / 2, BASE_ORIGIN.z + GRID.z0 * P + gd / 2);
  scene.add(baseRay);

  const plyTex = woodTexture({ w: 1024, h: 512, base: '#d9bf95', dark: '150,110,70', seed: 19, contrast: 0.7 });
  const trayMat = new THREE.MeshStandardMaterial({ map: plyTex, roughness: 0.7 });
  const tray = ({ x, z, w, d, h, cols = 1, rows = 1, ramp = 0, lip = h }) => {
    const t = 0.6, ft = 0.4;
    box(w, ft, d, trayMat, x, ft / 2, z);
    solid(x, ft / 2, z, w, ft, d);
    const walls = [
      [x, z - d / 2 + t / 2, w, t], [x, z + d / 2 - t / 2, w, t, lip],
      [x - w / 2 + t / 2, z, t, d - 2 * t], [x + w / 2 - t / 2, z, t, d - 2 * t],
    ];
    for (let i = 1; i < cols; i++) walls.push([x - w / 2 + (w * i) / cols, z, 0.4, d - 2 * t]);
    for (let j = 1; j < rows; j++) walls.push([x, z - d / 2 + (d * j) / rows, w - 2 * t, 0.4]);
    for (const [wx, wz, ww, wd, wh = h] of walls) {
      box(ww, wh, wd, trayMat, wx, wh / 2, wz);
      solid(wx, wh / 2, wz, ww, wh, wd);
    }
    if (ramp) {
      // The floor climbs to the top of the front lip, so bricks at the front
      // lie on a slope facing the viewer instead of hiding behind the wall.
      const zf = z + d / 2 - t, rise = lip - ft, len = Math.hypot(ramp, rise), a = Math.atan2(rise, ramp);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * t, len), trayMat);
      face.rotation.x = -(Math.PI / 2 + a);
      face.position.set(x, ft + rise / 2, zf - ramp / 2);
      face.receiveShadow = true;
      scene.add(face);
      const th = 0.4; // collider slab lying just under the slope
      colliders.push({
        x, y: ft + rise / 2 - (Math.cos(a) * th) / 2, z: zf - ramp / 2 + (Math.sin(a) * th) / 2,
        hx: w / 2 - t, hy: th / 2, hz: len / 2, rx: -a,
      });
    }
  };
  tray(BRICK_TRAY);
  tray(SORT_TRAY);

  return {
    colliders, baseRay, setMat,
    // Themes restain the trays to suit the room.
    setTray({ color = '#ffffff', roughness = 0.7, metalness = 0 } = {}) {
      trayMat.color.set(color);
      trayMat.roughness = roughness;
      trayMat.metalness = metalness;
    },
  };
}
