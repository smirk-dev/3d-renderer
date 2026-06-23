// ---------------------------------------------------------------------------
// Commands for editable-mesh edits. Like all commands these are pure
// SceneDocument transforms; the store turns the resulting revision bump into a
// render-geometry regeneration via the synchronizer (see SceneSynchronizer).
// ---------------------------------------------------------------------------

import type { Command } from '../commands';
import type { SceneDocument } from '../scene';
import { stableNow } from '../scene';
import type { AssetId } from '../ids';
import type { Bounds } from '../math';
import type { EditableMeshAsset, GeometryAsset } from '../assets';
import type { EditableMeshData } from './types';
import { meshStats } from './types';

/** Attach a freshly-built editable mesh to a node (entering edit mode). */
export function attachEditableMeshCommand(
  nodeId: string,
  asset: EditableMeshAsset,
): Command {
  return {
    label: 'Enter edit mode',
    do: (s) => withAsset(s, asset, nodeId),
    undo: (s) => {
      const next = cloneAssets(s);
      delete next.assets.editableMeshes[asset.id];
      const node = next.nodes[nodeId];
      if (node) next.nodes[nodeId] = { ...node, editableMeshId: undefined };
      return next;
    },
  };
}

/** Apply a new topology to an editable mesh + refresh its render geometry asset. */
export function applyMeshEditCommand(
  scene: SceneDocument,
  assetId: AssetId,
  nextTopology: EditableMeshData,
  nextBounds: Bounds,
  label: string,
): Command | null {
  const asset = scene.assets.editableMeshes[assetId];
  if (!asset) return null;
  const geo = scene.assets.geometries[asset.geometryId];

  const prevTopology = asset.topology;
  const prevRevision = asset.revision;
  const prevGeo = geo;
  const stats = meshStats(nextTopology);

  const write = (
    s: SceneDocument,
    topology: EditableMeshData,
    revision: number,
    geometry: GeometryAsset | undefined,
  ): SceneDocument => {
    const next = cloneAssets(s);
    const cur = next.assets.editableMeshes[assetId];
    if (cur) next.assets.editableMeshes[assetId] = { ...cur, topology, revision };
    if (geometry) next.assets.geometries[geometry.id] = geometry;
    next.metadata = { ...next.metadata, modified: stableNow() };
    return next;
  };

  const nextGeo: GeometryAsset | undefined = geo
    ? {
        ...geo,
        source: 'edited',
        bounds: nextBounds,
        stats: { vertices: stats.vertices, triangles: stats.triangles, uvChannels: 0 },
      }
    : undefined;

  return {
    label,
    do: (s) => write(s, nextTopology, prevRevision + 1, nextGeo),
    undo: (s) => write(s, prevTopology, prevRevision, prevGeo),
  };
}

function cloneAssets(s: SceneDocument): SceneDocument {
  return {
    ...s,
    nodes: { ...s.nodes },
    assets: {
      geometries: { ...s.assets.geometries },
      materials: { ...s.assets.materials },
      textures: { ...s.assets.textures },
      editableMeshes: { ...s.assets.editableMeshes },
    },
  };
}

function withAsset(s: SceneDocument, asset: EditableMeshAsset, nodeId: string): SceneDocument {
  const next = cloneAssets(s);
  next.assets.editableMeshes[asset.id] = asset;
  const node = next.nodes[nodeId];
  if (node) next.nodes[nodeId] = { ...node, editableMeshId: asset.id };
  return next;
}
