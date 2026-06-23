// ---------------------------------------------------------------------------
// Round-trip test for the native .u3dproj container.
//
// Builds a tiny SceneDocument by hand (no cached geometry buffers — none are
// needed since there are no resolvable geometries), saves it to a Blob, loads it
// back, and asserts the node graph survives. A minimal RenderCache stub stands
// in for the engine so the test stays free of any WebGL context.
// ---------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { createScene, createNode, type SceneDocument } from '@domain';
import type { RenderCache } from '@core/engine/RenderCache';
import { saveProjectBlob, loadProjectBlob } from './ProjectFormat';
import { PROJECT_SCHEMA_VERSION } from './migrations';

/** Minimal cache stub: the empty-geometry/empty-material scene never hits it,
 *  but save/load reference it, so we provide just enough surface. */
function fakeCache(): RenderCache {
  const geometries = new Map<string, unknown>();
  const materials = new Map<string, unknown>();
  const textures = new Map<string, unknown>();
  return {
    getGeometry: (k: string) => geometries.get(k),
    putGeometry: (k: string, g: unknown) => void geometries.set(k, g),
    getMaterial: (k: string) => materials.get(k),
    putMaterial: (k: string, m: unknown) => void materials.set(k, m),
    getTexture: (k: string) => textures.get(k),
    putTexture: (k: string, t: unknown) => void textures.set(k, t),
  } as unknown as RenderCache;
}

/** Build a 3-node scene: an empty parent with two mesh children. */
function buildScene(): SceneDocument {
  const scene = createScene('Round Trip');

  const parent = createNode({ type: 'empty', name: 'Rig' });
  const childA = createNode({ type: 'mesh', name: 'Alpha', parent: parent.id });
  const childB = createNode({ type: 'mesh', name: 'Beta', parent: parent.id });
  parent.children = [childA.id, childB.id];

  scene.nodes[parent.id] = parent;
  scene.nodes[childA.id] = childA;
  scene.nodes[childB.id] = childB;
  scene.rootIds = [parent.id];
  return scene;
}

describe('u3dproj round-trip', () => {
  it('preserves node count and names through save -> load', async () => {
    const cache = fakeCache();
    const original = buildScene();

    const blob = await saveProjectBlob(original, cache);
    const restored = await loadProjectBlob(blob, cache);

    expect(Object.keys(restored.nodes)).toHaveLength(3);

    const names = Object.values(restored.nodes)
      .map((n) => n.name)
      .sort();
    expect(names).toEqual(['Alpha', 'Beta', 'Rig']);

    expect(restored.rootIds).toEqual(original.rootIds);
    expect(restored.metadata.name).toBe('Round Trip');
    expect(restored.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
  });

  it('rejects a buffer that is not a u3dproj container', async () => {
    const cache = fakeCache();
    const garbage = new TextEncoder().encode('not a project').buffer;
    await expect(loadProjectBlob(garbage, cache)).rejects.toThrow();
  });
});
