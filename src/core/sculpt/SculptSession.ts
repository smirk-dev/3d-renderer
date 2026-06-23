// ---------------------------------------------------------------------------
// SculptSession — imperative controller skeleton for Phase-5 sculpt mode.
//
// STATUS: PLACEHOLDER. Every method below is a well-structured no-op. No vertex
// is moved, no geometry is rebuilt, nothing is committed. The class exists so
// the wiring (ViewportPanel owns a session while edit.mode === 'sculpt', exactly
// as it owns an EditSession while edit.mode === 'edit') can be built and reasoned
// about before the deformation math is written.
//
// ---------------------------------------------------------------------------
// Why the constructor takes opaque deps
// ---------------------------------------------------------------------------
// The real EditSession (src/core/edit/EditSession.ts) takes a concrete
// RenderEngine + SceneSynchronizer and reaches into THREE. To keep this preview
// framework-agnostic and avoid pulling heavy core types into a stub, the session
// takes only the minimal *shapes* it needs via the SculptSessionDeps interface
// (engine + synchronizer typed as `unknown`, plus the target NodeId and the
// editable-mesh AssetId). When this graduates to a real feature, widen those
// `unknown` fields to `RenderEngine` / `SceneSynchronizer` and delete this note.
//
// Intended wiring (mirror of EditSession):
//   runtime.sculptSession = new SculptSession({ engine, synchronizer, nodeId, assetId });
//   ...and ViewportPanel disposes it when leaving sculpt mode.
// The session reads the live topology straight from the store on demand:
//   useEditorStore.getState().scene.assets.editableMeshes[assetId].topology
// and writes back exclusively through the undoable action:
//   useEditorStore.getState().commitMeshEdit(nextTopology, label)
// so strokes participate in undo/redo for free, same as edit-mode operators.
//
// ---------------------------------------------------------------------------
// Planned per-stroke algorithm (NOT implemented here)
// ---------------------------------------------------------------------------
//   1. RAYCAST: convert the pointer to NDC, cast against the target mesh in the
//      engine scene, and take the world-space hit point + hit normal. (See
//      EditSession.ndc / EditSession.handlePointerUp for the existing raycast
//      pattern to copy.)
//   2. GATHER: read the EditableMeshData topology from the store and find every
//      vertex within `brush.radius` of the hit point (world space). buildTopology
//      from '@domain' gives vertex/edge/face adjacency; vertexNormal gives a
//      smooth per-vertex normal for normal-aligned brushes (draw/clay/inflate).
//   3. WEIGHT: for each gathered vertex compute t = dist / radius and weight it
//      with falloffWeight(brush.falloff, t) * brush.strength * (invert ? -1 : 1).
//   4. DISPLACE: move each vertex by weight along the chosen direction:
//        draw/clay/inflate -> vertex normal; grab -> cursor delta;
//        smooth -> toward neighbor average; pinch/crease -> toward brush center.
//      Accumulate into a working clone of the topology (cloneMesh) across the
//      whole stroke (begin -> many strokeAt -> end) so we commit ONCE.
//   5. PREVIEW: during the stroke, swap the cached BufferGeometry for the working
//      mesh (toBufferGeometry) for a live view WITHOUT dispatching a command —
//      same trick EditSession.handleObjectChange uses for drag preview.
//   6. COMMIT: on end(), call commitMeshEdit(workingMesh, `Sculpt ${brush.kind}`)
//      once so the entire stroke is a single undo step.
//
// None of the above runs yet. The imports below are intentionally type-only so
// this file stays a true no-op while still documenting the exact contract the
// implementation will bind to.
// ---------------------------------------------------------------------------

import type { NodeId, AssetId } from '@domain/ids';
import type { EditableMeshData } from '@domain';
// buildTopology / vertexNormal / cloneMesh / toBufferGeometry will be the
// workhorses of the real implementation (steps 2-5 above). Referenced here only
// in comments so the stub adds zero runtime cost; pull them in as value imports
// when implementing.

import type { SculptBrush } from './brushes';
import { defaultBrush } from './brushes';

/**
 * Minimal dependency bag. `engine` and `synchronizer` are `unknown` on purpose
 * (see the file header) — the stub never dereferences them. The real version
 * narrows them to the concrete core services.
 */
export interface SculptSessionDeps {
  /** Intended type: RenderEngine. Opaque for the placeholder. */
  engine: unknown;
  /** Intended type: SceneSynchronizer. Opaque for the placeholder. */
  synchronizer: unknown;
  /** Scene node being sculpted (its object lives in the engine scene). */
  nodeId: NodeId;
  /** Editable-mesh asset whose `.topology` the stroke mutates. */
  assetId: AssetId;
}

/** A world-space point + optional surface normal handed to strokeAt(). */
export interface SculptSamplePoint {
  /** World-space brush position (the raycast hit point). */
  point: [number, number, number];
  /** World-space surface normal at the hit, if available. */
  normal?: [number, number, number];
}

export class SculptSession {
  private readonly deps: SculptSessionDeps;

  /** Active brush; defaults to a Draw brush until setBrush() is called. */
  private brush: SculptBrush = defaultBrush('draw');

  /** True between begin() and end() — a stroke is in progress. */
  private stroking = false;

  /**
   * Working copy of the topology accumulated across one stroke. Allocated in
   * begin(), mutated by strokeAt(), committed (once) in end(). `null` outside a
   * stroke. Currently never populated because no deformation runs.
   */
  private workingMesh: EditableMeshData | null = null;

  /** True once dispose() has run; guards against use-after-dispose. */
  private disposed = false;

  constructor(deps: SculptSessionDeps) {
    // Store deps for the future implementation. Nothing is attached to the
    // engine/canvas yet — a real session would add pointer listeners and a
    // brush-radius cursor overlay here (compare EditSession's constructor).
    this.deps = deps;
  }

  // ---- public API ---------------------------------------------------------

  /** Set the active brush. No geometry effect — just records the descriptor. */
  setBrush(brush: SculptBrush): void {
    // Copy so external mutation of the caller's object can't surprise us.
    this.brush = { ...brush };
  }

  /** Read back the active brush (handy for an overlay/cursor sizing later). */
  getBrush(): SculptBrush {
    return { ...this.brush };
  }

  /**
   * Begin a stroke. PLANNED: snapshot the live topology into `workingMesh`
   * (cloneMesh) so the whole drag commits as one undo step. NO-OP for now.
   */
  begin(): void {
    if (this.disposed || this.stroking) return;
    this.stroking = true;
    // PLANNED:
    //   this.workingMesh = cloneMesh(
    //     useEditorStore.getState().scene.assets.editableMeshes[this.deps.assetId].topology,
    //   );
    this.workingMesh = null; // placeholder — no snapshot taken.
    void this.deps; // deps unused until implementation; silence "assigned but unused".
  }

  /**
   * Apply the brush at a sampled point. PLANNED: gather vertices within
   * `brush.radius`, weight by falloff*strength, displace per brush kind, and
   * live-preview the working mesh. NO-OP for now — the argument is accepted and
   * ignored so callers (pointer handlers) can be wired ahead of the math.
   */
  strokeAt(_sample: SculptSamplePoint): void {
    if (this.disposed || !this.stroking) return;
    // PLANNED (per the algorithm in the file header):
    //   1. raycast already done by the caller -> `_sample.point` / `.normal`
    //   2. const topo = buildTopology(this.workingMesh!)
    //   3. for each vertex within radius: weight = falloffWeight(...) * strength
    //   4. displace along normal / toward average / toward center per brush.kind
    //   5. swap cached geometry for live preview (no command dispatched)
    // Intentionally does nothing.
  }

  /**
   * End the stroke. PLANNED: commit `workingMesh` exactly once via
   * commitMeshEdit so the stroke is a single undo step. NO-OP for now.
   */
  end(): void {
    if (this.disposed || !this.stroking) return;
    this.stroking = false;
    // PLANNED:
    //   if (this.workingMesh) {
    //     useEditorStore.getState().commitMeshEdit(
    //       this.workingMesh, `Sculpt ${this.brush.kind}`,
    //     );
    //   }
    this.workingMesh = null;
  }

  /** Tear down listeners/overlays. Idempotent. (Nothing attached yet.) */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stroking = false;
    this.workingMesh = null;
    // PLANNED: remove pointer listeners + brush cursor overlay added in the ctor.
  }
}
