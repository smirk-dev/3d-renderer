// ---------------------------------------------------------------------------
// exporters — interchange-format export of the live scene content.
//
// Role: turn the authored content (engine.contentGroup) into a downloadable
// Blob in a standard 3D format using the three/addons exporters. Unlike the
// native .u3dproj (which round-trips the full editable SceneDocument), these are
// one-way "bake to file" outputs for handing geometry to other tools.
//
// We export engine.contentGroup rather than engine.scene so grid/axes helpers,
// the studio light rig, and background do not leak into the file — only the
// user's authored nodes. Tradeoff: GLTF carries materials/animations natively;
// OBJ/STL/PLY are geometry-centric and drop most material data, which matches
// each format's capabilities.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { PLYExporter } from 'three/addons/exporters/PLYExporter.js';
import type { RenderEngine } from '@core/engine/RenderEngine';

export type ExportFormat = 'glb' | 'gltf' | 'obj' | 'stl' | 'ply';

export interface ExportResult {
  blob: Blob;
  filename: string;
}

const MIME: Record<ExportFormat, string> = {
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  obj: 'text/plain',
  stl: 'application/octet-stream',
  ply: 'application/octet-stream',
};

/**
 * Export the engine's authored content to the requested format.
 * Returns the Blob plus a suggested timestamped filename.
 */
export async function exportScene(
  format: ExportFormat,
  engine: RenderEngine,
): Promise<ExportResult> {
  const root = engine.contentGroup;
  const blob = await exportToBlob(format, root);
  return { blob, filename: suggestedName(format) };
}

async function exportToBlob(
  format: ExportFormat,
  root: THREE.Object3D,
): Promise<Blob> {
  switch (format) {
    case 'glb':
    case 'gltf':
      return exportGltf(root, format === 'glb');
    case 'obj': {
      const text = new OBJExporter().parse(root);
      return new Blob([text], { type: MIME.obj });
    }
    case 'stl': {
      const data = new STLExporter().parse(root, { binary: true });
      // STLExporter returns a DataView in binary mode; copy into a plain
      // Uint8Array so it is an unambiguous (non-shared) BlobPart.
      const bytes = new Uint8Array(data.byteLength);
      bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      return new Blob([bytes], { type: MIME.stl });
    }
    case 'ply':
      return exportPly(root);
  }
}

function exportGltf(root: THREE.Object3D, binary: boolean): Promise<Blob> {
  return new Promise((resolve, reject) => {
    new GLTFExporter().parse(
      root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Blob([result], { type: MIME.glb }));
        } else {
          const json = JSON.stringify(result);
          resolve(new Blob([json], { type: MIME.gltf }));
        }
      },
      (err) => reject(err),
      { binary, onlyVisible: true, embedImages: true },
    );
  });
}

function exportPly(root: THREE.Object3D): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      new PLYExporter().parse(
        root,
        (result) => {
          const data =
            result instanceof ArrayBuffer ? result : new TextEncoder().encode(result);
          resolve(new Blob([data], { type: MIME.ply }));
        },
        { binary: true },
      );
    } catch (err) {
      reject(err);
    }
  });
}

function suggestedName(format: ExportFormat): string {
  const stamp = new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .slice(0, 19);
  return `export-${stamp}.${format}`;
}
