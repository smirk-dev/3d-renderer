// ---------------------------------------------------------------------------
// MaterialAdapter — builds/updates THREE materials from domain MaterialAssets.
//
// Editable PBR materials authored in the inspector are the domain source of
// truth; this adapter realizes them as THREE.MeshStandardMaterial in the
// RenderCache. Imported materials are cached directly by the import pipeline and
// only pass through here when re-synced after an edit.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import type { MaterialAsset } from '@domain/assets';
import type { RenderCache } from '@core/engine/RenderCache';
import { colorToThree } from './threeConvert';

export function buildMaterial(asset: MaterialAsset, cache: RenderCache): THREE.Material {
  const mat = new THREE.MeshStandardMaterial();
  applyToMaterial(mat, asset, cache);
  cache.putMaterial(asset.id, mat);
  return mat;
}

export function applyToMaterial(
  mat: THREE.MeshStandardMaterial,
  asset: MaterialAsset,
  cache: RenderCache,
): void {
  mat.color = colorToThree(asset.baseColor);
  mat.metalness = asset.metalness;
  mat.roughness = asset.roughness;
  mat.emissive = colorToThree(asset.emissive);
  mat.emissiveIntensity = asset.emissiveIntensity;
  mat.opacity = asset.opacity;
  mat.transparent = asset.alphaMode === 'blend' || asset.opacity < 1;
  mat.alphaTest = asset.alphaMode === 'mask' ? asset.alphaCutoff : 0;
  mat.side = asset.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
  mat.flatShading = asset.flatShading;
  mat.aoMapIntensity = asset.aoIntensity;
  mat.normalScale = new THREE.Vector2(asset.normalScale, asset.normalScale);

  // Texture maps (resolved through the cache by TextureId).
  mat.map = bindTexture(asset.maps.baseColor?.textureId, cache, THREE.SRGBColorSpace);
  mat.normalMap = bindTexture(asset.maps.normal?.textureId, cache);
  mat.emissiveMap = bindTexture(asset.maps.emissive?.textureId, cache, THREE.SRGBColorSpace);
  mat.aoMap = bindTexture(asset.maps.ambientOcclusion?.textureId, cache);
  mat.alphaMap = bindTexture(asset.maps.opacity?.textureId, cache);
  const mr = bindTexture(asset.maps.metalnessRoughness?.textureId, cache);
  mat.metalnessMap = mr;
  mat.roughnessMap = mr;

  mat.needsUpdate = true;
}

function bindTexture(
  id: string | undefined,
  cache: RenderCache,
  colorSpace?: THREE.ColorSpace,
): THREE.Texture | null {
  if (!id) return null;
  const tex = cache.getTexture(id);
  if (tex && colorSpace) tex.colorSpace = colorSpace;
  return tex ?? null;
}
