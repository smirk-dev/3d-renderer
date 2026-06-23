// ---------------------------------------------------------------------------
// Topology diagnostics — the "mesh analysis" overlay/report.
//
// Pure, cheap checks that surface common modeling problems: non-manifold edges,
// isolated vertices, n-gons, boundary (open) edges, inconsistent winding
// (flipped faces), and degenerate faces.
// ---------------------------------------------------------------------------

import {
  type EditableMeshData,
  type EdgeKey,
  edgeVerts,
  getPos,
  vertexCount,
} from './types';
import { buildTopology, faceCentroid } from './topology';

export interface MeshDiagnostics {
  vertices: number;
  faces: number;
  triangles: number;
  quads: number;
  ngons: number;
  /** Edges shared by >2 faces. */
  nonManifoldEdges: EdgeKey[];
  /** Open edges shared by exactly 1 face. */
  boundaryEdges: EdgeKey[];
  /** Vertices not used by any face. */
  isolatedVertices: number[];
  /** Edges where the two adjacent faces wind the same way (one is flipped). */
  inconsistentEdges: EdgeKey[];
  /** Faces with ~zero area. */
  degenerateFaces: number[];
}

export function analyzeMesh(mesh: EditableMeshData): MeshDiagnostics {
  const topo = buildTopology(mesh);
  const vc = vertexCount(mesh);

  let triangles = 0, quads = 0, ngons = 0;
  const degenerate: number[] = [];
  mesh.faces.forEach((loop, fi) => {
    if (loop.length === 3) triangles++;
    else if (loop.length === 4) quads++;
    else if (loop.length > 4) ngons++;
    if (faceArea(mesh, loop) < 1e-12) degenerate.push(fi);
  });

  const nonManifold: EdgeKey[] = [];
  for (const [e, faces] of topo.edgeToFaces) if (faces.length > 2) nonManifold.push(e);

  const used = new Uint8Array(vc);
  for (const loop of mesh.faces) for (const v of loop) used[v] = 1;
  const isolated: number[] = [];
  for (let v = 0; v < vc; v++) if (!used[v]) isolated.push(v);

  // Inconsistent winding: a shared edge traversed in the same direction by both
  // faces means their orientations disagree.
  const inconsistent: EdgeKey[] = [];
  for (const [e, faces] of topo.edgeToFaces) {
    if (faces.length !== 2) continue;
    const [a, b] = edgeVerts(e);
    const d0 = edgeDir(mesh.faces[faces[0]], a, b);
    const d1 = edgeDir(mesh.faces[faces[1]], a, b);
    if (d0 !== 0 && d1 !== 0 && d0 === d1) inconsistent.push(e);
  }

  return {
    vertices: vc,
    faces: mesh.faces.length,
    triangles,
    quads,
    ngons,
    nonManifoldEdges: nonManifold,
    boundaryEdges: [...topo.boundaryEdges],
    isolatedVertices: isolated,
    inconsistentEdges: inconsistent,
    degenerateFaces: degenerate,
  };
}

/** +1 if loop traverses a->b, -1 if b->a, 0 if not an edge of the loop. */
function edgeDir(loop: number[], a: number, b: number): number {
  const n = loop.length;
  for (let k = 0; k < n; k++) {
    const x = loop[k];
    const y = loop[(k + 1) % n];
    if (x === a && y === b) return 1;
    if (x === b && y === a) return -1;
  }
  return 0;
}

function faceArea(mesh: EditableMeshData, loop: number[]): number {
  // Newell area magnitude (works for n-gons).
  let nx = 0, ny = 0, nz = 0;
  const n = loop.length;
  for (let k = 0; k < n; k++) {
    const c = getPos(mesh, loop[k]);
    const d = getPos(mesh, loop[(k + 1) % n]);
    nx += c[1] * d[2] - c[2] * d[1];
    ny += c[2] * d[0] - c[0] * d[2];
    nz += c[0] * d[1] - c[1] * d[0];
  }
  return 0.5 * Math.hypot(nx, ny, nz);
}

/** Convenience for an overlay: world-space points of problem elements. */
export function diagnosticPoints(mesh: EditableMeshData, diag: MeshDiagnostics): {
  isolated: [number, number, number][];
  ngonCentroids: [number, number, number][];
} {
  return {
    isolated: diag.isolatedVertices.map((v) => getPos(mesh, v)),
    ngonCentroids: mesh.faces
      .filter((l) => l.length > 4)
      .map((l) => faceCentroid(mesh, l)),
  };
}
