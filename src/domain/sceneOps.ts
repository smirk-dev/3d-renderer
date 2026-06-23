// ---------------------------------------------------------------------------
// Pure, immutable structural operations on a SceneDocument.
//
// Every function returns a NEW document (structural sharing where cheap) and
// never mutates its input. Commands are built on top of these so undo/redo is
// just "swap in the previous document". Keeping these pure also makes them
// trivially unit-testable.
// ---------------------------------------------------------------------------

import type {
  Collection,
  SceneDocument,
  SceneNode,
} from './scene';
import { descendantIds, stableNow } from './scene';
import type { NodeId } from './ids';
import type { Transform } from './math';

/** Shallow-clone the doc and bump its modified timestamp. */
function touch(scene: SceneDocument): SceneDocument {
  return {
    ...scene,
    nodes: { ...scene.nodes },
    metadata: { ...scene.metadata, modified: stableNow() },
  };
}

export function addNode(
  scene: SceneDocument,
  node: SceneNode,
  index?: number,
): SceneDocument {
  const next = touch(scene);
  next.nodes[node.id] = node;
  if (node.parent === null) {
    const roots = [...next.rootIds];
    insertAt(roots, node.id, index);
    next.rootIds = roots;
  } else {
    const parent = next.nodes[node.parent];
    if (parent) {
      const children = [...parent.children];
      insertAt(children, node.id, index);
      next.nodes[node.parent] = { ...parent, children };
    }
  }
  return next;
}

/** Remove nodes and their entire subtrees. */
export function removeNodes(scene: SceneDocument, ids: NodeId[]): SceneDocument {
  const next = touch(scene);
  const toRemove = new Set<NodeId>();
  for (const id of ids) {
    if (!next.nodes[id]) continue;
    toRemove.add(id);
    for (const d of descendantIds(scene, id)) toRemove.add(d);
  }
  for (const id of toRemove) {
    const node = next.nodes[id];
    if (!node) continue;
    detachFromParent(next, node);
    delete next.nodes[id];
  }
  if (next.activeCameraId && toRemove.has(next.activeCameraId)) {
    next.activeCameraId = null;
  }
  return next;
}

/** Replace a node with a patched copy (shallow merge of top-level fields). */
export function updateNode(
  scene: SceneDocument,
  id: NodeId,
  patch: Partial<SceneNode>,
): SceneDocument {
  const node = scene.nodes[id];
  if (!node) return scene;
  const next = touch(scene);
  next.nodes[id] = { ...node, ...patch };
  return next;
}

export function setTransform(
  scene: SceneDocument,
  id: NodeId,
  transform: Transform,
): SceneDocument {
  return updateNode(scene, id, { transform });
}

/**
 * Reparent a node, keeping it out of cycles. `newParent === null` makes it a
 * root. `index` controls sibling order. World transform preservation is the
 * caller's concern (the command computes the new local transform).
 */
export function reparentNode(
  scene: SceneDocument,
  id: NodeId,
  newParent: NodeId | null,
  index?: number,
): SceneDocument {
  const node = scene.nodes[id];
  if (!node) return scene;
  if (newParent === id) return scene;
  if (newParent && descendantIds(scene, id).includes(newParent)) return scene; // cycle guard

  const next = touch(scene);
  const fresh = { ...next.nodes[id], parent: newParent };
  detachFromParent(next, next.nodes[id]);
  next.nodes[id] = fresh;
  if (newParent === null) {
    const roots = [...next.rootIds];
    insertAt(roots, id, index);
    next.rootIds = roots;
  } else {
    const parent = next.nodes[newParent];
    if (parent) {
      const children = [...parent.children];
      insertAt(children, id, index);
      next.nodes[newParent] = { ...parent, children };
    }
  }
  return next;
}

export function addCollection(scene: SceneDocument, collection: Collection): SceneDocument {
  return {
    ...scene,
    collections: { ...scene.collections, [collection.id]: collection },
  };
}

// ---- internals -------------------------------------------------------------

function insertAt<T>(arr: T[], item: T, index?: number): void {
  if (index === undefined || index < 0 || index >= arr.length) arr.push(item);
  else arr.splice(index, 0, item);
}

/** Remove a node id from its current parent's children (or the roots). */
function detachFromParent(next: SceneDocument, node: SceneNode): void {
  if (node.parent === null) {
    next.rootIds = next.rootIds.filter((r) => r !== node.id);
  } else {
    const parent = next.nodes[node.parent];
    if (parent) {
      next.nodes[node.parent] = {
        ...parent,
        children: parent.children.filter((c) => c !== node.id),
      };
    }
  }
}
