// ---------------------------------------------------------------------------
// Editable mesh — a serializable indexed polygon mesh for edit mode.
//
// Why not a pointer-based half-edge? Half-edge connectivity is powerful but its
// object-graph form is fragile to mutate and awkward to serialize/undo. We use
// an index-based polygon mesh (positions + n-gon face loops + per-edge flags)
// and derive adjacency on demand (see topology.ts). This is "similarly robust"
// to a half-edge for the operations we need, is pure JSON (so it round-trips
// through .u3dproj and undo/redo for free), and keeps operators easy to reason
// about because they rebuild face/vertex lists rather than splice pointers.
//
// Conventions:
//   * positions: flat [x,y,z, x,y,z, ...]; vertex i is positions[3i..3i+2].
//   * faces: array of loops; each loop is an ordered (CCW) list of vertex indices,
//     length >= 3 (n-gons allowed). Triangulation for rendering happens in the
//     adapter (meshBridge), not here.
//   * Edges are implicit (consecutive face-loop vertices). An edge is keyed by
//     its two endpoints, smaller index first: `edgeKey(a,b)`.
// ---------------------------------------------------------------------------

export type ElementType = 'vertex' | 'edge' | 'face';

/** Undirected edge key "min_max" so the two endpoints map to one edge. */
export type EdgeKey = string;

export function edgeKey(a: number, b: number): EdgeKey {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function edgeVerts(key: EdgeKey): [number, number] {
  const i = key.indexOf('_');
  return [Number(key.slice(0, i)), Number(key.slice(i + 1))];
}

export interface EditableMeshData {
  /** Flat vertex positions, length = 3 * vertexCount. */
  positions: number[];
  /** Face loops (vertex-index arrays). */
  faces: number[][];
  /**
   * Per-corner UVs parallel to `faces` (face f, corner k -> [u,v] at
   * uvs[f][2k], uvs[f][2k+1]). Optional and best-effort: topology-changing
   * operators may drop UVs (see TECH_DEBT). Move/normal ops preserve them.
   */
  uvs?: number[][];
  /** Edge crease weights 0..1, keyed by edgeKey. Sparse. */
  creases?: Record<EdgeKey, number>;
  /** Edges flagged sharp (hard normals), keyed by edgeKey. */
  sharps?: EdgeKey[];
  /** Edges flagged as UV seams, keyed by edgeKey. */
  seams?: EdgeKey[];
}

/** Live, serializable sub-element selection within an editable mesh. */
export interface MeshSelection {
  verts: number[];
  edges: EdgeKey[];
  faces: number[];
}

export function emptyMeshSelection(): MeshSelection {
  return { verts: [], edges: [], faces: [] };
}

export function vertexCount(mesh: EditableMeshData): number {
  return mesh.positions.length / 3;
}

export function getPos(mesh: EditableMeshData, v: number): [number, number, number] {
  return [mesh.positions[3 * v], mesh.positions[3 * v + 1], mesh.positions[3 * v + 2]];
}

export function setPos(mesh: EditableMeshData, v: number, x: number, y: number, z: number): void {
  mesh.positions[3 * v] = x;
  mesh.positions[3 * v + 1] = y;
  mesh.positions[3 * v + 2] = z;
}

/** Deep-ish clone suitable for command snapshots (arrays copied, flags copied). */
export function cloneMesh(mesh: EditableMeshData): EditableMeshData {
  return {
    positions: mesh.positions.slice(),
    faces: mesh.faces.map((f) => f.slice()),
    uvs: mesh.uvs ? mesh.uvs.map((u) => u.slice()) : undefined,
    creases: mesh.creases ? { ...mesh.creases } : undefined,
    sharps: mesh.sharps ? mesh.sharps.slice() : undefined,
    seams: mesh.seams ? mesh.seams.slice() : undefined,
  };
}

/** Stats for the inspector / status bar without a full re-walk elsewhere. */
export function meshStats(mesh: EditableMeshData): {
  vertices: number;
  faces: number;
  triangles: number;
  ngons: number;
} {
  let triangles = 0;
  let ngons = 0;
  for (const f of mesh.faces) {
    triangles += Math.max(0, f.length - 2);
    if (f.length > 4) ngons++;
  }
  return { vertices: vertexCount(mesh), faces: mesh.faces.length, triangles, ngons };
}
