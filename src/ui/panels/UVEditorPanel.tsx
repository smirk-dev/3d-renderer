// ---------------------------------------------------------------------------
// UVEditorPanel — Phase-1 placeholder for the UV workspace, built with the real
// structure the eventual editor will inhabit so it reads as "intentional, not
// broken": a disabled unwrap toolbar, a fixed 0..1 UV canvas (the unit square +
// grid + tile guide), and a status line.
//
// There is no UV island data in the domain model yet (it belongs with the
// editable-mesh half-edge topology that lands in Phase 2/3). So the canvas draws
// only the coordinate space, and the toolbar's unwrap actions are disabled. When
// topology arrives, this component gets the geometry to draw islands into the
// same SVG viewBox.
// ---------------------------------------------------------------------------

import { useEditorStore } from '@state/editorStore';
import styles from './UVEditorPanel.module.css';

type UnwrapMode = 'Smart' | 'Box' | 'Planar' | 'Cylindrical' | 'Spherical';
const UNWRAP_MODES: UnwrapMode[] = ['Smart', 'Box', 'Planar', 'Cylindrical', 'Spherical'];

/** Logical UV viewBox in arbitrary units; the unit square spans MARGIN..SIZE-MARGIN. */
const VB = 120;
const MARGIN = 10;
const SQ = VB - MARGIN * 2; // unit-square pixel span
const DIVISIONS = 8;

export default function UVEditorPanel() {
  const selectedCount = useEditorStore((s) => s.selection.ids.length);
  const activeName = useEditorStore((s) => {
    const id = s.selection.activeId;
    return id ? (s.scene.nodes[id]?.name ?? null) : null;
  });

  const gridLines = [];
  for (let i = 1; i < DIVISIONS; i++) {
    const p = MARGIN + (SQ * i) / DIVISIONS;
    const major = i === DIVISIONS / 2;
    gridLines.push(
      <line
        key={`v${i}`}
        x1={p}
        y1={MARGIN}
        x2={p}
        y2={MARGIN + SQ}
        className={major ? styles.gridMajor : styles.gridMinor}
      />,
      <line
        key={`h${i}`}
        x1={MARGIN}
        y1={p}
        x2={MARGIN + SQ}
        y2={p}
        className={major ? styles.gridMajor : styles.gridMinor}
      />,
    );
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <span>UV Editor</span>
        <span className={styles.headerMeta}>0,0 → 1,1</span>
      </div>

      {/* ---- disabled unwrap toolbar ---- */}
      <div className={styles.toolbar}>
        <span className={styles.toolbarLabel}>Unwrap</span>
        {UNWRAP_MODES.map((mode) => (
          <button
            key={mode}
            className="btn"
            disabled
            title={`${mode} unwrap — available in Phase 3`}
          >
            {mode}
          </button>
        ))}
      </div>

      {/* ---- UV canvas ---- */}
      <div className="panel-body">
        <div className={styles.canvasWrap}>
          <svg
            className={styles.canvas}
            viewBox={`0 0 ${VB} ${VB}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="UV coordinate space, 0 to 1"
          >
            {/* tile guides outside the 0..1 square (UDIM-ish context) */}
            <rect
              x={MARGIN - SQ}
              y={MARGIN - SQ}
              width={SQ * 3}
              height={SQ * 3}
              className={styles.tileField}
            />
            {/* grid */}
            {gridLines}
            {/* the 0..1 unit square */}
            <rect
              x={MARGIN}
              y={MARGIN}
              width={SQ}
              height={SQ}
              className={styles.unitSquare}
            />
            {/* corner coordinate labels (note: V grows upward, so flip) */}
            <text x={MARGIN} y={MARGIN + SQ + 6} className={styles.coord}>
              0,0
            </text>
            <text x={MARGIN + SQ} y={MARGIN - 3} className={`${styles.coord} ${styles.coordEnd}`}>
              1,1
            </text>
          </svg>
        </div>

        <div className="empty-hint">
          UV unwrap tools arrive in <strong>Phase 3</strong>.
          <br />
          {selectedCount === 0
            ? 'Select a mesh to prepare it for unwrapping.'
            : activeName
              ? `Ready: ${activeName}${selectedCount > 1 ? ` (+${selectedCount - 1})` : ''}`
              : `${selectedCount} object(s) selected.`}
        </div>
      </div>

      <div className={styles.statusBar}>
        <span>UV space 0..1</span>
        <span className="muted">No islands yet</span>
      </div>
    </div>
  );
}
