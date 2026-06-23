import { describe, it, expect } from 'vitest';
import type { Bounds, Vec3 } from '../math';
import type { GeometryAsset, EditableMeshAsset } from '../assets';
import type { SceneDocument } from '../scene';
import { createScene, createNode } from '../scene';
import { newAssetId } from '../ids';
import type { AssetId } from '../ids';
import { History } from '../commands';
import type { EditableMeshData } from './types';
import { meshStats } from './types';
import { applyMeshEditCommand, attachEditableMeshCommand } from './meshCommands';

// ---- pure bounds (mirrors adapters/meshBridge.editableBounds, no THREE) -----
function boundsOf(mesh: EditableMeshData): Bounds {
  if (!mesh.positions.length) return { min: [0, 0, 0], max: [0, 0, 0] };
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const v = mesh.positions[i + a];
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  return { min, max };
}

const triangle = (): EditableMeshData => ({
  positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
  faces: [[0, 1, 2]],
});

/** A bigger topology to apply over the triangle (a quad => different stats/bounds). */
const quad = (): EditableMeshData => ({
  positions: [0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0],
  faces: [[0, 1, 2, 3]],
});

/** Build a minimal scene: one mesh node + a GeometryAsset + an EditableMeshAsset. */
function buildScene(topology: EditableMeshData): {
  scene: SceneDocument;
  nodeId: string;
  geometryId: AssetId;
  editId: AssetId;
} {
  let scene = createScene('test');
  const geometryId = newAssetId();
  const editId = newAssetId();
  const stats = meshStats(topology);

  const geo: GeometryAsset = {
    id: geometryId,
    kind: 'geometry',
    name: 'Geo',
    source: 'edited',
    bounds: boundsOf(topology),
    stats: { vertices: stats.vertices, triangles: stats.triangles, uvChannels: 0 },
    renderKey: 'rk_test',
  };
  const edit: EditableMeshAsset = {
    id: editId,
    kind: 'editableMesh',
    name: 'Edit',
    geometryId,
    topology,
    revision: 0,
    uvChannels: 0,
  };
  const node = createNode({ type: 'mesh', name: 'Mesh', geometryId, editableMeshId: editId });

  scene = {
    ...scene,
    nodes: { [node.id]: node },
    rootIds: [node.id],
    assets: {
      ...scene.assets,
      geometries: { [geometryId]: geo },
      editableMeshes: { [editId]: edit },
    },
  };
  return { scene, nodeId: node.id, geometryId, editId };
}

describe('meshCommands', () => {
  it('applyMeshEditCommand: do bumps revision + updates topology/geometry; undo round-trips', () => {
    const { scene, geometryId, editId } = buildScene(triangle());
    const before = scene.assets.editableMeshes[editId];
    const prevTopology = before.topology;
    const prevRevision = before.revision;
    const prevGeo = scene.assets.geometries[geometryId];

    const next = quad();
    const cmd = applyMeshEditCommand(scene, editId, next, boundsOf(next), 'Quad it');
    expect(cmd).not.toBeNull();

    const history = new History();
    const afterDo = history.execute(scene, cmd!);

    // Revision bumped by exactly 1.
    const editAfter = afterDo.assets.editableMeshes[editId];
    expect(editAfter.revision).toBe(prevRevision + 1);
    // Topology swapped to the new mesh.
    expect(editAfter.topology).toEqual(next);
    expect(editAfter.topology.faces[0].length).toBe(4);
    // Geometry stats + bounds refreshed from the new topology.
    const geoAfter = afterDo.assets.geometries[geometryId];
    expect(geoAfter.source).toBe('edited');
    expect(geoAfter.stats.vertices).toBe(4);
    expect(geoAfter.stats.triangles).toBe(2); // quad -> 2 tris
    expect(geoAfter.bounds).toEqual({ min: [0, 0, 0], max: [2, 2, 0] });
    // Original scene object untouched (commands are pure transforms).
    expect(scene.assets.editableMeshes[editId].revision).toBe(prevRevision);

    // Undo restores the previous topology + revision exactly.
    const afterUndo = history.undo(afterDo);
    const editRestored = afterUndo.assets.editableMeshes[editId];
    expect(editRestored.revision).toBe(prevRevision);
    expect(editRestored.topology).toEqual(prevTopology);
    const geoRestored = afterUndo.assets.geometries[geometryId];
    expect(geoRestored.bounds).toEqual(prevGeo.bounds);
    expect(geoRestored.stats).toEqual(prevGeo.stats);
  });

  it('applyMeshEditCommand: direct do/undo also round-trips (no History)', () => {
    const { scene, editId } = buildScene(triangle());
    const next = quad();
    const cmd = applyMeshEditCommand(scene, editId, next, boundsOf(next), 'Quad it')!;

    const done = cmd.do(scene);
    expect(done.assets.editableMeshes[editId].revision).toBe(1);
    expect(done.assets.editableMeshes[editId].topology).toEqual(next);

    const undone = cmd.undo(done);
    expect(undone.assets.editableMeshes[editId].revision).toBe(0);
    expect(undone.assets.editableMeshes[editId].topology).toEqual(triangle());
  });

  it('applyMeshEditCommand returns null for a missing asset', () => {
    const { scene } = buildScene(triangle());
    const missing = applyMeshEditCommand(scene, newAssetId(), quad(), boundsOf(quad()), 'noop');
    expect(missing).toBeNull();
  });

  it('attachEditableMeshCommand: do sets node.editableMeshId + adds asset; undo removes both', () => {
    // Start from a node WITHOUT an editable mesh attached.
    let scene = createScene('attach');
    const geometryId = newAssetId();
    const node = createNode({ type: 'mesh', name: 'Mesh', geometryId });
    scene = {
      ...scene,
      nodes: { [node.id]: node },
      rootIds: [node.id],
    };
    expect(scene.nodes[node.id].editableMeshId).toBeUndefined();
    expect(Object.keys(scene.assets.editableMeshes)).toHaveLength(0);

    const asset: EditableMeshAsset = {
      id: newAssetId(),
      kind: 'editableMesh',
      name: 'Edit',
      geometryId,
      topology: triangle(),
      revision: 0,
      uvChannels: 0,
    };
    const cmd = attachEditableMeshCommand(node.id, asset);

    const history = new History();
    const afterDo = history.execute(scene, cmd);
    expect(afterDo.nodes[node.id].editableMeshId).toBe(asset.id);
    expect(afterDo.assets.editableMeshes[asset.id]).toBe(asset);

    const afterUndo = history.undo(afterDo);
    expect(afterUndo.nodes[node.id].editableMeshId).toBeUndefined();
    expect(afterUndo.assets.editableMeshes[asset.id]).toBeUndefined();

    // Original scene object never mutated.
    expect(scene.nodes[node.id].editableMeshId).toBeUndefined();
    expect(Object.keys(scene.assets.editableMeshes)).toHaveLength(0);
  });
});
