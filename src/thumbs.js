import * as THREE from 'three';
import { COLORS } from './constants.js';
import { getPartGeometry } from './partGeometry.js';

// Small renders of each part for the palette, made on demand with a renderer
// of their own and kept as data URLs.
const SIZE = 112;
let renderer, scene, camera, mesh, solid, glass;
const cache = new Map();

function setup() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4540, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-3, 7, 5);
  scene.add(key);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  solid = new THREE.MeshStandardMaterial({ roughness: 0.42 });
  glass = new THREE.MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.4, roughness: 0.1 });
  mesh = new THREE.Mesh(new THREE.BufferGeometry(), solid);
  scene.add(mesh);
}

export function partThumb(def, color) {
  const id = `${def.id}|${color}`;
  if (cache.has(id)) return cache.get(id);
  if (!renderer) setup();
  const geo = getPartGeometry(def);
  const c = COLORS[color];
  solid.color.set(c.hex);
  solid.transparent = !!c.trans;
  solid.opacity = c.trans ? 0.62 : 1;
  solid.needsUpdate = true;
  mesh.geometry = geo;
  mesh.material = def.glass ? [solid, glass] : solid;
  const { center, radius } = geo.boundingSphere;
  camera.position.set(center.x + 62, center.y + 52, center.z + 80);
  camera.lookAt(center);
  const half = radius * 1.04;
  camera.left = -half; camera.right = half; camera.top = half; camera.bottom = -half;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL();
  cache.set(id, url);
  return url;
}
