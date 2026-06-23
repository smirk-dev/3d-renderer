// ---------------------------------------------------------------------------
// EditorShell — the dockable multi-panel layout.
//
// Reads the active workspace from preferences and arranges panels into left /
// center / right / bottom dock regions, with draggable splitters. Region sizes
// are local UI state seeded from the workspace layout and reset when the user
// switches workspaces (Layout / Modeling / Shading / UV / Animation / Render).
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useEditorStore } from '@state/editorStore';
import { PANEL_COMPONENTS } from '@ui/panels/registry';
import type { PanelKind } from '@domain/workspace';
import { MenuBar } from './MenuBar';
import { WorkspaceTabs } from './WorkspaceTabs';
import { Toolbar } from './Toolbar';
import { StatusBar } from './StatusBar';
import { TransformOptionsBar } from './TransformOptionsBar';
import { EditModeBar } from './EditModeBar';
import styles from './EditorShell.module.css';

function Panel({ kind }: { kind: PanelKind }) {
  const Comp: ComponentType = PANEL_COMPONENTS[kind];
  return (
    <div className={styles.fill}>
      <Comp />
    </div>
  );
}

function VSplit({ onDrag }: { onDrag: (dx: number) => void }) {
  const last = useRef(0);
  const onDown = (e: React.PointerEvent) => {
    last.current = e.clientX;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => { onDrag(ev.clientX - last.current); last.current = ev.clientX; };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return <div className={styles.splitV} onPointerDown={onDown} />;
}

function HSplit({ onDrag }: { onDrag: (dy: number) => void }) {
  const last = useRef(0);
  const onDown = (e: React.PointerEvent) => {
    last.current = e.clientY;
    const move = (ev: PointerEvent) => { onDrag(ev.clientY - last.current); last.current = ev.clientY; };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return <div className={styles.splitH} onPointerDown={onDown} />;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function EditorShell() {
  const activeWorkspace = useEditorStore((s) => s.preferences.activeWorkspace);
  const layout = useEditorStore((s) => s.preferences.workspaces[s.preferences.activeWorkspace]);

  const [leftW, setLeftW] = useState(layout.leftWidth);
  const [rightW, setRightW] = useState(layout.rightWidth);
  const [bottomH, setBottomH] = useState(layout.bottomHeight);

  // Reset sizes when the workspace changes.
  useEffect(() => {
    setLeftW(layout.leftWidth);
    setRightW(layout.rightWidth);
    setBottomH(layout.bottomHeight);
  }, [activeWorkspace]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={styles.shell}>
      <div className={styles.topbar}>
        <MenuBar />
        <div style={{ flex: 1 }} />
        <TransformOptionsBar />
        <WorkspaceTabs />
      </div>

      {/* Renders only while editing a mesh (guards internally). */}
      <EditModeBar />

      <div className={styles.mid}>
        <div className={styles.toolStrip}><Toolbar /></div>

        {layout.left.length > 0 && (
          <>
            <div className={styles.dock} style={{ width: leftW }}>
              {layout.left.map((k) => (
                <div key={k} className={styles.region}><Panel kind={k} /></div>
              ))}
            </div>
            <VSplit onDrag={(dx) => setLeftW((w) => clamp(w + dx, 160, 600))} />
          </>
        )}

        <div className={styles.center}><Panel kind={layout.center} /></div>

        {layout.right.length > 0 && (
          <>
            <VSplit onDrag={(dx) => setRightW((w) => clamp(w - dx, 200, 640))} />
            <div className={styles.dock} style={{ width: rightW }}>
              {layout.right.map((k) => (
                <div key={k} className={styles.region}><Panel kind={k} /></div>
              ))}
            </div>
          </>
        )}
      </div>

      {layout.bottom.length > 0 && (
        <>
          <HSplit onDrag={(dy) => setBottomH((h) => clamp(h - dy, 80, 520))} />
          <div className={styles.bottom} style={{ height: bottomH }}>
            {layout.bottom.map((k) => (
              <div key={k} className={styles.region}><Panel kind={k} /></div>
            ))}
          </div>
        </>
      )}

      <StatusBar />
    </div>
  );
}
