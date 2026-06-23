import { useEditorStore } from '@state/editorStore';
import type { TransformMode } from '@state/editorStore';
import styles from './chrome.module.css';

const TOOLS: { mode: TransformMode; icon: string; title: string }[] = [
  { mode: 'select', icon: '⤧', title: 'Select (Q)' },
  { mode: 'translate', icon: '✥', title: 'Move (W)' },
  { mode: 'rotate', icon: '⟳', title: 'Rotate (E)' },
  { mode: 'scale', icon: '⤢', title: 'Scale (R)' },
];

export function Toolbar() {
  const mode = useEditorStore((s) => s.tool.transformMode);
  const setMode = useEditorStore((s) => s.setTransformMode);
  const snapEnabled = useEditorStore((s) => s.tool.snapEnabled);
  const toggleSnap = useEditorStore((s) => s.toggleSnap);
  const frameSelected = useEditorStore((s) => s.frameSelected);
  const addPrimitive = useEditorStore((s) => s.addPrimitive);

  return (
    <>
      {TOOLS.map((t) => (
        <button
          key={t.mode}
          className={`${styles.toolBtn} ${mode === t.mode ? styles.active : ''}`}
          title={t.title}
          onClick={() => setMode(t.mode)}
        >
          {t.icon}
        </button>
      ))}
      <div className={styles.toolDivider} />
      <button className={styles.toolBtn} title="Add Cube" onClick={() => addPrimitive('cube')}>＋</button>
      <button
        className={`${styles.toolBtn} ${snapEnabled ? styles.active : ''}`}
        title="Toggle snapping"
        onClick={toggleSnap}
      >
        ⌗
      </button>
      <button className={styles.toolBtn} title="Frame selected (F)" onClick={frameSelected}>⊡</button>
    </>
  );
}
