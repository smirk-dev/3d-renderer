// ---------------------------------------------------------------------------
// SceneSynchronizer — reconciles the domain SceneDocument into THREE objects.
//
// This is the heart of the "domain model + adapters" architecture. The UI never
// touches THREE objects; it edits the SceneDocument, and this class diffs the
// document against the live scene graph, creating/updating/removing view
// objects under engine.contentGroup. Picking walks back from a hit Object3D to
// its NodeId via userData.
//
// Reconciliation is incremental: per-node signatures avoid rebuilding meshes
// when only the transform changed, and reparenting happens only on actual
// hierarchy changes.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import type { RenderEngine } from '@core/engine/RenderEngine';
import {
  type SceneDocument,
  type SceneNode,
  walkNodes,
} from '@domain/scene';
import type { NodeId } from '@domain/ids';
import { colorToThree } from './threeConvert';
import { applyTransform, decomposeMatrix } from './threeConvert';
import { toBufferGeometry } from './meshBridge';
import type { Transform } from '@domain/math';

interface ViewRecord {
  object: THREE.Object3D;
  /** Signature of structural inputs; mesh body is rebuilt when this changes. */
  signature: string;
  parent: NodeId | null;
}

export class SceneSynchronizer {
  private records = new Map<NodeId, ViewRecord>();
  /** Last render-geometry revision applied per geometry renderKey (edit mode). */
  private meshRevisions = new Map<string, number>();

  constructor(private engine: RenderEngine) {}

  /** Reconcile the full document. Safe to call on every store change. */
  sync(scene: SceneDocument): void {
    // 1. Remove view objects for deleted nodes.
    for (const [id, rec] of this.records) {
      if (!scene.nodes[id]) {
        rec.object.removeFromParent();
        disposeViewObject(rec.object);
        this.records.delete(id);
      }
    }

    // 2. Create/update, parents before children (walk is DFS pre-order).
    walkNodes(scene, (node) => this.syncNode(scene, node));

    // 3. Regenerate render geometry for edited meshes (revision changed).
    this.syncEditableMeshes(scene);

    // 4. World + studio lighting.
    this.applyWorld(scene);
  }

  /**
   * When an EditableMeshAsset's revision changes (an edit op, or undo/redo), the
   * cached render geometry is stale. Rebuild it from the topology and re-point
   * the live meshes. The first sighting of a mesh only records a baseline (no
   * rebuild) so an untouched edit-mode mesh keeps its original imported geometry
   * (and UVs) until the user actually edits it.
   */
  private syncEditableMeshes(scene: SceneDocument): void {
    for (const id in scene.assets.editableMeshes) {
      const asset = scene.assets.editableMeshes[id];
      if (!asset?.topology) continue;
      const geo = scene.assets.geometries[asset.geometryId];
      if (!geo) continue;
      const key = geo.renderKey;
      const last = this.meshRevisions.get(key);
      if (last === undefined) { this.meshRevisions.set(key, asset.revision); continue; }
      if (last === asset.revision) continue;

      const newGeo = toBufferGeometry(asset.topology);
      this.engine.cache.putGeometry(key, newGeo); // disposes the prior geometry
      this.meshRevisions.set(key, asset.revision);

      for (const [nodeId, rec] of this.records) {
        if (scene.nodes[nodeId]?.geometryId !== asset.geometryId) continue;
        const mesh = rec.object as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry = newGeo;
      }
    }
  }

  private syncNode(scene: SceneDocument, node: SceneNode): void {
    const sig = signatureOf(node);
    let rec = this.records.get(node.id);

    if (!rec || rec.signature !== sig) {
      const object = this.buildObject(scene, node);
      object.userData.nodeId = node.id;
      if (rec) {
        rec.object.removeFromParent();
        disposeViewObject(rec.object);
      }
      rec = { object, signature: sig, parent: null };
      this.records.set(node.id, rec);
    }

    applyTransform(rec.object, node.transform);
    rec.object.visible = node.visible && !node.hideInViewport;

    // Parent into the correct place (only when changed).
    if (rec.parent !== node.parent) {
      const parentObj = node.parent
        ? this.records.get(node.parent)?.object ?? this.engine.contentGroup
        : this.engine.contentGroup;
      parentObj.add(rec.object);
      rec.parent = node.parent;
    }
  }

  private buildObject(scene: SceneDocument, node: SceneNode): THREE.Object3D {
    switch (node.type) {
      case 'mesh':
        return this.buildMesh(scene, node);
      case 'light':
        return this.buildLight(node);
      case 'camera':
        return makeCameraGizmo();
      default:
        // empty / group / helper / curve / text / armature / bone / volume:
        // a transform-carrying group for now.
        return new THREE.Group();
    }
  }

  private buildMesh(scene: SceneDocument, node: SceneNode): THREE.Object3D {
    const geoAsset = node.geometryId ? scene.assets.geometries[node.geometryId] : undefined;
    const geo = geoAsset ? this.engine.cache.getGeometry(geoAsset.renderKey) : undefined;
    if (!geo) return new THREE.Group(); // geometry not resolved yet

    const renderAs = (node.data?.renderAs as string) ?? 'mesh';
    if (renderAs === 'points') {
      const mat = new THREE.PointsMaterial({
        size: 0.02,
        sizeAttenuation: true,
        vertexColors: !!geo.getAttribute('color'),
        color: 0xffffff,
      });
      return new THREE.Points(geo, mat);
    }

    const materials = (node.materialIds ?? [])
      .map((id) => this.engine.cache.getMaterial(id))
      .filter(Boolean) as THREE.Material[];
    const material = materials.length === 0
      ? defaultStandardMaterial()
      : materials.length === 1
        ? materials[0]
        : materials;

    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildLight(node: SceneNode): THREE.Object3D {
    const d = node.light;
    if (!d) return new THREE.Group();
    let light: THREE.Light;
    const color = colorToThree(d.color);
    switch (d.kind) {
      case 'directional': light = new THREE.DirectionalLight(color, d.intensity); break;
      case 'spot': {
        const s = new THREE.SpotLight(color, d.intensity, d.distance, d.angle, d.penumbra, d.decay);
        light = s; break;
      }
      case 'area': light = new THREE.RectAreaLight(color, d.intensity, d.width, d.height); break;
      case 'hemisphere': light = new THREE.HemisphereLight(color, 0x444455, d.intensity); break;
      case 'point':
      default: light = new THREE.PointLight(color, d.intensity, d.distance, d.decay); break;
    }
    if ('castShadow' in light) light.castShadow = d.castShadow;
    return light;
  }

  private applyWorld(scene: SceneDocument): void {
    this.engine.setBackground(colorToThree(scene.world.backgroundColor));
    this.engine.lighting.applyWorld(scene.world);
    // Studio rig only when the user hasn't authored lights.
    let lightCount = 0;
    for (const id in scene.nodes) if (scene.nodes[id].type === 'light') lightCount++;
    this.engine.lighting.setStudioEnabled(lightCount === 0);
  }

  // ---- picking ------------------------------------------------------------
  getObject(id: NodeId): THREE.Object3D | undefined {
    return this.records.get(id)?.object;
  }

  /** World-space bounds enclosing the given nodes' view objects (or null). */
  boundsOf(ids: NodeId[]): { min: [number, number, number]; max: [number, number, number] } | null {
    const box = new THREE.Box3();
    let any = false;
    for (const id of ids) {
      const obj = this.records.get(id)?.object;
      if (!obj) continue;
      const b = new THREE.Box3().setFromObject(obj);
      if (!b.isEmpty()) { box.union(b); any = true; }
    }
    if (!any || box.isEmpty()) return null;
    return {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    };
  }

  /**
   * Local transform that keeps `childId`'s current world transform if it were
   * reparented under `parentId` (null = scene root). Used by the outliner so
   * drag-reparenting preserves world placement, like "keep transform".
   */
  computeLocalUnderParent(childId: NodeId, parentId: NodeId | null): Transform | null {
    const child = this.records.get(childId)?.object;
    if (!child) return null;
    child.updateWorldMatrix(true, false);
    const parentObj = parentId
      ? this.records.get(parentId)?.object ?? this.engine.contentGroup
      : this.engine.contentGroup;
    parentObj.updateWorldMatrix(true, false);
    const parentInv = parentObj.matrixWorld.clone().invert();
    const local = parentInv.multiply(child.matrixWorld);
    return decomposeMatrix(local);
  }

  /** Map a raycast hit back to the owning NodeId by climbing parents. */
  resolveNodeId(obj: THREE.Object3D): NodeId | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData?.nodeId) return cur.userData.nodeId as NodeId;
      cur = cur.parent;
    }
    return null;
  }

  dispose(): void {
    for (const rec of this.records.values()) {
      rec.object.removeFromParent();
      disposeViewObject(rec.object);
    }
    this.records.clear();
  }
}

// ---- helpers ---------------------------------------------------------------

function signatureOf(node: SceneNode): string {
  // Inputs that require rebuilding the THREE object (not just re-applying TRS).
  return [
    node.type,
    node.geometryId ?? '',
    (node.materialIds ?? []).join(','),
    node.data?.renderAs ?? '',
    node.light?.kind ?? '',
  ].join('|');
}

function defaultStandardMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b9c2cc'),
    metalness: 0.1,
    roughness: 0.65,
    side: THREE.DoubleSide,
  });
}

function makeCameraGizmo(): THREE.Object3D {
  // Lightweight wireframe frustum so authored cameras are visible/selectable.
  const geo = new THREE.ConeGeometry(0.4, 0.8, 4, 1, true);
  geo.rotateX(Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0x4493f8, wireframe: true });
  const gizmo = new THREE.Mesh(geo, mat);
  gizmo.userData.isGizmo = true;
  return gizmo;
}

function disposeViewObject(obj: THREE.Object3D): void {
  // Dispose only resources the synchronizer created (gizmos / fallback mats).
  // Cached geometries/materials (shared, owned by RenderCache) are NOT disposed.
  obj.traverse((c) => {
    const mesh = c as THREE.Mesh;
    if (mesh.userData?.isGizmo) {
      mesh.geometry?.dispose();
      const m = mesh.material;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m?.dispose();
    }
  });
}
