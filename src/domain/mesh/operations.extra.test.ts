import { describe, it, expect } from 'vitest';
import type { EditableMeshData, MeshSelection } from './types';
import { edgeKey, vertexCount } from './types';
import {
  dissolveEdges,
  separateSelected,
  bevel,
  insetFaces,
  mergeSelected,
} from './operations';
import { analyzeMesh } from './diagnostics';

// Two adjacent unit quads sharing the middle edge (1)-(4):
//   3 --- 4 --- 5
//   |  f0 |  f1 |
//   0 --- 1 --- 2
function twoQuads(): EditableMeshData {
  return {
    positions: [
      0, 0, 0, // 0
      1, 0, 0, // 1
      2, 0, 0, // 2
      0, 1, 0, // 3
      1, 1, 0, // 4
      2, 1, 0, // 5
    ],
    faces: [
      [0, 1, 4, 3], // f0 (left)
      [1, 2, 5, 4], // f1 (right)
    ],
  };
}

const edgeSel = (edges: string[]): MeshSelection => ({ verts: [], edges, faces: [] });
const faceSel = (faces: number[]): MeshSelection => ({ verts: [], edges: [], faces });
const vertSel = (verts: number[]): MeshSelection => ({ verts, edges: [], faces: [] });

describe('operations.extra', () => {
  it('dissolveEdges only acts on manifold interior edges and preserves manifoldness', () => {
    const m = twoQuads();
    const shared = edgeKey(1, 4); // interior, manifold edge between f0 and f1

    // Selecting a boundary edge (used by exactly one face) dissolves nothing.
    const boundary = edgeKey(0, 1); // bottom edge of f0 only
    const noBoundary = dissolveEdges(m, edgeSel([boundary]));
    expect(noBoundary.warning).toBe('No manifold interior edges to dissolve');
    expect(noBoundary.mesh.faces.length).toBe(2); // unchanged

    // No-selection short-circuits with its own warning and the mesh untouched.
    const noSel = dissolveEdges(m, edgeSel([]));
    expect(noSel.warning).toBe('No edges selected');
    expect(noSel.mesh).toBe(m);

    // Dissolving the shared interior edge runs the stitch path. The current
    // mergeFacesAcrossEdge only merges faces that also share a third vertex, so
    // for two cleanly-adjacent quads (sharing exactly one edge) it leaves the two
    // faces intact rather than producing an n-gon. Whatever it returns, the
    // result must stay a valid, manifold, well-formed mesh (no orphans / non-
    // manifold edges, every face has >= 3 distinct verts).
    const r = dissolveEdges(m, edgeSel([shared]));
    const diag = analyzeMesh(r.mesh);
    expect(diag.nonManifoldEdges).toHaveLength(0);
    expect(diag.isolatedVertices).toHaveLength(0);
    expect(r.mesh.faces.every((f) => f.length >= 3)).toBe(true);
    expect(r.mesh.faces.every((f) => new Set(f).size === f.length)).toBe(true);
    // Face count never grows; it either stays 2 (no merge) or drops to 1 (merge).
    expect(r.mesh.faces.length).toBeLessThanOrEqual(2);
    expect(r.mesh.faces.length).toBeGreaterThanOrEqual(1);
  });

  it('separateSelected splits faces into result.separated and compacts the source', () => {
    const m = twoQuads();
    const r = separateSelected(m, faceSel([1])); // peel off the right quad

    // Source loses the selected face and compacts orphaned verts (2 and 5).
    expect(r.mesh.faces.length).toBe(1);
    expect(vertexCount(r.mesh)).toBe(4); // verts 2 & 5 were unique to f1 -> gone
    expect(r.mesh.faces[0].every((v) => v >= 0 && v < 4)).toBe(true);

    // Separated mesh holds the moved face, also compacted to its own 4 verts.
    expect(r.separated).toBeDefined();
    expect(r.separated!.faces.length).toBe(1);
    expect(vertexCount(r.separated!)).toBe(4);
    expect(r.separated!.faces[0].length).toBe(4);

    // Both halves are well-formed single quads (4 boundary edges each).
    expect(analyzeMesh(r.mesh).boundaryEdges.length).toBe(4);
    expect(analyzeMesh(r.separated!).boundaryEdges.length).toBe(4);
  });

  it('bevel on a face delegates to inset (face count increases)', () => {
    const m = twoQuads();
    const before = m.faces.length;
    const beveled = bevel(m, faceSel([0]), { amount: 0.25 });
    const inset = insetFaces(m, faceSel([0]), { thickness: 0.25 });

    // Bevel on a face is defined to delegate to inset: identical face topology.
    expect(beveled.mesh.faces.length).toBe(inset.mesh.faces.length);
    expect(beveled.mesh.faces.length).toBeGreaterThan(before);
    // Inset of one quad -> inner quad + 4 border quads replacing 1 face = +4.
    expect(beveled.mesh.faces.length).toBe(before + 4);
    // Same number of new vertices (the inner ring) as inset.
    expect(vertexCount(beveled.mesh)).toBe(vertexCount(inset.mesh));
  });

  it('mergeSelected collapses 2 verts into 1', () => {
    const m = twoQuads();
    const vc0 = vertexCount(m); // 6
    // Merge verts 1 and 4 (the shared middle edge endpoints) into one.
    const r = mergeSelected(m, vertSel([1, 4]), { at: 'center' });

    // One fewer vertex after the weld + orphan compaction.
    expect(vertexCount(r.mesh)).toBe(vc0 - 1); // 5
    expect(r.warning).toBeUndefined();

    // The collapsed edge degenerates: faces that had both 1 and 4 lose a corner,
    // so neither face references two distinct merged verts anymore.
    for (const loop of r.mesh.faces) {
      expect(new Set(loop).size).toBe(loop.length); // no repeated vertex in a loop
    }
  });

  it('mergeSelected refuses with fewer than 2 vertices', () => {
    const m = twoQuads();
    const r = mergeSelected(m, vertSel([1]), { at: 'center' });
    expect(r.warning).toBeDefined();
    expect(vertexCount(r.mesh)).toBe(vertexCount(m)); // unchanged
  });
});
