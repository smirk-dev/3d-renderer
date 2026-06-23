// ---------------------------------------------------------------------------
// Scene graph: nodes, collections, and the serializable SceneDocument.
//
// SceneDocument is the single source of truth for everything in a project. The
// Zustand store holds it; the SceneSynchronizer reconciles it into THREE.*
// render objects; the persistence layer serializes it to .u3dproj. It contains
// zero Three.js references by design.
// ---------------------------------------------------------------------------

import type { AssetLibrary } from './assets';
import { emptyAssetLibrary } from './assets';
import type { AnimationState } from './animation';
import { emptyAnimationState } from './animation';
import type { CameraData, LightData } from './lighting';
import type { ModifierInstance } from './modifiers';
import type { PhysicsBody, WorldPhysics } from './physics';
import { defaultWorldPhysics } from './physics';
import type { RenderSettings, WorldSettings } from './render';
import { defaultRenderSettings, defaultWorldSettings } from './render';
import type { AssetId, CollectionId, MaterialId, NodeId } from './ids';
import { newCollectionId, newNodeId } from './ids';
import type { Transform, Vec3 } from './math';
import { identityTransform } from './math';

/** Current persisted schema version. Bump + add a migration on breaking change. */
export const SCHEMA_VERSION = 1;
export const APP_VERSION = '0.2.0';

export type NodeType =
  | 'mesh'
  | 'empty'
  | 'camera'
  | 'light'
  | 'curve'
  | 'text'
  | 'armature'
  | 'bone'
  | 'helper'
  | 'volume'
  | 'group';

export interface SceneNode {
  id: NodeId;
  name: string;
  type: NodeType;
  parent: NodeId | null;
  children: NodeId[];
  transform: Transform;

  /** Master toggle: rendered in the viewport. */
  visible: boolean;
  /** Hidden in viewport but still rendered to output. */
  hideInViewport: boolean;
  /** Excluded from output render only. */
  hideInRender: boolean;
  /** Selection lock — cannot be picked in the viewport. */
  locked: boolean;

  collectionId: CollectionId | null;
  tags: string[];

  // ---- Type-specific payloads (only the relevant one is populated) --------
  /** mesh: render geometry asset. */
  geometryId?: AssetId;
  /** mesh: editable topology asset (edit mode). */
  editableMeshId?: AssetId;
  /** mesh: materials, indexed by material slot. */
  materialIds?: MaterialId[];
  /** mesh: non-destructive modifier stack, evaluated bottom→top. */
  modifiers?: ModifierInstance[];
  /** mesh: rigid body / collider. */
  physics?: PhysicsBody;

  camera?: CameraData;
  light?: LightData;

  /** Extension point for curve/text/armature payloads + plugin data. */
  data?: Record<string, unknown>;
}

export interface Collection {
  id: CollectionId;
  name: string;
  color: string;
  visible: boolean;
  /** Excluded from render output. */
  excludeFromRender: boolean;
  expanded: boolean;
}

export interface SceneDocument {
  schemaVersion: number;
  metadata: {
    name: string;
    created: number;
    modified: number;
    appVersion: string;
  };
  nodes: Record<string, SceneNode>;
  /** Top-level node order (parent === null). */
  rootIds: NodeId[];
  collections: Record<string, Collection>;
  assets: AssetLibrary;
  /** Active camera node id, or null to use the free viewport camera. */
  activeCameraId: NodeId | null;
  world: WorldSettings;
  physics: WorldPhysics;
  animation: AnimationState;
  render: RenderSettings;
  /** 3D cursor position (pivot / spawn reference). */
  cursor: Vec3;
}

// ---- Factories -------------------------------------------------------------

export function createNode(partial: Partial<SceneNode> & { type: NodeType }): SceneNode {
  return {
    id: partial.id ?? newNodeId(),
    name: partial.name ?? defaultNodeName(partial.type),
    type: partial.type,
    parent: partial.parent ?? null,
    children: partial.children ?? [],
    transform: partial.transform ?? identityTransform(),
    visible: partial.visible ?? true,
    hideInViewport: partial.hideInViewport ?? false,
    hideInRender: partial.hideInRender ?? false,
    locked: partial.locked ?? false,
    collectionId: partial.collectionId ?? null,
    tags: partial.tags ?? [],
    geometryId: partial.geometryId,
    editableMeshId: partial.editableMeshId,
    materialIds: partial.materialIds,
    modifiers: partial.modifiers,
    physics: partial.physics,
    camera: partial.camera,
    light: partial.light,
    data: partial.data,
  };
}

function defaultNodeName(type: NodeType): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

export function createScene(name = 'Untitled'): SceneDocument {
  const now = stableNow();
  return {
    schemaVersion: SCHEMA_VERSION,
    metadata: { name, created: now, modified: now, appVersion: APP_VERSION },
    nodes: {},
    rootIds: [],
    collections: {},
    assets: emptyAssetLibrary(),
    activeCameraId: null,
    world: defaultWorldSettings(),
    physics: defaultWorldPhysics(),
    animation: emptyAnimationState(),
    render: defaultRenderSettings(),
    cursor: [0, 0, 0],
  };
}

export function defaultCollection(name = 'Collection'): Collection {
  return {
    id: newCollectionId(),
    name,
    color: '#8b949e',
    visible: true,
    excludeFromRender: false,
    expanded: true,
  };
}

// ---- Read helpers (pure) ---------------------------------------------------

export function getNode(scene: SceneDocument, id: NodeId): SceneNode | undefined {
  return scene.nodes[id];
}

export function getChildren(scene: SceneDocument, id: NodeId | null): SceneNode[] {
  const ids = id === null ? scene.rootIds : (scene.nodes[id]?.children ?? []);
  return ids.map((c) => scene.nodes[c]).filter(Boolean);
}

/** Depth-first walk from the roots (or a subtree), parents before children. */
export function walkNodes(
  scene: SceneDocument,
  visit: (node: SceneNode, depth: number) => void,
  rootId: NodeId | null = null,
): void {
  const roots = rootId === null ? scene.rootIds : [rootId];
  const stack: { id: NodeId; depth: number }[] = roots
    .slice()
    .reverse()
    .map((id) => ({ id, depth: 0 }));
  while (stack.length) {
    const { id, depth } = stack.pop()!;
    const node = scene.nodes[id];
    if (!node) continue;
    visit(node, depth);
    for (let i = node.children.length - 1; i >= 0; i--) {
      stack.push({ id: node.children[i], depth: depth + 1 });
    }
  }
}

/** All descendant ids of a node (excluding the node itself). */
export function descendantIds(scene: SceneDocument, id: NodeId): NodeId[] {
  const out: NodeId[] = [];
  walkNodes(scene, (n) => { if (n.id !== id) out.push(n.id); }, id);
  return out;
}

/**
 * Deterministic timestamp source. Centralized so tests and serialization
 * round-trips can stub it without touching Date.now() scattered across the app.
 */
let nowProvider: () => number = () => Date.now();
export function stableNow(): number { return nowProvider(); }
export function __setNowProvider(fn: () => number): void { nowProvider = fn; }
