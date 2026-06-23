// ---------------------------------------------------------------------------
// SelectionOutline — viewport highlight for selected nodes.
//
// Draws a THREE.BoxHelper around each selected node's view object and groups
// them under a single THREE.Group added to engine.scene. The active node gets a
// brighter "active" color; the rest use the "selected" color. Helpers are cheap
// throwaways: they are fully rebuilt + disposed on every refresh, which keeps
// this stateless and avoids tracking per-node object identity.
//
// Tradeoff: BoxHelper shows an axis-aligned world bounding box, not a tight
// silhouette. It is robust (works for meshes, groups, lights, empties) and has
// no postprocessing cost — good enough as the default selection affordance,
// while a full outline pass can be layered on later via the plugin system.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import type { RenderEngine } from '@core/engine/RenderEngine';
import type { SceneSynchronizer } from '@adapters/SceneSynchronizer';
import type { NodeId } from '@domain/ids';

const ACTIVE_COLOR = 0xffb454; // warm amber for the active object
const SELECTED_COLOR = 0x4493f8; // accent blue for additional selection

export class SelectionOutline {
  private group = new THREE.Group();
  private helpers: THREE.BoxHelper[] = [];

  constructor(
    private engine: RenderEngine,
    private synchronizer: SceneSynchronizer,
  ) {
    this.group.name = 'SelectionOutlines';
    // Render outlines on top; never raycast against them.
    this.group.renderOrder = 999;
    this.engine.scene.add(this.group);
  }

  /** Rebuild the outline set for the given selection. */
  refresh(ids: NodeId[], activeId: NodeId | null): void {
    this.clear();
    for (const id of ids) {
      const object = this.synchronizer.getObject(id);
      if (!object) continue;
      const color = id === activeId ? ACTIVE_COLOR : SELECTED_COLOR;
      const helper = new THREE.BoxHelper(object, color);
      helper.userData.isGizmo = true; // exclude from picking semantics
      const mat = helper.material as THREE.LineBasicMaterial;
      mat.depthTest = false;
      mat.transparent = true;
      mat.toneMapped = false;
      helper.renderOrder = 999;
      this.group.add(helper);
      this.helpers.push(helper);
    }
  }

  /** Recompute box extents (call when transforms change mid-frame). */
  update(): void {
    for (const h of this.helpers) h.update();
  }

  private clear(): void {
    for (const h of this.helpers) {
      h.removeFromParent();
      h.geometry.dispose();
      (h.material as THREE.Material).dispose();
    }
    this.helpers = [];
  }

  dispose(): void {
    this.clear();
    this.group.removeFromParent();
  }
}
