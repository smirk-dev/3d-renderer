# Tech Debt & Known Gaps

A living ledger of intentional shortcuts, deferred work, and known limitations.
Each item notes **why** it exists and **the plan**. Update this as debt is paid
down or added. Phase numbers refer to the milestone plan in the README.

## Phase 1 (Foundation) — known limitations

### Embedded animation autoplay temporarily not played on import
- **What:** The legacy viewer auto-played embedded glTF/FBX animation clips. The
  new import pipeline flattens loaded subtrees into per-object domain nodes
  (which is what makes them editable in the outliner/inspector). Clip targets
  reference the original Three.js objects, which no longer exist after flattening.
- **Why:** Per-object editability is the core DCC requirement and outweighs
  autoplay in Phase 1. Format **compatibility is not regressed** — all 16 formats
  still import and display.
- **Plan:** Phase 4 imports embedded clips into the domain `AnimationState`
  (retargeting tracks onto node ids). Until then, import logs how many clips were
  found, and `legacy/index.html` remains available for pure viewing with playback.

### Duplicate is a "linked" duplicate
- **What:** `duplicateSelected` creates new nodes that reference the *same*
  geometry/material assets rather than deep-copying buffers.
- **Why:** Cheap and correct for instancing; deep copy needs a buffer-clone path.
- **Plan:** Add a "Make Single User" / deep-duplicate command in Phase 2/3.

### Modifier stack is authored but not yet evaluated
- **What:** The modifier data model + inspector UI exist; modifiers do not yet
  change geometry.
- **Why:** Phase 1 establishes the serializable, non-destructive shape. The
  evaluator is a Phase 3 deliverable.
- **Plan:** `ModifierEvaluator` consuming `MODIFIER_DESCRIPTORS`, with cached
  intermediate results recomputed from the first dirty modifier downward.

### Edit mode / half-edge topology reserved only
- **What:** `EditableMeshAsset` is a placeholder; there is no vertex/edge/face
  editing yet.
- **Plan:** Phase 2 — half-edge structure with bridges to/from `GeometryAsset`.

### Selection outline / framing precision
- **What:** Selection uses bounding-box helpers; `frameSelected` fits the union
  of selected bounds. No proper outline post-process.
- **Plan:** Optional `OutlinePass` in Phase 5 (render-quality work).

### Draco decoder
- **What:** glTF Draco decoding needs the decoder files. The import pipeline
  vendors them to `public/draco/` when possible, else falls back to a CDN path.
- **Plan:** Always vendor (verify the copy step runs in CI/build).

### Transient playback state lives in the persisted scene
- **What:** `animation.current` / `animation.playing` are set directly (not via
  commands) so scrubbing does not pollute undo. They are part of the serialized
  doc, so a saved file remembers the playhead.
- **Plan:** Acceptable; revisit if it causes noisy diffs.

### StrictMode double-mount
- **What:** In dev, React StrictMode mounts the viewport twice; the engine is
  created/disposed/created. Cleanup disposes correctly, but a WebGL context is
  spun up twice briefly.
- **Plan:** Harmless; if it causes context warnings, gate engine creation.

## Phase 2 (Editing core) — known limitations

### Topology operators: simplified / deferred variants
- **Bevel** is real for **faces** (delegates to inset) and **vertices** (fan
  chamfer); a true **edge bevel** (parallel offset strip) is not yet implemented.
  Edge selections route through their endpoint vertices.
- **bridge / knife / loop-cut** are listed in `UNIMPLEMENTED_OPS` and shown
  disabled in the UI — surfaced honestly, never faked.
- **Subdivide is global** (all faces) to avoid T-junction cracks between
  subdivided and untouched faces. Selective subdivide with proper fan handling is
  a follow-up.
- **n-gon triangulation is a fan** (`toBufferGeometry`), correct for convex/near-
  convex faces; concave n-gons can triangulate poorly. Ear-clipping later.

### UVs dropped on topology edits
- Move / normal ops preserve per-corner UVs; **topology-changing ops
  (extrude/inset/subdivide/triangulate/merge/…) drop UVs**. Imported textured
  meshes keep their UVs until the first topology edit (the original geometry is
  retained until the revision bumps). Carrying UVs through operators is Phase 3
  (UV workflow) work.

### Undo snapshots whole-mesh topology
- Mesh-edit commands snapshot the full `EditableMeshData` for undo. Fine for
  typical edit sizes; very large meshes will use proportional memory per step.
  A delta/patch encoding can replace it if it bites.

### Snapping / pivots partial
- **Increment + grid snap** work via the gizmo. **Vertex / edge / face / surface
  snap** (raycast-during-drag) and full **multi-object pivot transforms**
  (median/individual-origins/3D-cursor around a proxy) are scaffolded in the UI
  but not fully wired — the pivot/orientation/snap controls persist intent;
  object-mode gizmo currently honors orientation (world/local) + increment snap.

### Sculpt mode is a placeholder
- `core/sculpt/*` + the Sculpt panel establish the architecture (brushes, session
  lifecycle) but apply **no deformation** yet (Phase 5).

## Cross-cutting / future

- **Workers:** Heavy import parsing currently runs on the main thread (as in the
  legacy viewer). Move format parsing into Web Workers (Phase 6 perf pass).
- **Imported textures aren't domain assets yet:** The import pipeline keeps
  imported texture maps on the live cached `THREE.Material` and records their
  presence in `MaterialAsset.graph.importedMaps`, but does NOT register them as
  serializable `TextureAsset`s / `TextureBinding`s. Consequences: imported
  textures don't round-trip through `.u3dproj`, and editing an imported material
  in the inspector can drop its maps (MaterialAdapter re-sync clears unbound
  slots). Plan: convert imported `THREE.Texture`s into `TextureAsset`s
  (object-URL/data-URL source + `cache.putTexture`) during import. (Phase 3.)
- **Texture persistence:** Large textures may not be packed into `.u3dproj` v1;
  small data-URL textures are. Add a texture BufferStore.
- **Re-sync fidelity for non-PBR imported materials:** Re-applying a domain
  `MaterialAsset` onto an imported material overwrites verbatim properties
  (vertex colors, custom shading) with best-effort PBR values.
- **Plugin sandbox:** The plugin API is first-party and unsandboxed. A safe
  scripting sandbox is a later goal.
- **Desktop packaging:** Electron/Tauri adapter layer not yet added (Phase 6).

<!-- Subsystem followups reported by the build are appended below during integration. -->
