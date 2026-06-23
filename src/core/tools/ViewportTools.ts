// ---------------------------------------------------------------------------
// ViewportTools — pointer picking + transform gizmos for the viewport.
//
// This is the imperative bridge between raw pointer/gizmo interaction in the
// THREE scene and the undoable Zustand store. It owns:
//   * a TransformControls gizmo (translate/rotate/scale) attached to the active
//     selected node's view object, writing edits back through store actions;
//   * a pointerdown picker that raycasts the content group and selects the hit
//     node (or clears selection on empty clicks);
//   * a SelectionOutline that highlights the current selection.
//
// Design rules baked in here:
//   * Persistent edits NEVER mutate the scene directly — every gizmo drag flows
//     through useEditorStore.setNodeTransform, which is undoable. Mid-drag
//     commits use merge=true so the whole drag collapses into ONE undo step; a
//     final non-merged commit on mouseUp closes that coalescing window so the
//     next drag is a fresh undo entry.
//   * Orbit controls are suspended while the gizmo is dragging (dragging-changed)
//     so camera and gizmo never fight over the pointer.
//   * Picking distinguishes click from drag (pointer travel threshold) and is
//     suppressed while the gizmo is the active interaction target. Locked nodes
//     are not selectable, matching SceneNode.locked semantics.
//
// Framework-agnostic: no React, no JSX. The UI just constructs one of these and
// forwards selection changes via refreshSelection().
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { RenderEngine } from '@core/engine/RenderEngine';
import type { SceneSynchronizer } from '@adapters/SceneSynchronizer';
import { readTransform } from '@adapters/threeConvert';
import { useEditorStore } from '@state/editorStore';
import type { NodeId } from '@domain/ids';
import { SelectionOutline } from './SelectionOutline';

/** Gizmo interaction mode, mirroring the store's TransformMode. */
export type ToolMode = 'select' | 'translate' | 'rotate' | 'scale';
/** Transform orientation; superset of TransformControls' two real spaces. */
export type ToolOrientation = 'global' | 'local' | 'view' | 'gimbal' | 'normal';

/** Pointer travel (px) above which a press is treated as a drag, not a click. */
const CLICK_DRAG_THRESHOLD = 4;

export class ViewportTools {
  private gizmo: TransformControls;
  private outline: SelectionOutline;

  private mode: ToolMode = 'select';
  private orientation: ToolOrientation = 'global';
  private snapEnabled = false;
  private snapStep = 1;
  /** When suspended (edit mode active), object picking + gizmo are disabled. */
  private suspended = false;

  /** The node the gizmo is currently editing (drives store write-back). */
  private activeId: NodeId | null = null;
  private currentSelection: NodeId[] = [];

  // Pointer-gesture bookkeeping for click-vs-drag discrimination.
  private downX = 0;
  private downY = 0;
  private downButton = 0;
  private moved = false;

  // Bound handlers retained so dispose() can remove them.
  private readonly onPointerDown = (e: PointerEvent) => this.handlePointerDown(e);
  private readonly onPointerMove = (e: PointerEvent) => this.handlePointerMove(e);
  private readonly onPointerUp = (e: PointerEvent) => this.handlePointerUp(e);
  private readonly onDraggingChanged = (e: { value: unknown }) =>
    this.handleDraggingChanged(e.value === true);
  private readonly onObjectChange = () => this.handleObjectChange();
  private readonly onGizmoMouseUp = () => this.handleGizmoMouseUp();

  constructor(
    private engine: RenderEngine,
    private synchronizer: SceneSynchronizer,
  ) {
    this.outline = new SelectionOutline(engine, synchronizer);

    this.gizmo = new TransformControls(engine.rig.camera, engine.renderer.domElement);
    this.gizmo.setMode('translate');
    this.gizmo.addEventListener('dragging-changed', this.onDraggingChanged);
    this.gizmo.addEventListener('objectChange', this.onObjectChange);
    this.gizmo.addEventListener('mouseUp', this.onGizmoMouseUp);
    // The gizmo extends Object3D in this build, so it is added to the scene
    // directly (not as a separate helper object).
    this.engine.scene.add(this.gizmo);

    const dom = this.engine.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
  }

  // ---- public API ---------------------------------------------------------

  /** select -> detach gizmo; translate/rotate/scale -> set + (re)attach. */
  setMode(mode: ToolMode): void {
    this.mode = mode;
    if (mode === 'select' || this.suspended) {
      this.gizmo.detach();
      return;
    }
    this.gizmo.setMode(mode);
    this.attachToActive();
  }

  /** Suspend/resume object-mode interaction (used while edit mode is active). */
  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    if (suspended) this.gizmo.detach();
    else this.attachToActive();
  }

  /** Update the gizmo target + outlines when the store selection changes. */
  refreshSelection(ids: NodeId[], activeId: NodeId | null): void {
    this.currentSelection = ids;
    this.activeId = activeId;
    this.outline.refresh(ids, activeId);
    this.attachToActive();
  }

  /** Map editor orientation onto the gizmo space (only world/local exist). */
  setOrientation(o: ToolOrientation): void {
    this.orientation = o;
    this.gizmo.setSpace(o === 'local' ? 'local' : 'world');
  }

  /** Enable/disable snapping and set the increment used by all three modes. */
  setSnap(enabled: boolean, step: number): void {
    this.snapEnabled = enabled;
    this.snapStep = step;
    this.applySnap();
  }

  dispose(): void {
    const dom = this.engine.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);

    this.gizmo.removeEventListener('dragging-changed', this.onDraggingChanged);
    this.gizmo.removeEventListener('objectChange', this.onObjectChange);
    this.gizmo.removeEventListener('mouseUp', this.onGizmoMouseUp);
    this.gizmo.detach();
    this.gizmo.removeFromParent();
    this.gizmo.dispose();

    this.outline.dispose();
  }

  // ---- gizmo wiring -------------------------------------------------------

  /** Attach the gizmo to the active node's view object, if eligible. */
  private attachToActive(): void {
    if (this.mode === 'select' || this.suspended || !this.activeId) {
      this.gizmo.detach();
      return;
    }
    const node = useEditorStore.getState().scene.nodes[this.activeId];
    if (!node || node.locked) {
      this.gizmo.detach();
      return;
    }
    const object = this.synchronizer.getObject(this.activeId);
    if (!object) {
      this.gizmo.detach();
      return;
    }
    // CameraRig swaps its camera instance on projection change, so re-sync the
    // gizmo's camera reference before (re)attaching.
    this.gizmo.camera = this.engine.rig.camera;
    this.gizmo.attach(object);
    // Re-apply space/snap because attach() can reset derived state.
    this.gizmo.setSpace(this.orientation === 'local' ? 'local' : 'world');
    this.applySnap();
  }

  private applySnap(): void {
    if (this.snapEnabled) {
      this.gizmo.setTranslationSnap(this.snapStep);
      // Rotation snaps are angular: reuse the step as degrees.
      this.gizmo.setRotationSnap(THREE.MathUtils.degToRad(this.snapStep));
      this.gizmo.setScaleSnap(this.snapStep);
    } else {
      this.gizmo.setTranslationSnap(null);
      this.gizmo.setRotationSnap(null);
      this.gizmo.setScaleSnap(null);
    }
  }

  /** Suspend orbit controls while dragging so they don't fight the gizmo. */
  private handleDraggingChanged(dragging: boolean): void {
    this.engine.rig.controls.enabled = !dragging;
  }

  /**
   * Live write-back during a drag. merge=true coalesces every objectChange in
   * the gesture into a single undo entry (the store keys merges by node id).
   */
  private handleObjectChange(): void {
    const id = this.activeId;
    if (!id) return;
    const object = this.gizmo.object;
    if (!object) return;
    useEditorStore.getState().setNodeTransform(id, readTransform(object), true);
    this.outline.update();
  }

  /**
   * Close the merge window at the end of a drag with a final non-merged commit,
   * so the NEXT drag starts a fresh undo step instead of folding into this one.
   */
  private handleGizmoMouseUp(): void {
    const id = this.activeId;
    if (!id) return;
    const object = this.gizmo.object;
    if (!object) return;
    useEditorStore.getState().setNodeTransform(id, readTransform(object), false);
  }

  // ---- pointer picking ----------------------------------------------------

  private handlePointerDown(e: PointerEvent): void {
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.downButton = e.button;
    this.moved = false;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.moved) return;
    if (Math.abs(e.clientX - this.downX) > CLICK_DRAG_THRESHOLD ||
        Math.abs(e.clientY - this.downY) > CLICK_DRAG_THRESHOLD) {
      this.moved = true;
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    // Only left-button clicks pick; ignore drags and gizmo interactions.
    if (this.suspended) return; // edit mode owns the pointer
    if (this.downButton !== 0 || e.button !== 0) return;
    if (this.moved) return;
    if (this.gizmo.dragging) return;

    const store = useEditorStore.getState();
    const additive = e.shiftKey;

    const hitId = this.pick(e);
    if (!hitId) {
      // Empty click: clear selection unless extending an existing one.
      if (!additive) store.clearSelection();
      return;
    }
    store.select([hitId], additive ? 'add' : 'replace');
  }

  /** NDC raycast against the content group; returns the first selectable node. */
  private pick(e: PointerEvent): NodeId | null {
    const dom = this.engine.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    const hits = this.engine.raycast(ndcX, ndcY);
    const nodes = useEditorStore.getState().scene.nodes;
    for (const hit of hits) {
      const id = this.synchronizer.resolveNodeId(hit.object);
      if (!id) continue;
      const node = nodes[id];
      if (!node || node.locked) continue; // locked nodes are unpickable
      return id;
    }
    return null;
  }
}
