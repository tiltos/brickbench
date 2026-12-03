import { buildBrickStudy } from './brickStudy.js';
import { buildBrickCyberpunk } from './brickCyberpunk.js';
import { buildBrickForest } from './brickForest.js';
import { buildBrickApartment } from './brickApartment.js';

// Each builder returns:
//   group        everything visible in the workshop, lights included
//   colliders    static boxes for the physics world (desk clutter, walls)
//   background   THREE.Color for the clear colour
//   fog          THREE.Fog / FogExp2 or null
//   envIntensity, exposure, bloom, tray, vignette   look-and-feel settings
//   mat          the working mat's colour in this workshop
//   update(dt, t, camera)   optional per-frame animation
export const THEMES = {
  brickStudy: { label: 'Study', build: buildBrickStudy },
  brickCyberpunk: { label: 'Cyberpunk apartment', build: buildBrickCyberpunk },
  brickForest: { label: 'Forest lakeside', build: buildBrickForest },
  brickApartment: { label: "K's Apartment", build: buildBrickApartment },
};

export const DEFAULT_THEME = 'brickStudy';

// Ids of retired workshops that older saved choices may still hold.
export const RETIRED = { study: 'brickStudy', cyberpunk: 'brickCyberpunk', forest: 'brickForest', brutalist: 'brickApartment' };
