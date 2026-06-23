// ---------------------------------------------------------------------------
// migrations — forward-compatible upgrade path for persisted projects.
//
// Role: take the raw, untrusted JSON header decoded from a .u3dproj (or an
// autosave snapshot) and bring its `scene` up to the current schema. Today v1
// is an identity passthrough, but the switch-on-version skeleton MUST exist so
// that when the SceneDocument shape changes we add a `case` here instead of
// scattering compatibility shims across the loader.
//
// Tradeoff: migrations are intentionally tolerant. A file with a missing or
// unknown version is treated as "best effort current" rather than rejected, so
// a slightly malformed project still opens (the user can re-save to heal it).
// ---------------------------------------------------------------------------

import type { SceneDocument } from '@domain';

/**
 * Current persisted project schema version. Bump this and add a `case` in
 * {@link migrate} whenever the on-disk SceneDocument / container shape changes.
 */
export const PROJECT_SCHEMA_VERSION = 1;

interface RawHeader {
  schemaVersion?: number;
  scene?: SceneDocument;
}

/**
 * Upgrade a raw decoded header to the current schema version.
 * Returns the (possibly migrated) SceneDocument ready for the engine.
 */
export function migrate(raw: unknown): { scene: SceneDocument } {
  const header = (raw ?? {}) as RawHeader;
  if (!header.scene) {
    throw new Error('migrate: header has no scene');
  }

  let version = typeof header.schemaVersion === 'number' ? header.schemaVersion : 0;
  let scene = header.scene;

  // Apply each step in sequence; every case upgrades exactly one version.
  while (version < PROJECT_SCHEMA_VERSION) {
    switch (version) {
      case 0:
        // Pre-versioned snapshots: assume they already match v1's shape.
        scene = migrate0to1(scene);
        version = 1;
        break;
      default:
        // Unknown intermediate version we can't bridge — stop and accept as-is.
        version = PROJECT_SCHEMA_VERSION;
        break;
    }
  }

  // Stamp the document with the current version so a subsequent save is clean.
  scene = { ...scene, schemaVersion: PROJECT_SCHEMA_VERSION };
  return { scene };
}

/** v0 (unversioned) → v1: identity. Reserved for the first real breaking change. */
function migrate0to1(scene: SceneDocument): SceneDocument {
  return scene;
}
