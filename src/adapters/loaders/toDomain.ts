// ---------------------------------------------------------------------------
// THREE scene graph -> domain nodes + assets.
//
// After a loader produces a THREE.Object3D tree, we traverse it ONCE, mirroring
// every object into a serializable SceneNode while parking the heavy live
// resources (BufferGeometry, Material) in the RenderCache under stable keys. The
// domain stays Three-free and cheap to clone for undo/redo; the cache owns the
// buffers. This is the import-side counterpart to the primitive factory.
//
// Conversion rules:
//  * Mesh        -> 'mesh' node (geometryId + materialIds, materials cached).
//  * Points      -> 'mesh' node with data.renderAs='points' (geometry cached).
//  * Light       -> 'light' node with best-effort LightData.
//  * Camera      -> 'camera' node with best-effort CameraData.
//  * Group/other -> 'group' node, purely to preserve hierarchy.
// Local transforms are read per-object via readTransform BEFORE any flattening,
// so the parent/child placement of the original file is preserved exactly.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import {
  type GeometryAsset,
  type MaterialAsset,
  type NodeBundle,
  type NodeId,
  type AssetId,
  type MaterialId,
  type SceneNode,
  type CameraData,
  type LightData,
  type ColorRGB,
  type Bounds,
  createNode,
  defaultMaterial,
  defaultCameraData,
  defaultLightData,
  newAssetId,
  newMaterialId,
} from '@domain';
import type { RenderCache } from '@core/engine/RenderCache';
import { colorFromThree, readTransform } from '@adapters/threeConvert';

/** Accumulator threaded through the recursive walk. */
interface Accumulator {
  cache: RenderCache;
  nodes: SceneNode[];
  roots: NodeId[];
  geometries: GeometryAsset[];
  materials: MaterialAsset[];
}

/**
 * Convert one loaded THREE root into domain nodes/assets, appending to `acc`.
 * `fileName` provides a fallback display name for unnamed roots.
 */
export function objectToBundle(
  root: THREE.Object3D,
  fileName: string,
  cache: RenderCache,
): NodeBundle {
  const acc: Accumulator = {
    cache,
    nodes: [],
    roots: [],
    geometries: [],
    materials: [],
  };
  const rootId = convert(root, null, fileName, acc);
  acc.roots.push(rootId);
  return {
    nodes: acc.nodes,
    roots: acc.roots,
    geometries: acc.geometries,
    materials: acc.materials,
    label: `Import ${fileName}`,
  };
}

/** Names of the top-level converted objects (filled during conversion). */
export function primaryNamesOf(bundle: NodeBundle): string[] {
  return bundle.roots
    .map((id) => bundle.nodes.find((n) => n.id === id)?.name)
    .filter((n): n is string => !!n);
}

// ---------------------------------------------------------------------------

function convert(
  obj: THREE.Object3D,
  parent: NodeId | null,
  fallbackName: string,
  acc: Accumulator,
): NodeId {
  const node = nodeFor(obj, parent, fallbackName, acc);
  acc.nodes.push(node);

  for (const child of obj.children) {
    // Skip the auto-generated bones/helpers we cannot meaningfully represent?
    // No — we preserve everything as group/mesh nodes to keep hierarchy intact.
    const childId = convert(child, node.id, child.name || 'Object', acc);
    node.children.push(childId);
  }
  return node.id;
}

function nodeFor(
  obj: THREE.Object3D,
  parent: NodeId | null,
  fallbackName: string,
  acc: Accumulator,
): SceneNode {
  const name = obj.name || fallbackName;
  const transform = readTransform(obj);

  // Mesh (including SkinnedMesh, which extends Mesh).
  if ((obj as THREE.Mesh).isMesh) {
    const mesh = obj as THREE.Mesh;
    const geometryId = registerGeometry(mesh.geometry, name, acc, 'mesh');
    const materialIds = registerMaterials(mesh.material, name, acc);
    return createNode({
      type: 'mesh',
      name,
      parent,
      transform,
      geometryId,
      materialIds,
    });
  }

  // Points / point clouds.
  if ((obj as THREE.Points).isPoints) {
    const points = obj as THREE.Points;
    const geometryId = registerGeometry(points.geometry, name, acc, 'points');
    return createNode({
      type: 'mesh',
      name,
      parent,
      transform,
      geometryId,
      materialIds: [],
      data: { renderAs: 'points' },
    });
  }

  // Lights.
  if ((obj as THREE.Light).isLight) {
    return createNode({
      type: 'light',
      name,
      parent,
      transform,
      light: lightDataFor(obj as THREE.Light),
    });
  }

  // Cameras.
  if ((obj as THREE.Camera).isCamera) {
    return createNode({
      type: 'camera',
      name,
      parent,
      transform,
      camera: cameraDataFor(obj as THREE.Camera),
    });
  }

  // Anything else (Group, Object3D, Bone, helpers) preserves hierarchy.
  return createNode({ type: 'group', name, parent, transform });
}

// ---- geometry --------------------------------------------------------------

function registerGeometry(
  geo: THREE.BufferGeometry,
  name: string,
  acc: Accumulator,
  kind: 'mesh' | 'points',
): AssetId {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox ?? new THREE.Box3();
  const bounds: Bounds = {
    min: [bb.min.x, bb.min.y, bb.min.z],
    max: [bb.max.x, bb.max.y, bb.max.z],
  };

  const pos = geo.getAttribute('position');
  const vertices = pos ? pos.count : 0;
  const triangles =
    kind === 'points'
      ? 0
      : geo.index
        ? Math.round(geo.index.count / 3)
        : Math.round(vertices / 3);
  const uvChannels = geo.getAttribute('uv') ? (geo.getAttribute('uv2') ? 2 : 1) : 0;

  const renderKey = newAssetId();
  acc.cache.putGeometry(renderKey, geo);

  const asset: GeometryAsset = {
    id: newAssetId(),
    kind: 'geometry',
    name: `${name} Mesh`,
    source: 'import',
    bounds,
    stats: { vertices, triangles, uvChannels },
    renderKey,
  };
  acc.geometries.push(asset);
  return asset.id;
}

// ---- materials -------------------------------------------------------------

function registerMaterials(
  material: THREE.Material | THREE.Material[] | undefined,
  name: string,
  acc: Accumulator,
): MaterialId[] {
  const list = material
    ? Array.isArray(material)
      ? material
      : [material]
    : [];
  if (list.length === 0) {
    // Geometry-only formats (STL, raw OBJ) — synthesize one default material so
    // the mesh renders and inspector edits have a concrete target.
    const asset = defaultMaterial(newMaterialId(), `${name} Material`);
    acc.materials.push(asset);
    acc.cache.putMaterial(asset.id, makeStandardFromAsset(asset));
    return [asset.id];
  }

  return list.map((m, i) => {
    const id = newMaterialId();
    // Keep the imported THREE material verbatim (preserves maps, vertex colors,
    // transparency, etc.) so the rendered result matches the legacy viewer.
    acc.cache.putMaterial(id, m);
    const asset = materialAssetFrom(m, id, `${name} Material ${list.length > 1 ? i + 1 : ''}`.trim());
    acc.materials.push(asset);
    return id;
  });
}

/** Best-effort metadata extraction from an imported THREE material. */
function materialAssetFrom(m: THREE.Material, id: MaterialId, name: string): MaterialAsset {
  const asset = defaultMaterial(id, name);
  const std = m as THREE.MeshStandardMaterial;

  if (std.color) asset.baseColor = colorFromThree(std.color) as ColorRGB;
  if (typeof std.metalness === 'number') asset.metalness = std.metalness;
  if (typeof std.roughness === 'number') asset.roughness = std.roughness;
  if (std.emissive) asset.emissive = colorFromThree(std.emissive) as ColorRGB;
  if (typeof std.emissiveIntensity === 'number') asset.emissiveIntensity = std.emissiveIntensity;
  if (typeof m.opacity === 'number') asset.opacity = m.opacity;
  if (m.transparent) asset.alphaMode = 'blend';
  asset.doubleSided = m.side === THREE.DoubleSide;
  if (typeof (std as { flatShading?: boolean }).flatShading === 'boolean') {
    asset.flatShading = std.flatShading;
  }
  // Texture maps stay on the live cached THREE material (which preserves the
  // imported THREE.Texture verbatim, matching the legacy viewer). We do NOT
  // synthesize TextureAssets / TextureBindings here: an empty textureId binding
  // would make the MaterialAdapter clear the map on the next re-sync. Map
  // presence is surfaced as a tag for the inspector instead of a fake binding.
  const presentMaps: string[] = [];
  if (std.map) presentMaps.push('baseColor');
  if (std.normalMap) presentMaps.push('normal');
  if (std.roughnessMap || std.metalnessMap) presentMaps.push('metalnessRoughness');
  if (std.emissiveMap) presentMaps.push('emissive');
  if (std.aoMap) presentMaps.push('ambientOcclusion');
  if (presentMaps.length) asset.graph = { importedMaps: presentMaps };

  return asset;
}

/** Build a concrete THREE material from a domain asset (for geometry-only imports). */
function makeStandardFromAsset(asset: MaterialAsset): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color().setRGB(
      asset.baseColor[0],
      asset.baseColor[1],
      asset.baseColor[2],
      THREE.LinearSRGBColorSpace,
    ),
    metalness: asset.metalness,
    roughness: asset.roughness,
    side: asset.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: asset.flatShading,
  });
}

// ---- lights / cameras ------------------------------------------------------

function lightDataFor(light: THREE.Light): LightData {
  let kind: LightData['kind'] = 'point';
  if ((light as THREE.DirectionalLight).isDirectionalLight) kind = 'directional';
  else if ((light as THREE.SpotLight).isSpotLight) kind = 'spot';
  else if ((light as THREE.HemisphereLight).isHemisphereLight) kind = 'hemisphere';
  else if ((light as THREE.RectAreaLight).isRectAreaLight) kind = 'area';
  else if ((light as THREE.PointLight).isPointLight) kind = 'point';

  const data = defaultLightData(kind);
  if (light.color) data.color = colorFromThree(light.color) as ColorRGB;
  if (typeof light.intensity === 'number') data.intensity = light.intensity;
  const spot = light as THREE.SpotLight;
  if (typeof spot.angle === 'number') data.angle = spot.angle;
  if (typeof spot.penumbra === 'number') data.penumbra = spot.penumbra;
  if (typeof spot.distance === 'number') data.distance = spot.distance;
  if (typeof spot.decay === 'number') data.decay = spot.decay;
  return data;
}

function cameraDataFor(camera: THREE.Camera): CameraData {
  const data = defaultCameraData();
  const persp = camera as THREE.PerspectiveCamera;
  if (persp.isPerspectiveCamera) {
    data.projection = 'perspective';
    if (typeof persp.fov === 'number') data.fov = persp.fov;
    if (typeof persp.near === 'number') data.near = persp.near;
    if (typeof persp.far === 'number') data.far = persp.far;
  }
  const ortho = camera as THREE.OrthographicCamera;
  if (ortho.isOrthographicCamera) {
    data.projection = 'orthographic';
    if (typeof ortho.top === 'number') data.orthoSize = ortho.top;
    if (typeof ortho.near === 'number') data.near = ortho.near;
    if (typeof ortho.far === 'number') data.far = ortho.far;
  }
  return data;
}
