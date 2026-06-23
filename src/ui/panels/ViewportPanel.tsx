// ---------------------------------------------------------------------------
// ViewportPanel — mounts the RenderEngine and wires it to the editor.
//
// This is where the imperative render core meets React exactly once: it creates
// the engine + synchronizer + viewport tools, publishes them to `runtime`, and
// then only reacts to store changes (selection -> gizmo, tool mode, scene
// version). Drag-and-drop import is preserved here from the legacy viewer.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from 'react';
import { RenderEngine } from '@core/engine/RenderEngine';
import { SceneSynchronizer } from '@adapters/SceneSynchronizer';
import { ViewportTools } from '@core/tools/ViewportTools';
import { EditSession } from '@core/edit/EditSession';
import { attachRuntime, detachRuntime, runtime } from '@state/runtime';
import { useEditorStore } from '@state/editorStore';
import { importFiles } from '@adapters/loaders/ImportPipeline';
import styles from './ViewportPanel.module.css';

export default function ViewportPanel() {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<RenderEngine | null>(null);
  const syncRef = useRef<SceneSynchronizer | null>(null);
  const toolsRef = useRef<ViewportTools | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const selection = useEditorStore((s) => s.selection);
  const transformMode = useEditorStore((s) => s.tool.transformMode);
  const historyVersion = useEditorStore((s) => s.historyVersion);
  const projection = useEditorStore((s) => s.viewport.projection);
  const nodeCount = useEditorStore((s) => s.scene.rootIds.length);
  const editMode = useEditorStore((s) => s.edit.mode);
  const editTarget = useEditorStore((s) => s.edit.target);
  const snapEnabled = useEditorStore((s) => s.tool.snapEnabled);
  const snapIncrement = useEditorStore((s) => s.tool.snapIncrement);
  const orientation = useEditorStore((s) => s.tool.orientation);

  // ---- one-time engine setup --------------------------------------------
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const engine = new RenderEngine(host);
    const sync = new SceneSynchronizer(engine);
    const tools = new ViewportTools(engine, sync);
    attachRuntime(engine, sync);
    engineRef.current = engine;
    syncRef.current = sync;
    toolsRef.current = tools;

    // Apply current viewport prefs + initial scene.
    const st = useEditorStore.getState();
    engine.setGridVisible(st.viewport.gridVisible);
    engine.setAxesVisible(st.viewport.axesVisible);
    engine.rig.controls.autoRotate = st.viewport.autoRotate;
    sync.sync(st.scene);
    tools.setMode(st.tool.transformMode);
    tools.refreshSelection(st.selection.ids, st.selection.activeId);

    return () => {
      tools.dispose();
      sync.dispose();
      detachRuntime();
      engine.dispose();
      engineRef.current = null;
      syncRef.current = null;
      toolsRef.current = null;
    };
  }, []);

  // ---- react to selection / scene version -------------------------------
  useEffect(() => {
    toolsRef.current?.refreshSelection(selection.ids, selection.activeId);
  }, [selection, historyVersion]);

  // ---- edit-mode session lifecycle --------------------------------------
  useEffect(() => {
    const engine = engineRef.current;
    const sync = syncRef.current;
    if (!engine || !sync) return;
    if (editMode === 'edit' && editTarget) {
      const node = useEditorStore.getState().scene.nodes[editTarget];
      const assetId = node?.editableMeshId;
      if (!assetId) return;
      toolsRef.current?.setSuspended(true);
      const session = new EditSession(engine, sync, editTarget, assetId);
      session.setGizmoMode(useEditorStore.getState().tool.transformMode);
      runtime.editSession = session;
      return () => {
        session.dispose();
        runtime.editSession = null;
        toolsRef.current?.setSuspended(false);
      };
    }
    return undefined;
  }, [editMode, editTarget]);

  // ---- react to transform mode (routes to edit gizmo while editing) ------
  useEffect(() => {
    if (editMode === 'edit') runtime.editSession?.setGizmoMode(transformMode);
    else toolsRef.current?.setMode(transformMode);
  }, [transformMode, editMode]);

  // Projection swaps the camera instance in CameraRig; re-attach the gizmo so
  // it tracks the new camera (it caches engine.rig.camera on attach).
  useEffect(() => {
    const st = useEditorStore.getState();
    toolsRef.current?.refreshSelection(st.selection.ids, st.selection.activeId);
  }, [projection]);

  // ---- snapping + transform orientation (object-mode gizmo) -------------
  useEffect(() => {
    toolsRef.current?.setSnap(snapEnabled, snapIncrement);
  }, [snapEnabled, snapIncrement]);
  useEffect(() => {
    toolsRef.current?.setOrientation(orientation);
  }, [orientation]);

  // ---- drag & drop import (preserved from legacy viewer) ----------------
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const engine = engineRef.current;
    if (!engine || !e.dataTransfer.files.length) return;
    const files = Array.from(e.dataTransfer.files);
    const store = useEditorStore.getState();
    try {
      const res = await importFiles(files, engine.cache);
      if (res.bundle.nodes.length) store.importBundle(res.bundle);
      res.warnings.forEach((w) => store.log('warn', w));
      store.log('info', `Imported ${res.primaryNames.join(', ') || 'file(s)'}`);
    } catch (err) {
      store.log('error', `Import failed: ${(err as Error).message}`);
    }
  };

  return (
    <div
      className={styles.viewport}
      onDragEnter={(e) => { e.preventDefault(); setDragActive(true); }}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
      onDragLeave={(e) => { e.preventDefault(); if (e.currentTarget === e.target) setDragActive(false); }}
      onDrop={onDrop}
    >
      <div ref={hostRef} className={styles.canvasHost} />

      <div className={styles.overlayTopLeft}>
        <span className={styles.modeChip}>{transformMode}</span>
      </div>

      {nodeCount === 0 && (
        <div className={styles.emptyState}>
          <div className="big">Empty scene</div>
          <div className="small">
            Drag &amp; drop a 3D file, press <kbd>Ctrl</kbd>+<kbd>I</kbd> to import,
            or use <b>Add</b> to create a primitive.
          </div>
        </div>
      )}

      <div className={`${styles.dropZone} ${dragActive ? styles.active : ''}`}>
        <div className={styles.dropInner}>
          <h2>Drop to import</h2>
          <p>Release your 3D file(s) here</p>
        </div>
      </div>
    </div>
  );
}
