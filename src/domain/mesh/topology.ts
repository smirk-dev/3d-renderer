// ---------------------------------------------------------------------------
// Derived adjacency for an EditableMeshData.
//
// The mesh data stores only positions + face loops + flags. Everything
// relational (edges, edge->faces, vertex->faces, boundaries) is derived here on
// demand. Build once per operation, throw away after — cheap and avoids keeping
// a second source of truth in sync.
// ---------------------------------------------------------------------------

import {
  type EditableMeshData,
  type EdgeKey,
  edgeKey,
  edgeVerts,
  getPos,
  vertexCount,
} from './types';

export interface MeshTopology {
  edges: EdgeKey[];
  /** edgeKey -> indices of faces touching that edge. */
  edgeToFaces: Map<EdgeKey, number[]>;
  /** vertex -> face indices. */
  vertexToFaces: number[][];
  /** vertex -> incident edge keys. */
  vertexToEdges: Map<number, Set<EdgeKey>>;
  /** Boundary edges (touched by exactly one face). */
  boundaryEdges: Set<EdgeKey>;
}

export function buildTopology(mesh: EditableMeshData): MeshTopology {
  const edgeToFaces = new Map<EdgeKey, number[]>();
  const vCount = vertexCount(mesh);
  const vertexToFaces: number[][] = Array.from({ length: vCount }, () => []);
  const vertexToEdges = new Map<number, Set<EdgeKey>>();

  const addVE = (v: number, key: EdgeKey) => {
    let s = vertexToEdges.get(v);
    if (!s) { s = new Set(); vertexToEdges.set(v, s); }
    s.add(key);
  };

  mesh.faces.forEach((loop, fi) => {
    const n = loop.length;
    for (let k = 0; k < n; k++) {
      const a = loop[k];
      const b = loop[(k + 1) % n];
      if (vertexToFaces[a] && !vertexToFaces[a].includes(fi)) vertexToFaces[a].push(fi);
      const key = edgeKey(a, b);
      let arr = edgeToFaces.get(key);
      if (!arr) { arr = []; edgeToFaces.set(key, arr); }
      arr.push(fi);
      addVE(a, key);
      addVE(b, key);
    }
  });

  const boundaryEdges = new Set<EdgeKey>();
  for (const [key, faces] of edgeToFaces) if (faces.length === 1) boundaryEdges.add(key);

  return {
    edges: [...edgeToFaces.keys()],
    edgeToFaces,
    vertexToFaces,
    vertexToEdges,
    boundaryEdges,
  };
}

export function faceEdges(loop: number[]): EdgeKey[] {
  const out: EdgeKey[] = [];
  const n = loop.length;
  for (let k = 0; k < n; k++) out.push(edgeKey(loop[k], loop[(k + 1) % n]));
  return out;
}

// ---- geometry helpers ------------------------------------------------------

export function faceCentroid(mesh: EditableMeshData, loop: number[]): [number, number, number] {
  let x = 0, y = 0, z = 0;
  for (const v of loop) {
    const p = getPos(mesh, v);
    x += p[0]; y += p[1]; z += p[2];
  }
  const n = loop.length || 1;
  return [x / n, y / n, z / n];
}

/** Newell's method face normal (robust for non-planar / n-gon faces). */
export function faceNormal(mesh: EditableMeshData, loop: number[]): [number, number, number] {
  let nx = 0, ny = 0, nz = 0;
  const n = loop.length;
  for (let k = 0; k < n; k++) {
    const cur = getPos(mesh, loop[k]);
    const nxt = getPos(mesh, loop[(k + 1) % n]);
    nx += (cur[1] - nxt[1]) * (cur[2] + nxt[2]);
    ny += (cur[2] - nxt[2]) * (cur[0] + nxt[0]);
    nz += (cur[0] - nxt[0]) * (cur[1] + nxt[1]);
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function vertexNormal(
  mesh: EditableMeshData,
  topo: MeshTopology,
  v: number,
): [number, number, number] {
  let nx = 0, ny = 0, nz = 0;
  for (const fi of topo.vertexToFaces[v] ?? []) {
    const fn = faceNormal(mesh, mesh.faces[fi]);
    nx += fn[0]; ny += fn[1]; nz += fn[2];
  }
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function selectionCentroid(
  mesh: EditableMeshData,
  verts: Iterable<number>,
): [number, number, number] {
  let x = 0, y = 0, z = 0, n = 0;
  for (const v of verts) {
    const p = getPos(mesh, v);
    x += p[0]; y += p[1]; z += p[2]; n++;
  }
  if (n === 0) return [0, 0, 0];
  return [x / n, y / n, z / n];
}

/** All unique vertices touched by a selection (verts + edge/face endpoints). */
export function selectionVertices(
  mesh: EditableMeshData,
  sel: { verts: number[]; edges: EdgeKey[]; faces: number[] },
): Set<number> {
  const out = new Set<number>(sel.verts);
  for (const e of sel.edges) { const [a, b] = edgeVerts(e); out.add(a); out.add(b); }
  for (const f of sel.faces) for (const v of mesh.faces[f] ?? []) out.add(v);
  return out;
}
