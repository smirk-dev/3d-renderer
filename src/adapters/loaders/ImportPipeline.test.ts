// ---------------------------------------------------------------------------
// Unit tests for the import pipeline's pure surface: extOf() parsing and the
// SUPPORTED_EXTENSIONS contract. We deliberately do NOT load real binary models
// here — loader behavior is exercised by integration tests with sample assets;
// these tests guard the extension contract the UI and drop handler depend on.
// ---------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import { SUPPORTED_EXTENSIONS, extOf } from './ImportPipeline';

describe('extOf', () => {
  it('extracts the lowercase extension', () => {
    expect(extOf('model.STL')).toBe('stl');
    expect(extOf('Scene.glb')).toBe('glb');
    expect(extOf('a.b.c.OBJ')).toBe('obj');
  });

  it('handles names with no extension', () => {
    expect(extOf('README')).toBe('');
    expect(extOf('noext')).toBe('');
  });

  it('handles trailing-dot and empty names', () => {
    expect(extOf('weird.')).toBe('');
    expect(extOf('')).toBe('');
  });

  it('handles dotfiles and paths', () => {
    expect(extOf('.gitignore')).toBe('gitignore');
    expect(extOf('dir.with.dot/model.gltf')).toBe('gltf');
  });
});

describe('SUPPORTED_EXTENSIONS', () => {
  const expected = [
    'stl', 'obj', 'gltf', 'glb', 'fbx', 'ply', 'dae',
    '3mf', '3ds', 'wrl', 'vrml', 'vtk', 'pcd', 'xyz', 'amf', 'usdz',
  ];

  it('covers exactly the legacy viewer formats', () => {
    expect(SUPPORTED_EXTENSIONS).toEqual(expected);
  });

  it('is all lowercase, dot-free, and unique', () => {
    const seen = new Set<string>();
    for (const ext of SUPPORTED_EXTENSIONS) {
      expect(ext).toBe(ext.toLowerCase());
      expect(ext.includes('.')).toBe(false);
      expect(seen.has(ext)).toBe(false);
      seen.add(ext);
    }
  });

  it('classifies sample filenames via extOf', () => {
    for (const ext of SUPPORTED_EXTENSIONS) {
      expect(SUPPORTED_EXTENSIONS.includes(extOf(`asset.${ext.toUpperCase()}`))).toBe(true);
    }
    // A non-model companion must NOT be treated as a primary.
    expect(SUPPORTED_EXTENSIONS.includes(extOf('texture.png'))).toBe(false);
    expect(SUPPORTED_EXTENSIONS.includes(extOf('model.bin'))).toBe(false);
    expect(SUPPORTED_EXTENSIONS.includes(extOf('mats.mtl'))).toBe(false);
  });
});
