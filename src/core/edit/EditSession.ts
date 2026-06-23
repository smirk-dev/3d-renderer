// ---------------------------------------------------------------------------
// EditSession — the imperative controller for edit mode.
//
// Owns the edit-mode overlay, a transform gizmo bound to a proxy at the
// selection pivot, and the canvas pointer handlers for sub-element picking.
// All persistent change still flows through undoable store actions
// (editSelectElement / commitMeshEdit); this class only does the imperative
// glue (raycasting, gizmo math, live preview during a drag).
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { RenderEngine } from '@core/engine/RenderEngine';
import type { SceneSynchronizer } from '@adapters/SceneSynchronizer';
import { useEditorStore } from '@state/editorStore';
import type { NodeId, AssetId } from '@domain/ids';
import type { EditableMeshData, ElementType, MeshSelection } from '@domain/mesh/types';
import { cloneMesh } from '@domain/mesh/types';
import { selectionVertices, selectionCentroid } from '@domain/mesh/topology';
import { toBufferGeometry } from '@adapters/meshBridge';
import { EditModeOverlay } from './EditModeOverlay';

type GizmoMode = 'select' | 'translate' | 'rotate' | 'scale';
const CLICK_DRAG_THRESHOLD = 4;

export class EditSession {
  private overlay: EditModeOverlay;
  private gizmo: TransformControls;
  private proxy = new THREE.Object3D();

  private nodeId: NodeId;
  private assetId: AssetId;
  private gizmoMode: GizmoMode = 'translate';

  // Drag bookkeeping.
  private dragBaseline: { mesh: EditableMeshData; verts: number[]; localPos: THREE.Vector3[]; pivotWorld: THREE.Vector3; nodeWorld: THREE.Matrix4; nodeWorldInv: THREE.Matrix4 } | null = null;
  private downX = 0; private downY = 0; private moved = false; private downButton = 0;

  private readonly onDown = (e: PointerEvent) => { this.downX = e.clientX; this.downY = e.clientY; this.downButton = e.button; this.moved = false; };
  private readonly onMove = (e: PointerEvent) => {
    if (!this.moved && (Math.abs(e.clientX - this.downX) > CLICK_DRAG_THRESHOLD || Math.abs(e.clientY - this.downY) > CLICK_DRAG_THRESHOLD)) this.moved = true;
  };
  private readonly onUp = (e: PointerEvent) => this.handlePointerUp(e);
  private readonly onDraggingChanged = (e: { value: unknown }) => this.handleDragging(e.value === true);
  private readonly onObjectChange = () => this.handleObjectChange();

  constructor(
    private engine: RenderEngine,
    private synchronizer: SceneSynchronizer,
    nodeId: NodeId,
    assetId: AssetId,
  ) {
    this.nodeId = nodeId;
    this.assetId = assetId;
    this.overlay = new EditModeOverlay(engine);

    this.engine.scene.add(this.proxy);
    this.gizmo = new TransformControls(engine.rig.camera, engine.renderer.domElement);
    this.gizmo.setMode('translate');
    this.gizmo.addEventListener('dragging-changed', this.onDraggingChanged);
    this.gizmo.addEventListener('objectChange', this.onObjectChange);
    this.engine.scene.add(this.gizmo);

    const dom = engine.renderer.domElement;
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerup', this.onUp);

    this.refresh();
  }

  // ---- public API ---------------------------------------------------------

  setGizmoMode(mode: GizmoMode): void {
    this.gizmoMode = mode;
    if (mode === 'select') { this.gizmo.detach(); return; }
    this.gizmo.setMode(mode);
    this.positionGizmo();
  }

  /** Re-read topology + selection from the store and rebuild visuals/gizmo. */
  refresh(): void {
    const mesh = this.mesh();
    const sel = this.selection();
    const elementMode = useEditorStore.getState().edit.elementMode;
    const nodeObject = this.synchronizer.getObject(this.nodeId);
    this.overlay.rebuild(mesh, sel, elementMode, nodeObject);
    this.positionGizmo();
  }

  dispose(): void {
    const dom = this.engine.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onDown);
    dom.removeEventListener('pointermove', this.onMove);
    dom.removeEventListener('pointerup', this.onUp);
    this.gizmo.removeEventListener('dragging-changed', this.onDraggingChanged);
    this.gizmo.removeEventListener('objectChange', this.onObjectChange);
    this.gizmo.detach();
    this.gizmo.removeFromParent();
    this.gizmo.dispose();
    this.engine.scene.remove(this.proxy);
    this.overlay.dispose();
  }

  // ---- helpers ------------------------------------------------------------

  private mesh(): EditableMeshData {
    return useEditorStore.getState().scene.assets.editableMeshes[this.assetId].topology;
  }
  private selection(): MeshSelection {
    return useEditorStore.getState().edit.selection;
  }

  /** Place the gizmo proxy at the world-space centroid of the selection. */
  private positionGizmo(): void {
    const sel = this.selection();
    const verts = [...selectionVertices(this.mesh(), sel)];
    const obj = this.synchronizer.getObject(this.nodeId);
    if (!verts.length || this.gizmoMode === 'select' || !obj) { this.gizmo.detach(); return; }
    obj.updateWorldMatrix(true, false);
    const c = selectionCentroid(this.mesh(), verts);
    const world = new THREE.Vector3(c[0], c[1], c[2]).applyMatrix4(obj.matrixWorld);
    this.proxy.position.copy(world);
    this.proxy.quaternion.identity();
    this.proxy.scale.setScalar(1);
    this.proxy.updateMatrixWorld(true);
    this.gizmo.camera = this.engine.rig.camera;
    this.gizmo.attach(this.proxy);
  }

  // ---- gizmo drag (move/rotate/scale selected vertices) -------------------

  private handleDragging(dragging: boolean): void {
    this.engine.rig.controls.enabled = !dragging;
    if (dragging) this.beginDrag();
    else this.endDrag();
  }

  private beginDrag(): void {
    const mesh = cloneMesh(this.mesh());
    const sel = this.selection();
    const verts = [...selectionVertices(mesh, sel)];
    const obj = this.synchronizer.getObject(this.nodeId);
    if (!obj) return;
    obj.updateWorldMatrix(true, false);
    const nodeWorld = obj.matrixWorld.clone();
    const nodeWorldInv = nodeWorld.clone().invert();
    const localPos = verts.map((v) => new THREE.Vector3(mesh.positions[3 * v], mesh.positions[3 * v + 1], mesh.positions[3 * v + 2]));
    this.dragBaseline = { mesh, verts, localPos, pivotWorld: this.proxy.position.clone(), nodeWorld, nodeWorldInv };
  }

  private handleObjectChange(): void {
    const b = this.dragBaseline;
    if (!b) return;
    // Apply the proxy's pivot-relative transform to each baseline vertex.
    for (let i = 0; i < b.verts.length; i++) {
      const worldP = b.localPos[i].clone().applyMatrix4(b.nodeWorld);
      const rel = worldP.sub(b.pivotWorld);
      rel.multiply(this.proxy.scale);
      rel.applyQuaternion(this.proxy.quaternion);
      const aWorld = rel.add(this.proxy.position);
      const local = aWorld.applyMatrix4(b.nodeWorldInv);
      const v = b.verts[i];
      b.mesh.positions[3 * v] = local.x;
      b.mesh.positions[3 * v + 1] = local.y;
      b.mesh.positions[3 * v + 2] = local.z;
    }
    // Live preview: swap the cached geometry + rebuild overlay without committing.
    const geoAsset = useEditorStore.getState().scene.assets.geometries[
      useEditorStore.getState().scene.assets.editableMeshes[this.assetId].geometryId
    ];
    if (geoAsset) {
      this.engine.cache.putGeometry(geoAsset.renderKey, toBufferGeometry(b.mesh));
      const obj = this.synchronizer.getObject(this.nodeId) as THREE.Mesh | undefined;
      if (obj?.isMesh) obj.geometry = this.engine.cache.getGeometry(geoAsset.renderKey)!;
    }
    const nodeObject = this.synchronizer.getObject(this.nodeId);
    this.overlay.rebuild(b.mesh, this.selection(), useEditorStore.getState().edit.elementMode, nodeObject);
  }

  private endDrag(): void {
    const b = this.dragBaseline;
    this.dragBaseline = null;
    if (!b) return;
    const label = this.gizmoMode === 'translate' ? 'Move' : this.gizmoMode === 'rotate' ? 'Rotate' : 'Scale';
    useEditorStore.getState().commitMeshEdit(b.mesh, `${label} vertices`);
  }

  // ---- sub-element picking ------------------------------------------------

  private handlePointerUp(e: PointerEvent): void {
    if (this.downButton !== 0 || e.button !== 0 || this.moved || this.gizmo.dragging) return;
    const mode = useEditorStore.getState().edit.elementMode;
    const ndc = this.ndc(e);
    if (!ndc) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), this.engine.rig.camera);
    const dist = this.engine.rig.camera.position.distanceTo(this.proxy.position) || 5;
    ray.params.Points = { threshold: dist * 0.012 };
    ray.params.Line = { threshold: dist * 0.012 };

    const targets = this.overlay.pickTargets();
    const store = useEditorStore.getState();
    const additive = e.shiftKey;

    if (mode === 'vertex') {
      const hit = ray.intersectObject(targets.points, false)[0];
      if (hit?.index !== undefined) store.editSelectElement('vertex', hit.index, additive);
      else if (!additive) store.clearEditSelection();
    } else if (mode === 'edge') {
      const hit = ray.intersectObject(targets.edges, false)[0];
      if (hit?.index !== undefined) {
        const seg = Math.floor(hit.index / 2);
        const key = this.overlay.edgeList[seg];
        if (key) store.editSelectElement('edge', key, additive);
      } else if (!additive) store.clearEditSelection();
    } else {
      const hit = ray.intersectObject(targets.faces, false)[0];
      if (hit?.faceIndex !== undefined) {
        const f = this.overlay.faceOfTriangle[hit.faceIndex];
        if (f !== undefined) store.editSelectElement('face', f, additive);
      } else if (!additive) store.clearEditSelection();
    }
  }

  private ndc(e: PointerEvent): { x: number; y: number } | null {
    const rect = this.engine.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: -((e.clientY - rect.top) / rect.height) * 2 + 1,
    };
  }
}
