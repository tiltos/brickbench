import * as THREE from 'three';

// Moulded ABS: a soft glossy body under a sharp clear top coat, with the faint
// smudges and hairline scuffs that break up reflections on handled bricks.
// `scale` is the size of the brick relative to a play brick (scenery is 5x), so
// the marks stay in proportion.
const VERT_DECL = 'varying vec3 vPlasticPos;\n';
const VERT_MAIN = `
  {
    vec4 pp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      pp = instanceMatrix * pp;
    #endif
    // Tied to the brick, offset by where it sits so no two bricks match.
    vPlasticPos = pp.xyz + modelMatrix[3].xyz * 1.37;
  }
`;
const FRAG_DECL = `
  varying vec3 vPlasticPos;
  uniform float uPlasticScale;
  uniform float uPlasticWear;
  float plHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float plNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(plHash(i), plHash(i + vec3(1, 0, 0)), f.x), mix(plHash(i + vec3(0, 1, 0)), plHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(plHash(i + vec3(0, 0, 1)), plHash(i + vec3(1, 0, 1)), f.x), mix(plHash(i + vec3(0, 1, 1)), plHash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
`;
const FRAG_MAIN = `
  {
    vec3 pp = vPlasticPos / uPlasticScale;
    // Broad greasy patches, plus long thin scuffs running diagonally.
    float smudge = smoothstep(0.5, 0.82, 0.62 * plNoise(pp * 1.1) + 0.38 * plNoise(pp * 2.9 + 7.3));
    vec3 sp = vec3(pp.x + pp.z * 0.6 + pp.y * 0.4, pp.y * 0.6 - pp.x * 0.5, pp.z - pp.x * 0.7);
    float scuff = smoothstep(0.74, 0.92, plNoise(sp * vec3(0.8, 9.0, 9.0) + 3.1));
    float wear = uPlasticWear * (0.75 * smudge + 0.6 * scuff);
    material.roughness = clamp(material.roughness + 0.2 * wear, 0.03, 1.0);
    #ifdef USE_CLEARCOAT
      material.clearcoatRoughness = clamp(material.clearcoatRoughness + 0.42 * wear, 0.03, 1.0);
    #endif
  }
`;

export function wearPlastic(mat, { scale = 1, wear = 1 } = {}) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPlasticScale = { value: scale };
    shader.uniforms.uPlasticWear = { value: wear };
    shader.vertexShader = VERT_DECL + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>${VERT_MAIN}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FRAG_DECL}\nvoid main() {`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>${FRAG_MAIN}`);
  };
  mat.customProgramCacheKey = () => 'plastic';
  return mat;
}

// kind: 'solid', 'trans' or a metalness (pearl and chrome colours).
export function plastic(color, { trans = false, metal = 0, scale = 1, opacity = 0.78 } = {}) {
  const mat = new THREE.MeshPhysicalMaterial(trans ? {
    color, roughness: 0.05, metalness: 0, ior: 1.53, transparent: true, opacity,
    clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false,
  } : {
    color, roughness: metal ? 0.26 : 0.34, metalness: metal, ior: 1.53,
    clearcoat: metal ? 0.6 : 1, clearcoatRoughness: 0.07,
  });
  mat.userData.solid = true; // still a solid object for contact shading, even when see-through
  return wearPlastic(mat, { scale, wear: trans ? 0.6 : 1 });
}

// How far a brick may sit off true. It has to stay inside its own cell, and a
// brick is moulded `gap` short of that on each side, so the turn, the lean and
// the slide share that clearance and neighbours can never touch.
//   a, b   half the cell along x and z;  h  height;  rnd  0..1 random source
//   free   nothing sits on top, so it may also lean and ride up a little
// Returns { yaw, tx, tz (lean about x and z), dx, dy, dz } in the brick's own units.
export function settle(a, b, h, gap, rnd, { free = false, amount = 1 } = {}) {
  const g = gap * 0.92 * amount;
  const sgn = () => (rnd() < 0.5 ? -1 : 1);
  const big = () => { const r = rnd(); return r * r; }; // mostly small, now and then obvious
  const yaw = sgn() * big() * Math.min((0.75 * g) / Math.max(a, b), 0.045);
  let gx = g - b * Math.abs(yaw), gz = g - a * Math.abs(yaw);
  let tx = 0, tz = 0, dy = 0;
  if (free) {
    // Leaning swings the top edge sideways by h * angle and lifts one side.
    const maxLift = gap * 1.1 * amount;
    tx = sgn() * big() * Math.min((0.5 * gz) / h, (0.5 * maxLift) / b, 0.03);
    tz = sgn() * big() * Math.min((0.5 * gx) / h, (0.5 * maxLift) / a, 0.03);
    gz -= h * Math.abs(tx);
    gx -= h * Math.abs(tz);
    dy = a * Math.abs(tz) + b * Math.abs(tx) + big() * 0.25 * maxLift;
  }
  return { yaw, tx, tz, dx: (rnd() * 2 - 1) * gx, dy, dz: (rnd() * 2 - 1) * gz };
}
