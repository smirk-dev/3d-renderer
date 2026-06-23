// ---------------------------------------------------------------------------
// Camera and light data-blocks (carried inline on their owning SceneNode).
// ---------------------------------------------------------------------------

import type { ColorRGB } from './math';

export type CameraProjection = 'perspective' | 'orthographic';

export interface CameraData {
  projection: CameraProjection;
  /** Vertical field of view in degrees (perspective). */
  fov: number;
  /** Sensor width in mm, used to derive focal length display. */
  sensorWidth: number;
  /** Orthographic frustum half-height in world units. */
  orthoSize: number;
  near: number;
  far: number;
  /** Depth of field. */
  dof: {
    enabled: boolean;
    focusDistance: number;
    fStop: number;
  };
}

export function defaultCameraData(): CameraData {
  return {
    projection: 'perspective',
    fov: 50,
    sensorWidth: 36,
    orthoSize: 5,
    near: 0.1,
    far: 10000,
    dof: { enabled: false, focusDistance: 10, fStop: 2.8 },
  };
}

export type LightKind = 'directional' | 'point' | 'spot' | 'area' | 'hemisphere';

export interface LightData {
  kind: LightKind;
  color: ColorRGB;
  /** Watts-equivalent intensity (interpreted per light kind). */
  intensity: number;
  /** Point/spot falloff distance (0 = no limit). */
  distance: number;
  decay: number;
  /** Spot cone, radians. */
  angle: number;
  penumbra: number;
  /** Area light dimensions. */
  width: number;
  height: number;
  castShadow: boolean;
  shadow: {
    bias: number;
    normalBias: number;
    mapSize: number;
    radius: number;
  };
}

export function defaultLightData(kind: LightKind = 'point'): LightData {
  return {
    kind,
    color: [1, 1, 1],
    intensity: kind === 'directional' ? 1.1 : 50,
    distance: 0,
    decay: 2,
    angle: Math.PI / 6,
    penumbra: 0.1,
    width: 1,
    height: 1,
    castShadow: true,
    shadow: { bias: -0.0005, normalBias: 0.02, mapSize: 2048, radius: 2 },
  };
}
