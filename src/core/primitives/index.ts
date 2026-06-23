// ---------------------------------------------------------------------------
// Procedural primitive factory.
//
// Produces a NodeBundle (mesh node + geometry asset + material asset) and caches
// the live THREE geometry/material in the RenderCache. Because the GeometryAsset
// records its PrimitiveDescriptor, primitives remain procedurally regenerable
// (e.g. when a future "edit primitive params" panel changes segment counts).
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import {
  type NodeBundle,
  createNode,
  defaultMaterial,
  identityTransform,
  newAssetId,
  newMaterialId,
  type GeometryAsset,
  type PrimitiveDescriptor,
  type PrimitiveKind,
  type Vec3,
} from '@domain';
import type { RenderCache } from '@core/engine/RenderCache';
import { buildMaterial } from '@adapters/MaterialAdapter';

function geometryFor(desc: PrimitiveDescriptor): THREE.BufferGeometry {
  const p = desc.params;
  switch (desc.kind) {
    case 'plane': return new THREE.PlaneGeometry(p.width ?? 2, p.height ?? 2).rotateX(-Math.PI / 2);
    case 'cube': return new THREE.BoxGeometry(p.size ?? 1, p.size ?? 1, p.size ?? 1);
    case 'sphere': return new THREE.SphereGeometry(p.radius ?? 0.75, p.segments ?? 32, (p.segments ?? 32) / 2);
    case 'icosphere': return new THREE.IcosahedronGeometry(p.radius ?? 0.75, p.detail ?? 2);
    case 'cylinder': return new THREE.CylinderGeometry(p.radius ?? 0.5, p.radius ?? 0.5, p.height ?? 1.5, p.segments ?? 32);
    case 'cone': return new THREE.ConeGeometry(p.radius ?? 0.6, p.height ?? 1.5, p.segments ?? 32);
    case 'torus': return new THREE.TorusGeometry(p.radius ?? 0.6, p.tube ?? 0.22, p.radialSegments ?? 16, p.tubularSegments ?? 48);
    case 'circle': return new THREE.CircleGeometry(p.radius ?? 0.75, p.segments ?? 32).rotateX(-Math.PI / 2);
    default: return new THREE.BoxGeometry(1, 1, 1);
  }
}

const DEFAULT_PARAMS: Record<PrimitiveKind, Record<string, number>> = {
  plane: { width: 2, height: 2 },
  cube: { size: 1 },
  sphere: { radius: 0.75, segments: 32 },
  icosphere: { radius: 0.75, detail: 2 },
  cylinder: { radius: 0.5, height: 1.5, segments: 32 },
  cone: { radius: 0.6, height: 1.5, segments: 32 },
  torus: { radius: 0.6, tube: 0.22, radialSegments: 16, tubularSegments: 48 },
  circle: { radius: 0.75, segments: 32 },
};

export function createPrimitive(
  kind: PrimitiveKind,
  cache: RenderCache,
  at: Vec3 = [0, 0, 0],
): NodeBundle {
  const descriptor: PrimitiveDescriptor = { kind, params: { ...DEFAULT_PARAMS[kind] } };
  const geo = geometryFor(descriptor);
  geo.computeVertexNormals();
  geo.computeBoundingBox();

  const bb = geo.boundingBox ?? new THREE.Box3();
  const pos = geo.getAttribute('position');
  const tris = geo.index ? geo.index.count / 3 : (pos ? pos.count / 3 : 0);

  const renderKey = newAssetId();
  cache.putGeometry(renderKey, geo);

  const geometryAsset: GeometryAsset = {
    id: newAssetId(),
    kind: 'geometry',
    name: `${cap(kind)} Mesh`,
    source: 'primitive',
    primitive: descriptor,
    bounds: { min: [bb.min.x, bb.min.y, bb.min.z], max: [bb.max.x, bb.max.y, bb.max.z] },
    stats: { vertices: pos?.count ?? 0, triangles: Math.round(tris), uvChannels: geo.getAttribute('uv') ? 1 : 0 },
    renderKey,
  };

  const material = defaultMaterial(newMaterialId(), `${cap(kind)} Material`);
  buildMaterial(material, cache);

  const transform = identityTransform();
  transform.position = [...at] as Vec3;

  const node = createNode({
    type: 'mesh',
    name: cap(kind),
    transform,
    geometryId: geometryAsset.id,
    materialIds: [material.id],
    parent: null,
  });

  return {
    nodes: [node],
    roots: [node.id],
    geometries: [geometryAsset],
    materials: [material],
    label: `Add ${cap(kind)}`,
  };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
