// ---------------------------------------------------------------------------
// ImportPipeline — the public entry point for importing 3D files.
//
// Role: take a set of dropped/selected File objects, load every primary model
// file through the format loaders (preserving the legacy viewer's full format
// coverage and companion-blob resolution), and emit a single DOMAIN NodeBundle
// (serializable nodes + GeometryAsset/MaterialAsset descriptors) plus warnings.
// Heavy THREE resources are parked in the RenderCache; the bundle is handed to
// the store via importBundle(), which inserts it through an undoable command.
//
// Key tradeoffs:
//  * Each primary file is isolated in try/catch: one corrupt file yields a
//    warning, never aborting the whole import.
//  * Companion files (.mtl, .bin, textures) are resolved by lowercase basename
//    from the dropped set via a LoadingManager URL modifier — no network.
//  * Embedded animation clips are COUNTED only; playback is a Phase 4 concern.
//  * Draco decoder is vendored under public/draco for offline glTF/Draco.
// ---------------------------------------------------------------------------

import type { NodeBundle } from '@domain';
import type { RenderCache } from '@core/engine/RenderCache';
import { buildBlobMap, revokeUrls } from './companions';
import { loadObject } from './loadObject';
import { objectToBundle, primaryNamesOf } from './toDomain';

/** Renderable primary extensions, matching the legacy viewer exactly. */
export const SUPPORTED_EXTENSIONS: string[] = [
  'stl',
  'obj',
  'gltf',
  'glb',
  'fbx',
  'ply',
  'dae',
  '3mf',
  '3ds',
  'wrl',
  'vrml',
  'vtk',
  'pcd',
  'xyz',
  'amf',
  'usdz',
];

export interface ImportResult {
  /** Combined nodes + assets for all successfully loaded files. */
  bundle: NodeBundle;
  /** Human-readable warnings (per-file failures, deferred features…). */
  warnings: string[];
  /** Total embedded animation clips found across all files (not played here). */
  animationClips: number;
  /** Display names of the top-level imported objects (for toasts / status). */
  primaryNames: string[];
}

/** Lowercase file extension without the dot ("model.GLB" -> "glb"). */
export function extOf(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot < 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

/**
 * Import a set of files into a single domain NodeBundle.
 *
 * Companion resources (textures, .bin, .mtl) should be passed in the SAME call
 * as their primary model file so the loader can resolve them. Non-primary files
 * are used only as companions; only SUPPORTED_EXTENSIONS files become nodes.
 */
export async function importFiles(files: File[], cache: RenderCache): Promise<ImportResult> {
  const warnings: string[] = [];
  const merged: NodeBundle = { nodes: [], roots: [], geometries: [], materials: [], textures: [] };
  let animationClips = 0;
  const primaryNames: string[] = [];

  if (files.length === 0) {
    warnings.push('No files provided.');
    return { bundle: merged, warnings, animationClips, primaryNames };
  }

  // One blob map for the whole drop so any primary can reference any companion.
  const { blobs, urls } = buildBlobMap(files);

  const primaries = files.filter((f) => SUPPORTED_EXTENSIONS.includes(extOf(f.name)));
  if (primaries.length === 0) {
    warnings.push(
      `No renderable 3D file found. Supported: ${SUPPORTED_EXTENSIONS.join(', ')}.`,
    );
    revokeUrls(urls);
    return { bundle: merged, warnings, animationClips, primaryNames };
  }

  for (const file of primaries) {
    const ext = extOf(file.name);
    const url = blobs.get(file.name.toLowerCase());
    if (!url) {
      warnings.push(`Could not create a blob URL for ${file.name}.`);
      continue;
    }
    try {
      const loaded = await loadObject(ext, url, file.name, blobs);
      animationClips += loaded.clips;
      const bundle = objectToBundle(loaded.root, file.name, cache);
      mergeBundle(merged, bundle);
      for (const n of primaryNamesOf(bundle)) primaryNames.push(n);
    } catch (err) {
      warnings.push(`Failed to load ${file.name}: ${errorMessage(err)}`);
    }
  }

  if (animationClips > 0) {
    warnings.push('Embedded animation playback returns in Phase 4');
  }

  if (merged.roots.length === 0 && warnings.length === 0) {
    warnings.push('No geometry could be extracted from the selected files.');
  }

  merged.label =
    primaryNames.length > 0
      ? `Import ${primaryNames.join(', ')}`
      : `Import ${primaries.length} file(s)`;

  // Geometry/material buffers are already parked in the cache; the companion
  // object URLs can be revoked. Defer slightly so any async texture decode
  // kicked off by the loader has resolved (mirrors the legacy 8s grace window,
  // shortened since parsing has already completed by here).
  scheduleRevoke(urls);

  return { bundle: merged, warnings, animationClips, primaryNames };
}

// ---------------------------------------------------------------------------

function mergeBundle(into: NodeBundle, from: NodeBundle): void {
  into.nodes.push(...from.nodes);
  into.roots.push(...from.roots);
  (into.geometries ??= []).push(...(from.geometries ?? []));
  (into.materials ??= []).push(...(from.materials ?? []));
  (into.textures ??= []).push(...(from.textures ?? []));
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function scheduleRevoke(urls: string[]): void {
  if (typeof setTimeout === 'function') {
    setTimeout(() => revokeUrls(urls), 5000);
  } else {
    revokeUrls(urls);
  }
}
