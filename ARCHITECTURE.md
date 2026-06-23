# Architecture — Universal 3D Studio

This document is the map of the codebase. It is kept current as the app evolves
through the milestone phases. Read it before making structural changes.

## Vision

Transform the original single-file *Universal 3D Renderer* (a Three.js viewer)
into a **local-first, Blender-inspired 3D editor** for the browser (and, later,
desktop via Electron/Tauri). Everything runs locally; no data leaves the machine.

## Layering

The app is strictly layered. Dependencies point **downward only**:

```
┌─────────────────────────────────────────────────────────────┐
│ ui/            React shell: workspaces, dockable panels,      │
│                inspector, outliner, timeline, command palette │
├─────────────────────────────────────────────────────────────┤
│ state/         Zustand store (editorStore) + runtime services │
├─────────────────────────────────────────────────────────────┤
│ persistence/   .u3dproj save/load, autosave, exporters        │
│ plugins/       extension registry + typed plugin API          │
├─────────────────────────────────────────────────────────────┤
│ adapters/      domain <-> Three.js (SceneSynchronizer,        │
│                MaterialAdapter, loaders/ import pipeline)      │
├─────────────────────────────────────────────────────────────┤
│ core/          RenderEngine, RenderCache, CameraRig, tools,    │
│                primitives  (the imperative Three.js core)     │
├─────────────────────────────────────────────────────────────┤
│ domain/        Pure, serializable editor model. NO Three.js.  │
│                Scene/Node/Material/… schemas + commands        │
└─────────────────────────────────────────────────────────────┘
```

### The golden rule

**The domain model never imports Three.js.** `domain/` is a pure, versioned,
serializable description of a project. Three.js objects are a *rendering
detail* owned by `core/` and `adapters/`. This is what makes undo/redo,
serialization, and testing tractable, and it is the single most important
constraint in the codebase. If you find yourself importing `three` into
`domain/`, stop — the abstraction belongs in an adapter.

## Key subsystems

### domain/ — the editor model (`@domain`)
- `scene.ts` — `SceneDocument` (the single source of truth), `SceneNode`,
  `Collection`, hierarchy walk helpers. `SCHEMA_VERSION` lives here.
- `assets.ts` — `GeometryAsset`, `MaterialAsset`, `TextureAsset`,
  `EditableMeshAsset` (reserved for edit-mode topology).
- `commands.ts` — the **Command pattern** + `History` (undo/redo with
  coalescing of rapid edits). Every persistent mutation is a Command.
- `sceneOps.ts` — pure immutable structural operations the commands build on.
- `math.ts`, `lighting.ts`, `modifiers.ts`, `animation.ts`, `physics.ts`,
  `render.ts`, `workspace.ts` — the rest of the serializable schema.

### core/ — the render core (`@core`)
- `engine/RenderEngine.ts` — owns the `WebGLRenderer`, scene, render loop,
  helpers, screenshot, raycasting. Framework-agnostic.
- `engine/RenderCache.ts` — maps domain ids → live `THREE.BufferGeometry` /
  `Material` / `Texture`. This is the **separation of editable model from render
  cache** the performance brief requires: heavy buffers live here, the domain
  stays cheap to clone for undo.
- `engine/CameraRig.ts`, `engine/Lighting.ts`.
- `tools/` — viewport interaction (selection picking, transform gizmos).
- `edit/` — **edit-mode runtime**: `EditSession` (sub-element picking, gizmo-
  driven vertex/edge/face move, operator application) + `EditModeOverlay`
  (verts/edges/faces visuals + pick targets).
- `sculpt/` — sculpt-mode placeholder architecture (Phase 5).
- `primitives/` — procedural primitive factory.

### Edit mode (Phase 2)

The editable topology is a **serializable indexed polygon mesh**
(`domain/mesh/EditableMeshData`: positions + n-gon face loops + per-edge
crease/sharp/seam flags), not a pointer half-edge. Adjacency (edges, edge→faces,
vertex→faces, boundaries) is *derived on demand* in `topology.ts`. This keeps
the data pure JSON (round-trips through `.u3dproj` + undo for free) and keeps the
operators (`operations.ts`: extrude/inset/bevel/subdivide/merge/dissolve/delete/
separate/triangulate/normals) easy to reason about — they rebuild face/vertex
lists rather than splice shared pointers.

Edit flow + undo without special cases: each `EditableMeshAsset` carries a
`revision` counter. The `SceneSynchronizer` regenerates the cached render
geometry **only when the revision changes**, so an operator, an undo, and a redo
all flow through the normal command → `sync()` path. A node's original imported
geometry (and UVs) is kept until the first actual edit (revision bump). Live
vertex drags mutate a working copy + swap the cached geometry for preview, then
commit a single command on release (one undo step per gesture).

`adapters/meshBridge.ts` welds imported triangle soup into connected topology and
triangulates editable meshes back to smooth render geometry; it also builds the
raw overlay buffers.

### adapters/ — the bridge (`@adapters`)
- `SceneSynchronizer.ts` — **reconciles** a `SceneDocument` into Three.js
  objects under `engine.contentGroup`. Incremental diff: per-node signatures
  avoid rebuilding meshes when only the transform changed. Picking resolves a
  hit `Object3D` back to its `NodeId`.
- `MaterialAdapter.ts` — builds/updates `THREE.MeshStandardMaterial` from a
  `MaterialAsset`.
- `loaders/` — the **import pipeline**. Ports every legacy loader (16 formats)
  and converts the loaded Three.js subtree into domain nodes + assets, caching
  buffers in the `RenderCache`.
- `threeConvert.ts` — the one place that knows Euler-order / color-space rules.

### state/ — the store (`@state`)
- `editorStore.ts` — the Zustand store the UI binds to. Holds the
  `SceneDocument`, selection, tool state, preferences. **All persistent
  mutations go through `dispatch(command)`** so they are undoable and trigger an
  incremental synchronizer pass.
- `runtime.ts` — non-reactive singletons (engine, synchronizer, history). These
  must never live in reactive state.

### ui/ — the shell (`@ui`)
- `App.tsx` → `shell/EditorShell.tsx` — dockable left/center/right/bottom
  regions with draggable splitters, driven by the active **workspace**.
- `shell/` — MenuBar, WorkspaceTabs, Toolbar, StatusBar, CommandPalette,
  WelcomeScreen, Toaster.
- `panels/` — Viewport, Outliner, Inspector, Timeline, Console, AssetBrowser,
  MaterialEditor, UVEditor. Each is a self-contained component bound to the store.
- `commands/` — the declarative command registry (one source of truth for
  menus, palette, and the keyboard map).

### persistence/ — projects (`@persistence`)
- Native `.u3dproj` container (JSON header + packed binary geometry buffers),
  autosave to IndexedDB with crash recovery, glTF/OBJ/STL/PLY exporters, and a
  versioned `migrate()` entrypoint.

### plugins/ — extensibility (`@plugins`)
- Typed `EditorPlugin` + `PluginRegistry` for tools, commands, panels,
  importers, exporters, and hotkeys. First-party for now, architected for more.

## Data flow (one edit)

```
User drags gizmo
  → ViewportTools writes via store.setNodeTransform(id, transform, merge)
  → store dispatches setTransformCommand
  → History.execute(scene, cmd) returns next SceneDocument (coalesced)
  → store.set({ scene })           (React re-renders bound panels)
  → SceneSynchronizer.sync(scene)  (incremental Three.js update)
```

Undo simply asks `History.undo(scene)` for the previous document and re-syncs.

## Workspace migration

The legacy single-view sidebar is replaced by six Blender-style **workspaces**
(Layout, Modeling, Shading, UV, Animation, Render), each a serializable panel
arrangement in `domain/workspace.ts`. The legacy viewer is preserved verbatim at
`public/legacy/index.html` and reachable from Help → Open legacy viewer.

## Versioning

`SCHEMA_VERSION` (scene) and `PROJECT_SCHEMA_VERSION` (file container) are bumped
on breaking changes, with a migration added to `persistence/migrations.ts`. User
preferences carry their own `schemaVersion`.

## Testing

Core logic that is pure (commands, scene ops, serialization round-trips, loader
extension mapping) is unit-tested with Vitest (`npm test`). Rendering is verified
manually for now.
