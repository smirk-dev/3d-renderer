import { describe, it, expect } from 'vitest';
import type { EditableMeshData, MeshSelection } from './types';
import { emptyMeshSelection, meshStats, edgeKey } from './types';
import {
  extrudeFaces, insetFaces, subdivide, triangulate, mergeByDistance,
  deleteFaces, recalcNormals, flipFaces,
} from './operations';
import { analyzeMesh } from './diagnostics';
import { buildTopology } from './topology';
import { convertSelection, growVertexSet } from './select';

/** Unit cube: 8 verts, 6 quad faces, wound outward (CCW). */
function cube(): EditableMeshData {
  return {
    positions: [
      -1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, // back  0..3
      -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1,     // front 4..7
    ],
    faces: [
      [4, 5, 6, 7], // front  (+z)
      [1, 0, 3, 2], // back   (-z)
      [0, 4, 7, 3], // left   (-x)
      [5, 1, 2, 6], // right  (+x)
      [7, 6, 2, 3], // top    (+y)
      [0, 1, 5, 4], // bottom (-y)
    ],
  };
}

const sel = (faces: number[]): MeshSelection => ({ verts: [], edges: [], faces });

describe('mesh operations', () => {
  it('cube baseline stats + diagnostics', () => {
    const m = cube();
    const s = meshStats(m);
    expect(s.vertices).toBe(8);
    expect(s.faces).toBe(6);
    expect(s.triangles).toBe(12); // 6 quads * 2
    const d = analyzeMesh(m);
    expect(d.quads).toBe(6);
    expect(d.ngons).toBe(0);
    expect(d.nonManifoldEdges).toHaveLength(0);
    expect(d.boundaryEdges).toHaveLength(0); // closed solid
    expect(d.isolatedVertices).toHaveLength(0);
  });

  it('recalcNormals yields consistent winding', () => {
    const flipped = flipFaces(cube(), sel([0])).mesh; // break one face
    const before = analyzeMesh(flipped).inconsistentEdges.length;
    expect(before).toBeGreaterThan(0);
    const fixed = recalcNormals(flipped, emptyMeshSelection()).mesh;
    expect(analyzeMesh(fixed).inconsistentEdges).toHaveLength(0);
  });

  it('triangulate turns quads into triangles', () => {
    const r = triangulate(cube(), emptyMeshSelection());
    expect(r.mesh.faces.length).toBe(12);
    expect(r.mesh.faces.every((f) => f.length === 3)).toBe(true);
  });

  it('extrude adds a cap + 4 side walls and 4 new verts', () => {
    const m = cube();
    const r = extrudeFaces(m, sel([0]));
    expect(r.mesh.positions.length / 3).toBe(8 + 4); // 4 boundary verts duplicated
    expect(r.mesh.faces.length).toBe(6 + 4);          // 4 side walls added
    expect(r.selection.faces).toEqual([0]);            // cap stays selected
    // Cap should no longer share verts with the rest after extrude.
    expect(analyzeMesh(r.mesh).boundaryEdges.length).toBe(0);
  });

  it('inset creates an inner face + border ring', () => {
    const r = insetFaces(cube(), sel([0]), { thickness: 0.25 });
    expect(r.mesh.positions.length / 3).toBe(8 + 4); // 4 inner verts
    expect(r.mesh.faces.length).toBe(6 + 4);          // 4 border quads
    expect(r.selection.faces.length).toBe(1);
  });

  it('subdivide quadruples faces and shares edge points', () => {
    const r = subdivide(cube(), emptyMeshSelection(), { levels: 1 });
    expect(r.mesh.faces.length).toBe(24); // 6 * 4
    // 8 corners + 6 face points + 12 edge points = 26 (edge points shared!)
    expect(r.mesh.positions.length / 3).toBe(26);
    expect(analyzeMesh(r.mesh).nonManifoldEdges).toHaveLength(0);
  });

  it('mergeByDistance welds coincident duplicate vertices', () => {
    const m = cube();
    // Append a duplicate of vertex 0 and a dangling face using it.
    m.positions.push(-1, -1, -1);
    const dupIdx = m.positions.length / 3 - 1;
    m.faces.push([dupIdx, 1, 5]);
    const r = mergeByDistance(m, emptyMeshSelection(), { distance: 1e-4 });
    // Duplicate collapses back onto vertex 0.
    expect(r.mesh.positions.length / 3).toBe(8);
  });

  it('deleteFaces removes faces and compacts orphan verts', () => {
    // Two disconnected triangles; delete one -> its 3 verts become orphans.
    const m: EditableMeshData = {
      positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0],
      faces: [[0, 1, 2], [3, 4, 5]],
    };
    const r = deleteFaces(m, sel([1]));
    expect(r.mesh.faces.length).toBe(1);
    expect(r.mesh.positions.length / 3).toBe(3); // orphans compacted away
  });

  it('selection conversion + grow bridge through vertices', () => {
    const m = cube();
    const topo = buildTopology(m);
    // Face 0 -> its vertices.
    const verts = convertSelection(m, topo, sel([0]), 'vertex');
    expect(verts.verts.sort()).toEqual([4, 5, 6, 7]);
    // Grow from one vertex includes its edge-neighbours.
    const grown = growVertexSet(topo, new Set([0]));
    expect(grown.has(0)).toBe(true);
    expect(grown.size).toBeGreaterThan(1);
    // Edge key helper is order-independent.
    expect(edgeKey(5, 2)).toBe(edgeKey(2, 5));
  });
});
