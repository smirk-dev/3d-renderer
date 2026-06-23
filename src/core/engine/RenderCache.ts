// ---------------------------------------------------------------------------
// RenderCache — the bridge between lightweight domain asset descriptors and the
// heavy live THREE.* resources.
//
// The domain model never holds a THREE.BufferGeometry or THREE.Material. Those
// live here, addressed by the same keys the domain uses (geometry renderKey,
// MaterialId, TextureId). This is the concrete realization of the "separate
// editable model from render cache" performance requirement: imported buffers
// are parked here once and reused, while the domain stays cheap to clone for
// undo/redo.
// ---------------------------------------------------------------------------

import * as THREE from 'three';

export class RenderCache {
  private geometries = new Map<string, THREE.BufferGeometry>();
  private materials = new Map<string, THREE.Material | THREE.Material[]>();
  private textures = new Map<string, THREE.Texture>();

  // ---- geometry ----
  putGeometry(renderKey: string, geo: THREE.BufferGeometry): void {
    const existing = this.geometries.get(renderKey);
    if (existing && existing !== geo) existing.dispose();
    this.geometries.set(renderKey, geo);
  }
  getGeometry(renderKey: string): THREE.BufferGeometry | undefined {
    return this.geometries.get(renderKey);
  }
  hasGeometry(renderKey: string): boolean {
    return this.geometries.has(renderKey);
  }
  disposeGeometry(renderKey: string): void {
    this.geometries.get(renderKey)?.dispose();
    this.geometries.delete(renderKey);
  }

  // ---- materials ----
  putMaterial(id: string, mat: THREE.Material | THREE.Material[]): void {
    const existing = this.materials.get(id);
    if (existing && existing !== mat) disposeMaterial(existing);
    this.materials.set(id, mat);
  }
  getMaterial(id: string): THREE.Material | THREE.Material[] | undefined {
    return this.materials.get(id);
  }
  disposeMaterial(id: string): void {
    const m = this.materials.get(id);
    if (m) disposeMaterial(m);
    this.materials.delete(id);
  }

  // ---- textures ----
  putTexture(id: string, tex: THREE.Texture): void {
    const existing = this.textures.get(id);
    if (existing && existing !== tex) existing.dispose();
    this.textures.set(id, tex);
  }
  getTexture(id: string): THREE.Texture | undefined {
    return this.textures.get(id);
  }
  disposeTexture(id: string): void {
    this.textures.get(id)?.dispose();
    this.textures.delete(id);
  }

  /** Free everything (project close / scene clear). */
  disposeAll(): void {
    for (const g of this.geometries.values()) g.dispose();
    for (const m of this.materials.values()) disposeMaterial(m);
    for (const t of this.textures.values()) t.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();
  }

  stats(): { geometries: number; materials: number; textures: number } {
    return {
      geometries: this.geometries.size,
      materials: this.materials.size,
      textures: this.textures.size,
    };
  }
}

function disposeMaterial(m: THREE.Material | THREE.Material[]): void {
  const arr = Array.isArray(m) ? m : [m];
  for (const mat of arr) {
    const anyMat = mat as unknown as Record<string, { dispose?: () => void } | undefined>;
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) {
      anyMat[key]?.dispose?.();
    }
    mat.dispose();
  }
}
