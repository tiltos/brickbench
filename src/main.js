import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildBench } from './bench.js';
import { THEMES, DEFAULT_THEME, RETIRED } from './themes/index.js';
import { disposeTree } from './themes/kit.js';
import { Game } from './game.js';
import { MAT } from './constants.js';
import { Sfx } from './audio.js';
import { initUI } from './ui.js';
import { getAutosave, setAutosave, getThemeId, setThemeId, getPref, setPref } from './storage.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// ?preview=<theme> opens a look-only session: it shows the saved bench in that
// workshop but never writes the autosave or the theme choice back.
const preview = new URLSearchParams(location.search).get('preview');

async function start() {
  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const pixelRatio = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  RectAreaLightUniformsLib.init();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1b1612');
  const pmrem = new THREE.PMREMGenerator(renderer);

  // The far plane has to reach a city skyline and the far shore of a lake.
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 1, 120000);
  camera.position.set(0, 34.5, 50); // close in over the mat, which about fills the width

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 3, 6.5);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.minDistance = 5;
  controls.maxDistance = 150;
  // Past the horizon the orbit turns into an upward tilt (see the render loop).
  controls.maxPolarAngle = Math.PI * 0.82;
  controls.zoomToCursor = true;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };

  // Swinging the view: back to where it starts, or round to the far side of
  // the mat. The camera travels around the point it looks at; touching the
  // view by hand takes over at once.
  const HOME = { target: controls.target.clone(), offset: camera.position.clone().sub(controls.target) };
  let swing = null;
  const swingTo = (target, offset) => {
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const to = new THREE.Spherical().setFromVector3(offset);
    to.theta = from.theta + Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta)); // the short way round
    swing = { t: 0, from, to, t0: controls.target.clone(), t1: target.clone() };
  };
  const view = {
    reset: () => swingTo(HOME.target, HOME.offset),
    flip: () => {
      // Half a turn about the middle of the mat, wherever the view has wandered to.
      const here = swing ? swing.t1 : controls.target;
      const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      const to = swing ? swing.to.clone() : from.clone();
      to.theta += Math.PI;
      const target = new THREE.Vector3(2 * MAT.x - here.x, here.y, 2 * MAT.z - here.z);
      swing = { t: 0, from, to, t0: controls.target.clone(), t1: target };
    },
  };
  canvas.addEventListener('pointerdown', () => { swing = null; });
  canvas.addEventListener('wheel', () => { swing = null; }, { passive: true });

  // ---------- post-processing: multisampled HDR target, bloom, tone mapping ----------
  const size = () => [Math.round(window.innerWidth * pixelRatio), Math.round(window.innerHeight * pixelRatio)];
  const [pw, ph] = size();
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(pw, ph, {
    type: THREE.HalfFloatType, samples: 4, stencilBuffer: true, // stencil: see-through bricks (game.js)
    // Only the colour is read back by later passes. Resolving the multisampled
    // depth and stencil after every pass costs far more than the frame itself.
    resolveDepthBuffer: false, resolveStencilBuffer: false,
  }));
  composer.addPass(new RenderPass(scene, camera));
  // Contact shading: the dark seams between bricks and under their edges.
  const ao = new GTAOPass(scene, camera, pw, ph);
  ao.blendIntensity = 1;
  ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12, screenSpaceRadius: false });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  // Glass, skies, glows, leaf cards and the placement ghost cast no contact shade.
  ao.overrideVisibility = function () {
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      cache.set(o, o.visible);
      const m = o.material;
      if (o.isPoints || o.isLine || o.isSprite || (m && !Array.isArray(m) && (m.depthWrite === false || m.visible === false || m.alphaTest > 0) && !m.userData.solid)) o.visible = false;
    });
  };
  ao.enabled = new URLSearchParams(location.search).get('ao') !== '0';
  composer.addPass(ao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(pw, ph), 0.1, 0.5, 1.1);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const bench = buildBench(scene);

  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -520, z: 0 });
  world.timestep = 1 / 120;
  const addCollider = (c) => world.createCollider(
    RAPIER.ColliderDesc.cuboid(c.hx, c.hy, c.hz).setTranslation(c.x, c.y, c.z)
      .setRotation({ x: Math.sin((c.rx || 0) / 2), y: 0, z: 0, w: Math.cos((c.rx || 0) / 2) }) // rx: tilt about x
      .setFriction(0.7),
  );
  bench.colliders.forEach(addCollider);

  const sfx = new Sfx();
  let ui = null;
  let saveTimer = 0;
  const autosave = () => { if (!preview) setAutosave(game.getState()); };
  const game = new Game({
    scene, camera, dom: canvas, controls, RAPIER, world, room: bench, sfx,
    onChange: (stats) => {
      if (ui) ui.setStats(stats);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(autosave, 1500);
    },
  });

  // ---------- themes ----------
  let theme = null;
  let themeId = null;
  let themeColliders = [];
  let envRT = null;
  let switching = false;
  // The mat follows the workshop unless a colour has been picked by hand.
  let matChoice = /^#[0-9a-f]{6}$/i.test(getPref('mat') || '') ? getPref('mat') : null;

  const bakeEnvironment = () => {
    const old = envRT;
    // Capture reflections from the workshop itself, from just above the desk.
    scene.environment = null;
    scene.position.y = -16;
    scene.updateMatrixWorld(true);
    envRT = pmrem.fromScene(scene, 0.02, 1, 120000);
    scene.position.y = 0;
    scene.updateMatrixWorld(true);
    scene.environment = envRT.texture;
    scene.environmentIntensity = theme.envIntensity;
    if (old) old.dispose();
  };

  const applyTheme = (id) => {
    if (theme) {
      scene.remove(theme.group);
      disposeTree(theme.group);
      if (theme.dispose) theme.dispose();
      for (const c of themeColliders) world.removeCollider(c, true);
      // Cleared before building, so a failed build can't tear the old theme down twice.
      theme = null;
      themeColliders = [];
    }
    id = RETIRED[id] || id;
    themeId = Object.hasOwn(THEMES, id) ? id : DEFAULT_THEME;
    theme = THEMES[themeId].build({ renderer });
    scene.add(theme.group);
    themeColliders = theme.colliders.map(addCollider);
    scene.background = theme.background;
    scene.fog = theme.fog || null;
    renderer.toneMappingExposure = theme.exposure;
    bloom.strength = theme.bloom.strength;
    bloom.radius = theme.bloom.radius;
    bloom.threshold = theme.bloom.threshold;
    bench.setTray(theme.tray);
    bench.setMat(matChoice || theme.mat);
    document.documentElement.style.setProperty('--vignette', theme.vignette);
    // Put animated parts in place before reflections are captured.
    if (theme.update) theme.update(0, 0, camera);
    bakeEnvironment();
    game._wakeAll();
    // Photo textures and skies stream in after the build; refresh reflections once they land.
    const built = theme;
    if (built.ready) built.ready.then(() => { if (theme === built) bakeEnvironment(); });
  };

  const setTheme = async (id) => {
    if (switching || id === themeId) return;
    switching = true;
    document.body.classList.add('theme-switching');
    await nextFrame();
    await new Promise((r) => setTimeout(r, 230));
    try {
      applyTheme(id);
      if (!preview) setThemeId(themeId);
    } finally {
      await nextFrame();
      document.body.classList.remove('theme-switching');
      switching = false;
    }
  };

  applyTheme(preview || getThemeId() || DEFAULT_THEME);

  ui = initUI({
    game, sfx, view,
    themes: {
      list: Object.entries(THEMES).map(([id, t]) => ({ id, label: t.label })),
      current: () => themeId,
      pick: setTheme,
    },
    mat: {
      color: () => matChoice || theme.mat,
      custom: () => !!matChoice,
      set: (hex) => {
        matChoice = hex || null;
        if (!preview) setPref('mat', matChoice);
        bench.setMat(matChoice || theme.mat);
        bakeEnvironment();
      },
    },
  });

  const saved = getAutosave();
  let restored = false;
  if (saved) {
    try {
      game.loadState(saved);
      restored = game.bricks.size > 0;
    } catch {
      restored = false;
    }
  }
  if (!restored) game.reset();

  document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });
  window.addEventListener('pagehide', autosave);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    const [w, h] = size();
    composer.setSize(w, h);
  });

  const MIN_CAM_Y = 5;
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    game.update(dt);
    if (swing) {
      swing.t = Math.min(1, swing.t + dt / 0.55);
      const k = swing.t * swing.t * (3 - 2 * swing.t), mix = (a, b) => a + (b - a) * k;
      controls.target.lerpVectors(swing.t0, swing.t1, k);
      camera.position.setFromSpherical(new THREE.Spherical(mix(swing.from.radius, swing.to.radius), mix(swing.from.phi, swing.to.phi), mix(swing.from.theta, swing.to.theta))).add(controls.target);
      if (swing.t >= 1) swing = null;
    }
    controls.update();
    // Keep the view anchored around the desk.
    const t = controls.target;
    t.x = THREE.MathUtils.clamp(t.x, -80, 80);
    t.z = THREE.MathUtils.clamp(t.z, -34, 44);
    // Tilting up: the camera never dips below the desk top. Once it gets there
    // it stays put and the point it looks at rises instead, so the view pitches
    // up towards the ceiling or the sky.
    if (camera.position.y < MIN_CAM_Y) {
      const lift = MIN_CAM_Y - camera.position.y;
      camera.position.y += lift;
      t.y += lift;
    } else if (t.y > 45 && camera.position.y > t.y) {
      // Looking down again: let the pivot settle back onto the bench.
      t.y += (45 - t.y) * Math.min(1, dt * 4);
    }
    t.y = THREE.MathUtils.clamp(t.y, 0, 400);
    if (theme && theme.update) theme.update(dt, clock.elapsedTime, camera);
    composer.render(dt);
  });

  document.getElementById('loading').classList.add('done');
  window.__bb = { game, scene, camera, renderer, controls, world, setTheme, bloom, ao, composer, get theme() { return theme; } };
}

start().catch((err) => {
  console.error(err);
  const card = document.querySelector('.loading-card');
  card.classList.add('error');
  card.querySelector('p').textContent = `Brickbench could not start: ${err.message}`;
});
