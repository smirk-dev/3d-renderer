// ---------------------------------------------------------------------------
// meshBridge — converts between THREE.BufferGeometry and the domain
// EditableMeshData, and builds raw overlay buffers for edit mode.
//
// Import geometry is a triangle soup with duplicated vertices at UV/normal
// seams; `fromBufferGeometry` WELDS by position so the editable mesh has real
// connectivity (edges/loops actually connect). `toBufferGeometry` fan-
// triangulates n-gons and recomputes smooth normals for rendering.
//
// This is an adapter (it touches THREE); the operators stay pure in the domain.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import {
  type EditableMeshData,
  type EdgeKey,
  edgeVerts,
  getPos,
} from '@domain/mesh/types';
import { buildTopology } from '@domain/mesh/topology';

/** Weld a render geometry into an editable polygon mesh. */
export function fromBufferGeometry(geo: THREE.BufferGeometry): EditableMeshData {
  const pos = geo.getAttribute('position');
  if (!pos) return { positions: [], faces: [] };
  const index = geo.getIndex();
  const triCount = index ? index.count / 3 : pos.count / 3;

  // Weld by quantized position so coincident corners share one vertex.
  geo.computeBoundingSphere();
  const radius = geo.boundingSphere?.radius || 1;
  const eps = Math.max(radius * 1e-5, 1e-6);
  const inv = 1 / eps;
  const weld = new Map<string, number>();
  const positions: number[] = [];
  const remapCorner = (srcIndex: number): number => {
    const x = pos.getX(srcIndex), y = pos.getY(srcIndex), z = pos.getZ(srcIndex);
    const key = `${Math.round(x * inv)}_${Math.round(y * inv)}_${Math.round(z * inv)}`;
    const found = weld.get(key);
    if (found !== undefined) return found;
    const id = positions.length / 3;
    positions.push(x, y, z);
    weld.set(key, id);
    return id;
  };

  const faces: number[][] = [];
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const a = remapCorner(i0), b = remapCorner(i1), c = remapCorner(i2);
    if (a === b || b === c || a === c) continue; // skip degenerate
    faces.push([a, b, c]);
  }
  return { positions, faces };
}

/** Triangulate an editable mesh into a renderable, smooth-shaded geometry. */
export function toBufferGeometry(mesh: EditableMeshData): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions.slice(), 3));
  const indices: number[] = [];
  for (const loop of mesh.faces) {
    // Fan triangulation (adequate for convex/near-convex faces; see TECH_DEBT).
    for (let k = 1; k < loop.length - 1; k++) {
      indices.push(loop[0], loop[k], loop[k + 1]);
    }
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function editableBounds(mesh: EditableMeshData): { min: [number, number, number]; max: [number, number, number] } {
  if (!mesh.positions.length) return { min: [0, 0, 0], max: [0, 0, 0] };
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const v = mesh.positions[i + a];
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  return { min, max };
}

// ---- overlay buffers -------------------------------------------------------

export function vertexPositionsArray(mesh: EditableMeshData): Float32Array {
  return new Float32Array(mesh.positions);
}

/** Line-segment endpoints for the given edges (defaults to all edges). */
export function edgeSegmentsArray(mesh: EditableMeshData, edges?: EdgeKey[]): Float32Array {
  const list = edges ?? buildTopology(mesh).edges;
  const out = new Float32Array(list.length * 6);
  let o = 0;
  for (const e of list) {
    const [a, b] = edgeVerts(e);
    const pa = getPos(mesh, a), pb = getPos(mesh, b);
    out[o++] = pa[0]; out[o++] = pa[1]; out[o++] = pa[2];
    out[o++] = pb[0]; out[o++] = pb[1]; out[o++] = pb[2];
  }
  return out;
}

/** Triangulated positions for a subset of faces (face-selection highlight). */
export function faceTrianglesArray(mesh: EditableMeshData, faces: number[]): Float32Array {
  const out: number[] = [];
  for (const fi of faces) {
    const loop = mesh.faces[fi];
    if (!loop) continue;
    for (let k = 1; k < loop.length - 1; k++) {
      for (const v of [loop[0], loop[k], loop[k + 1]]) {
        const p = getPos(mesh, v);
        out.push(p[0], p[1], p[2]);
      }
    }
  }
  return new Float32Array(out);
}

/** Positions of the given vertex indices (vertex-selection highlight). */
export function selectedVertexPositionsArray(mesh: EditableMeshData, verts: number[]): Float32Array {
  const out = new Float32Array(verts.length * 3);
  let o = 0;
  for (const v of verts) {
    const p = getPos(mesh, v);
    out[o++] = p[0]; out[o++] = p[1]; out[o++] = p[2];
  }
  return out;
}
