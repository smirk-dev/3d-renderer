// ---------------------------------------------------------------------------
// InspectorPanel — the right-hand Properties panel.
//
// Renders sections relevant to the ACTIVE selected node's type:
//   - Object (name, type, flags)            [all node types]
//   - Transform (pos / rot°/ scale)         [all node types]
//   - Material (first slot)                 [mesh + materialIds]
//   - Modifiers (stack)                     [mesh]
//   - Light                                 [light]
//   - Camera                                [camera]
// With nothing selected it falls back to World properties (background, ambient).
//
// The panel itself is a thin selector/dispatcher: each section is its own
// component that binds to the store with narrow selectors and routes mutations
// exclusively through store actions (all undoable). The panel subscribes to
// `historyVersion` so undo/redo and coalesced edits always re-read fresh node
// data without holding a stale node reference.
// ---------------------------------------------------------------------------

import { useEditorStore } from '@state/editorStore';
import { ObjectSection } from './inspector/ObjectSection';
import { TransformSection } from './inspector/TransformSection';
import { MaterialSection } from './inspector/MaterialSection';
import { ModifierSection } from './inspector/ModifierSection';
import { LightSection } from './inspector/LightSection';
import { CameraSection } from './inspector/CameraSection';
import { WorldSection } from './inspector/WorldSection';
import styles from './InspectorPanel.module.css';

export default function InspectorPanel() {
  // Re-render on any history change so we never show stale node/material data.
  useEditorStore((s) => s.historyVersion);
  const activeId = useEditorStore((s) => s.selection.activeId);
  const scene = useEditorStore((s) => s.scene);

  const node = activeId ? scene.nodes[activeId] : undefined;

  const materialId = node?.materialIds?.[0];
  const material = materialId ? scene.assets.materials[materialId] : undefined;

  return (
    <div className="panel">
      <div className="panel-header">
        <span>Properties</span>
        {node ? <span className={styles.subtitle}>{node.name}</span> : null}
      </div>
      <div className="panel-body">
        {!node ? (
          <>
            <p className="empty-hint">
              No object selected.
              <br />
              Select an object to edit its properties.
            </p>
            <div className="divider" />
            <WorldSection />
          </>
        ) : (
          <>
            <ObjectSection node={node} />
            <TransformSection node={node} />

            {node.type === 'mesh' && material ? (
              <MaterialSection material={material} />
            ) : null}

            {node.type === 'mesh' ? <ModifierSection node={node} /> : null}

            {node.type === 'light' && node.light ? (
              <LightSection node={node} light={node.light} />
            ) : null}

            {node.type === 'camera' && node.camera ? (
              <CameraSection node={node} camera={node.camera} />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
