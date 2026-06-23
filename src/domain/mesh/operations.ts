// ---------------------------------------------------------------------------
// Mesh operators. Each is a PURE function (mesh, selection, params) -> result,
// returning a NEW mesh + the post-op selection, so the command layer can snapshot
// for undo and so they are unit-testable in isolation.
//
// Design choices that keep these robust:
//   * Operators rebuild face/vertex lists rather than splice shared pointers.
//   * Extrude/inset duplicate only the vertices they must, avoiding orphans;
//     delete/merge/separate compact unused vertices and remap indices.
//   * Quad-producing subdivide is global (all faces) to avoid T-junction cracks
//     between subdivided and untouched faces (see TECH_DEBT for selective subdiv).
// ---------------------------------------------------------------------------

import {
  type EditableMeshData,
  type EdgeKey,
  type MeshSelection,
  cloneMesh,
  edgeKey,
  edgeVerts,
  emptyMeshSelection,
  getPos,
  vertexCount,
} from './types';
import {
  buildTopology,
  faceCentroid,
  faceEdges,
  faceNormal,
} from './topology';

export interface OpResult {
  mesh: EditableMeshData;
  selection: MeshSelection;
  warning?: string;
  /** Faces split off by `separate` become a new node's mesh. */
  separated?: EditableMeshData;
}

type V3 = [number, number, number];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];

function pushVertex(mesh: EditableMeshData, p: V3): number {
  const idx = mesh.positions.length / 3;
  mesh.positions.push(p[0], p[1], p[2]);
  return idx;
}

// ---- translate / move (used by gizmo commit) ------------------------------

export function moveVertices(
  mesh: EditableMeshData,
  verts: Iterable<number>,
  delta: V3,
): EditableMeshData {
  const out = cloneMesh(mesh);
  for (const v of verts) {
    out.positions[3 * v] += delta[0];
    out.positions[3 * v + 1] += delta[1];
    out.positions[3 * v + 2] += delta[2];
  }
  return out;
}

// ---- normals ---------------------------------------------------------------

/** Reverse winding of selected faces (or all if selection empty). */
export function flipFaces(mesh: EditableMeshData, sel: MeshSelection): OpResult {
  const out = cloneMesh(mesh);
  const target = sel.faces.length ? sel.faces : out.faces.map((_, i) => i);
  for (const fi of target) {
    out.faces[fi] = out.faces[fi].slice().reverse();
    if (out.uvs?.[fi]) out.uvs[fi] = reverseUv(out.uvs[fi]);
  }
  return { mesh: out, selection: sel };
}

/** Best-effort consistent outward normals (orient each face away from center). */
export function recalcNormals(mesh: EditableMeshData, sel: MeshSelection): OpResult {
  const out = cloneMesh(mesh);
  // Mesh centroid.
  let cx = 0, cy = 0, cz = 0;
  const vc = vertexCount(out);
  for (let v = 0; v < vc; v++) { const p = getPos(out, v); cx += p[0]; cy += p[1]; cz += p[2]; }
  const center: V3 = [cx / (vc || 1), cy / (vc || 1), cz / (vc || 1)];
  out.faces.forEach((loop, fi) => {
    const n = faceNormal(out, loop);
    const c = faceCentroid(out, loop);
    const outward = sub(c as V3, center);
    if (n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2] < 0) {
      out.faces[fi] = loop.slice().reverse();
      if (out.uvs?.[fi]) out.uvs[fi] = reverseUv(out.uvs[fi]);
    }
  });
  return { mesh: out, selection: sel };
}

function reverseUv(uv: number[]): number[] {
  // uv is [u0,v0,u1,v1,...]; reverse the corner order keeping pairs intact.
  const pairs: number[][] = [];
  for (let i = 0; i < uv.length; i += 2) pairs.push([uv[i], uv[i + 1]]);
  pairs.reverse();
  return pairs.flat();
}

// ---- triangulate -----------------------------------------------------------

export function triangulate(mesh: EditableMeshData, sel: MeshSelection): OpResult {
  const out = cloneMesh(mesh);
  out.uvs = undefined; // fan triangulation drops per-corner uvs (see TECH_DEBT)
  const target = new Set(sel.faces.length ? sel.faces : out.faces.map((_, i) => i));
  const next: number[][] = [];
  out.faces.forEach((loop, fi) => {
    if (!target.has(fi) || loop.length <= 3) { next.push(loop); return; }
    for (let k = 1; k < loop.length - 1; k++) next.push([loop[0], loop[k], loop[k + 1]]);
  });
  out.faces = next;
  return { mesh: out, selection: emptyMeshSelection() };
}

// ---- extrude (region) ------------------------------------------------------

export function extrudeFaces(mesh: EditableMeshData, sel: MeshSelection): OpResult {
  if (!sel.faces.length) return { mesh, selection: sel, warning: 'No faces selected to extrude' };
  const out = cloneMesh(mesh);
  out.uvs = undefined;
  const selected = new Set(sel.faces);

  // Region boundary edges: used by exactly one selected face.
  const edgeUse = new Map<EdgeKey, number>();
  for (const fi of selected) for (const e of faceEdges(out.faces[fi])) {
    edgeUse.set(e, (edgeUse.get(e) ?? 0) + 1);
  }
  const boundary = new Set<EdgeKey>();
  for (const [e, n] of edgeUse) if (n === 1) boundary.add(e);

  // Duplicate only boundary vertices; interior verts stay shared.
  const boundaryVerts = new Set<number>();
  for (const e of boundary) { const [a, b] = edgeVerts(e); boundaryVerts.add(a); boundaryVerts.add(b); }
  const dup = new Map<number, number>();
  for (const v of boundaryVerts) dup.set(v, pushVertex(out, getPos(out, v) as V3));
  const mapV = (v: number) => dup.get(v) ?? v;

  // Rebuild the selected faces (the cap) on duplicated boundary verts.
  const newCapFaces: number[] = [];
  out.faces.forEach((loop, fi) => {
    if (!selected.has(fi)) return;
    out.faces[fi] = loop.map(mapV);
    newCapFaces.push(fi);
  });

  // Side walls along each boundary edge, oriented from the selected face.
  for (const fi of selected) {
    const loop = mesh.faces[fi]; // original orientation
    const n = loop.length;
    for (let k = 0; k < n; k++) {
      const a = loop[k];
      const b = loop[(k + 1) % n];
      if (!boundary.has(edgeKey(a, b))) continue;
      // Wall connects original ring edge (a,b) to the lifted cap edge.
      out.faces.push([a, b, mapV(b), mapV(a)]);
    }
  }

  return {
    mesh: out,
    selection: { verts: [], edges: [], faces: newCapFaces },
  };
}

// ---- inset (individual faces) ---------------------------------------------

export function insetFaces(
  mesh: EditableMeshData,
  sel: MeshSelection,
  params: { thickness?: number } = {},
): OpResult {
  if (!sel.faces.length) return { mesh, selection: sel, warning: 'No faces selected to inset' };
  const t = Math.min(0.99, Math.max(0.001, params.thickness ?? 0.2));
  const out = cloneMesh(mesh);
  out.uvs = undefined;
  const selected = new Set(sel.faces);
  const innerFaces: number[] = [];

  const replace: { fi: number; loop: number[] }[] = [];
  const added: number[][] = [];

  out.faces.forEach((loop, fi) => {
    if (!selected.has(fi)) return;
    const c = faceCentroid(out, loop) as V3;
    // Inner ring: each vertex pulled toward the face centroid.
    const inner = loop.map((v) => {
      const p = getPos(out, v) as V3;
      return pushVertex(out, add(p, scale(sub(c, p), t)));
    });
    // Border quads between original and inner ring.
    const n = loop.length;
    for (let k = 0; k < n; k++) {
      added.push([loop[k], loop[(k + 1) % n], inner[(k + 1) % n], inner[k]]);
    }
    replace.push({ fi, loop: inner });
  });

  for (const r of replace) out.faces[r.fi] = r.loop;
  for (const r of replace) innerFaces.push(r.fi);
  for (const f of added) out.faces.push(f);

  return { mesh: out, selection: { verts: [], edges: [], faces: innerFaces } };
}

// ---- bevel (faces -> inset; vertices -> chamfer) --------------------------

export function bevel(
  mesh: EditableMeshData,
  sel: MeshSelection,
  params: { amount?: number } = {},
): OpResult {
  if (sel.faces.length) return insetFaces(mesh, sel, { thickness: params.amount ?? 0.2 });
  const verts = sel.verts.length
    ? sel.verts
    : [...new Set(sel.edges.flatMap((e) => edgeVerts(e)))];
  if (!verts.length) return { mesh, selection: sel, warning: 'Select faces or vertices to bevel' };
  return chamferVertices(mesh, verts, params.amount ?? 0.15);
}

/** Vertex bevel: cut each manifold-fan corner and cap it. Skips irregular verts. */
function chamferVertices(mesh: EditableMeshData, verts: number[], amount: number): OpResult {
  const out = cloneMesh(mesh);
  out.uvs = undefined;
  const topo = buildTopology(out);
  const newFaces: number[] = [];
  let skipped = 0;

  for (const v of verts) {
    const incident = topo.vertexToFaces[v] ?? [];
    if (incident.length < 3) { skipped++; continue; }
    // Order the fan of faces around v by walking shared edges.
    const fan = orderFan(out, topo, v, incident);
    if (!fan) { skipped++; continue; }
    // One new corner vertex per face, pulled toward the face centroid.
    const corner = new Map<number, number>();
    for (const fi of fan) {
      const p = getPos(out, v) as V3;
      const c = faceCentroid(out, out.faces[fi]) as V3;
      corner.set(fi, pushVertex(out, add(p, scale(sub(c, p), amount))));
    }
    // Replace v in each incident face with that face's new corner vertex.
    for (const fi of fan) {
      out.faces[fi] = out.faces[fi].map((x) => (x === v ? corner.get(fi)! : x));
    }
    // Cap face across the ring of new corners (fan order).
    out.faces.push(fan.map((fi) => corner.get(fi)!));
    newFaces.push(out.faces.length - 1);
  }

  const compacted = compact(out);
  return {
    mesh: compacted,
    selection: emptyMeshSelection(),
    warning: skipped ? `${skipped} vertex/vertices skipped (irregular fan)` : undefined,
  };
}

/** Order incident faces around a vertex by crossing shared edges (closed fan). */
function orderFan(
  mesh: EditableMeshData,
  topo: ReturnType<typeof buildTopology>,
  v: number,
  incident: number[],
): number[] | null {
  const faceSet = new Set(incident);
  // edge(at v) -> faces, restricted to incident faces.
  const start = incident[0];
  const order = [start];
  const used = new Set([start]);
  let cur = start;
  for (let guard = 0; guard < incident.length * 2; guard++) {
    // Outgoing edges of cur at v.
    const loop = mesh.faces[cur];
    const vi = loop.indexOf(v);
    if (vi < 0) return null;
    const nextV = loop[(vi + 1) % loop.length];
    const e = edgeKey(v, nextV);
    const others = (topo.edgeToFaces.get(e) ?? []).filter((f) => f !== cur && faceSet.has(f));
    if (others.length !== 1) return null; // boundary/non-manifold fan
    const nf = others[0];
    if (nf === start) { return order.length === incident.length ? order : null; }
    if (used.has(nf)) return null;
    used.add(nf);
    order.push(nf);
    cur = nf;
  }
  return null;
}

// ---- subdivide (global, quad output) --------------------------------------

export function subdivide(
  mesh: EditableMeshData,
  sel: MeshSelection,
  params: { levels?: number } = {},
): OpResult {
  let out = cloneMesh(mesh);
  const levels = Math.max(1, Math.min(4, Math.round(params.levels ?? 1)));
  for (let i = 0; i < levels; i++) out = subdivideOnce(out);
  return { mesh: out, selection: emptyMeshSelection() };
}

function subdivideOnce(mesh: EditableMeshData): EditableMeshData {
  const out: EditableMeshData = {
    positions: mesh.positions.slice(),
    faces: [],
    creases: mesh.creases ? { ...mesh.creases } : undefined,
  };
  const facePoint = new Map<number, number>();
  const edgePoint = new Map<EdgeKey, number>();

  mesh.faces.forEach((loop, fi) => {
    const c = faceCentroid(mesh, loop) as V3;
    facePoint.set(fi, pushVertex(out, c));
  });
  const topo = buildTopology(mesh);
  for (const e of topo.edges) {
    const [a, b] = edgeVerts(e);
    const pa = getPos(mesh, a) as V3;
    const pb = getPos(mesh, b) as V3;
    edgePoint.set(e, pushVertex(out, scale(add(pa, pb), 0.5)));
  }
  // Each face -> one quad per corner.
  mesh.faces.forEach((loop, fi) => {
    const fp = facePoint.get(fi)!;
    const n = loop.length;
    for (let k = 0; k < n; k++) {
      const cur = loop[k];
      const prev = loop[(k - 1 + n) % n];
      const nxt = loop[(k + 1) % n];
      const epPrev = edgePoint.get(edgeKey(prev, cur))!;
      const epNext = edgePoint.get(edgeKey(cur, nxt))!;
      out.faces.push([cur, epNext, fp, epPrev]);
    }
  });
  return out;
}

// ---- merge -----------------------------------------------------------------

export function mergeByDistance(
  mesh: EditableMeshData,
  sel: MeshSelection,
  params: { distance?: number } = {},
): OpResult {
  const d = Math.max(1e-6, params.distance ?? 0.001);
  const out = cloneMesh(mesh);
  const vc = vertexCount(out);
  const grid = new Map<string, number>();
  const remap = new Int32Array(vc);
  const inv = 1 / d;
  for (let v = 0; v < vc; v++) {
    const p = getPos(out, v);
    const key = `${Math.round(p[0] * inv)}_${Math.round(p[1] * inv)}_${Math.round(p[2] * inv)}`;
    const rep = grid.get(key);
    if (rep === undefined) { grid.set(key, v); remap[v] = v; }
    else remap[v] = rep;
  }
  applyRemap(out, remap);
  return { mesh: compact(out), selection: emptyMeshSelection() };
}

export function mergeSelected(
  mesh: EditableMeshData,
  sel: MeshSelection,
  params: { at?: 'center' | 'first' } = {},
): OpResult {
  const verts = [...new Set([
    ...sel.verts,
    ...sel.edges.flatMap((e) => edgeVerts(e)),
    ...sel.faces.flatMap((f) => mesh.faces[f] ?? []),
  ])];
  if (verts.length < 2) return { mesh, selection: sel, warning: 'Select 2+ vertices to merge' };
  const out = cloneMesh(mesh);
  const target = verts[0];
  if ((params.at ?? 'center') === 'center') {
    let x = 0, y = 0, z = 0;
    for (const v of verts) { const p = getPos(out, v); x += p[0]; y += p[1]; z += p[2]; }
    out.positions[3 * target] = x / verts.length;
    out.positions[3 * target + 1] = y / verts.length;
    out.positions[3 * target + 2] = z / verts.length;
  }
  const remap = new Int32Array(vertexCount(out));
  for (let i = 0; i < remap.length; i++) remap[i] = i;
  for (const v of verts) remap[v] = target;
  applyRemap(out, remap);
  return { mesh: compact(out), selection: emptyMeshSelection() };
}

// ---- delete ----------------------------------------------------------------

export function deleteFaces(mesh: EditableMeshData, sel: MeshSelection): OpResult {
  if (!sel.faces.length) return { mesh, selection: sel, warning: 'No faces selected' };
  const out = cloneMesh(mesh);
  const remove = new Set(sel.faces);
  out.faces = out.faces.filter((_, fi) => !remove.has(fi));
  if (out.uvs) out.uvs = out.uvs.filter((_, fi) => !remove.has(fi));
  return { mesh: compact(out), selection: emptyMeshSelection() };
}

export function deleteVertices(mesh: EditableMeshData, sel: MeshSelection): OpResult {
  const verts = new Set(sel.verts.length
    ? sel.verts
    : sel.edges.flatMap((e) => edgeVerts(e)));
  if (!verts.size) return { mesh, selection: sel, warning: 'No vertices selected' };
  const out = cloneMesh(mesh);
  const keepFace = (loop: number[]) => !loop.some((v) => verts.has(v));
  const newUvs: number[][] = [];
  out.faces = out.faces.filter((loop, fi) => {
    const keep = keepFace(loop);
    if (keep && out.uvs) newUvs.push(out.uvs[fi]);
    return keep;
  });
  if (out.uvs) out.uvs = newUvs;
  return { mesh: compact(out), selection: emptyMeshSelection() };
}

// ---- dissolve edges --------------------------------------------------------

export function dissolveEdges(mesh: EditableMeshData, sel: MeshSelection): OpResult {
  if (!sel.edges.length) return { mesh, selection: sel, warning: 'No edges selected' };
  let out = cloneMesh(mesh);
  out.uvs = undefined;
  let dissolved = 0;
  for (const e of sel.edges) {
    const topo = buildTopology(out);
    const faces = topo.edgeToFaces.get(e);
    if (!faces || faces.length !== 2) continue; // only interior, manifold edges
    const merged = mergeFacesAcrossEdge(out.faces[faces[0]], out.faces[faces[1]], e);
    if (!merged) continue;
    const [f1, f2] = faces;
    const keep = Math.min(f1, f2);
    const drop = Math.max(f1, f2);
    out.faces[keep] = merged;
    out.faces.splice(drop, 1);
    dissolved++;
  }
  return {
    mesh: compact(out),
    selection: emptyMeshSelection(),
    warning: dissolved === 0 ? 'No manifold interior edges to dissolve' : undefined,
  };
}

/** Stitch two face loops along their shared edge into one combined loop. */
function mergeFacesAcrossEdge(l1: number[], l2: number[], e: EdgeKey): number[] | null {
  const [a, b] = edgeVerts(e);
  const i1 = l1.indexOf(a);
  const i2 = l1.indexOf(b);
  if (i1 < 0 || i2 < 0) return null;
  // Walk l1 from b around to a (skipping the shared edge), then l2 from a to b.
  const out: number[] = [];
  const n1 = l1.length;
  // direction in l1: ensure consecutive a->b or b->a
  let startB: number;
  if ((i1 + 1) % n1 === i2) startB = i2; // a then b
  else if ((i2 + 1) % n1 === i1) startB = i1; // b then a
  else return null;
  for (let k = 0; k < n1 - 1; k++) out.push(l1[(startB + k) % n1]);
  // Now out ends at the vertex before the shared edge start; append l2 around.
  const last = out[out.length - 1]; // == a or b (the second shared vertex)
  const j = l2.indexOf(last);
  if (j < 0) return null;
  const n2 = l2.length;
  for (let k = 1; k < n2 - 1; k++) out.push(l2[(j + k) % n2]);
  // De-dup accidental repeats.
  return out.filter((v, idx) => v !== out[(idx + 1) % out.length]);
}

// ---- separate --------------------------------------------------------------

export function separateSelected(mesh: EditableMeshData, sel: MeshSelection): OpResult {
  if (!sel.faces.length) return { mesh, selection: sel, warning: 'No faces selected to separate' };
  const move = new Set(sel.faces);
  // Remaining mesh = faces not moved.
  const remaining = cloneMesh(mesh);
  remaining.faces = remaining.faces.filter((_, fi) => !move.has(fi));
  if (remaining.uvs) remaining.uvs = remaining.uvs.filter((_, fi) => !move.has(fi));

  // Separated mesh = moved faces (re-indexed onto a copy of all positions, then compacted).
  const sepFull: EditableMeshData = {
    positions: mesh.positions.slice(),
    faces: mesh.faces.filter((_, fi) => move.has(fi)).map((l) => l.slice()),
  };
  return {
    mesh: compact(remaining),
    selection: emptyMeshSelection(),
    separated: compact(sepFull),
  };
}

// ---- shared helpers --------------------------------------------------------

function applyRemap(mesh: EditableMeshData, remap: Int32Array): void {
  mesh.faces = mesh.faces
    .map((loop) => {
      const mapped = loop.map((v) => remap[v]);
      // Drop consecutive duplicates created by the remap.
      const dedup = mapped.filter((v, i) => v !== mapped[(i + 1) % mapped.length]);
      return dedup;
    })
    .filter((loop) => loop.length >= 3);
  mesh.uvs = undefined;
}

/** Remove unused vertices and remap face indices. Drops uvs (positions only). */
export function compact(mesh: EditableMeshData): EditableMeshData {
  const vc = vertexCount(mesh);
  const used = new Uint8Array(vc);
  for (const loop of mesh.faces) for (const v of loop) used[v] = 1;
  const remap = new Int32Array(vc).fill(-1);
  const positions: number[] = [];
  let n = 0;
  for (let v = 0; v < vc; v++) {
    if (!used[v]) continue;
    remap[v] = n++;
    positions.push(mesh.positions[3 * v], mesh.positions[3 * v + 1], mesh.positions[3 * v + 2]);
  }
  return {
    positions,
    faces: mesh.faces.map((loop) => loop.map((v) => remap[v])),
    creases: remapEdgeFlags(mesh.creases, remap),
    sharps: mesh.sharps && remapEdgeKeys(mesh.sharps, remap),
    seams: mesh.seams && remapEdgeKeys(mesh.seams, remap),
  };
}

function remapEdgeFlags(
  flags: Record<EdgeKey, number> | undefined,
  remap: Int32Array,
): Record<EdgeKey, number> | undefined {
  if (!flags) return undefined;
  const out: Record<EdgeKey, number> = {};
  for (const [k, val] of Object.entries(flags)) {
    const [a, b] = edgeVerts(k);
    if (remap[a] >= 0 && remap[b] >= 0) out[edgeKey(remap[a], remap[b])] = val;
  }
  return out;
}

function remapEdgeKeys(keys: EdgeKey[], remap: Int32Array): EdgeKey[] {
  const out: EdgeKey[] = [];
  for (const k of keys) {
    const [a, b] = edgeVerts(k);
    if (remap[a] >= 0 && remap[b] >= 0) out.push(edgeKey(remap[a], remap[b]));
  }
  return out;
}

// ---- operator registry (for the UI) ---------------------------------------

export type MeshOpName =
  | 'extrude' | 'inset' | 'bevel' | 'subdivide' | 'triangulate'
  | 'mergeByDistance' | 'mergeSelected' | 'deleteFaces' | 'deleteVertices'
  | 'dissolveEdges' | 'separate' | 'flipNormals' | 'recalcNormals';

export const MESH_OPS: Record<MeshOpName, (m: EditableMeshData, s: MeshSelection, p?: Record<string, number | string>) => OpResult> = {
  extrude: (m, s) => extrudeFaces(m, s),
  inset: (m, s, p) => insetFaces(m, s, { thickness: num(p?.thickness) }),
  bevel: (m, s, p) => bevel(m, s, { amount: num(p?.amount) }),
  subdivide: (m, s, p) => subdivide(m, s, { levels: num(p?.levels) }),
  triangulate: (m, s) => triangulate(m, s),
  mergeByDistance: (m, s, p) => mergeByDistance(m, s, { distance: num(p?.distance) }),
  mergeSelected: (m, s, p) => mergeSelected(m, s, { at: (p?.at as 'center' | 'first') ?? 'center' }),
  deleteFaces: (m, s) => deleteFaces(m, s),
  deleteVertices: (m, s) => deleteVertices(m, s),
  dissolveEdges: (m, s) => dissolveEdges(m, s),
  separate: (m, s) => separateSelected(m, s),
  flipNormals: (m, s) => flipFaces(m, s),
  recalcNormals: (m, s) => recalcNormals(m, s),
};

/** Operators not yet implemented — surfaced as disabled in the UI, not faked. */
export const UNIMPLEMENTED_OPS = ['bridge', 'knife', 'loopCut'] as const;

function num(v: number | string | undefined): number | undefined {
  return typeof v === 'number' ? v : undefined;
}
