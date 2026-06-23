// ---------------------------------------------------------------------------
// Editor command registry — the single source of truth for actions that are
// surfaced in the menu bar, the command palette, and the keyboard map.
//
// A command is a pure id + title + run(). Keeping them declarative means the
// palette, menus, and hotkeys all stay in sync automatically, and plugins can
// contribute more later through the same shape.
// ---------------------------------------------------------------------------

import { useEditorStore } from '@state/editorStore';
import { runtime } from '@state/runtime';
import type { PrimitiveKind } from '@domain';
import { pickFiles, downloadBlob } from './fileDialogs';
import { importFiles, SUPPORTED_EXTENSIONS } from '@adapters/loaders/ImportPipeline';
import { saveProjectBlob, loadProjectBlob, exportScene } from '@persistence';

export interface EditorCommand {
  id: string;
  title: string;
  category: 'File' | 'Edit' | 'Add' | 'Select' | 'View' | 'Transform' | 'Workspace' | 'Render' | 'Mesh';
  /** Display-only accelerator, e.g. "Ctrl+Z". The keymap is defined in shortcuts.ts. */
  shortcut?: string;
  run: () => void | Promise<void>;
  /** Hide from the menu bar (still available in the palette / via shortcut). */
  paletteOnly?: boolean;
}

const store = () => useEditorStore.getState();

const PRIMITIVES: PrimitiveKind[] = [
  'plane', 'cube', 'sphere', 'icosphere', 'cylinder', 'cone', 'torus', 'circle',
];

export async function openProjectDialog(): Promise<void> {
  const files = await pickFiles('.u3dproj', false);
  if (!files.length || !runtime.engine) return;
  try {
    const doc = await loadProjectBlob(files[0], runtime.engine.cache);
    store().loadScene(doc);
    store().log('info', `Opened ${files[0].name}`);
  } catch (e) {
    store().log('error', `Failed to open project: ${(e as Error).message}`);
  }
}

export async function saveProjectDialog(): Promise<void> {
  if (!runtime.engine) return;
  const s = store().scene;
  try {
    const blob = await saveProjectBlob(s, runtime.engine.cache);
    downloadBlob(blob, `${s.metadata.name || 'project'}.u3dproj`);
    store().log('info', 'Project saved');
  } catch (e) {
    store().log('error', `Save failed: ${(e as Error).message}`);
  }
}

export async function importFilesDialog(): Promise<void> {
  const accept = SUPPORTED_EXTENSIONS.map((e) => '.' + e).join(',') +
    ',.mtl,.bin,.jpg,.jpeg,.png,.bmp';
  const files = await pickFiles(accept, true);
  if (!files.length || !runtime.engine) return;
  try {
    const res = await importFiles(files, runtime.engine.cache);
    if (res.bundle.nodes.length) store().importBundle(res.bundle);
    res.warnings.forEach((w) => store().log('warn', w));
    store().log('info', `Imported ${res.primaryNames.join(', ') || 'files'}`);
  } catch (e) {
    store().log('error', `Import failed: ${(e as Error).message}`);
  }
}

async function exportDialog(format: 'glb' | 'obj' | 'stl' | 'ply'): Promise<void> {
  if (!runtime.engine) return;
  try {
    const { blob, filename } = await exportScene(format, runtime.engine);
    downloadBlob(blob, filename);
    store().log('info', `Exported ${filename}`);
  } catch (e) {
    store().log('error', `Export failed: ${(e as Error).message}`);
  }
}

export const COMMANDS: EditorCommand[] = [
  // ---- File ----
  { id: 'file.new', title: 'New Scene', category: 'File', shortcut: 'Ctrl+N', run: () => store().newScene() },
  { id: 'file.open', title: 'Open Project…', category: 'File', shortcut: 'Ctrl+O', run: openProjectDialog },
  { id: 'file.save', title: 'Save Project…', category: 'File', shortcut: 'Ctrl+S', run: saveProjectDialog },
  { id: 'file.import', title: 'Import 3D File…', category: 'File', shortcut: 'Ctrl+I', run: importFilesDialog },
  { id: 'file.exportGlb', title: 'Export glTF (.glb)', category: 'File', run: () => exportDialog('glb') },
  { id: 'file.exportObj', title: 'Export OBJ', category: 'File', run: () => exportDialog('obj') },
  { id: 'file.exportStl', title: 'Export STL', category: 'File', run: () => exportDialog('stl') },
  { id: 'file.exportPly', title: 'Export PLY', category: 'File', run: () => exportDialog('ply') },
  { id: 'file.screenshot', title: 'Save Screenshot (PNG)', category: 'File', shortcut: 'P', run: () => store().screenshot() },

  // ---- Edit ----
  { id: 'edit.undo', title: 'Undo', category: 'Edit', shortcut: 'Ctrl+Z', run: () => store().undo() },
  { id: 'edit.redo', title: 'Redo', category: 'Edit', shortcut: 'Ctrl+Shift+Z', run: () => store().redo() },
  { id: 'edit.duplicate', title: 'Duplicate', category: 'Edit', shortcut: 'Shift+D', run: () => store().duplicateSelected() },
  { id: 'edit.delete', title: 'Delete', category: 'Edit', shortcut: 'X', run: () => store().deleteSelected() },

  // ---- Select ----
  { id: 'select.all', title: 'Select All', category: 'Select', shortcut: 'A', run: () => store().selectAll() },
  { id: 'select.none', title: 'Deselect All', category: 'Select', shortcut: 'Alt+A', run: () => store().clearSelection() },

  // ---- Add ----
  ...PRIMITIVES.map((k): EditorCommand => ({
    id: `add.${k}`,
    title: `Add ${k.charAt(0).toUpperCase() + k.slice(1)}`,
    category: 'Add',
    run: () => store().addPrimitive(k),
  })),

  // ---- View ----
  { id: 'view.frameAll', title: 'Frame All', category: 'View', shortcut: 'Home', run: () => store().frameAll() },
  { id: 'view.frameSelected', title: 'Frame Selected', category: 'View', shortcut: 'F', run: () => store().frameSelected() },
  { id: 'view.toggleGrid', title: 'Toggle Grid', category: 'View', shortcut: 'G', run: () => store().toggleGrid() },
  { id: 'view.toggleAxes', title: 'Toggle Axes', category: 'View', run: () => store().toggleAxes() },
  { id: 'view.perspective', title: 'Perspective Camera', category: 'View', run: () => store().setProjection('perspective') },
  { id: 'view.orthographic', title: 'Orthographic Camera', category: 'View', shortcut: 'Numpad5', run: () => store().setProjection('orthographic') },

  // ---- Transform ----
  { id: 'transform.select', title: 'Select Tool', category: 'Transform', shortcut: 'Q', run: () => store().setTransformMode('select') },
  { id: 'transform.move', title: 'Move Tool', category: 'Transform', shortcut: 'W', run: () => store().setTransformMode('translate') },
  { id: 'transform.rotate', title: 'Rotate Tool', category: 'Transform', shortcut: 'E', run: () => store().setTransformMode('rotate') },
  { id: 'transform.scale', title: 'Scale Tool', category: 'Transform', shortcut: 'R', run: () => store().setTransformMode('scale') },

  // ---- Mesh (edit mode) ----
  { id: 'mode.toggleEdit', title: 'Toggle Edit Mode', category: 'Mesh', shortcut: 'Tab',
    run: () => { const s = store(); s.edit.mode === 'edit' ? s.exitEditMode() : s.enterEditMode(); } },
  { id: 'mesh.vertexMode', title: 'Vertex Select Mode', category: 'Mesh', run: () => store().setElementMode('vertex') },
  { id: 'mesh.edgeMode', title: 'Edge Select Mode', category: 'Mesh', run: () => store().setElementMode('edge') },
  { id: 'mesh.faceMode', title: 'Face Select Mode', category: 'Mesh', run: () => store().setElementMode('face') },
  { id: 'mesh.extrude', title: 'Extrude Faces', category: 'Mesh', run: () => store().applyMeshOp('extrude') },
  { id: 'mesh.inset', title: 'Inset Faces', category: 'Mesh', run: () => store().applyMeshOp('inset') },
  { id: 'mesh.bevel', title: 'Bevel', category: 'Mesh', run: () => store().applyMeshOp('bevel') },
  { id: 'mesh.subdivide', title: 'Subdivide', category: 'Mesh', run: () => store().applyMeshOp('subdivide') },
  { id: 'mesh.triangulate', title: 'Triangulate', category: 'Mesh', run: () => store().applyMeshOp('triangulate') },
  { id: 'mesh.mergeByDistance', title: 'Merge by Distance', category: 'Mesh', run: () => store().applyMeshOp('mergeByDistance', { distance: 0.0001 }) },
  { id: 'mesh.merge', title: 'Merge Selected', category: 'Mesh', run: () => store().applyMeshOp('mergeSelected', { at: 'center' }) },
  { id: 'mesh.dissolve', title: 'Dissolve Edges', category: 'Mesh', run: () => store().applyMeshOp('dissolveEdges') },
  { id: 'mesh.separate', title: 'Separate Selection', category: 'Mesh', run: () => store().applyMeshOp('separate') },
  { id: 'mesh.flipNormals', title: 'Flip Normals', category: 'Mesh', run: () => store().applyMeshOp('flipNormals') },
  { id: 'mesh.recalcNormals', title: 'Recalculate Normals', category: 'Mesh', run: () => store().applyMeshOp('recalcNormals') },
  { id: 'mesh.delete', title: 'Delete (faces/verts)', category: 'Mesh',
    run: () => { const s = store(); s.applyMeshOp(s.edit.elementMode === 'face' ? 'deleteFaces' : 'deleteVertices'); } },
  { id: 'mesh.selectAll', title: 'Select All Elements', category: 'Mesh', paletteOnly: true, run: () => store().selectAllEditElements() },
  { id: 'mesh.grow', title: 'Grow Selection', category: 'Mesh', run: () => store().growEditSelection() },
  { id: 'mesh.shrink', title: 'Shrink Selection', category: 'Mesh', run: () => store().shrinkEditSelection() },
  { id: 'mesh.linked', title: 'Select Linked', category: 'Mesh', run: () => store().selectLinkedEdit() },
  { id: 'mesh.loop', title: 'Loop Select', category: 'Mesh', run: () => store().loopSelectEdit() },
  { id: 'mesh.ring', title: 'Ring Select', category: 'Mesh', run: () => store().ringSelectEdit() },

  // ---- Workspace ----
  { id: 'ws.layout', title: 'Workspace: Layout', category: 'Workspace', run: () => store().setWorkspace('layout') },
  { id: 'ws.modeling', title: 'Workspace: Modeling', category: 'Workspace', run: () => store().setWorkspace('modeling') },
  { id: 'ws.shading', title: 'Workspace: Shading', category: 'Workspace', run: () => store().setWorkspace('shading') },
  { id: 'ws.uv', title: 'Workspace: UV Editing', category: 'Workspace', run: () => store().setWorkspace('uv') },
  { id: 'ws.animation', title: 'Workspace: Animation', category: 'Workspace', run: () => store().setWorkspace('animation') },
  { id: 'ws.render', title: 'Workspace: Rendering', category: 'Workspace', run: () => store().setWorkspace('render') },
];

export function findCommand(id: string): EditorCommand | undefined {
  return COMMANDS.find((c) => c.id === id);
}
