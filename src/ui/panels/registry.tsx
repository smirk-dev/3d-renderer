// ---------------------------------------------------------------------------
// PanelKind -> React component registry. The EditorShell looks panels up here
// when laying out the active workspace, so adding a panel type is a one-line
// change and plugin-contributed panels can extend the same map later.
// ---------------------------------------------------------------------------

import type { ComponentType } from 'react';
import type { PanelKind } from '@domain/workspace';
import ViewportPanel from './ViewportPanel';
import OutlinerPanel from './OutlinerPanel';
import InspectorPanel from './InspectorPanel';
import TimelinePanel from './TimelinePanel';
import ConsolePanel from './ConsolePanel';
import AssetBrowserPanel from './AssetBrowserPanel';
import MaterialEditorPanel from './MaterialEditorPanel';
import UVEditorPanel from './UVEditorPanel';
import MeshEditPanel from './MeshEditPanel';

export const PANEL_COMPONENTS: Record<PanelKind, ComponentType> = {
  viewport: ViewportPanel,
  outliner: OutlinerPanel,
  inspector: InspectorPanel,
  timeline: TimelinePanel,
  assetBrowser: AssetBrowserPanel,
  console: ConsolePanel,
  materialEditor: MaterialEditorPanel,
  uvEditor: UVEditorPanel,
  meshEdit: MeshEditPanel,
};

export const PANEL_TITLES: Record<PanelKind, string> = {
  viewport: 'Viewport',
  outliner: 'Outliner',
  inspector: 'Properties',
  timeline: 'Timeline',
  assetBrowser: 'Asset Browser',
  console: 'Console',
  materialEditor: 'Material',
  uvEditor: 'UV Editor',
  meshEdit: 'Mesh Edit',
};
