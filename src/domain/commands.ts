// ---------------------------------------------------------------------------
// Command pattern + undo/redo history.
//
// A Command is a reversible operation on a SceneDocument. The History stack
// owns the linear undo/redo timeline. The Zustand store is the only thing that
// holds the live document, so commands are pure transforms (scene in → scene
// out) plus captured inverse data. Rapid edits (slider drags) coalesce via
// `mergeKey` so they collapse into a single undo step.
//
// Every mutation that changes persistent state MUST go through a command so it
// participates in undo/redo and is observable by the history panel.
// ---------------------------------------------------------------------------

import type { SceneDocument, SceneNode } from './scene';
import { descendantIds, stableNow } from './scene';
import * as ops from './sceneOps';
import type { NodeId } from './ids';
import type { Transform } from './math';
import type {
  EditableMeshAsset,
  GeometryAsset,
  MaterialAsset,
  TextureAsset,
} from './assets';

export interface Command {
  readonly label: string;
  /** Commands with the same mergeKey (issued back-to-back) collapse into one. */
  readonly mergeKey?: string;
  do(scene: SceneDocument): SceneDocument;
  undo(scene: SceneDocument): SceneDocument;
  /**
   * Absorb a newer same-mergeKey command, returning a merged command that keeps
   * THIS command's inverse but the newer forward state. Return null to refuse.
   */
  coalesce?(next: Command): Command | null;
}

/** Serializable record for the history UI panel (not used for replay). */
export interface HistoryEntry {
  index: number;
  label: string;
  timestamp: number;
  current: boolean;
}

export class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];
  private timestamps: number[] = [];
  private listeners = new Set<() => void>();

  constructor(private readonly limit = 200) {}

  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Run a command forward, recording it (or coalescing with the previous). */
  execute(scene: SceneDocument, cmd: Command): SceneDocument {
    const next = cmd.do(scene);
    const top = this.undoStack[this.undoStack.length - 1];
    if (
      top &&
      cmd.mergeKey &&
      top.mergeKey === cmd.mergeKey &&
      this.redoStack.length === 0 &&
      top.coalesce
    ) {
      const merged = top.coalesce(cmd);
      if (merged) {
        this.undoStack[this.undoStack.length - 1] = merged;
        this.timestamps[this.timestamps.length - 1] = stableNow();
        this.emit();
        return next;
      }
    }
    this.undoStack.push(cmd);
    this.timestamps.push(stableNow());
    this.redoStack.length = 0;
    if (this.undoStack.length > this.limit) {
      this.undoStack.shift();
      this.timestamps.shift();
    }
    this.emit();
    return next;
  }

  undo(scene: SceneDocument): SceneDocument {
    const cmd = this.undoStack.pop();
    if (!cmd) return scene;
    this.redoStack.push(cmd);
    this.emit();
    return cmd.undo(scene);
  }

  redo(scene: SceneDocument): SceneDocument {
    const cmd = this.redoStack.pop();
    if (!cmd) return scene;
    this.undoStack.push(cmd);
    this.emit();
    return cmd.do(scene);
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.timestamps.length = 0;
    this.emit();
  }

  entries(): HistoryEntry[] {
    return this.undoStack.map((c, i) => ({
      index: i,
      label: c.label,
      timestamp: this.timestamps[i] ?? 0,
      current: i === this.undoStack.length - 1,
    }));
  }

  private emit(): void { for (const fn of this.listeners) fn(); }
}

// ---------------------------------------------------------------------------
// Concrete commands
// ---------------------------------------------------------------------------

export function addNodeCommand(
  node: SceneNode,
  index?: number,
): Command {
  return {
    label: `Add ${node.name}`,
    do: (s) => ops.addNode(s, node, index),
    undo: (s) => ops.removeNodes(s, [node.id]),
  };
}

/**
 * Remove nodes (and subtrees). Captures the affected parents' child orderings
 * and the removed node objects so undo restores exact structure + order.
 */
export function removeNodesCommand(scene: SceneDocument, ids: NodeId[]): Command {
  // Closure of nodes to be removed.
  const removalSet = new Set<NodeId>();
  for (const id of ids) {
    if (!scene.nodes[id]) continue;
    removalSet.add(id);
    for (const d of descendantIds(scene, id)) removalSet.add(d);
  }
  const removalRoots = [...removalSet].filter((id) => {
    const p = scene.nodes[id]?.parent;
    return p === null || p === undefined || !removalSet.has(p);
  });
  const removedNodes = [...removalSet].map((id) => scene.nodes[id]);
  const prevRootIds = [...scene.rootIds];
  const affectedParents = new Map<NodeId, NodeId[]>();
  for (const id of removalRoots) {
    const p = scene.nodes[id]?.parent;
    if (p && !affectedParents.has(p)) {
      affectedParents.set(p, [...(scene.nodes[p]?.children ?? [])]);
    }
  }
  const prevActiveCamera = scene.activeCameraId;
  const label = removalRoots.length === 1
    ? `Delete ${scene.nodes[removalRoots[0]]?.name ?? 'object'}`
    : `Delete ${removalRoots.length} objects`;

  return {
    label,
    do: (s) => ops.removeNodes(s, removalRoots),
    undo: (s) => {
      const next: SceneDocument = {
        ...s,
        nodes: { ...s.nodes },
        rootIds: prevRootIds.filter((r) => true),
        metadata: { ...s.metadata, modified: stableNow() },
        activeCameraId: prevActiveCamera,
      };
      for (const n of removedNodes) next.nodes[n.id] = n;
      for (const [parentId, children] of affectedParents) {
        if (next.nodes[parentId]) {
          next.nodes[parentId] = { ...next.nodes[parentId], children: [...children] };
        }
      }
      next.rootIds = [...prevRootIds];
      return next;
    },
  };
}

export function renameNodeCommand(
  scene: SceneDocument,
  id: NodeId,
  name: string,
): Command {
  const prev = scene.nodes[id]?.name ?? '';
  return {
    label: `Rename to ${name}`,
    do: (s) => ops.updateNode(s, id, { name }),
    undo: (s) => ops.updateNode(s, id, { name: prev }),
  };
}

export function setTransformCommand(
  scene: SceneDocument,
  id: NodeId,
  transform: Transform,
  mergeKey = `transform:${id}`,
): Command {
  const prev = scene.nodes[id]?.transform;
  const cmd: Command = {
    label: 'Transform',
    mergeKey,
    do: (s) => ops.setTransform(s, id, transform),
    undo: (s) => (prev ? ops.setTransform(s, id, prev) : s),
    coalesce(next) {
      // Keep this command's "prev" (oldest), adopt next's forward value.
      return { ...next, undo: cmd.undo, coalesce: cmd.coalesce };
    },
  };
  return cmd;
}

/** Generic patch command capturing the prior values of the patched keys. */
export function updateNodeCommand(
  scene: SceneDocument,
  id: NodeId,
  patch: Partial<SceneNode>,
  label = 'Edit object',
): Command {
  const node = scene.nodes[id];
  const prev: Partial<SceneNode> = {};
  if (node) {
    for (const k of Object.keys(patch) as (keyof SceneNode)[]) {
      (prev as Record<string, unknown>)[k] = node[k];
    }
  }
  return {
    label,
    do: (s) => ops.updateNode(s, id, patch),
    undo: (s) => ops.updateNode(s, id, prev),
  };
}

/** Bulk insertion used by the import pipeline and primitive factory: adds many
 * nodes (already internally parented) plus their asset-library entries. */
export interface NodeBundle {
  nodes: SceneNode[];
  /** Top-level node ids (parent === null) to append to the scene roots. */
  roots: NodeId[];
  geometries?: GeometryAsset[];
  materials?: MaterialAsset[];
  textures?: TextureAsset[];
  editableMeshes?: EditableMeshAsset[];
  label?: string;
}

export function addNodesCommand(bundle: NodeBundle): Command {
  const assetIds = {
    geometries: (bundle.geometries ?? []).map((a) => a.id),
    materials: (bundle.materials ?? []).map((a) => a.id),
    textures: (bundle.textures ?? []).map((a) => a.id),
    editableMeshes: (bundle.editableMeshes ?? []).map((a) => a.id),
  };
  return {
    label: bundle.label ?? `Add ${bundle.roots.length} object(s)`,
    do: (s) => {
      const next: SceneDocument = {
        ...s,
        nodes: { ...s.nodes },
        rootIds: [...s.rootIds],
        assets: {
          geometries: { ...s.assets.geometries },
          materials: { ...s.assets.materials },
          textures: { ...s.assets.textures },
          editableMeshes: { ...s.assets.editableMeshes },
        },
        metadata: { ...s.metadata, modified: stableNow() },
      };
      for (const a of bundle.geometries ?? []) next.assets.geometries[a.id] = a;
      for (const a of bundle.materials ?? []) next.assets.materials[a.id] = a;
      for (const a of bundle.textures ?? []) next.assets.textures[a.id] = a;
      for (const a of bundle.editableMeshes ?? []) next.assets.editableMeshes[a.id] = a;
      for (const n of bundle.nodes) next.nodes[n.id] = n;
      for (const r of bundle.roots) if (!next.rootIds.includes(r)) next.rootIds.push(r);
      return next;
    },
    undo: (s) => {
      const next: SceneDocument = {
        ...s,
        nodes: { ...s.nodes },
        rootIds: s.rootIds.filter((r) => !bundle.roots.includes(r)),
        assets: {
          geometries: { ...s.assets.geometries },
          materials: { ...s.assets.materials },
          textures: { ...s.assets.textures },
          editableMeshes: { ...s.assets.editableMeshes },
        },
        metadata: { ...s.metadata, modified: stableNow() },
      };
      for (const n of bundle.nodes) delete next.nodes[n.id];
      for (const id of assetIds.geometries) delete next.assets.geometries[id];
      for (const id of assetIds.materials) delete next.assets.materials[id];
      for (const id of assetIds.textures) delete next.assets.textures[id];
      for (const id of assetIds.editableMeshes) delete next.assets.editableMeshes[id];
      return next;
    },
  };
}

/** Patch a material asset (base color, roughness, maps…) with undo. */
export function updateMaterialCommand(
  scene: SceneDocument,
  id: string,
  patch: Partial<MaterialAsset>,
  label = 'Edit material',
): Command {
  const prev = scene.assets.materials[id];
  const prevSlice: Partial<MaterialAsset> = {};
  if (prev) for (const k of Object.keys(patch) as (keyof MaterialAsset)[]) {
    (prevSlice as Record<string, unknown>)[k] = prev[k];
  }
  const write = (s: SceneDocument, p: Partial<MaterialAsset>): SceneDocument => {
    const cur = s.assets.materials[id];
    if (!cur) return s;
    return {
      ...s,
      metadata: { ...s.metadata, modified: stableNow() },
      assets: { ...s.assets, materials: { ...s.assets.materials, [id]: { ...cur, ...p } } },
    };
  };
  return {
    label,
    mergeKey: `material:${id}`,
    do: (s) => write(s, patch),
    undo: (s) => write(s, prevSlice),
    coalesce(next) { return { ...next, undo: this.undo, coalesce: this.coalesce }; },
  };
}

/** Patch world settings (background, ambient, environment) with undo. */
export function updateWorldCommand(
  scene: SceneDocument,
  patch: Partial<SceneDocument['world']>,
  label = 'World settings',
): Command {
  const prev: Partial<SceneDocument['world']> = {};
  for (const k of Object.keys(patch) as (keyof SceneDocument['world'])[]) {
    (prev as Record<string, unknown>)[k] = scene.world[k];
  }
  return {
    label,
    mergeKey: 'world',
    do: (s) => ({ ...s, world: { ...s.world, ...patch } }),
    undo: (s) => ({ ...s, world: { ...s.world, ...prev } }),
    coalesce(next) { return { ...next, undo: this.undo, coalesce: this.coalesce }; },
  };
}

/** Patch render settings (tone mapping, exposure, shadows…) with undo. */
export function updateRenderCommand(
  scene: SceneDocument,
  patch: Partial<SceneDocument['render']>,
  label = 'Render settings',
): Command {
  const prev: Partial<SceneDocument['render']> = {};
  for (const k of Object.keys(patch) as (keyof SceneDocument['render'])[]) {
    (prev as Record<string, unknown>)[k] = scene.render[k];
  }
  return {
    label,
    mergeKey: 'render',
    do: (s) => ({ ...s, render: { ...s.render, ...patch } }),
    undo: (s) => ({ ...s, render: { ...s.render, ...prev } }),
    coalesce(next) { return { ...next, undo: this.undo, coalesce: this.coalesce }; },
  };
}

export function reparentNodeCommand(
  scene: SceneDocument,
  id: NodeId,
  newParent: NodeId | null,
  newLocalTransform: Transform,
  index?: number,
): Command {
  const prevParent = scene.nodes[id]?.parent ?? null;
  const prevTransform = scene.nodes[id]?.transform;
  const prevIndex = (() => {
    const siblings = prevParent === null
      ? scene.rootIds
      : (scene.nodes[prevParent]?.children ?? []);
    return siblings.indexOf(id);
  })();
  return {
    label: 'Reparent',
    do: (s) => {
      const moved = ops.reparentNode(s, id, newParent, index);
      return ops.setTransform(moved, id, newLocalTransform);
    },
    undo: (s) => {
      const moved = ops.reparentNode(s, id, prevParent, prevIndex);
      return prevTransform ? ops.setTransform(moved, id, prevTransform) : moved;
    },
  };
}
