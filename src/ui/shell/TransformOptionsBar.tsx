// ---------------------------------------------------------------------------
// TransformOptionsBar — a compact, right-aligned control cluster for the top
// bar (header). Binds directly to `store.tool`: pivot mode, transform
// orientation, and snapping (toggle + increment + optional snap-mode toggles).
//
// Mirrors Blender's header "transform options" row. All controls are thin
// wrappers over existing store actions; no local persistent state is held here.
// ---------------------------------------------------------------------------

import { useEditorStore } from '@state/editorStore';
import type {
  PivotMode,
  SnapMode,
  TransformOrientation,
} from '@domain/workspace';
import styles from './TransformOptionsBar.module.css';

const PIVOTS: { value: PivotMode; label: string }[] = [
  { value: 'medianPoint', label: 'Median Point' },
  { value: 'individualOrigins', label: 'Individual Origins' },
  { value: 'cursor3d', label: '3D Cursor' },
  { value: 'activeObject', label: 'Active Object' },
  { value: 'boundingBox', label: 'Bounding Box' },
];

const ORIENTATIONS: { value: TransformOrientation; label: string }[] = [
  { value: 'global', label: 'Global' },
  { value: 'local', label: 'Local' },
  { value: 'view', label: 'View' },
  { value: 'gimbal', label: 'Gimbal' },
  { value: 'normal', label: 'Normal' },
];

// Optional element-snap targets shown as compact toggles alongside the main
// snap button. 'increment' / 'grid' are driven by the numeric increment field,
// so they are intentionally omitted from this quick-toggle set.
const SNAP_TARGETS: { value: SnapMode; label: string; title: string }[] = [
  { value: 'vertex', label: 'V', title: 'Snap to vertices' },
  { value: 'edge', label: 'E', title: 'Snap to edges' },
  { value: 'face', label: 'F', title: 'Snap to faces' },
  { value: 'grid', label: 'G', title: 'Snap to grid' },
];

export function TransformOptionsBar() {
  const pivot = useEditorStore((s) => s.tool.pivot);
  const orientation = useEditorStore((s) => s.tool.orientation);
  const snapEnabled = useEditorStore((s) => s.tool.snapEnabled);
  const snapModes = useEditorStore((s) => s.tool.snapModes);
  const snapIncrement = useEditorStore((s) => s.tool.snapIncrement);

  const setPivot = useEditorStore((s) => s.setPivot);
  const setOrientation = useEditorStore((s) => s.setOrientation);
  const toggleSnap = useEditorStore((s) => s.toggleSnap);
  const setSnapIncrement = useEditorStore((s) => s.setSnapIncrement);
  const setSnapModes = useEditorStore((s) => s.setSnapModes);

  const toggleSnapMode = (mode: SnapMode) => {
    const next = snapModes.includes(mode)
      ? snapModes.filter((m) => m !== mode)
      : [...snapModes, mode];
    setSnapModes(next);
  };

  return (
    <div className={styles.bar} role="group" aria-label="Transform options">
      <label className={styles.field} title="Transform pivot point">
        <span className={styles.icon} aria-hidden>◎</span>
        <select
          className={styles.select}
          value={pivot}
          onChange={(e) => setPivot(e.target.value as PivotMode)}
          aria-label="Pivot point"
        >
          {PIVOTS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </label>

      <label className={styles.field} title="Transform orientation">
        <span className={styles.icon} aria-hidden>⊹</span>
        <select
          className={styles.select}
          value={orientation}
          onChange={(e) => setOrientation(e.target.value as TransformOrientation)}
          aria-label="Transform orientation"
        >
          {ORIENTATIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <div className={styles.divider} />

      <div className={styles.snapGroup}>
        <button
          type="button"
          className={`${styles.snapToggle} ${snapEnabled ? styles.active : ''}`}
          title="Snap (increment/grid)"
          aria-pressed={snapEnabled}
          aria-label="Toggle snapping"
          onClick={toggleSnap}
        >
          <span className={styles.icon} aria-hidden>⌗</span>
          <span className={styles.snapLabel}>Snap</span>
        </button>

        <input
          type="number"
          className={styles.increment}
          value={snapIncrement}
          step={0.1}
          min={0.0001}
          title="Snap increment"
          aria-label="Snap increment"
          disabled={!snapEnabled}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) setSnapIncrement(v);
          }}
        />

        <div className={styles.snapModes} title="Snap-to targets">
          {SNAP_TARGETS.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`${styles.modeBtn} ${snapModes.includes(t.value) ? styles.active : ''}`}
              title={t.title}
              aria-pressed={snapModes.includes(t.value)}
              aria-label={t.title}
              disabled={!snapEnabled}
              onClick={() => toggleSnapMode(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
