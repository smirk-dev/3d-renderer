import { useEditorStore } from '@state/editorStore';
import type { WorkspaceId } from '@domain/workspace';
import styles from './chrome.module.css';

const ORDER: WorkspaceId[] = ['layout', 'modeling', 'shading', 'uv', 'animation', 'render'];

export function WorkspaceTabs() {
  const active = useEditorStore((s) => s.preferences.activeWorkspace);
  const workspaces = useEditorStore((s) => s.preferences.workspaces);
  const setWorkspace = useEditorStore((s) => s.setWorkspace);

  return (
    <div className={styles.tabs}>
      {ORDER.map((id) => (
        <button
          key={id}
          className={`${styles.tab} ${active === id ? styles.active : ''}`}
          onClick={() => setWorkspace(id)}
          title={`${workspaces[id].label} workspace`}
        >
          {workspaces[id].label}
        </button>
      ))}
    </div>
  );
}
