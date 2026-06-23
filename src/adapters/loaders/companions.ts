// ---------------------------------------------------------------------------
// Companion-blob resolution for multi-file imports.
//
// Dropping an OBJ+MTL+textures, or a glTF+bin+textures, gives us several File
// objects with no shared filesystem. We turn each into an object URL keyed by
// its lowercase basename, then install a LoadingManager.setURLModifier so a
// loader's internal request for "model.bin" / "diffuse.png" / "model.mtl"
// resolves to the dropped blob instead of hitting the network. This mirrors the
// legacy single-file viewer's behavior exactly.
// ---------------------------------------------------------------------------

import * as THREE from 'three';

/** lowercase basename -> object URL for every file in the dropped set. */
export type BlobMap = Map<string, string>;

/** Build the companion blob map and the list of object URLs to revoke later. */
export function buildBlobMap(files: File[]): { blobs: BlobMap; urls: string[] } {
  const blobs: BlobMap = new Map();
  const urls: string[] = [];
  for (const f of files) {
    const url = URL.createObjectURL(f);
    urls.push(url);
    blobs.set(f.name.toLowerCase(), url);
  }
  return { blobs, urls };
}

/**
 * A LoadingManager whose URL modifier rewrites companion-resource requests to
 * the matching dropped blob. Lookup is by lowercase basename, with a decoded
 * fallback for percent-encoded names (e.g. "tex%20a.png").
 */
export function makeManager(blobs: BlobMap): THREE.LoadingManager {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((resourceUrl) => {
    const clean = (resourceUrl.split('/').pop() ?? '').split('?')[0].toLowerCase();
    const hit = blobs.get(clean);
    if (hit) return hit;
    try {
      const decoded = decodeURIComponent(clean);
      const decodedHit = blobs.get(decoded);
      if (decodedHit) return decodedHit;
    } catch {
      /* malformed escape — ignore and fall through */
    }
    return resourceUrl;
  });
  return manager;
}

/** First companion blob whose basename ends with the given suffix (lowercase). */
export function findCompanion(blobs: BlobMap, suffix: string): string | null {
  for (const [name, url] of blobs) {
    if (name.endsWith(suffix)) return url;
  }
  return null;
}

/** Revoke object URLs once parsing has finished (best-effort, never throws). */
export function revokeUrls(urls: string[]): void {
  for (const u of urls) {
    try {
      URL.revokeObjectURL(u);
    } catch {
      /* ignore */
    }
  }
}
