// ---------------------------------------------------------------------------
// Camera data editor.
//
// As with lights, there is no dedicated typed store action, so we use the
// generic undoable command path store.dispatch(updateNodeCommand(...)) to patch
// the node's inline CameraData. A `setCameraData` store action would be cleaner
// (see followups).
// ---------------------------------------------------------------------------

import {
  updateNodeCommand,
  type CameraData,
  type CameraProjection,
  type SceneNode,
} from '@domain';
import { useEditorStore } from '@state/editorStore';
import { Section, Row, Select, NumberInput } from './fields';

const PROJECTIONS: ReadonlyArray<{ value: CameraProjection; label: string }> = [
  { value: 'perspective', label: 'Perspective' },
  { value: 'orthographic', label: 'Orthographic' },
];

export function CameraSection({
  node,
  camera,
}: {
  node: SceneNode;
  camera: CameraData;
}) {
  const dispatch = useEditorStore((s) => s.dispatch);
  const scene = useEditorStore((s) => s.scene);

  const patch = (p: Partial<CameraData>) => {
    const next: CameraData = { ...camera, ...p };
    dispatch(updateNodeCommand(scene, node.id, { camera: next }, 'Edit camera'));
  };

  const perspective = camera.projection === 'perspective';

  return (
    <Section title="Camera">
      <Row label="Projection">
        <Select
          value={camera.projection}
          options={PROJECTIONS}
          onChange={(projection) => patch({ projection })}
        />
      </Row>
      {perspective ? (
        <Row label="Field of View">
          <NumberInput
            value={camera.fov}
            min={1}
            max={179}
            step={1}
            onCommit={(v) => patch({ fov: v })}
          />
        </Row>
      ) : (
        <Row label="Ortho Size">
          <NumberInput
            value={camera.orthoSize}
            min={0.01}
            step={0.1}
            onCommit={(v) => patch({ orthoSize: v })}
          />
        </Row>
      )}
      <Row label="Near">
        <NumberInput
          value={camera.near}
          min={0.001}
          step={0.01}
          onCommit={(v) => patch({ near: v })}
        />
      </Row>
      <Row label="Far">
        <NumberInput
          value={camera.far}
          min={0.01}
          step={1}
          onCommit={(v) => patch({ far: v })}
        />
      </Row>
    </Section>
  );
}
