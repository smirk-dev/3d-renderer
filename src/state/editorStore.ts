// ---------------------------------------------------------------------------
// editorStore — the single Zustand store the UI binds to.
//
// Holds the SceneDocument, selection, tool state, and preferences. Every
// persistent mutation goes through `dispatch(command)` so it participates in
// undo/redo and triggers an incremental synchronizer pass. Non-serializable
// services (engine, synchronizer, history) live in `runtime`, not here.
// ---------------------------------------------------------------------------

import { create } from 'zustand';
import {
  type SceneDocument,
  type SceneNode,
  type NodeId,
  type Command,
  createScene,
  createNode,
  cloneTransform,
  addNodesCommand,
  removeNodesCommand,
  renameNodeCommand,
  updateNodeCommand,
  setTransformCommand,
  reparentNodeCommand,
  updateMaterialCommand,
  updateWorldCommand,
  updateRenderCommand,
  type NodeBundle,
  type MaterialAsset,
  newAssetId,
  defaultMaterial,
  newMaterialId,
  // mesh edit
  type EditableMeshData,
  type EditableMeshAsset,
  type ElementType,
  type MeshSelection,
  type EdgeKey,
  type MeshOpName,
  emptyMeshSelection,
  MESH_OPS,
  buildTopology,
  convertSelection,
  selectAllElements,
  selectionVertices,
  growVertexSet,
  shrinkVertexSet,
  selectLinkedVerts,
  edgeLoop,
  edgeRing,
  attachEditableMeshCommand,
  applyMeshEditCommand,
} from '@domain';
import type {
  PivotMode,
  SnapMode,
  Theme,
  TransformOrientation,
  UserPreferences,
  WorkspaceId,
} from '@domain/workspace';
import type { ShadingMode, WorldSettings, RenderSettings } from '@domain/render';
import { applyToMaterial } from '@adapters/MaterialAdapter';
import { fromBufferGeometry, toBufferGeometry, editableBounds } from '@adapters/meshBridge';
import type { MeshStandardMaterial } from 'three';
import type { PrimitiveKind } from '@domain/assets';
import { runtime } from './runtime';
import { defaultPreferences } from './defaults';
import { createPrimitive } from '@core/primitives';

export type EditorMode = 'object' | 'edit' | 'sculpt';

export interface EditState {
  mode: EditorMode;
  target: NodeId | null;
  elementMode: ElementType;
  selection: MeshSelection;
}

export type TransformMode = 'select' | 'translate' | 'rotate' | 'scale';
export type SelectMode = 'replace' | 'add' | 'toggle';

export interface LogLine {
  level: 'info' | 'warn' | 'error';
  message: string;
  time: number;
}

interface ViewportState {
  gridVisible: boolean;
  axesVisible: boolean;
  projection: 'perspective' | 'orthographic';
  shadingMode: ShadingMode;
  autoRotate: boolean;
}

interface ToolState {
  transformMode: TransformMode;
  orientation: TransformOrientation;
  pivot: PivotMode;
  snapEnabled: boolean;
  snapModes: SnapMode[];
  snapIncrement: number;
}

export interface EditorState {
  scene: SceneDocument;
  selection: { ids: NodeId[]; activeId: NodeId | null };
  preferences: UserPreferences;
  viewport: ViewportState;
  tool: ToolState;
  edit: EditState;
  /** Bumped on every history change so panels re-render. */
  historyVersion: number;
  console: LogLine[];

  // ---- command plumbing ----
  dispatch: (cmd: Command) => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;

  // ---- selection ----
  select: (ids: NodeId[], mode?: SelectMode) => void;
  selectAll: () => void;
  clearSelection: () => void;
  selectedNodes: () => SceneNode[];

  // ---- node ops (all via commands) ----
  renameNode: (id: NodeId, name: string) => void;
  setNodeFlag: (id: NodeId, flag: NodeFlag, value: boolean) => void;
  setNodeTransform: (id: NodeId, transform: SceneNode['transform'], merge?: boolean) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  addPrimitive: (kind: PrimitiveKind) => void;
  importBundle: (bundle: NodeBundle) => void;
  reparentNode: (id: NodeId, newParent: NodeId | null, index?: number) => void;

  // ---- assets / world / render (undoable) ----
  updateMaterial: (id: string, patch: Partial<MaterialAsset>) => void;
  updateWorld: (patch: Partial<WorldSettings>) => void;
  updateRender: (patch: Partial<RenderSettings>) => void;

  // ---- transient playback (not undoable) ----
  setFrame: (frame: number) => void;
  setPlaying: (playing: boolean) => void;

  // ---- document ----
  newScene: () => void;
  loadScene: (doc: SceneDocument) => void;

  // ---- viewport / tools ----
  setProjection: (p: ViewportState['projection']) => void;
  toggleGrid: () => void;
  toggleAxes: () => void;
  setAutoRotate: (v: boolean) => void;
  setShadingMode: (m: ShadingMode) => void;
  frameSelected: () => void;
  frameAll: () => void;
  screenshot: () => Promise<void>;
  setTransformMode: (m: TransformMode) => void;
  setOrientation: (o: TransformOrientation) => void;
  setPivot: (p: PivotMode) => void;
  toggleSnap: () => void;
  setSnapIncrement: (v: number) => void;
  setSnapModes: (modes: SnapMode[]) => void;

  // ---- workspace / prefs ----
  setWorkspace: (id: WorkspaceId) => void;
  setTheme: (t: Theme) => void;
  patchPreferences: (patch: Partial<UserPreferences>) => void;

  // ---- edit mode ----
  enterEditMode: (nodeId?: NodeId) => void;
  exitEditMode: () => void;
  setElementMode: (mode: ElementType) => void;
  editSelectElement: (type: ElementType, element: number | EdgeKey, additive: boolean) => void;
  clearEditSelection: () => void;
  selectAllEditElements: () => void;
  growEditSelection: () => void;
  shrinkEditSelection: () => void;
  selectLinkedEdit: () => void;
  loopSelectEdit: () => void;
  ringSelectEdit: () => void;
  applyMeshOp: (name: MeshOpName, params?: Record<string, number | string>) => void;
  commitMeshEdit: (topology: EditableMeshData, label: string) => void;
  setEdgeFlag: (flag: 'crease' | 'sharp' | 'seam', value: number | boolean) => void;

  // ---- console ----
  log: (level: LogLine['level'], message: string) => void;
}

export type NodeFlag = 'visible' | 'hideInViewport' | 'hideInRender' | 'locked';

export const useEditorStore = create<EditorState>((set, get) => {
  /** Apply a command, persist the new scene, and re-sync the render layer. */
  const apply = (cmd: Command) => {
    const next = runtime.history.execute(get().scene, cmd);
    set((s) => ({ scene: next, historyVersion: s.historyVersion + 1 }));
    runtime.synchronizer?.sync(next);
    pruneSelection(next);
  };

  /** Drop selection entries whose nodes no longer exist. */
  const pruneSelection = (scene: SceneDocument) => {
    const { ids, activeId } = get().selection;
    const live = ids.filter((id) => scene.nodes[id]);
    if (live.length !== ids.length || (activeId && !scene.nodes[activeId])) {
      set({
        selection: {
          ids: live,
          activeId: activeId && scene.nodes[activeId] ? activeId : (live[live.length - 1] ?? null),
        },
      });
    }
  };

  return {
    scene: createScene(),
    selection: { ids: [], activeId: null },
    preferences: defaultPreferences(),
    viewport: {
      gridVisible: true,
      axesVisible: false,
      projection: 'perspective',
      shadingMode: 'material',
      autoRotate: false,
    },
    tool: {
      transformMode: 'select',
      orientation: 'global',
      pivot: 'medianPoint',
      snapEnabled: false,
      snapModes: ['increment'],
      snapIncrement: 1,
    },
    edit: {
      mode: 'object',
      target: null,
      elementMode: 'vertex',
      selection: emptyMeshSelection(),
    },
    historyVersion: 0,
    console: [],

    dispatch: apply,
    undo: () => {
      const next = runtime.history.undo(get().scene);
      set((s) => ({ scene: next, historyVersion: s.historyVersion + 1 }));
      runtime.synchronizer?.sync(next);
      pruneSelection(next);
    },
    redo: () => {
      const next = runtime.history.redo(get().scene);
      set((s) => ({ scene: next, historyVersion: s.historyVersion + 1 }));
      runtime.synchronizer?.sync(next);
      pruneSelection(next);
    },
    canUndo: () => runtime.history.canUndo,
    canRedo: () => runtime.history.canRedo,

    select: (ids, mode = 'replace') => {
      const cur = get().selection;
      let nextIds: NodeId[];
      if (mode === 'replace') nextIds = [...ids];
      else if (mode === 'add') nextIds = [...new Set([...cur.ids, ...ids])];
      else {
        const set2 = new Set(cur.ids);
        for (const id of ids) (set2.has(id) ? set2.delete(id) : set2.add(id));
        nextIds = [...set2];
      }
      set({ selection: { ids: nextIds, activeId: nextIds[nextIds.length - 1] ?? null } });
    },
    selectAll: () => {
      const ids = Object.keys(get().scene.nodes) as NodeId[];
      set({ selection: { ids, activeId: ids[ids.length - 1] ?? null } });
    },
    clearSelection: () => set({ selection: { ids: [], activeId: null } }),
    selectedNodes: () => {
      const s = get().scene;
      return get().selection.ids.map((id) => s.nodes[id]).filter(Boolean);
    },

    renameNode: (id, name) => apply(renameNodeCommand(get().scene, id, name)),
    setNodeFlag: (id, flag, value) =>
      apply(updateNodeCommand(get().scene, id, { [flag]: value }, `Set ${flag}`)),
    setNodeTransform: (id, transform, merge = false) =>
      apply(setTransformCommand(get().scene, id, transform, merge ? `transform:${id}` : `transform:${id}:${Date.now()}`)),

    deleteSelected: () => {
      const ids = get().selection.ids;
      if (!ids.length) return;
      apply(removeNodesCommand(get().scene, ids));
      get().clearSelection();
    },
    duplicateSelected: () => {
      const scene = get().scene;
      const ids = get().selection.ids;
      if (!ids.length) return;
      const nodes: SceneNode[] = [];
      const roots: NodeId[] = [];
      for (const id of ids) {
        const src = scene.nodes[id];
        if (!src) continue;
        // Linked duplicate: new node referencing the same geometry/material
        // assets (cheap). A deep copy command can come later (see TECH_DEBT).
        const t = cloneTransform(src.transform);
        t.position = [t.position[0] + 0.5, t.position[1], t.position[2] + 0.5];
        const copy = createNode({
          type: src.type,
          name: `${src.name} copy`,
          transform: t,
          geometryId: src.geometryId,
          materialIds: src.materialIds ? [...src.materialIds] : undefined,
          light: src.light ? { ...src.light } : undefined,
          camera: src.camera ? { ...src.camera } : undefined,
          data: src.data ? { ...src.data } : undefined,
          parent: null,
        });
        nodes.push(copy);
        roots.push(copy.id);
      }
      if (!nodes.length) return;
      apply(addNodesCommand({ nodes, roots, label: `Duplicate ${nodes.length} object(s)` }));
      set({ selection: { ids: roots, activeId: roots[roots.length - 1] ?? null } });
    },
    addPrimitive: (kind) => {
      const engine = runtime.engine;
      if (!engine) return;
      const bundle = createPrimitive(kind, engine.cache, get().scene.cursor);
      apply(addNodesCommand(bundle));
      set({ selection: { ids: bundle.roots, activeId: bundle.roots[0] ?? null } });
      get().log('info', `Added ${kind}`);
    },
    importBundle: (bundle) => {
      apply(addNodesCommand(bundle));
      set({ selection: { ids: bundle.roots, activeId: bundle.roots[0] ?? null } });
      get().frameAll();
    },
    reparentNode: (id, newParent, index) => {
      const sync = runtime.synchronizer;
      // Preserve world transform across the reparent ("keep transform").
      const local = sync?.computeLocalUnderParent(id, newParent)
        ?? get().scene.nodes[id]?.transform;
      if (!local) return;
      apply(reparentNodeCommand(get().scene, id, newParent, local, index));
    },

    updateMaterial: (id, patch) => {
      apply(updateMaterialCommand(get().scene, id, patch));
      // Re-apply onto the live cached material so the viewport updates without a
      // mesh rebuild (same THREE.Material instance, mutated in place).
      const cache = runtime.engine?.cache;
      const asset = get().scene.assets.materials[id];
      if (cache && asset) {
        const mat = cache.getMaterial(id);
        if (mat && !Array.isArray(mat)) {
          applyToMaterial(mat as MeshStandardMaterial, asset, cache);
        }
      }
    },
    updateWorld: (patch) => apply(updateWorldCommand(get().scene, patch)),
    updateRender: (patch) => {
      apply(updateRenderCommand(get().scene, patch));
      const eng = runtime.engine;
      const r = get().scene.render;
      if (eng) { eng.setToneMapping(r.toneMapping); eng.setExposure(r.exposure); }
    },

    setFrame: (frame) =>
      set((s) => ({ scene: { ...s.scene, animation: { ...s.scene.animation, current: frame } } })),
    setPlaying: (playing) =>
      set((s) => ({ scene: { ...s.scene, animation: { ...s.scene.animation, playing } } })),

    newScene: () => {
      runtime.history.clear();
      runtime.engine?.cache.disposeAll();
      const scene = createScene();
      set((s) => ({
        scene,
        selection: { ids: [], activeId: null },
        historyVersion: s.historyVersion + 1,
      }));
      runtime.synchronizer?.sync(scene);
    },
    loadScene: (doc) => {
      runtime.history.clear();
      set((s) => ({
        scene: doc,
        selection: { ids: [], activeId: null },
        historyVersion: s.historyVersion + 1,
      }));
      runtime.synchronizer?.sync(doc);
      get().frameAll();
    },

    setProjection: (p) => {
      set((s) => ({ viewport: { ...s.viewport, projection: p } }));
      runtime.engine?.setProjection(p);
    },
    toggleGrid: () => {
      const v = !get().viewport.gridVisible;
      set((s) => ({ viewport: { ...s.viewport, gridVisible: v } }));
      runtime.engine?.setGridVisible(v);
    },
    toggleAxes: () => {
      const v = !get().viewport.axesVisible;
      set((s) => ({ viewport: { ...s.viewport, axesVisible: v } }));
      runtime.engine?.setAxesVisible(v);
    },
    setAutoRotate: (v) => {
      set((s) => ({ viewport: { ...s.viewport, autoRotate: v } }));
      if (runtime.engine) runtime.engine.rig.controls.autoRotate = v;
    },
    setShadingMode: (m) => set((s) => ({ viewport: { ...s.viewport, shadingMode: m } })),
    frameSelected: () => {
      const eng = runtime.engine;
      const sync = runtime.synchronizer;
      if (!eng || !sync) return;
      const ids = get().selection.ids;
      const bounds = ids.length ? sync.boundsOf(ids) : null;
      if (bounds) eng.frameBounds(bounds);
      else eng.frameContent();
    },
    frameAll: () => runtime.engine?.frameContent(),
    screenshot: async () => {
      const eng = runtime.engine;
      if (!eng) return;
      const blob = await eng.screenshot();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `render-${Date.now()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      get().log('info', 'Screenshot saved');
    },
    setTransformMode: (m) => set((s) => ({ tool: { ...s.tool, transformMode: m } })),
    setOrientation: (o) => set((s) => ({ tool: { ...s.tool, orientation: o } })),
    setPivot: (p) => set((s) => ({ tool: { ...s.tool, pivot: p } })),
    toggleSnap: () => set((s) => ({ tool: { ...s.tool, snapEnabled: !s.tool.snapEnabled } })),
    setSnapIncrement: (v) => set((s) => ({ tool: { ...s.tool, snapIncrement: Math.max(1e-4, v) } })),
    setSnapModes: (modes) => set((s) => ({ tool: { ...s.tool, snapModes: modes } })),

    setWorkspace: (id) =>
      set((s) => ({ preferences: { ...s.preferences, activeWorkspace: id } })),
    setTheme: (t) => set((s) => ({ preferences: { ...s.preferences, theme: t } })),
    patchPreferences: (patch) =>
      set((s) => ({ preferences: { ...s.preferences, ...patch } })),

    // ---- edit mode --------------------------------------------------------
    enterEditMode: (nodeId) => {
      const targetId = nodeId ?? get().selection.activeId;
      if (!targetId) { get().log('warn', 'Select a mesh to edit'); return; }
      const node = get().scene.nodes[targetId];
      if (!node || node.type !== 'mesh' || !node.geometryId) {
        get().log('warn', 'Edit mode requires a mesh object'); return;
      }
      // Build the editable topology from the cached render geometry on first entry.
      let assetId = node.editableMeshId;
      if (!assetId || !get().scene.assets.editableMeshes[assetId]) {
        const geo = get().scene.assets.geometries[node.geometryId];
        const threeGeo = geo && runtime.engine?.cache.getGeometry(geo.renderKey);
        if (!threeGeo) { get().log('error', 'Geometry not available for edit'); return; }
        const newAsset: EditableMeshAsset = {
          id: newAssetId(),
          kind: 'editableMesh',
          name: `${node.name} Mesh`,
          geometryId: node.geometryId,
          topology: fromBufferGeometry(threeGeo),
          revision: 0,
          uvChannels: 0,
        };
        apply(attachEditableMeshCommand(targetId, newAsset));
        assetId = newAsset.id;
      }
      set({
        edit: { mode: 'edit', target: targetId, elementMode: 'vertex', selection: emptyMeshSelection() },
      });
      // EditSession is created/destroyed by ViewportPanel reacting to edit.mode.
    },
    exitEditMode: () => {
      set({ edit: { mode: 'object', target: null, elementMode: 'vertex', selection: emptyMeshSelection() } });
    },
    setElementMode: (mode) => {
      const e = get().edit;
      const mesh = editTopology(get);
      if (!mesh) { set({ edit: { ...e, elementMode: mode } }); return; }
      const topo = buildTopology(mesh);
      const selection = convertSelection(mesh, topo, e.selection, mode);
      set({ edit: { ...e, elementMode: mode, selection } });
      runtime.editSession?.refresh();
    },
    editSelectElement: (type, element, additive) => {
      const e = get().edit;
      const key = type === 'vertex' ? 'verts' : type === 'edge' ? 'edges' : 'faces';
      const base: MeshSelection = additive
        ? { verts: [...e.selection.verts], edges: [...e.selection.edges], faces: [...e.selection.faces] }
        : emptyMeshSelection();
      const arr = base[key] as (number | EdgeKey)[];
      const idx = arr.indexOf(element);
      if (additive && idx >= 0) arr.splice(idx, 1);
      else if (!arr.includes(element)) arr.push(element);
      set({ edit: { ...e, selection: base } });
      runtime.editSession?.refresh();
    },
    clearEditSelection: () => {
      set((s) => ({ edit: { ...s.edit, selection: emptyMeshSelection() } }));
      runtime.editSession?.refresh();
    },
    selectAllEditElements: () => {
      const e = get().edit;
      const mesh = editTopology(get);
      if (!mesh) return;
      set({ edit: { ...e, selection: selectAllElements(mesh, e.elementMode) } });
      runtime.editSession?.refresh();
    },
    growEditSelection: () => remapSelection(get, set, (mesh, topo, verts) => growVertexSet(topo, verts)),
    shrinkEditSelection: () => remapSelection(get, set, (mesh, topo, verts) => shrinkVertexSet(topo, verts)),
    selectLinkedEdit: () => remapSelection(get, set, (mesh, topo, verts) => selectLinkedVerts(topo, verts)),
    loopSelectEdit: () => {
      const e = get().edit;
      const mesh = editTopology(get);
      if (!mesh || e.elementMode !== 'edge' || !e.selection.edges.length) return;
      const topo = buildTopology(mesh);
      const edges = new Set(e.selection.edges);
      for (const edge of e.selection.edges) for (const x of edgeLoop(mesh, topo, edge)) edges.add(x);
      set({ edit: { ...e, selection: { verts: [], edges: [...edges], faces: [] } } });
      runtime.editSession?.refresh();
    },
    ringSelectEdit: () => {
      const e = get().edit;
      const mesh = editTopology(get);
      if (!mesh || e.elementMode !== 'edge' || !e.selection.edges.length) return;
      const topo = buildTopology(mesh);
      const edges = new Set(e.selection.edges);
      for (const edge of e.selection.edges) for (const x of edgeRing(mesh, topo, edge)) edges.add(x);
      set({ edit: { ...e, selection: { verts: [], edges: [...edges], faces: [] } } });
      runtime.editSession?.refresh();
    },
    applyMeshOp: (name, params) => {
      const e = get().edit;
      if (e.mode !== 'edit' || !e.target) return;
      const node = get().scene.nodes[e.target];
      const assetId = node?.editableMeshId;
      if (!assetId) return;
      const mesh = get().scene.assets.editableMeshes[assetId]?.topology;
      if (!mesh) return;
      const res = MESH_OPS[name](mesh, e.selection, params);
      if (res.warning) get().log('warn', res.warning);
      const cmd = applyMeshEditCommand(get().scene, assetId, res.mesh, editableBounds(res.mesh), labelFor(name));
      if (cmd) apply(cmd);
      // Separate spins selected faces off into a new sibling mesh node.
      if (res.separated && res.separated.faces.length) {
        const renderKey = newAssetId();
        runtime.engine?.cache.putGeometry(renderKey, toBufferGeometry(res.separated));
        const stats = res.separated;
        const geoAsset = {
          id: newAssetId(), kind: 'geometry' as const, name: `${node.name} Part`,
          source: 'edited' as const, bounds: editableBounds(res.separated),
          stats: { vertices: stats.positions.length / 3, triangles: stats.faces.reduce((n, f) => n + Math.max(0, f.length - 2), 0), uvChannels: 0 },
          renderKey,
        };
        const mat = node.materialIds?.length ? undefined : defaultMaterial(newMaterialId(), 'Part Material');
        const newNode = createNode({
          type: 'mesh', name: `${node.name} Part`,
          transform: cloneTransform(node.transform),
          geometryId: geoAsset.id,
          materialIds: node.materialIds?.length ? [...node.materialIds] : (mat ? [mat.id] : []),
          parent: null,
        });
        apply(addNodesCommand({
          nodes: [newNode], roots: [newNode.id],
          geometries: [geoAsset], materials: mat ? [mat] : [],
          label: 'Separate',
        }));
      }
      set((s) => ({ edit: { ...s.edit, selection: res.selection } }));
      runtime.editSession?.refresh();
    },
    commitMeshEdit: (topology, label) => {
      const e = get().edit;
      if (!e.target) return;
      const assetId = get().scene.nodes[e.target]?.editableMeshId;
      if (!assetId) return;
      const cmd = applyMeshEditCommand(get().scene, assetId, topology, editableBounds(topology), label);
      if (cmd) apply(cmd);
      runtime.editSession?.refresh();
    },
    setEdgeFlag: (flag, value) => {
      const e = get().edit;
      const mesh = editTopology(get);
      if (!mesh || !e.selection.edges.length) return;
      const next: EditableMeshData = {
        ...mesh,
        positions: mesh.positions.slice(),
        faces: mesh.faces.map((f) => f.slice()),
        creases: { ...(mesh.creases ?? {}) },
        sharps: [...(mesh.sharps ?? [])],
        seams: [...(mesh.seams ?? [])],
      };
      for (const edge of e.selection.edges) {
        if (flag === 'crease') next.creases![edge] = typeof value === 'number' ? value : (value ? 1 : 0);
        else {
          const list = flag === 'sharp' ? next.sharps! : next.seams!;
          const has = list.includes(edge);
          if (value && !has) list.push(edge);
          else if (!value && has) list.splice(list.indexOf(edge), 1);
        }
      }
      get().commitMeshEdit(next, `Mark ${flag}`);
    },

    log: (level, message) =>
      set((s) => ({
        console: [...s.console.slice(-199), { level, message, time: Date.now() }],
      })),
  };
});

// ---- edit-mode helpers -----------------------------------------------------

function editTopology(get: () => EditorState): EditableMeshData | null {
  const t = get().edit.target;
  const assetId = t ? get().scene.nodes[t]?.editableMeshId : undefined;
  return (assetId && get().scene.assets.editableMeshes[assetId]?.topology) || null;
}

/** Shared grow/shrink/linked: operate on the vertex set, reproject to the mode. */
function remapSelection(
  get: () => EditorState,
  set: (partial: Partial<EditorState>) => void,
  transform: (mesh: EditableMeshData, topo: ReturnType<typeof buildTopology>, verts: Set<number>) => Set<number>,
): void {
  const e = get().edit;
  const mesh = editTopology(get);
  if (!mesh) return;
  const topo = buildTopology(mesh);
  const verts = selectionVertices(mesh, e.selection);
  const grown = transform(mesh, topo, verts);
  const selection = convertSelection(mesh, topo, { verts: [...grown], edges: [], faces: [] }, e.elementMode);
  set({ edit: { ...e, selection } });
  runtime.editSession?.refresh();
}

function labelFor(name: MeshOpName): string {
  const map: Partial<Record<MeshOpName, string>> = {
    extrude: 'Extrude', inset: 'Inset', bevel: 'Bevel', subdivide: 'Subdivide',
    triangulate: 'Triangulate', mergeByDistance: 'Merge by Distance', mergeSelected: 'Merge',
    deleteFaces: 'Delete Faces', deleteVertices: 'Delete Vertices', dissolveEdges: 'Dissolve Edges',
    separate: 'Separate', flipNormals: 'Flip Normals', recalcNormals: 'Recalc Normals',
  };
  return map[name] ?? name;
}
