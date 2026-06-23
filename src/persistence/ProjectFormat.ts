// ---------------------------------------------------------------------------
// ProjectFormat — the native .u3dproj binary container.
//
// Role: own the on-disk layout for a saved project and the save/load round-trip.
// A .u3dproj is a single self-contained binary blob so a project (scene + heavy
// geometry buffers) is one draggable file, yet still streams without parsing a
// giant base64 JSON.
//
//   ┌────────┬──────────────┬──────────────┬───────────────────────────┐
//   │ 'U3DP' │ headerLen u32│ header JSON  │ packed binary buffer blob │
//   │ 4 bytes│ 4 bytes (LE) │ headerLen B  │ rest of file              │
//   └────────┴──────────────┴──────────────┴───────────────────────────┘
//
// The JSON header carries the SceneDocument with geometry attribute arrays
// stripped (those live in the trailing blob, indexed by BufferStore), plus the
// BufferEntry table describing where each geometry's attributes sit in the blob.
//
// Tradeoff: we keep the header human-inspectable (plain JSON) and pack only the
// large typed arrays as binary. Materials are rebuilt from the SceneDocument's
// asset library on load (via MaterialAdapter), not stored as THREE objects.
// ---------------------------------------------------------------------------

import type { SceneDocument } from '@domain';
import type { RenderCache } from '@core/engine/RenderCache';
import { buildMaterial } from '@adapters/MaterialAdapter';
import { PROJECT_SCHEMA_VERSION, migrate } from './migrations';
import {
  packGeometryBuffers,
  rebuildGeometries,
  type BufferEntry,
} from './BufferStore';

/** Magic bytes identifying a Universal 3D project container: 'U3DP'. */
const MAGIC = 0x55_33_44_50; // 'U' '3' 'D' 'P'
const HEADER_OFFSET = 8; // 4 magic + 4 header-length

/**
 * The decoded JSON header of a .u3dproj. `scene` is a SceneDocument whose
 * geometry buffers have been stripped out into `buffers` + the trailing blob.
 */
export interface U3DProject {
  schemaVersion: number;
  scene: SceneDocument;
  /** One entry per geometry whose buffers were packed into the binary blob. */
  buffers: BufferEntry[];
}

/**
 * Serialize a scene + its cached geometry buffers into a .u3dproj Blob.
 * Geometries missing from the cache are skipped gracefully (a warning is logged)
 * — they will simply be absent on reload, which keeps v1 resilient.
 */
export async function saveProjectBlob(
  scene: SceneDocument,
  cache: RenderCache,
): Promise<Blob> {
  const { buffers, binary } = packGeometryBuffers(scene, cache);

  const header: U3DProject = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    scene: { ...scene, schemaVersion: PROJECT_SCHEMA_VERSION },
    buffers,
  };

  const headerJson = JSON.stringify(header);
  const headerBytes = new TextEncoder().encode(headerJson);

  const prefix = new ArrayBuffer(HEADER_OFFSET);
  const view = new DataView(prefix);
  view.setUint32(0, MAGIC, false); // magic stored big-endian so 'U3DP' is readable
  view.setUint32(4, headerBytes.byteLength, true); // length little-endian

  return new Blob([prefix, headerBytes, binary], {
    type: 'application/octet-stream',
  });
}

/**
 * Parse a .u3dproj back into a SceneDocument, rebuilding THREE.BufferGeometry
 * into the cache (keyed by renderKey) and THREE materials from the asset library.
 * Accepts either an ArrayBuffer or a Blob.
 */
export async function loadProjectBlob(
  data: ArrayBuffer | Blob,
  cache: RenderCache,
): Promise<SceneDocument> {
  const buf = data instanceof Blob ? await data.arrayBuffer() : data;
  if (buf.byteLength < HEADER_OFFSET) {
    throw new Error('u3dproj: file too small to contain a header');
  }

  const view = new DataView(buf);
  if (view.getUint32(0, false) !== MAGIC) {
    throw new Error("u3dproj: bad magic (expected 'U3DP')");
  }
  const headerLen = view.getUint32(4, true);
  const headerEnd = HEADER_OFFSET + headerLen;
  if (headerEnd > buf.byteLength) {
    throw new Error('u3dproj: header length exceeds file size');
  }

  const headerBytes = new Uint8Array(buf, HEADER_OFFSET, headerLen);
  const raw = JSON.parse(new TextDecoder().decode(headerBytes)) as unknown;

  // Run version migrations before touching anything THREE-related.
  const { scene } = migrate(raw);

  // The trailing blob is everything after the header.
  const binary = buf.slice(headerEnd);
  const project = raw as U3DProject;
  const bufferEntries = Array.isArray(project.buffers) ? project.buffers : [];

  // Rebuild geometry into the cache (keyed by renderKey).
  rebuildGeometries(bufferEntries, binary, cache);

  // Rebuild materials from the (migrated) asset library so meshes resolve them.
  for (const material of Object.values(scene.assets.materials)) {
    try {
      buildMaterial(material, cache);
    } catch (err) {
      console.warn(`u3dproj: failed to rebuild material ${material.id}`, err);
    }
  }

  return scene;
}
