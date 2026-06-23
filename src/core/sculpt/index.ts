// Barrel for the Phase-5 sculpt-mode preview (placeholder architecture).
// Import from '@core/sculpt' rather than reaching into individual files.

export {
  SculptSession,
  type SculptSessionDeps,
  type SculptSamplePoint,
} from './SculptSession';

export {
  type SculptBrush,
  type SculptBrushKind,
  type SculptFalloff,
  DEFAULT_BRUSHES,
  SCULPT_BRUSH_KINDS,
  SCULPT_BRUSH_LABELS,
  defaultBrush,
  falloffWeight,
} from './brushes';
