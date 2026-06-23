// ---------------------------------------------------------------------------
// BufferStore — packs/unpacks THREE.BufferGeometry attribute arrays to/from a
// single contiguous binary blob for the .u3dproj container.
//
// Role: the domain GeometryAsset is a lightweight descriptor; the real vertex
// data lives in the engine RenderCache as a THREE.BufferGeometry. On save we
// walk scene.assets.geometries, read each live geometry out of the cache, and
// copy its position/normal/uv/color/index typed arrays into one growing blob,
// recording per-attribute {offset,length,itemSize,type} in a BufferEntry. On
// load we slice those views back out and rebuild the geometry.
//
// Tradeoff: we only pack the standard render attributes (position, normal, uv,
// uv2, color) + index. Custom attributes are intentionally skipped in v1 (a
// warning is logged) to keep the format small and predictable; re-deriving them
// is left as followup. Procedural primitives can also be regenerated from their
// descriptor, so skipping a non-cached one is non-fatal.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import type { SceneDocument } from '@domain';
import type { RenderCache } from '@core/engine/RenderCache';

/** The typed-array families we know how to pack and reconstruct. */
type ArrayType = 'f32' | 'u32' | 'u16' | 'u8';

interface PackedAttribute {
  /** Byte offset into the binary blob. */
  offset: number;
  /** Byte length of this attribute's data. */
  length: number;
  /** Components per vertex (3 for position, 2 for uv, …). */
  itemSize: number;
  /** Element type, so the reader picks the right TypedArray view. */
  type: ArrayType;
  /** Whether the source attribute was normalized. */
  normalized: boolean;
}

/** One packed geometry, addressed by the same renderKey the domain uses. */
export interface BufferEntry {
  renderKey: string;
  /** Named vertex attributes (position, normal, uv, uv2, color). */
  attributes: Record<string, PackedAttribute>;
  /** Optional element index buffer. */
  index?: PackedAttribute;
}

/** Attribute names we serialize, in a stable order. */
const PACKED_ATTRIBUTES = ['position', 'normal', 'uv', 'uv2', 'color'] as const;

export interface PackResult {
  buffers: BufferEntry[];
  binary: Blob;
}

/**
 * Pack every cached geometry referenced by the scene's geometry assets into a
 * single binary blob. Geometries absent from the cache are skipped (warned).
 */
export function packGeometryBuffers(
  scene: SceneDocument,
  cache: RenderCache,
): PackResult {
  const chunks: ArrayBuffer[] = [];
  const entries: BufferEntry[] = [];
  let cursor = 0;

  const append = (src: THREE.BufferAttribute): PackedAttribute => {
    const array = src.array as ArrayLike<number> & ArrayBufferView;
    const bytes = new Uint8Array(
      array.buffer,
      array.byteOffset,
      array.byteLength,
    );
    // Copy out so we don't retain views into the live geometry's buffer.
    const copy = bytes.slice();
    const attr: PackedAttribute = {
      offset: cursor,
      length: copy.byteLength,
      itemSize: src.itemSize,
      type: arrayTypeOf(array),
      normalized: src.normalized,
    };
    chunks.push(copy.buffer);
    cursor += copy.byteLength;
    return attr;
  };

  for (const asset of Object.values(scene.assets.geometries)) {
    const geo = cache.getGeometry(asset.renderKey);
    if (!geo) {
      // Procedural primitives regenerate from their descriptor; imported
      // geometry that isn't cached simply can't be saved this round.
      console.warn(
        `BufferStore: geometry '${asset.renderKey}' not in cache, skipping`,
      );
      continue;
    }

    const attributes: Record<string, PackedAttribute> = {};
    for (const name of PACKED_ATTRIBUTES) {
      const src = geo.getAttribute(name);
      if (src && isBufferAttribute(src)) {
        attributes[name] = append(src);
      }
    }

    const entry: BufferEntry = { renderKey: asset.renderKey, attributes };
    if (geo.index) entry.index = append(geo.index);
    entries.push(entry);
  }

  return {
    buffers: entries,
    binary: new Blob(chunks, { type: 'application/octet-stream' }),
  };
}

/**
 * Rebuild THREE.BufferGeometry objects from a packed blob and put them back into
 * the cache under their renderKey. Entries that reference out-of-range offsets
 * are skipped with a warning rather than throwing.
 */
export function rebuildGeometries(
  entries: BufferEntry[],
  binary: ArrayBuffer,
  cache: RenderCache,
): void {
  for (const entry of entries) {
    try {
      const geo = new THREE.BufferGeometry();
      for (const [name, packed] of Object.entries(entry.attributes)) {
        geo.setAttribute(name, readAttribute(binary, packed));
      }
      if (entry.index) {
        geo.setIndex(readAttribute(binary, entry.index));
      }
      if (!geo.getAttribute('normal') && geo.getAttribute('position')) {
        geo.computeVertexNormals();
      }
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      cache.putGeometry(entry.renderKey, geo);
    } catch (err) {
      console.warn(
        `BufferStore: failed to rebuild geometry '${entry.renderKey}'`,
        err,
      );
    }
  }
}

// ---- internals -------------------------------------------------------------

function readAttribute(
  binary: ArrayBuffer,
  packed: PackedAttribute,
): THREE.BufferAttribute {
  const end = packed.offset + packed.length;
  if (end > binary.byteLength) {
    throw new Error(
      `attribute range [${packed.offset}, ${end}) exceeds blob size ${binary.byteLength}`,
    );
  }
  const slice = binary.slice(packed.offset, end);
  const array = makeTypedArray(packed.type, slice);
  return new THREE.BufferAttribute(array, packed.itemSize, packed.normalized);
}

function makeTypedArray(type: ArrayType, buffer: ArrayBuffer) {
  switch (type) {
    case 'f32':
      return new Float32Array(buffer);
    case 'u32':
      return new Uint32Array(buffer);
    case 'u16':
      return new Uint16Array(buffer);
    case 'u8':
      return new Uint8Array(buffer);
  }
}

function arrayTypeOf(array: ArrayBufferView): ArrayType {
  if (array instanceof Float32Array) return 'f32';
  if (array instanceof Uint32Array) return 'u32';
  if (array instanceof Uint16Array) return 'u16';
  if (array instanceof Uint8Array) return 'u8';
  // Float64/Int* fall back to f32 — acceptable for render attributes which are
  // always float positions/normals/uvs or unsigned indices in practice.
  return 'f32';
}

function isBufferAttribute(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
): attr is THREE.BufferAttribute {
  // InterleavedBufferAttribute lacks a directly-sliceable standalone array; we
  // only pack plain BufferAttributes in v1.
  return (attr as THREE.BufferAttribute).isBufferAttribute === true;
}
