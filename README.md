# 🧊 Universal 3D Renderer

An interactive, browser-based viewer for nearly every common 3D file format.
No build step, no install — just a single `index.html` powered by [Three.js](https://threejs.org).

## Quick start

**Easiest:** double-click **`start-renderer.bat`**.
It launches a local web server and opens the viewer in your browser.

Then either:
- Click **➕ Open 3D File**, or
- **Drag & drop** any 3D file (or set of files) onto the window.

Your dental scans in this folder (`*.stl`) will load right away.

> A local server is required because the app uses ES modules, which browsers
> block when opened directly from `file://`. The launcher handles this for you.

### Manual launch (alternative)
From this folder, run any one of:
```
python -m http.server 8000
```
then open <http://localhost:8000/index.html>.

## Supported formats

| Category        | Extensions |
|-----------------|------------|
| Meshes          | `.stl` `.obj` (+`.mtl`) `.ply` `.3mf` `.3ds` `.amf` `.vtk` `.wrl`/`.vrml` |
| Scene / PBR     | `.gltf` `.glb` (Draco supported) `.fbx` `.dae` (Collada) `.usdz` |
| Point clouds    | `.pcd` `.xyz` `.ply` (point form) |

**Multi-file models:** for formats that reference companion files
(OBJ + MTL + textures, glTF + `.bin` + textures), select/drag **all** the
related files together so the viewer can resolve them.

## Features

- Orbit / pan / zoom camera (mouse) with damping
- Auto-fit & auto-center on load
- Perspective ↔ Orthographic projection
- Wireframe, flat shading, grid, axes toggles
- Background & model color, metalness, roughness, light intensity
- Plays embedded animations (glTF / FBX)
- Vertex-color & point-cloud rendering
- Live model stats (meshes, vertices, triangles, bounding size)
- Screenshot export (PNG)
- Drag-and-drop, multi-file selection

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| `R` | Reset / re-fit camera |
| `P` | Save screenshot |
| `W` | Toggle wireframe |
| `G` | Toggle grid |
| Mouse L-drag | Rotate |
| Mouse R-drag | Pan |
| Scroll | Zoom |

## Notes

- The viewer loads Three.js and its loaders from a CDN, so an internet
  connection is needed the first time (the browser then caches them).
- Everything runs locally in your browser — files are never uploaded anywhere.
