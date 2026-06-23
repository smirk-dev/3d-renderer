// ---------------------------------------------------------------------------
// Physics / simulation foundation (serializable settings only).
//
// Phase 5 adds a solver. The cache abstraction is described here so authoring
// (assigning bodies, gravity, colliders) is stable before the solver exists and
// so a future GPU-accelerated backend can be swapped behind SimulationCache.
// ---------------------------------------------------------------------------

import type { Vec3 } from './math';

export type BodyType = 'static' | 'dynamic' | 'kinematic';
export type ColliderShape = 'box' | 'sphere' | 'capsule' | 'mesh' | 'convexHull';

export interface PhysicsBody {
  enabled: boolean;
  type: BodyType;
  collider: ColliderShape;
  mass: number;
  friction: number;
  restitution: number;
  linearDamping: number;
  angularDamping: number;
}

export function defaultPhysicsBody(): PhysicsBody {
  return {
    enabled: false,
    type: 'dynamic',
    collider: 'box',
    mass: 1,
    friction: 0.5,
    restitution: 0.2,
    linearDamping: 0.01,
    angularDamping: 0.01,
  };
}

export interface WorldPhysics {
  gravity: Vec3;
  /** Fixed timestep, seconds. */
  substep: number;
  /** Bakes simulation frames into a cache for scrubbing. */
  cacheEnabled: boolean;
}

export function defaultWorldPhysics(): WorldPhysics {
  return { gravity: [0, -9.81, 0], substep: 1 / 60, cacheEnabled: false };
}

/** Placeholder structures so the UI/serialization shape is stable pre-solver. */
export interface ClothSettings {
  enabled: boolean;
  stiffness: number;
  damping: number;
  pinnedVertices: number[];
}

export interface ParticleEmitter {
  enabled: boolean;
  rate: number;
  lifetime: number;
  velocity: Vec3;
  gravityInfluence: number;
}
