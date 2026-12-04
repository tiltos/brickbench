# Brickbench

Browser brick-building workbench. Vite 4 + three.js 0.170 + Rapier (compat build). Plain JavaScript ES modules, no framework, no tests, no linter. README.md has the user-facing overview and file layout.

## Commands

- `npm run dev` — dev server. In Claude's preview pane use the `brickbench` entry in `.claude/launch.json` (port 5183).
- `npm run build` — the only automated check. Run it before calling work done. The "chunk larger than 500 kB" warning is expected.

## Checking work in the browser

- `window.__bb` exposes `{ game, scene, camera, renderer, controls, world, setTheme, bloom, ao, composer, theme }`.
- Open `/?preview=<themeId>` when testing. It is look-only: it never writes the autosave or the workshop choice, so the user's bench is safe. The user often has the normal page open in the same tab, so navigate back to `/` when done, and do not press keys or clear `localStorage` on their page.
- `/?ao=0` turns the ambient-occlusion pass off for comparison.
- Screenshots can lag a frame. Wait and re-shoot, or confirm with JavaScript.
- `requestAnimationFrame` is throttled while the pane is hidden. Time rendering with `composer.render()` in a loop plus `gl.readPixels`, not by counting frames.

## Units and grid

- World units are centimetres; the desk top is y = 0. Stud pitch `P` = 0.8, plate height `PH` = 0.32, vertical grid `TICK` = PH / 4.
- Bricks build directly on the working mat (`MAT`), on an unseen grid. `BASE_ORIGIN` is cell (0, 0) and must not move: saved builds store grid cells relative to it. `GRID` gives the valid cell range and includes negative indices.
- Scenery bricks are play bricks at 5x (`U` = 4 cm per stud in `src/themes/brickKit.js`).

## Things that are easy to get wrong

- **Saves are a compatibility surface.** `game.getState()` / `loadState()`: built bricks are `{ t, c, e?, g: [gx, gy, gz, rot] }`. `rot` 0–3 is an upright quarter turn; 4–23 are bricks on their side or upside down (`src/orient.js`), and those may have `gx` / `gz` in tenths of a stud. Colour keys and part ids are persisted, so never rename them. The 21 short colour keys (`red`, `transClear`, ...) are kept for old saves; every other colour is `c<catalogueId>`. `RETIRED` in `src/themes/index.js` maps old workshop ids to current ones.
- **`src/catalog.js` is generated** by `tools/build-catalog.cjs` from Rebrickable CSVs. Change the generator (it holds the part id → part number map), not the output.
- **`src/ldraw.js` is generated** by `npm run ldraw -- <part id or number>` (`tools/build-ldraw.cjs`) from the LDraw library in `tools/ldraw-complete` (git-ignored). It is keyed by part id and replaces the drawn shape in `getPartGeometry`; size and collision boxes still come from the recipe in `parts.js`, which stays as the fallback. The same run writes the part's connections to `src/snaps.js` (`studs` and `sideStuds` from the LDraw file; `socks`, `bars`, `clips` from the LDCad shadow library in `tools/ldraw-shadow`, CC BY-SA 4.0), and `parts.js` uses those over the recipe's `studs`, `sideStuds` and `socks`. So for a converted part, change its joins by fixing the recipe the mesh is lined up against and re-running the tool, not by editing `snaps.js`. A socket above the underside (the raised end of `c3x1`, under an arch) needs `boxes` that leave that space open. Upward studs are stripped from the mesh because the bench draws its own. The mesh is registered to the recipe by its studs (top studs against `studs`, side studs against `sideStuds`), else by its lowest point and LDraw origin. Sharp outside edges get a shading-only bevel (`SOFT` in the tool) to match the hand-built bricks. Choices (`num`, `turn`, `tip`, `roll`, `ok`) live in `tools/ldraw-parts.json`. A `check:` line means the recipe and the mesh disagree: fix the recipe's size, studs or `boxes` when it is wrong, or pass `--ok` when the real part just overhangs.
- **Bars and clips** are a third kind of joint beside studs and pin holes. A part's `bars` and `clips` are `[x, y, z, axis, length]` in ticks from its low corner (axis 0 x, 1 y, 2 z); a clip or bar hole holds a bar that runs the same way through its centre (`grips` in `game.js`). They come from the recipe, else from the generated `src/snaps.js`. Space is box type `'b'` for a bar and `'c'` for a clip's jaws or a hole; those two may overlap each other, so a part with either should have explicit `boxes`. Without them, `_fits` in `game.js` lets two bricks share space only where a bar of one sits in a clip of the other.
- **Brick materials** come from `plastic()` in `src/plastic.js`, which patches the shader via `onBeforeCompile`. Use it for anything meant to look like a brick. Translucent ones set `userData.solid` so the AO pass still sees them.
- **AO pass** (`GTAOPass` in `main.js`) has an overridden `overrideVisibility` that hides glass, skies, glows, alpha-tested cards and the placement ghost. New see-through or non-solid scenery must have `depthWrite: false` or `alphaTest`, or it will cast dark halos.
- **Misalignment** (`settle()` in `plastic.js`) keeps every brick inside its own cell using the clearance moulded into the geometry (`gap`). If you change a gap, pass the same value to `settle`. On the bench it is seeded from the grid cell so a build looks the same after reload; Technic parts, hinges and baseplates are excluded (`RIGID` in `game.js`).
- **Workshops** are built by `makeBricks()` in `brickKit.js` (`fill`, `put`, `xf`, `bar`, `at`, `build`) into one `InstancedMesh` per shape, material and region. Keep that batching: a workshop is 10–20 thousand bricks and 1.5–3 million triangles. Each builder returns the fields listed at the top of `src/themes/index.js`, including `mat` (working-mat colour).
- **Line endings are mixed** (some files CRLF, some LF). Scripted find-and-replace must handle both; prefer the Edit tool.

## UI

- Palette state (`group`, `recent`, `color`, `colors`, `mat`) is stored through `getPref` / `setPref` in `src/storage.js`.
- The parts menu is family tabs → category sidebar → one scrolling grid, with search across all parts. Thumbnails are rendered lazily by `src/thumbs.js`.

## Repo

- Remote: https://github.com/tiltos/brickbench (public), branch `main`.
- Commit and push only when asked.
