import { useEditorStore } from '@state/editorStore';
import { openProjectDialog, importFilesDialog } from '@ui/commands/commandRegistry';
import styles from './chrome.module.css';

export function WelcomeScreen({ onDismiss }: { onDismiss: () => void }) {
  const recent = useEditorStore((s) => s.preferences.recentProjects);
  const addPrimitive = useEditorStore((s) => s.addPrimitive);
  const newScene = useEditorStore((s) => s.newScene);

  const act = (fn: () => void) => { fn(); onDismiss(); };

  return (
    <div className={styles.welcomeOverlay}>
      <div className={styles.welcome}>
        <h1>🧊 Universal 3D Studio</h1>
        <div className="sub">Local-first 3D creation suite — everything runs in your browser.</div>

        <div className={styles.welcomeGrid}>
          <div className={styles.welcomeCard}>
            <h3>Start</h3>
            <button className={styles.bigBtn} onClick={() => act(() => newScene())}>
              <span className="ico">📄</span> New empty scene
            </button>
            <button className={styles.bigBtn} onClick={() => act(() => addPrimitive('cube'))}>
              <span className="ico">🧊</span> Start with a cube
            </button>
            <button className={styles.bigBtn} onClick={() => act(() => void importFilesDialog())}>
              <span className="ico">📥</span> Import a 3D file…
            </button>
            <button className={styles.bigBtn} onClick={() => act(() => void openProjectDialog())}>
              <span className="ico">📂</span> Open project (.u3dproj)…
            </button>
          </div>

          <div className={styles.welcomeCard}>
            <h3>Recent projects</h3>
            {recent.length === 0 ? (
              <div className={styles.recentEmpty}>
                No recent projects yet. Saved projects will appear here.
              </div>
            ) : (
              recent.map((p) => (
                <button key={p.key} className={styles.bigBtn} onClick={onDismiss}>
                  <span className="ico">📦</span> {p.name}
                </button>
              ))
            )}
            <div className="divider" />
            <div className={styles.recentEmpty} style={{ lineHeight: 1.6 }}>
              Tip: press <kbd>Ctrl</kbd>+<kbd>K</kbd> anytime for the command palette.
            </div>
          </div>
        </div>

        <div className="divider" />
        <button className="btn" onClick={onDismiss}>Enter the editor →</button>
      </div>
    </div>
  );
}
