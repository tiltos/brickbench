# Brickbench

A 3D brick-building workbench that runs in the browser. Tip bricks out of a tray, click them together on a working mat, and build inside one of four brick-built workshops.

Built with [three.js](https://threejs.org), the [Rapier](https://rapier.rs) physics engine and [Vite](https://vitejs.dev). There is no backend: saves live in your browser.

## Getting it running

You need [Node.js](https://nodejs.org) 16 or newer.

```sh
git clone https://github.com/tiltos/brickbench.git
cd brickbench
npm install
npm run dev
```

Vite prints a local address (usually `http://localhost:5173`). Open it in a recent desktop browser with WebGL 2. A dedicated graphics card helps: the workshops are made of tens of thousands of bricks.

To make a production build:

```sh
npm run build     # writes the static site to dist/
npm run preview   # serves dist/ locally to check it
```

`dist/` is plain static files and can be hosted anywhere.

## What you can do

- **Build.** Click a brick to pick it up with everything built on it, click again to put it down. A glowing ghost shows where it will snap. Bricks snap to an unseen stud grid on the mat and to each other.
- **Choose parts.** 267 shapes: bricks, plates, tiles, slopes, curves, arches, windows, Technic beams, pins and axles. Browse by family and category, or search by name, size or part number (`2x4`, `arch 1x6`, `3001`).
- **Choose colours.** All 273 catalogue colours, with a filter for the colours a part was really made in.
- **Change the workshop.** Study, Cyberpunk apartment, Forest lakeside and K's Apartment. Each sets its own mat colour, or pick your own.
- **Save and share.** Named saves in the browser, plus export and import as a JSON file.

### Controls

| Input | Action |
| --- | --- |
| Click a brick | Pick up it and everything built on it; click again to place |
| Shift-click a brick | Take just that one brick |
| Ctrl-click a brick | Hold it by the spot you clicked, not its middle |
| Drag a brick | Carry and drop in one motion |
| Click or drag a part in the palette | Tip one into the tray, or carry it straight to the build |
| `R` / `Q` | Turn what you are holding |
| `Del` | Bin what you are holding |
| `Esc` | Let go |
| Drag the desk, or right-drag | Look around |
| Scroll | Zoom |
| Shift-drag, or middle-drag | Slide the view |
| `/` | Search the parts |
| `C` | Choose a colour |
| `B` / `H` | Show or hide the parts / the controls |

## Project layout

```
index.html            page shell and UI markup
src/main.js           renderer, post-processing, workshop switching, main loop
src/game.js           bricks, snapping, pick-up, physics, save and load
src/parts.js          the part catalogue (shapes, studs, sockets)
src/partGeometry.js   mesh building for parts
src/brickGeometry.js  low-level brick shells, studs and bevels
src/plastic.js        the glossy plastic material and brick misalignment
src/bench.js          the desk, working mat and trays
src/ui.js             parts menu, colour picker, dialogs, shortcuts
src/constants.js      dimensions, the build grid and colours
src/catalog.js        generated colour and element-ID data (do not edit)
src/themes/           the four workshops and the shared brick voxeliser
tools/                the catalogue generator
```

## Catalogue data

Colours, part numbers and element IDs come from [Rebrickable](https://rebrickable.com/downloads/)'s catalogue downloads. `src/catalog.js` is generated. To refresh it, download and unzip `colors.csv`, `parts.csv` and `elements.csv` into one folder, then run:

```sh
node tools/build-catalog.cjs path/to/that/folder
```

## Part meshes

Most parts are modelled in code (`src/parts.js`). Where a shape looks off, it can be swapped for the real mesh from the [LDraw parts library](https://www.ldraw.org), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Download `complete.zip` from the library, unzip it into `tools/ldraw-complete` (git ignores it), then give the tool a part number or part id:

```sh
npm run ldraw -- 99563              # convert a part, by number or by id (tsIngot)
npm run ldraw -- 99563 --turn 1     # it came out facing the wrong way: try 1, 2 or 3
npm run ldraw -- 99563 --num 96910  # use a different LDraw file
npm run ldraw -- 93609 --roll 1     # LDraw has it standing up: lay it over (--tip is the other way)
npm run ldraw -- 4081b --ok         # it really does reach past its footprint: stop flagging it
npm run ldraw -- --remove 99563     # back to the hand-built shape
npm run ldraw -- --list             # what is converted
npm run ldraw                       # rebuild them all and list anything to check
npm run ldraw -- --audit            # compare every part in the catalogue with LDraw; writes nothing
```

`--audit` lays every recipe against its LDraw file and the shadow library and lists where they differ: stud counts and positions, height, overhang, hollow studs, and bars or clips the bench does not know about. Technic pins and axles are drawn lying down in LDraw, so their size lines can be ignored.

Reload the page to see it. The meshes are baked into `src/ldraw.js` and the choices kept in `tools/ldraw-parts.json`; commit both.

Converting a part brings its connections as well as its shape: its studs and side studs are read from the LDraw file, and its sockets, bars, clips and bar holes from the shadow library (below). The tool prints them on a `joins:` line and writes them to `src/snaps.js`, and the bench uses them in place of the recipe's. The part's size and collisions still come from its recipe in `src/parts.js`. A part with studs is lined up by laying the mesh's studs over the recipe's, so it lands in the right place facing the right way. The tool prints a `check:` line when the two disagree. If the real part simply overhangs (a clip, a bar frame), or has studs that are only for show (inside a crate, or between grid cells on top of a cone), add `--ok`; such studs stay in the mesh. If the stud counts or the height differ, the recipe is wrong and needs correcting.

### Sockets, bars and clips

LDraw files hold shapes only. Where a part has a socket for a stud, a bar, a clip, or a hole a bar fits comes from the [LDCad shadow library](https://github.com/RolandMelkert/LDCadShadowLibrary) by Roland Melkert and contributors, licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Clone it into `tools/ldraw-shadow` (git ignores it) and `npm run ldraw` also writes `src/snaps.js`, the connections of every converted part. The library does not describe the sockets of every part; where it has none, the recipe's are kept. That file is derived from the shadow library and carries the same licence.

## Notes

Brickbench is a hobby project. It is not affiliated with, endorsed by or sponsored by the LEGO Group or Rebrickable.
