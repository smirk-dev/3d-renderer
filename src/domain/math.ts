// ---------------------------------------------------------------------------
// Framework-agnostic math primitives.
//
// The editor domain model must NOT depend on Three.js (see ARCHITECTURE.md).
// These plain serializable types are the lingua franca between the domain
// layer, persistence, and the UI. Adapters convert them to/from THREE.* types.
// ---------------------------------------------------------------------------

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
/** Quaternion stored as [x, y, z, w]. */
export type QuatTuple = [number, number, number, number];
/** Linear RGB, each channel 0..1. UI converts to/from hex sRGB at the edges. */
export type ColorRGB = [number, number, number];
/** 4x4 column-major matrix (THREE/glTF convention). */
export type Mat4 = [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
];

export type EulerOrder = 'XYZ' | 'YZX' | 'ZXY' | 'XZY' | 'YXZ' | 'ZYX';

/** Decomposed object transform — the canonical TRS form used across the app. */
export interface Transform {
  position: Vec3;
  /** Euler angles in radians. */
  rotation: Vec3;
  rotationOrder: EulerOrder;
  scale: Vec3;
}

export function identityTransform(): Transform {
  return {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    rotationOrder: 'XYZ',
    scale: [1, 1, 1],
  };
}

export function cloneTransform(t: Transform): Transform {
  return {
    position: [...t.position],
    rotation: [...t.rotation],
    rotationOrder: t.rotationOrder,
    scale: [...t.scale],
  };
}

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function vec3Equals(a: Vec3, b: Vec3, eps = 1e-6): boolean {
  return (
    Math.abs(a[0] - b[0]) < eps &&
    Math.abs(a[1] - b[1]) < eps &&
    Math.abs(a[2] - b[2]) < eps
  );
}

/** Convert sRGB hex (#rrggbb) to linear RGB tuple. */
export function hexToLinear(hex: string): ColorRGB {
  const n = parseInt(hex.replace('#', ''), 16);
  const srgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
  return srgb.map((c) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
  ) as ColorRGB;
}

/** Convert linear RGB tuple to sRGB hex (#rrggbb). */
export function linearToHex(c: ColorRGB): string {
  const srgb = c.map((v) => {
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, s)) * 255);
  });
  return '#' + srgb.map((v) => v.toString(16).padStart(2, '0')).join('');
}

export interface Bounds {
  min: Vec3;
  max: Vec3;
}

export function boundsCenter(b: Bounds): Vec3 {
  return [
    (b.min[0] + b.max[0]) / 2,
    (b.min[1] + b.max[1]) / 2,
    (b.min[2] + b.max[2]) / 2,
  ];
}

export function boundsSize(b: Bounds): Vec3 {
  return [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
}
