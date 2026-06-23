// ---------------------------------------------------------------------------
// Workspace + UI layout model (Blender-style workspaces).
//
// A workspace is a named arrangement of dockable panels. The migration from the
// legacy single-view sidebar into these workspaces is a hard requirement, so
// the layout is a first-class, serializable part of user preferences.
// ---------------------------------------------------------------------------

export type WorkspaceId =
  | 'layout'
  | 'modeling'
  | 'shading'
  | 'uv'
  | 'animation'
  | 'render';

export type PanelKind =
  | 'viewport'
  | 'outliner'
  | 'inspector'
  | 'timeline'
  | 'assetBrowser'
  | 'console'
  | 'materialEditor'
  | 'uvEditor'
  | 'meshEdit';

/** Which panels occupy each region of the editor shell, per workspace. */
export interface WorkspaceLayout {
  id: WorkspaceId;
  label: string;
  /** Visible panels in each dock region. */
  left: PanelKind[];
  right: PanelKind[];
  bottom: PanelKind[];
  center: PanelKind;
  /** Region sizes in px (resizable at runtime). */
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
}

export const DEFAULT_WORKSPACES: Record<WorkspaceId, WorkspaceLayout> = {
  layout: {
    id: 'layout', label: 'Layout',
    left: ['outliner'], right: ['inspector'], bottom: ['timeline'],
    center: 'viewport', leftWidth: 240, rightWidth: 300, bottomHeight: 160,
  },
  modeling: {
    id: 'modeling', label: 'Modeling',
    left: ['outliner'], right: ['inspector'], bottom: ['meshEdit', 'console'],
    center: 'viewport', leftWidth: 240, rightWidth: 300, bottomHeight: 150,
  },
  shading: {
    id: 'shading', label: 'Shading',
    left: ['outliner'], right: ['inspector'], bottom: ['materialEditor', 'assetBrowser'],
    center: 'viewport', leftWidth: 220, rightWidth: 300, bottomHeight: 260,
  },
  uv: {
    id: 'uv', label: 'UV Editing',
    left: ['uvEditor'], right: ['inspector'], bottom: ['console'],
    center: 'viewport', leftWidth: 360, rightWidth: 280, bottomHeight: 120,
  },
  animation: {
    id: 'animation', label: 'Animation',
    left: ['outliner'], right: ['inspector'], bottom: ['timeline'],
    center: 'viewport', leftWidth: 220, rightWidth: 300, bottomHeight: 240,
  },
  render: {
    id: 'render', label: 'Rendering',
    left: ['outliner'], right: ['inspector'], bottom: ['console'],
    center: 'viewport', leftWidth: 220, rightWidth: 320, bottomHeight: 120,
  },
};

export type Theme = 'dark' | 'light';

export type TransformOrientation = 'global' | 'local' | 'view' | 'gimbal' | 'normal';
export type PivotMode =
  | 'medianPoint'
  | 'individualOrigins'
  | 'cursor3d'
  | 'activeObject'
  | 'boundingBox';
export type SnapMode = 'grid' | 'vertex' | 'edge' | 'face' | 'increment' | 'surface';

export interface UserPreferences {
  schemaVersion: number;
  theme: Theme;
  activeWorkspace: WorkspaceId;
  workspaces: Record<WorkspaceId, WorkspaceLayout>;
  /** Tool defaults that persist across sessions. */
  transformOrientation: TransformOrientation;
  pivotMode: PivotMode;
  snapEnabled: boolean;
  snapModes: SnapMode[];
  gridSize: number;
  /** Autosave interval in seconds (0 = disabled). */
  autosaveInterval: number;
  recentProjects: { name: string; key: string; modified: number }[];
}
