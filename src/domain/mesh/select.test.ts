import { describe, it, expect } from 'vitest';
import type { EditableMeshData } from './types';
import { edgeKey, edgeVerts } from './types';
import { buildTopology } from './topology';
import {
  edgeLoop,
  edgeRing,
  growVertexSet,
  shrinkVertexSet,
  convertSelection,
} from './select';

// ---------------------------------------------------------------------------
// A regular N x N quad grid plane in the XY plane (z = 0). For an N-quad grid
// there are (N+1) x (N+1) vertices and N*N quad faces. Vertex (row r, col c) is
// indexed r*(N+1) + c. Faces are wound CCW.
// ---------------------------------------------------------------------------
const N = 4; // 4x4 quads
const SIDE = N + 1; // 5 vertices per row/col

function vid(r: number, c: number): number {
  return r * SIDE + c;
}

function gridPlane(): EditableMeshData {
  const positions: number[] = [];
  for (let r = 0; r < SIDE; r++) {
    for (let c = 0; c < SIDE; c++) {
      positions.push(c, r, 0); // x=c, y=r, z=0
    }
  }
  const faces: number[][] = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      // CCW quad: bottom-left, bottom-right, top-right, top-left.
      faces.push([vid(r, c), vid(r, c + 1), vid(r + 1, c + 1), vid(r + 1, c)]);
    }
  }
  return { positions, faces };
}

describe('select — N x N quad grid', () => {
  it('buildTopology edge/boundary counts are sane', () => {
    const m = gridPlane();
    const topo = buildTopology(m);

    // Grid edge counts: horizontal edges = SIDE rows * N per row = 5*4 = 20.
    // vertical edges = N rows * SIDE per col = 4*5 = 20. total = 40 unique edges.
    const expectedEdges = SIDE * N + N * SIDE;
    expect(topo.edges.length).toBe(expectedEdges); // 40

    // Boundary = the outer rectangle of the plane = perimeter edges.
    // Perimeter of an N-quad grid = 4 * N edges (each side has N segments).
    expect(topo.boundaryEdges.size).toBe(4 * N); // 16

    // Every interior edge is shared by exactly 2 faces; every boundary edge by 1.
    for (const e of topo.edges) {
      const faces = topo.edgeToFaces.get(e)!;
      if (topo.boundaryEdges.has(e)) expect(faces.length).toBe(1);
      else expect(faces.length).toBe(2);
    }

    // Sanity: number of boundary edges + interior edges accounts for all edges,
    // and interior edges (shared by 2) are the remainder.
    const interior = topo.edges.filter((e) => !topo.boundaryEdges.has(e));
    expect(interior.length).toBe(expectedEdges - 4 * N); // 40 - 16 = 24
    expect(interior.every((e) => topo.edgeToFaces.get(e)!.length === 2)).toBe(true);
  });

  it('edgeLoop on an interior edge is a straight collinear line', () => {
    const m = gridPlane();
    const topo = buildTopology(m);

    // Interior horizontal edge in the middle row: (r=2,c=1)-(r=2,c=2).
    const start = edgeKey(vid(2, 1), vid(2, 2));
    const loop = [...edgeLoop(m, topo, start)];

    expect(loop.length).toBeGreaterThan(1);
    // A horizontal loop across the whole plane is the full row of N edges.
    expect(loop.length).toBe(N); // 4

    // All loop edges are collinear horizontal edges: both endpoints share y=2.
    for (const e of loop) {
      const [a, b] = edgeVerts(e);
      const ya = m.positions[3 * a + 1];
      const yb = m.positions[3 * b + 1];
      expect(ya).toBe(2);
      expect(yb).toBe(2);
      // horizontal => differ in x by 1, same y.
      expect(Math.abs(m.positions[3 * a] - m.positions[3 * b])).toBe(1);
    }
  });

  it('edgeRing on an interior edge is the perpendicular strip', () => {
    const m = gridPlane();
    const topo = buildTopology(m);

    // Same interior horizontal edge as above.
    const start = edgeKey(vid(2, 1), vid(2, 2));
    const ring = [...edgeRing(m, topo, start)];

    expect(ring.length).toBeGreaterThan(1);
    // The ring of a horizontal edge runs perpendicular (vertically) across the
    // column of quads: SIDE parallel horizontal edges stacked (one per row line).
    expect(ring.length).toBe(SIDE); // 5

    // Every ring edge is horizontal (same y on both ends, x differs by 1) and
    // sits in the SAME column band (x spans 1..2).
    for (const e of ring) {
      const [a, b] = edgeVerts(e);
      expect(Math.abs(m.positions[3 * a] - m.positions[3 * b])).toBe(1);
      expect(m.positions[3 * a + 1]).toBe(m.positions[3 * b + 1]);
      const xs = [m.positions[3 * a], m.positions[3 * b]].sort((p, q) => p - q);
      expect(xs).toEqual([1, 2]);
    }
    // The ys covered span every row line 0..N.
    const ys = new Set(ring.map((e) => m.positions[3 * edgeVerts(e)[0] + 1]));
    expect(ys.size).toBe(SIDE);
  });

  it('growVertexSet then shrinkVertexSet round-trips toward the seed', () => {
    const m = gridPlane();
    const topo = buildTopology(m);

    // Interior vertex (r=2,c=2): full 4-neighbourhood, all neighbours present.
    const seed = vid(2, 2);
    const grown = growVertexSet(topo, new Set([seed]));
    // Grow adds the 4 edge-neighbours (up/down/left/right).
    expect(grown.has(seed)).toBe(true);
    expect(grown.size).toBe(5);
    expect(grown.has(vid(1, 2))).toBe(true);
    expect(grown.has(vid(3, 2))).toBe(true);
    expect(grown.has(vid(2, 1))).toBe(true);
    expect(grown.has(vid(2, 3))).toBe(true);

    // Shrink peels off the just-added boundary ring, collapsing back to the seed:
    // only the seed has all of its neighbours inside `grown`.
    const shrunk = shrinkVertexSet(topo, grown);
    expect([...shrunk]).toEqual([seed]);
  });

  it('convertSelection bridges face -> vertex -> edge correctly', () => {
    const m = gridPlane();
    const topo = buildTopology(m);

    // Pick one interior quad: row 1, col 1 (face index = r*N + c).
    const faceIndex = 1 * N + 1;
    const faceSel = { verts: [], edges: [] as string[], faces: [faceIndex] };

    // face -> vertex: exactly the 4 corners of the quad.
    const asVerts = convertSelection(m, topo, faceSel, 'vertex');
    expect(asVerts.verts.slice().sort((a, b) => a - b)).toEqual(
      m.faces[faceIndex].slice().sort((a, b) => a - b),
    );

    // face -> edge: edges whose BOTH endpoints are in the vertex set. For a single
    // quad that is exactly its 4 boundary edges (no diagonals exist in the grid).
    const asEdges = convertSelection(m, topo, faceSel, 'edge');
    const want = new Set<string>([
      edgeKey(vid(1, 1), vid(1, 2)),
      edgeKey(vid(1, 2), vid(2, 2)),
      edgeKey(vid(2, 2), vid(2, 1)),
      edgeKey(vid(2, 1), vid(1, 1)),
    ]);
    expect(asEdges.edges.length).toBe(4);
    expect(new Set(asEdges.edges)).toEqual(want);

    // Each derived edge is fully covered by the converted vertex selection.
    const vset = new Set(asVerts.verts);
    for (const e of asEdges.edges) {
      const [a, b] = edgeVerts(e);
      expect(vset.has(a) && vset.has(b)).toBe(true);
    }
  });
});
