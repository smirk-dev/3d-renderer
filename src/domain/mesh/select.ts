// ---------------------------------------------------------------------------
// Sub-element selection algorithms: grow / shrink / linked / loop / ring, and
// conversion between vertex/edge/face modes (vertices are the bridge).
//
// Loop/ring are quad-oriented heuristics (they walk across 4-valence vertices /
// quad faces) and stop gracefully on irregular or triangulated topology — the
// common, well-defined cases work; pathological ones simply don't extend.
// ---------------------------------------------------------------------------

import {
  type EditableMeshData,
  type EdgeKey,
  type ElementType,
  type MeshSelection,
  edgeKey,
  edgeVerts,
} from './types';
import { type MeshTopology, faceEdges, selectionVertices } from './topology';

// ---- grow / shrink (vertex-based) -----------------------------------------

export function growVertexSet(topo: MeshTopology, verts: Set<number>): Set<number> {
  const out = new Set(verts);
  for (const v of verts) {
    for (const e of topo.vertexToEdges.get(v) ?? []) {
      const [a, b] = edgeVerts(e);
      out.add(a); out.add(b);
    }
  }
  return out;
}

export function shrinkVertexSet(topo: MeshTopology, verts: Set<number>): Set<number> {
  // Drop boundary-of-selection vertices: any vertex with a neighbor outside the set.
  const out = new Set<number>();
  for (const v of verts) {
    let interior = true;
    for (const e of topo.vertexToEdges.get(v) ?? []) {
      const [a, b] = edgeVerts(e);
      const other = a === v ? b : a;
      if (!verts.has(other)) { interior = false; break; }
    }
    if (interior) out.add(v);
  }
  return out;
}

/** Flood-fill connected vertices from a seed set across edges. */
export function selectLinkedVerts(topo: MeshTopology, seeds: Iterable<number>): Set<number> {
  const out = new Set<number>();
  const stack = [...seeds];
  while (stack.length) {
    const v = stack.pop()!;
    if (out.has(v)) continue;
    out.add(v);
    for (const e of topo.vertexToEdges.get(v) ?? []) {
      const [a, b] = edgeVerts(e);
      const other = a === v ? b : a;
      if (!out.has(other)) stack.push(other);
    }
  }
  return out;
}

// ---- edge ring / loop ------------------------------------------------------

/** Opposite edge of a quad relative to `e` (the edge sharing no vertex). */
function quadOpposite(loop: number[], e: EdgeKey): EdgeKey | null {
  if (loop.length !== 4) return null;
  const [a, b] = edgeVerts(e);
  for (const ek of faceEdges(loop)) {
    const [c, d] = edgeVerts(ek);
    if (c !== a && c !== b && d !== a && d !== b) return ek;
  }
  return null;
}

/** Edge ring: the strip of parallel edges crossing quads perpendicular to `e`. */
export function edgeRing(mesh: EditableMeshData, topo: MeshTopology, start: EdgeKey): Set<EdgeKey> {
  const ring = new Set<EdgeKey>([start]);
  for (const seedFace of topo.edgeToFaces.get(start) ?? []) {
    let e = start;
    let f: number | undefined = seedFace;
    while (f !== undefined) {
      const opp = quadOpposite(mesh.faces[f], e);
      if (!opp || ring.has(opp)) break;
      ring.add(opp);
      const next = (topo.edgeToFaces.get(opp) ?? []).find((nf) => nf !== f);
      e = opp;
      f = next;
    }
  }
  return ring;
}

/** Edge loop: collinear edges continuing through 4-valence vertices. */
export function edgeLoop(mesh: EditableMeshData, topo: MeshTopology, start: EdgeKey): Set<EdgeKey> {
  const loop = new Set<EdgeKey>([start]);
  const walk = (fromVert: number, edge: EdgeKey) => {
    let v = fromVert;
    let e = edge;
    for (let guard = 0; guard < 100000; guard++) {
      const facesOfE = topo.edgeToFaces.get(e) ?? [];
      const candidates: EdgeKey[] = [];
      for (const ne of topo.vertexToEdges.get(v) ?? []) {
        if (ne === e) continue;
        const nf = topo.edgeToFaces.get(ne) ?? [];
        // Continuing edge shares no face with the current edge.
        if (!nf.some((x) => facesOfE.includes(x))) candidates.push(ne);
      }
      if (candidates.length !== 1) break; // not a clean 4-valence continuation
      const next = candidates[0];
      if (loop.has(next)) break;
      loop.add(next);
      const [a, b] = edgeVerts(next);
      v = a === v ? b : a;
      e = next;
    }
  };
  const [a, b] = edgeVerts(start);
  walk(a, start);
  walk(b, start);
  return loop;
}

// ---- mode conversion -------------------------------------------------------

export function convertSelection(
  mesh: EditableMeshData,
  topo: MeshTopology,
  sel: MeshSelection,
  target: ElementType,
): MeshSelection {
  const verts = selectionVertices(mesh, sel);
  if (target === 'vertex') {
    return { verts: [...verts], edges: [], faces: [] };
  }
  if (target === 'edge') {
    const edges: EdgeKey[] = [];
    for (const e of topo.edges) {
      const [a, b] = edgeVerts(e);
      if (verts.has(a) && verts.has(b)) edges.push(e);
    }
    return { verts: [], edges, faces: [] };
  }
  // face: faces all of whose vertices are in the set.
  const faces: number[] = [];
  mesh.faces.forEach((loop, fi) => {
    if (loop.every((v) => verts.has(v))) faces.push(fi);
  });
  return { verts: [], edges: [], faces };
}

/** Select every element of the current mode. */
export function selectAllElements(mesh: EditableMeshData, mode: ElementType): MeshSelection {
  if (mode === 'vertex') {
    const verts = Array.from({ length: mesh.positions.length / 3 }, (_, i) => i);
    return { verts, edges: [], faces: [] };
  }
  if (mode === 'face') {
    return { verts: [], edges: [], faces: mesh.faces.map((_, i) => i) };
  }
  const edges = new Set<EdgeKey>();
  for (const loop of mesh.faces) for (const e of faceEdges(loop)) edges.add(e);
  return { verts: [], edges: [...edges], faces: [] };
}

export { edgeKey, edgeVerts };
