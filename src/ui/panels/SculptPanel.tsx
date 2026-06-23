// ---------------------------------------------------------------------------
// SculptPanel — Phase-5 sculpt-mode preview (PLACEHOLDER).
//
// Built with the real structure the eventual sculpt workspace will inhabit so it
// reads as "intentional, not broken": a brush palette (the eight brushes), brush
// radius/strength sliders, and a falloff selector. ALL selection here is purely
// local UI state — nothing is wired to a SculptSession yet, no stroke is applied.
//
// The prominent note makes the placeholder status explicit. When sculpt mode
// graduates, this panel feeds its brush into a SculptSession (see
// '@core/sculpt') and the buttons drive the active brush instead of local state.
// ---------------------------------------------------------------------------

import { useState } from 'react';
import { useEditorStore } from '@state/editorStore';
import {
  SCULPT_BRUSH_KINDS,
  SCULPT_BRUSH_LABELS,
  defaultBrush,
  type SculptBrushKind,
  type SculptFalloff,
} from '@core/sculpt';
import styles from './SculptPanel.module.css';

const FALLOFFS: { value: SculptFalloff; label: string }[] = [
  { value: 'smooth', label: 'Smooth' },
  { value: 'linear', label: 'Linear' },
  { value: 'constant', label: 'Constant' },
];

export default function SculptPanel() {
  // Local-only brush state. Intentionally NOT in the store — sculpt mode owns no
  // store schema yet, and these controls don't drive any deformation.
  const [kind, setKind] = useState<SculptBrushKind>('draw');
  const [radius, setRadius] = useState(defaultBrush('draw').radius);
  const [strength, setStrength] = useState(defaultBrush('draw').strength);
  const [falloff, setFalloff] = useState<SculptFalloff>('smooth');
  const [invert, setInvert] = useState(false);

  // Read-only display: which object would be sculpted (the active selection).
  const activeName = useEditorStore((s) => {
    const id = s.selection.activeId;
    return id ? (s.scene.nodes[id]?.name ?? null) : null;
  });

  // Selecting a brush also pulls in that brush's default radius/strength/falloff,
  // mirroring how a real session would load DEFAULT_BRUSHES[kind].
  const pickBrush = (next: SculptBrushKind) => {
    const b = defaultBrush(next);
    setKind(next);
    setRadius(b.radius);
    setStrength(b.strength);
    setFalloff(b.falloff);
    setInvert(b.invert);
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <span>Sculpt</span>
        <span className={styles.headerMeta}>Phase 5 preview</span>
      </div>

      <div className="panel-body">
        {/* ---- prominent placeholder note ---- */}
        <div className={styles.notice} role="status">
          Sculpt mode is a <strong>Phase-5 preview</strong> — brush strokes are not
          yet applied.
        </div>

        {/* ---- brush palette ---- */}
        <div className={styles.sectionLabel}>Brush</div>
        <div className={styles.palette}>
          {SCULPT_BRUSH_KINDS.map((b) => (
            <button
              key={b}
              type="button"
              className={`btn ${b === kind ? 'active' : ''}`}
              onClick={() => pickBrush(b)}
              title={`${SCULPT_BRUSH_LABELS[b]} brush (preview)`}
            >
              {SCULPT_BRUSH_LABELS[b]}
            </button>
          ))}
        </div>

        <div className="divider" />

        {/* ---- radius ---- */}
        <div className="row">
          <label htmlFor="sculpt-radius">Radius</label>
          <span className={styles.value}>{radius.toFixed(2)}</span>
        </div>
        <input
          id="sculpt-radius"
          type="range"
          min={0.05}
          max={2}
          step={0.01}
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
        />

        {/* ---- strength ---- */}
        <div className="row">
          <label htmlFor="sculpt-strength">Strength</label>
          <span className={styles.value}>{strength.toFixed(2)}</span>
        </div>
        <input
          id="sculpt-strength"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={strength}
          onChange={(e) => setStrength(Number(e.target.value))}
        />

        <div className="divider" />

        {/* ---- falloff ---- */}
        <div className="row">
          <label htmlFor="sculpt-falloff">Falloff</label>
          <select
            id="sculpt-falloff"
            className={styles.falloffSelect}
            value={falloff}
            onChange={(e) => setFalloff(e.target.value as SculptFalloff)}
          >
            {FALLOFFS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        {/* ---- invert ---- */}
        <div className="row">
          <label htmlFor="sculpt-invert">Invert</label>
          <input
            id="sculpt-invert"
            type="checkbox"
            checked={invert}
            onChange={(e) => setInvert(e.target.checked)}
          />
        </div>

        <div className="empty-hint">
          {activeName
            ? `Target: ${activeName}`
            : 'Select a mesh to prepare it for sculpting.'}
        </div>
      </div>

      <div className={styles.statusBar}>
        <span>{SCULPT_BRUSH_LABELS[kind]}</span>
        <span className="muted">No strokes applied</span>
      </div>
    </div>
  );
}
