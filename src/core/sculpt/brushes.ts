// ---------------------------------------------------------------------------
// Sculpt brush definitions (Phase-5 preview).
//
// These are pure, serializable descriptors — no Three.js, no store, no DOM. A
// SculptSession reads the *active* SculptBrush to decide how a stroke should
// displace mesh vertices once real deformation lands (see SculptSession.ts).
// For now nothing consumes `radius/strength/falloff/invert` to move geometry;
// the UI (SculptPanel) and the session skeleton just carry them around.
//
// Design intent (matches the planned deformation model):
//   * `kind`      — which displacement function a stroke applies (draw pushes
//                   along the surface normal, smooth relaxes toward the local
//                   average, grab drags vertices with the cursor, etc.).
//   * `radius`    — brush influence radius in *world units* at the hit point.
//                   Vertices within this sphere are affected; the per-vertex
//                   weight comes from `falloff` over normalized distance.
//   * `strength`  — 0..1 scalar multiplied into the per-stroke displacement.
//   * `falloff`   — distance weighting curve from brush center (1) to rim (0).
//   * `invert`    — flips the displacement sign (e.g. draw -> carve inward).
// ---------------------------------------------------------------------------

/** The eight brushes the Phase-5 sculpt toolset will ship with. */
export type SculptBrushKind =
  | 'draw'
  | 'clay'
  | 'smooth'
  | 'inflate'
  | 'grab'
  | 'pinch'
  | 'flatten'
  | 'crease';

/** Per-vertex weight curve from brush center (t=0) to brush rim (t=1). */
export type SculptFalloff = 'smooth' | 'linear' | 'constant';

/** Fully-resolved settings for a single brush. */
export interface SculptBrush {
  kind: SculptBrushKind;
  /** Influence radius in world units. */
  radius: number;
  /** Displacement scale, 0..1. */
  strength: number;
  /** Distance weighting curve. */
  falloff: SculptFalloff;
  /** Invert the displacement direction. */
  invert: boolean;
}

/**
 * Stable ordering for palettes/toolbars — keeps the UI deterministic and lets
 * callers iterate the eight brushes without relying on object key order.
 */
export const SCULPT_BRUSH_KINDS: readonly SculptBrushKind[] = [
  'draw',
  'clay',
  'smooth',
  'inflate',
  'grab',
  'pinch',
  'flatten',
  'crease',
] as const;

/**
 * Sensible per-brush defaults. Values are deliberately conservative so a future
 * first stroke can't blow up the mesh. Smooth/flatten use a wider, softer
 * footprint; pinch/crease are tighter and stronger; grab needs no falloff math
 * of its own but still carries one for consistency.
 */
export const DEFAULT_BRUSHES: Record<SculptBrushKind, SculptBrush> = {
  draw: { kind: 'draw', radius: 0.5, strength: 0.5, falloff: 'smooth', invert: false },
  clay: { kind: 'clay', radius: 0.55, strength: 0.55, falloff: 'smooth', invert: false },
  smooth: { kind: 'smooth', radius: 0.6, strength: 0.4, falloff: 'smooth', invert: false },
  inflate: { kind: 'inflate', radius: 0.5, strength: 0.45, falloff: 'smooth', invert: false },
  grab: { kind: 'grab', radius: 0.7, strength: 0.8, falloff: 'linear', invert: false },
  pinch: { kind: 'pinch', radius: 0.4, strength: 0.5, falloff: 'smooth', invert: false },
  flatten: { kind: 'flatten', radius: 0.6, strength: 0.5, falloff: 'smooth', invert: false },
  crease: { kind: 'crease', radius: 0.35, strength: 0.6, falloff: 'smooth', invert: false },
};

/** Return a fresh copy of a brush's defaults (never share the stored object). */
export function defaultBrush(kind: SculptBrushKind): SculptBrush {
  return { ...DEFAULT_BRUSHES[kind] };
}

/**
 * Evaluate a falloff curve at normalized distance `t` (0 = center, 1 = rim).
 * Pure helper the deformation pass will call per affected vertex. Currently
 * unused by any deformation (none exists yet) but defined here so the brush
 * contract is complete and unit-testable in isolation.
 */
export function falloffWeight(falloff: SculptFalloff, t: number): number {
  const x = Math.min(1, Math.max(0, t));
  switch (falloff) {
    case 'constant':
      return 1;
    case 'linear':
      return 1 - x;
    case 'smooth':
      // smoothstep-style ease so the rim fades out softly (no hard edge).
      return 1 - x * x * (3 - 2 * x);
    default:
      return 1 - x;
  }
}

/** Human-readable labels for palettes/tooltips. */
export const SCULPT_BRUSH_LABELS: Record<SculptBrushKind, string> = {
  draw: 'Draw',
  clay: 'Clay',
  smooth: 'Smooth',
  inflate: 'Inflate',
  grab: 'Grab',
  pinch: 'Pinch',
  flatten: 'Flatten',
  crease: 'Crease',
};
