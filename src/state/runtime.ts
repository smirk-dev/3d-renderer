// ---------------------------------------------------------------------------
// Runtime services holder.
//
// The RenderEngine and SceneSynchronizer are imperative, non-serializable, and
// must NOT live in reactive Zustand state (storing them there would churn every
// React render and break time-travel). Instead they live here as module-level
// singletons, wired up once when the viewport mounts. Store actions reach for
// them through these accessors to perform side effects (sync, framing, export).
// ---------------------------------------------------------------------------

import type { RenderEngine } from '@core/engine/RenderEngine';
import type { SceneSynchronizer } from '@adapters/SceneSynchronizer';
import type { EditSession } from '@core/edit/EditSession';
import { History } from '@domain/commands';

interface Runtime {
  engine: RenderEngine | null;
  synchronizer: SceneSynchronizer | null;
  /** Active edit-mode controller, or null in object mode (owned by ViewportPanel). */
  editSession: EditSession | null;
  history: History;
}

export const runtime: Runtime = {
  engine: null,
  synchronizer: null,
  editSession: null,
  history: new History(),
};

export function attachRuntime(engine: RenderEngine, synchronizer: SceneSynchronizer): void {
  runtime.engine = engine;
  runtime.synchronizer = synchronizer;
}

export function detachRuntime(): void {
  runtime.engine = null;
  runtime.synchronizer = null;
}
