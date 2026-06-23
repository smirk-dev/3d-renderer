// ---------------------------------------------------------------------------
// EditModeBar — a compact floating status/quick-action strip that overlays the
// top of the viewport while EDIT MODE is active. The parent mounts it
// conditionally, but we also guard internally and render null in object/sculpt
// mode so it is always safe to render.
//
// Layout: [EDIT badge + node name]  ·  [Vertex/Edge/Face toggle + quick ops]
//         ·  [selection readout + Exit]. Everything binds straight to the
// editorStore; no local mutable state.
// ---------------------------------------------------------------------------

import { useEditorStore } from '@state/editorStore';
import type { ElementType } from '@domain';
import type { MeshOpName } from '@domain';
import styles from './EditModeBar.module.css';

interface ElementModeDef {
  mode: ElementType;
  letter: string;
  label: string;
  hint: string;
}

const ELEMENT_MODES: ElementModeDef[] = [
  { mode: 'vertex', letter: '·', label: 'Vertex', hint: '1' },
  { mode: 'edge', letter: '／', label: 'Edge', hint: '2' },
  { mode: 'face', letter: '◰', label: 'Face', hint: '3' },
];

interface QuickOpDef {
  op: MeshOpName;
  label: string;
  hint?: string;
}

const QUICK_OPS: QuickOpDef[] = [
  { op: 'extrude', label: 'Extrude', hint: 'E' },
  { op: 'inset', label: 'Inset', hint: 'I' },
  { op: 'subdivide', label: 'Subdivide' },
];

export function EditModeBar() {
  const mode = useEditorStore((s) => s.edit.mode);
  const targetId = useEditorStore((s) => s.edit.target);
  const elementMode = useEditorStore((s) => s.edit.elementMode);
  const selection = useEditorStore((s) => s.edit.selection);
  const nodeName = useEditorStore((s) => (targetId ? s.scene.nodes[targetId]?.name : undefined));

  const setElementMode = useEditorStore((s) => s.setElementMode);
  const applyMeshOp = useEditorStore((s) => s.applyMeshOp);
  const exitEditMode = useEditorStore((s) => s.exitEditMode);

  // The parent renders this conditionally, but guard anyway so it is harmless
  // to mount from anywhere.
  if (mode !== 'edit') return null;

  const counts = {
    verts: selection.verts.length,
    edges: selection.edges.length,
    faces: selection.faces.length,
  };

  return (
    <div className={styles.bar} role="toolbar" aria-label="Edit mode">
      {/* ---- Left: edit badge + edited object ---- */}
      <div className={styles.section}>
        <span className={styles.badge}>EDIT</span>
        <span className={styles.nodeName} title={nodeName ?? 'Mesh'}>
          {nodeName ?? 'Mesh'}
        </span>
      </div>

      <span className={styles.sep} />

      {/* ---- Center: element-mode toggle ---- */}
      <div className={styles.section} role="group" aria-label="Element mode">
        {ELEMENT_MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            className={`${styles.modeBtn} ${elementMode === m.mode ? styles.active : ''}`}
            aria-pressed={elementMode === m.mode}
            title={`${m.label} (${m.hint})`}
            onClick={() => setElementMode(m.mode)}
          >
            <span className={styles.modeIcon}>{m.letter}</span>
            <span className={styles.modeLabel}>{m.label}</span>
            <kbd className={styles.kbd}>{m.hint}</kbd>
          </button>
        ))}
      </div>

      <span className={styles.sep} />

      {/* ---- Center: quick ops ---- */}
      <div className={styles.section} role="group" aria-label="Quick operations">
        {QUICK_OPS.map((q) => (
          <button
            key={q.op}
            type="button"
            className={styles.opBtn}
            title={q.hint ? `${q.label} (${q.hint})` : q.label}
            onClick={() => applyMeshOp(q.op)}
          >
            {q.label}
            {q.hint ? <kbd className={styles.kbd}>{q.hint}</kbd> : null}
          </button>
        ))}
      </div>

      <span className={styles.spacer} />

      {/* ---- Right: selection readout + exit ---- */}
      <div className={`${styles.section} ${styles.readout}`} aria-label="Selection counts">
        <span className={styles.stat} title="Selected vertices">
          <span className={styles.statKey}>V</span>
          <b>{counts.verts}</b>
        </span>
        <span className={styles.stat} title="Selected edges">
          <span className={styles.statKey}>E</span>
          <b>{counts.edges}</b>
        </span>
        <span className={styles.stat} title="Selected faces">
          <span className={styles.statKey}>F</span>
          <b>{counts.faces}</b>
        </span>
      </div>

      <button
        type="button"
        className={styles.exitBtn}
        title="Exit edit mode (Tab / Enter)"
        onClick={() => exitEditMode()}
      >
        Exit
        <kbd className={styles.kbd}>⏎/Tab</kbd>
      </button>
    </div>
  );
}
