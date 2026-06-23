// ---------------------------------------------------------------------------
// EditModeOverlay — the visual layer for edit mode: vertices as points, edges
// as lines, and selected faces as a translucent highlight, plus invisible pick
// targets the EditSession raycasts against.
//
// The overlay lives in world space and bakes the edited node's world transform
// into its group, so it sits exactly on the mesh. It is rebuilt whenever the
// topology or selection changes (cheap: a handful of buffer rebuilds).
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import type { RenderEngine } from '@core/engine/RenderEngine';
import type { EditableMeshData, EdgeKey, ElementType, MeshSelection } from '@domain/mesh/types';
import { buildTopology } from '@domain/mesh/topology';
import {
  edgeSegmentsArray,
  faceTrianglesArray,
  selectedVertexPositionsArray,
  vertexPositionsArray,
} from '@adapters/meshBridge';

const C_VERT = 0x9aa4b2;
const C_VERT_SEL = 0xff8c1a;
const C_EDGE = 0x6a7686;
const C_EDGE_SEL = 0xff8c1a;
const C_FACE_SEL = 0xff8c1a;

export class EditModeOverlay {
  readonly group = new THREE.Group();

  private points: THREE.Points;
  private selPoints: THREE.Points;
  private edges: THREE.LineSegments;
  private selEdges: THREE.LineSegments;
  private faceHighlight: THREE.Mesh;
  private pickFaces: THREE.Mesh;

  /** segment index -> edgeKey (for edge picking). */
  edgeList: EdgeKey[] = [];
  /** pick-mesh triangle index -> source face index (for face picking). */
  faceOfTriangle: number[] = [];

  constructor(private engine: RenderEngine) {
    this.group.name = '__edit_overlay';
    this.group.renderOrder = 999;

    const pointMat = (color: number, size: number) =>
      new THREE.PointsMaterial({ color, size, sizeAttenuation: false, depthTest: false, transparent: true });
    const lineMat = (color: number, width = 1) =>
      new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, linewidth: width });

    this.points = new THREE.Points(new THREE.BufferGeometry(), pointMat(C_VERT, 6));
    this.selPoints = new THREE.Points(new THREE.BufferGeometry(), pointMat(C_VERT_SEL, 9));
    this.edges = new THREE.LineSegments(new THREE.BufferGeometry(), lineMat(C_EDGE));
    this.selEdges = new THREE.LineSegments(new THREE.BufferGeometry(), lineMat(C_EDGE_SEL, 2));
    this.faceHighlight = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: C_FACE_SEL, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.pickFaces = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }),
    );
    for (const o of [this.points, this.selPoints, this.edges, this.selEdges, this.faceHighlight, this.pickFaces]) {
      o.frustumCulled = false;
      o.renderOrder = 999;
      this.group.add(o);
    }
    this.engine.scene.add(this.group);
  }

  /** Rebuild all visuals for the current topology + selection + element mode. */
  rebuild(mesh: EditableMeshData, sel: MeshSelection, mode: ElementType, nodeObject: THREE.Object3D | undefined): void {
    if (nodeObject) {
      nodeObject.updateWorldMatrix(true, false);
      nodeObject.matrixWorld.decompose(this.group.position, this.group.quaternion, this.group.scale);
    }

    setPositions(this.points.geometry, vertexPositionsArray(mesh));
    setPositions(this.selPoints.geometry, selectedVertexPositionsArray(mesh, sel.verts));

    const topo = buildTopology(mesh);
    this.edgeList = topo.edges;
    setPositions(this.edges.geometry, edgeSegmentsArray(mesh, topo.edges));
    setPositions(this.selEdges.geometry, edgeSegmentsArray(mesh, sel.edges));

    setPositions(this.faceHighlight.geometry, faceTrianglesArray(mesh, sel.faces));

    // Pick mesh covers all faces; remember which face each triangle belongs to.
    this.faceOfTriangle = [];
    mesh.faces.forEach((loop, fi) => {
      for (let k = 1; k < loop.length - 1; k++) this.faceOfTriangle.push(fi);
    });
    setPositions(this.pickFaces.geometry, faceTrianglesArray(mesh, mesh.faces.map((_, i) => i)));

    // Element mode controls which handles are emphasized.
    this.points.visible = mode === 'vertex';
    this.selPoints.visible = mode === 'vertex';
    this.edges.visible = true;
    this.selEdges.visible = true;
    this.faceHighlight.visible = sel.faces.length > 0;
  }

  pickTargets(): { points: THREE.Points; edges: THREE.LineSegments; faces: THREE.Mesh } {
    return { points: this.points, edges: this.edges, faces: this.pickFaces };
  }

  setVisible(v: boolean): void { this.group.visible = v; }

  dispose(): void {
    for (const o of [this.points, this.selPoints, this.edges, this.selEdges, this.faceHighlight, this.pickFaces]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.engine.scene.remove(this.group);
  }
}

function setPositions(geo: THREE.BufferGeometry, arr: Float32Array): void {
  const existing = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (existing && existing.array.length === arr.length) {
    (existing.array as Float32Array).set(arr);
    existing.needsUpdate = true;
  } else {
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  }
  geo.setDrawRange(0, arr.length / 3);
  geo.computeBoundingSphere();
}
