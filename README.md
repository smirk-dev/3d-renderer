# 🧊 Universal 3D Studio

A **local-first, Blender-inspired 3D editor** that runs in your browser. Evolved
from the original *Universal 3D Renderer* viewer into a modular, extensible 3D
content-creation suite — scene graph, multi-object editing, materials, cameras &
lights, a non-destructive modifier model, animation/rigging/physics foundations,
project save/load, undo/redo, a command palette, and a plugin API.

Everything runs locally. Your files never leave your machine.

> **Status:** Phases 1–2 complete (Foundation + Editing core). See the roadmap below.

## Quick start

```bash
npm install
npm run dev
```

Then open the printed local URL. Build a production bundle with `npm run build`
and preview it with `npm run preview`. Run the unit tests with `npm test`.

Because everything is bundled from `node_modules` (no runtime CDN), the app works
**fully offline** after `npm install`.

### The legacy viewer

The original single-file viewer is preserved verbatim at
[`public/legacy/index.html`](public/legacy/index.html) and is reachable from **Help → Open
legacy viewer**. It guarantees the original format compatibility as a reference.

## Interface

A professional, dark-by-default DCC layout:

- **Top:** menu bar + **workspace tabs** — Layout, Modeling, Shading, UV,
  Animation, Rendering.
- **Left:** vertical tool strip (select / move / rotate / scale, add, snap, frame)
  and the **Outliner** (scene tree with visibility, lock, rename, drag-reparent).
- **Center:** the 3D **Viewport** (orbit/pan/zoom, transform gizmos, drag-drop import).
- **Right:** the **Inspector** (transform, object, material, modifiers, light/camera).
- **Bottom:** **Timeline**, **Console**, **Asset Browser**, **Material**, **UV** —
  depending on the active workspace.
- **Status bar:** mode, selection, poly counts, draw calls, FPS, resources.
- **Command palette:** <kbd>Ctrl</kbd>+<kbd>K</kbd> — run any command by name.

## Supported import formats

All formats from the original viewer are preserved:

| Category     | Extensions |
|--------------|------------|
| Meshes       | `.stl` `.obj` (+`.mtl`) `.ply` `.3mf` `.3ds` `.amf` `.vtk` `.wrl`/`.vrml` |
| Scene / PBR  | `.gltf` `.glb` (Draco) `.fbx` `.dae` (Collada) `.usdz` |
| Point clouds | `.pcd` `.xyz` `.ply` (point form) |

For multi-file models (OBJ+MTL+textures, glTF+`.bin`+textures), select/drag **all**
related files together. Import via **drag & drop**, **File → Import**, or
<kbd>Ctrl</kbd>+<kbd>I</kbd>.

**Export:** glTF/GLB, OBJ, STL, PLY (File menu). **Projects** save to the native
`.u3dproj` format (full scene state).

## Keyboard shortcuts

| Key | Action | | Key | Action |
|-----|--------|-|-----|--------|
| <kbd>Q</kbd> | Select tool | | <kbd>Ctrl</kbd>+<kbd>Z</kbd> | Undo |
| <kbd>W</kbd> | Move tool | | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> | Redo |
| <kbd>E</kbd> | Rotate tool | | <kbd>Ctrl</kbd>+<kbd>N</kbd> | New scene |
| <kbd>R</kbd> | Scale tool | | <kbd>Ctrl</kbd>+<kbd>O</kbd> | Open project |
| <kbd>Shift</kbd>+<kbd>D</kbd> | Duplicate | | <kbd>Ctrl</kbd>+<kbd>S</kbd> | Save project |
| <kbd>X</kbd> / <kbd>Del</kbd> | Delete | | <kbd>Ctrl</kbd>+<kbd>I</kbd> | Import file |
| <kbd>A</kbd> | Select all | | <kbd>F</kbd> | Frame selected |
| <kbd>Alt</kbd>+<kbd>A</kbd> | Deselect all | | <kbd>Home</kbd> | Frame all |
| <kbd>G</kbd> | Toggle grid | | <kbd>P</kbd> | Screenshot |
| <kbd>1</kbd>–<kbd>6</kbd> | Switch workspace | | <kbd>Ctrl</kbd>+<kbd>K</kbd> | Command palette |

Mouse: **L-drag** orbit · **R-drag** pan · **scroll** zoom · **click** select.

**Edit mode** (select a mesh, press <kbd>Tab</kbd>): <kbd>1</kbd>/<kbd>2</kbd>/<kbd>3</kbd>
vertex/edge/face select · <kbd>A</kbd> select all · <kbd>L</kbd> linked · <kbd>I</kbd> inset
· <kbd>X</kbd> delete · <kbd>W</kbd>/<kbd>E</kbd>/<kbd>R</kbd> move/rotate/scale the selection.
Extrude, bevel, subdivide, merge, dissolve, separate, normals, and crease/sharp/seam live in the
**Mesh** menu and the **Mesh Edit** panel (Modeling workspace).

## Project file format

`.u3dproj` is a single binary container: a 4-byte magic, a JSON header (the full
`SceneDocument` minus heavy buffers), and a packed binary blob of geometry
attribute buffers. It is **versioned** and migrated forward on load.

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md). In short: a strictly layered design with
a **pure, serializable domain model** that never imports Three.js, an imperative
**render engine + cache**, **adapters** that reconcile the two, a **Zustand**
store where every mutation is an undoable **command**, and a React DCC shell.
Known gaps and tradeoffs live in [TECH_DEBT.md](TECH_DEBT.md).

## Roadmap

- **Phase 1 — Foundation** ✅ engine/editor/UI refactor, scene graph, outliner,
  selection, transforms, history, multi-object, all importers, project save/load,
  workspaces, command palette, plugin API.
- **Phase 2 — Editing core** ✅ edit mode (vertex/edge/face) with a serializable
  editable topology, operators (extrude/inset/bevel/subdivide/merge/dissolve/
  delete/separate/triangulate/normals), loop/ring/grow/shrink/linked selection,
  topology diagnostics, crease/sharp/seam, snapping increment + transform options.
- **Phase 3 — Non-destructive:** modifier evaluation, materials/UV, asset browser.
- **Phase 4 — Animation & rigging:** timeline keyframes, armatures, constraints.
- **Phase 5 — Simulation & rendering:** physics, HDRI, shadows, render export.
- **Phase 6 — Platform:** desktop packaging, autosave/recovery, profiling, perf.

## Notes

- Built with Vite + React + TypeScript + Zustand + Three.js.
- 100% local: no network calls at runtime, no telemetry, no uploads.
