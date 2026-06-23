// ---------------------------------------------------------------------------
// Asset data-blocks: geometry, material, texture, and editable-mesh state.
//
// Assets are shareable, reference-counted resources addressed by AssetId.
// Heavy binary geometry buffers are NOT inlined here at runtime — they live in
// the engine's RenderCache (THREE.BufferGeometry) and are packed separately by
// the persistence layer's BufferStore. The descriptor below carries metadata +
// (for procedural primitives) the parameters needed to regenerate them.
//
// This deliberate split of "editable / descriptor model" from "render cache"
// satisfies the performance requirement to separate editable mesh state from
// the render mesh.
// ---------------------------------------------------------------------------

import type { AssetId, MaterialId, TextureId } from './ids';
import type { Bounds, ColorRGB, Vec2 } from './math';
import type { EditableMeshData } from './mesh/types';

// ---- Geometry --------------------------------------------------------------

export type GeometrySource = 'import' | 'primitive' | 'procedural' | 'edited';

export type PrimitiveKind =
  | 'plane'
  | 'cube'
  | 'sphere'
  | 'icosphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'circle';

export interface PrimitiveDescriptor {
  kind: PrimitiveKind;
  /** Free-form parameters (size, segments, radius…) consumed by the factory. */
  params: Record<string, number>;
}

export interface GeometryAsset {
  id: AssetId;
  kind: 'geometry';
  name: string;
  source: GeometrySource;
  /** Present when the geometry can be procedurally regenerated. */
  primitive?: PrimitiveDescriptor;
  bounds: Bounds;
  /** Cached statistics for the inspector / status bar (no buffer walk needed). */
  stats: { vertices: number; triangles: number; uvChannels: number };
  /**
   * Stable key into the engine RenderCache for the live THREE.BufferGeometry.
   * For imported geometry this is the only link to the raw buffers at runtime.
   */
  renderKey: string;
}

// ---- Textures --------------------------------------------------------------

export type TextureColorSpace = 'srgb' | 'linear';
export type TextureWrap = 'repeat' | 'clamp' | 'mirror';

export interface TextureAsset {
  id: TextureId;
  kind: 'texture';
  name: string;
  /** Object URL / data URL / relative project path, resolved by AssetResolver. */
  source: string;
  colorSpace: TextureColorSpace;
  wrapS: TextureWrap;
  wrapT: TextureWrap;
  flipY: boolean;
  repeat: Vec2;
  offset: Vec2;
  /** When packed into a .u3dproj, the binary lives under this BufferStore key. */
  bufferKey?: string;
}

// ---- Materials (PBR metal-rough) -------------------------------------------

export type MaterialModel = 'standard' | 'physical' | 'basic' | 'points';
export type AlphaMode = 'opaque' | 'mask' | 'blend';

export interface TextureBinding {
  textureId: TextureId;
  /** UV channel index this map samples from. */
  uvChannel: number;
}

export interface MaterialAsset {
  id: MaterialId;
  kind: 'material';
  name: string;
  model: MaterialModel;

  baseColor: ColorRGB;
  metalness: number;
  roughness: number;
  emissive: ColorRGB;
  emissiveIntensity: number;
  opacity: number;
  alphaMode: AlphaMode;
  alphaCutoff: number;
  doubleSided: boolean;
  flatShading: boolean;
  ior: number;
  /** Ambient-occlusion map strength. */
  aoIntensity: number;
  /** Tangent-space normal map scale. */
  normalScale: number;

  maps: {
    baseColor?: TextureBinding;
    metalnessRoughness?: TextureBinding;
    normal?: TextureBinding;
    emissive?: TextureBinding;
    ambientOcclusion?: TextureBinding;
    opacity?: TextureBinding;
  };

  /**
   * Node-graph hook (reserved). The first material version exposes a parameter
   * panel; a node editor can later populate this without a schema migration.
   */
  graph?: unknown;
}

export function defaultMaterial(id: MaterialId, name = 'Material'): MaterialAsset {
  return {
    id,
    kind: 'material',
    name,
    model: 'standard',
    baseColor: [0.725, 0.762, 0.8],
    metalness: 0.1,
    roughness: 0.65,
    emissive: [0, 0, 0],
    emissiveIntensity: 1,
    opacity: 1,
    alphaMode: 'opaque',
    alphaCutoff: 0.5,
    doubleSided: true,
    flatShading: false,
    ior: 1.5,
    aoIntensity: 1,
    normalScale: 1,
    maps: {},
  };
}

// ---- Editable mesh (Phase 2 edit-mode topology) ----------------------------
//
// A robust editable topology lives separately from the render geometry. Phase 1
// reserves the shape; Phase 2 fills in a half-edge implementation with bridges
// to/from GeometryAsset (see TECH_DEBT.md).

export interface EditableMeshAsset {
  id: AssetId;
  kind: 'editableMesh';
  name: string;
  /** Render geometry this topology drives (cached under its renderKey). */
  geometryId: AssetId;
  /** Serializable editable topology (positions + n-gon faces + edge flags). */
  topology: EditableMeshData;
  /**
   * Monotonic edit counter. The SceneSynchronizer regenerates the cached render
   * geometry only when this changes, so do/undo/redo all flow through the normal
   * sync path without special-casing mesh edits.
   */
  revision: number;
  uvChannels: number;
}

export type AnyAsset =
  | GeometryAsset
  | TextureAsset
  | MaterialAsset
  | EditableMeshAsset;

export interface AssetLibrary {
  geometries: Record<string, GeometryAsset>;
  materials: Record<string, MaterialAsset>;
  textures: Record<string, TextureAsset>;
  editableMeshes: Record<string, EditableMeshAsset>;
}

export function emptyAssetLibrary(): AssetLibrary {
  return { geometries: {}, materials: {}, textures: {}, editableMeshes: {} };
}
