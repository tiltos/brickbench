import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

// Photographic assets (CC0, from Poly Haven) live in public/assets.
THREE.Cache.enabled = true;
const ASSETS = `${import.meta.env.BASE_URL}assets/`;
const texLoader = new THREE.TextureLoader();
const hdrLoader = new RGBELoader();

export function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

// Small scene-building toolkit. Everything a theme creates goes into one
// group so the whole workshop can be swapped out and disposed in one go.
export function makeKit(seed = 4) {
  const group = new THREE.Group();
  const colliders = [];
  const rnd = seeded(seed);

  const solid = (x, y, z, w, h, d) => colliders.push({ x, y, z, hx: w / 2, hy: h / 2, hz: d / 2 });

  const add = (geo, mat, x = 0, y = 0, z = 0, { cast = true, receive = true, parent = group } = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  };
  const box = (w, h, d, mat, x, y, z, opts) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, opts);
  const cyl = (rt, rb, h, mat, x, y, z, seg = 28, opts) =>
    add(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, opts);
  // A flat panel. `face` is the direction its front points.
  const plane = (w, h, mat, x, y, z, face = '+z', opts = { cast: false }) => {
    const m = add(new THREE.PlaneGeometry(w, h), mat, x, y, z, opts);
    if (face === '-z') m.rotation.y = Math.PI;
    else if (face === '+x') m.rotation.y = Math.PI / 2;
    else if (face === '-x') m.rotation.y = -Math.PI / 2;
    else if (face === '+y') m.rotation.x = -Math.PI / 2;
    else if (face === '-y') m.rotation.x = Math.PI / 2;
    return m;
  };
  const rod = (a, b, r, mat, seg = 12, opts) => {
    const dir = b.clone().sub(a);
    const m = add(new THREE.CylinderGeometry(r, r, dir.length(), seg), mat, 0, 0, 0, opts);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return m;
  };
  // Unlit, HDR-bright surface (screens, neon, sky panels).
  const glow = (color, strength = 1, map = null, extra = {}) => {
    const m = new THREE.MeshBasicMaterial({ color, map, toneMapped: false, ...extra });
    m.color.multiplyScalar(strength);
    return m;
  };
  const std = (color, roughness = 0.7, metalness = 0, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

  // ---- photographic upgrades -------------------------------------------
  // Materials are created with flat colours and upgraded in place once their
  // photo maps arrive, so a missing file only costs detail, never the scene.
  const pending = [];
  let dead = false;

  const photo = (mat, id, { repeat = [1, 1], roughness = 1, normalScale = 1 } = {}) => {
    const load = (file, srgb) => new Promise((resolve) => {
      texLoader.load(`${ASSETS}tex/${id}/${file}.jpg`, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeat[0], repeat[1]);
        t.anisotropy = 8;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        resolve(t);
      }, undefined, () => resolve(null));
    });
    pending.push(Promise.all([load('diff', true), load('nor', false), load('rough', false)]).then((maps) => {
      if (dead) { maps.forEach((t) => t && t.dispose()); return; }
      const [diff, nor, rough] = maps;
      if (diff) mat.map = diff;
      // Unlit (baked) materials only take the colour map.
      if (nor && mat.normalScale) { mat.normalMap = nor; mat.normalScale.setScalar(normalScale); } else if (nor) nor.dispose();
      if (rough && 'roughnessMap' in mat) { mat.roughnessMap = rough; mat.roughness = roughness; } else if (rough) rough.dispose();
      mat.needsUpdate = true;
    }));
    return mat;
  };

  // Photographic sky on a huge inward-facing sphere. `sunDir` turns the dome
  // so the brightest point of the photo lines up with the scene's sun.
  const sky = (id, { tint = '#ffffff', strength = 1, sunDir = null, radius = 90000 } = {}) => {
    const mat = new THREE.MeshBasicMaterial({ color: tint, side: THREE.BackSide, fog: false, depthWrite: false });
    const base = mat.color.clone();
    const dome = add(new THREE.SphereGeometry(radius, 64, 32), mat, 0, 0, 0, { cast: false, receive: false });
    dome.renderOrder = -10;
    pending.push(new Promise((resolve) => {
      hdrLoader.load(`${ASSETS}hdr/${id}.hdr`, (t) => {
        if (dead) { t.dispose(); resolve(); return; }
        t.mapping = THREE.UVMapping;
        t.wrapS = THREE.RepeatWrapping;
        t.magFilter = t.minFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        if (sunDir) {
          // Half-float bit patterns sort like their values, so the raw maximum
          // of the red channel is the sun.
          const d = t.image.data, w = t.image.width;
          let best = 0, at = 0;
          for (let i = 0; i < d.length; i += 4) if (d[i] > best) { best = d[i]; at = i / 4; }
          const u = ((at % w) + 0.5) / w;
          // SphereGeometry puts u at azimuth atan2(z, -x) = 2*pi*u.
          dome.rotation.y = u * Math.PI * 2 - Math.atan2(sunDir.z, -sunDir.x);
        }
        mat.map = t;
        mat.color.copy(base).multiplyScalar(strength);
        mat.needsUpdate = true;
        resolve();
      }, undefined, () => resolve());
    }));
    return dome;
  };

  return {
    group, colliders, rnd, solid, add, box, cyl, plane, rod, glow, std, photo, sky,
    // Resolves when every photo map has arrived (or failed), so reflections can be re-baked.
    // Loaders can queue more work as they finish, so wait until the list stops growing.
    ready: async () => {
      let n;
      do { n = pending.length; await Promise.all(pending); } while (pending.length !== n);
    },
    track: (promise) => { pending.push(promise); return promise; },
    dead: () => dead,
    dispose: () => { dead = true; },
  };
}

export function shadowSpot(light, { size = 2048, near = 6, far = 220, bias = -0.0004 } = {}) {
  light.castShadow = true;
  light.shadow.mapSize.set(size, size);
  light.shadow.camera.near = near;
  light.shadow.camera.far = far;
  light.shadow.bias = bias;
  light.shadow.normalBias = 0.04;
  return light;
}

// Directional light whose shadow frustum hugs the bench.
export function benchSun(color, intensity, dir, { size = 4096, dist = 140, half = [92, 62], far = 320 } = {}) {
  const sun = new THREE.DirectionalLight(color, intensity);
  const d = new THREE.Vector3().copy(dir).normalize();
  sun.position.set(0, 0, 2).addScaledVector(d, dist);
  sun.target.position.set(0, 0, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(size, size);
  const sc = sun.shadow.camera;
  sc.left = -half[0]; sc.right = half[0]; sc.top = half[1]; sc.bottom = -half[1];
  sc.near = 10; sc.far = far;
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.03;
  return sun;
}

export function disposeTree(root) {
  const seen = new Set();
  const visit = (o, fn) => {
    // Objects flagged `keep` are reused by the next build of the same theme.
    if (o.userData.keep) return;
    fn(o);
    for (const c of o.children) visit(c, fn);
  };
  visit(root, (o) => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      for (const v of Object.values(m)) if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); }
      if (m.uniforms) {
        for (const u of Object.values(m.uniforms)) if (u.value && u.value.isTexture) u.value.dispose();
      }
      m.dispose();
    }
    if (o.customDepthMaterial) o.customDepthMaterial.dispose();
    if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose();
    if (o.isInstancedMesh) o.dispose();
  });
}
