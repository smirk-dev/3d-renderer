// ---------------------------------------------------------------------------
// Low-level conversions between the serializable domain math types and THREE.*.
// Shared by the SceneSynchronizer, the import pipeline, and the material adapter
// so there is exactly one place that knows the Euler-order / color-space rules.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import type { ColorRGB, Transform, Vec3 } from '@domain/math';

const _eulerOrders = { XYZ: 'XYZ', YZX: 'YZX', ZXY: 'ZXY', XZY: 'XZY', YXZ: 'YXZ', ZYX: 'ZYX' } as const;

export function applyTransform(obj: THREE.Object3D, t: Transform): void {
  obj.position.set(t.position[0], t.position[1], t.position[2]);
  obj.rotation.set(t.rotation[0], t.rotation[1], t.rotation[2], _eulerOrders[t.rotationOrder]);
  obj.scale.set(t.scale[0], t.scale[1], t.scale[2]);
}

/** Decompose an Object3D's *local* transform into the domain TRS form. */
export function readTransform(obj: THREE.Object3D): Transform {
  return {
    position: [obj.position.x, obj.position.y, obj.position.z],
    rotation: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
    rotationOrder: (obj.rotation.order as Transform['rotationOrder']) ?? 'XYZ',
    scale: [obj.scale.x, obj.scale.y, obj.scale.z],
  };
}

/** Decompose a world matrix into the domain TRS form (used when reparenting). */
export function decomposeMatrix(m: THREE.Matrix4): Transform {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  m.decompose(p, q, s);
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  return {
    position: [p.x, p.y, p.z],
    rotation: [e.x, e.y, e.z],
    rotationOrder: 'XYZ',
    scale: [s.x, s.y, s.z],
  };
}

export function vec3(v: Vec3): THREE.Vector3 {
  return new THREE.Vector3(v[0], v[1], v[2]);
}

export function colorToThree(c: ColorRGB): THREE.Color {
  // Domain colors are linear; THREE.Color in linear working space.
  return new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace);
}

export function colorFromThree(c: THREE.Color): ColorRGB {
  return [c.r, c.g, c.b];
}
