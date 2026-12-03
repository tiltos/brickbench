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

## Notes

Brickbench is a hobby project. It is not affiliated with, endorsed by or sponsored by the LEGO Group or Rebrickable.
