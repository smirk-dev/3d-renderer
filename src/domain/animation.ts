// ---------------------------------------------------------------------------
// Animation data model (dope-sheet oriented).
//
// A clip owns tracks; a track targets one animatable channel of one node and
// holds sorted keyframes. This shape is intentionally close to a dope sheet so
// a graph editor and NLA-style clip layering can be added later without a
// schema migration.
// ---------------------------------------------------------------------------

import type { ClipId, NodeId, TrackId } from './ids';

export type Interpolation = 'constant' | 'linear' | 'bezier';

/** Dotted animatable path, e.g. "transform.position", "material.opacity". */
export type AnimatablePath =
  | 'transform.position'
  | 'transform.rotation'
  | 'transform.scale'
  | 'light.intensity'
  | 'light.color'
  | 'material.opacity'
  | 'material.baseColor';

export interface Keyframe {
  /** Frame number (float allowed for sub-frame precision). */
  frame: number;
  /** Scalar or vector value, matching the channel arity. */
  value: number | number[];
  interpolation: Interpolation;
  /** Bezier control handles in (frame, value) space, when interpolation=bezier. */
  handleIn?: [number, number];
  handleOut?: [number, number];
}

export interface AnimationTrack {
  id: TrackId;
  nodeId: NodeId;
  path: AnimatablePath;
  /** For multi-component channels, which component (0=x…) or -1 for whole vector. */
  component: number;
  keyframes: Keyframe[];
  muted: boolean;
}

export interface AnimationClip {
  id: ClipId;
  name: string;
  tracks: TrackId[];
  /** Clip-local frame range. */
  frameStart: number;
  frameEnd: number;
  loop: boolean;
}

export interface AnimationState {
  clips: Record<string, AnimationClip>;
  tracks: Record<string, AnimationTrack>;
  activeClipId: ClipId | null;
  /** Scene playback settings. */
  fps: number;
  frameStart: number;
  frameEnd: number;
  current: number;
  playing: boolean;
  autoKey: boolean;
}

export function emptyAnimationState(): AnimationState {
  return {
    clips: {},
    tracks: {},
    activeClipId: null,
    fps: 24,
    frameStart: 1,
    frameEnd: 250,
    current: 1,
    playing: false,
    autoKey: false,
  };
}
