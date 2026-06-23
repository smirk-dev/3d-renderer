import { useEffect, useState } from 'react';
import { useEditorStore } from '@state/editorStore';
import { runtime } from '@state/runtime';
import styles from './chrome.module.css';

export function StatusBar() {
  const mode = useEditorStore((s) => s.tool.transformMode);
  const selCount = useEditorStore((s) => s.selection.ids.length);
  const workspace = useEditorStore((s) => s.preferences.workspaces[s.preferences.activeWorkspace].label);
  const geometries = useEditorStore((s) => s.scene.assets.geometries);

  const [stats, setStats] = useState({ fps: 0, drawCalls: 0, geometries: 0, textures: 0 });

  useEffect(() => {
    const t = setInterval(() => {
      if (runtime.engine) setStats(runtime.engine.getStats());
    }, 500);
    return () => clearInterval(t);
  }, []);

  let verts = 0;
  let tris = 0;
  for (const id in geometries) {
    verts += geometries[id].stats.vertices;
    tris += geometries[id].stats.triangles;
  }
  const fmt = (n: number) => n.toLocaleString();

  return (
    <div className={styles.statusbar}>
      <span className={styles.stat}>Mode: <b>{mode}</b></span>
      <span className={styles.stat}>Workspace: <b>{workspace}</b></span>
      <span className={styles.stat}>Selected: <b>{selCount}</b></span>
      <div className={styles.spacer} />
      <span className={styles.stat}>Verts: <b>{fmt(verts)}</b></span>
      <span className={styles.stat}>Tris: <b>{fmt(tris)}</b></span>
      <span className={styles.stat}>Draws: <b>{stats.drawCalls}</b></span>
      <span className={styles.stat}>Geo/Tex: <b>{stats.geometries}/{stats.textures}</b></span>
      <span className={styles.stat}>FPS: <b>{stats.fps}</b></span>
    </div>
  );
}
