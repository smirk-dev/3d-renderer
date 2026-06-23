// ---------------------------------------------------------------------------
// Transform editor: position / rotation (displayed in DEGREES) / scale.
//
// Rotation is stored as Euler radians in the domain model; we convert to/from
// degrees at the UI edge with RAD2DEG / DEG2RAD. Every field edit calls
// store.setNodeTransform(id, next, /*merge*/ true) so a run of edits (e.g.
// dragging the number) coalesces into a single undo step.
// ---------------------------------------------------------------------------

import {
  cloneTransform,
  DEG2RAD,
  RAD2DEG,
  type SceneNode,
  type Transform,
  type Vec3,
} from '@domain';
import { useEditorStore } from '@state/editorStore';
import { Section, Row, Vec3Input } from './fields';

export function TransformSection({ node }: { node: SceneNode }) {
  const setNodeTransform = useEditorStore((s) => s.setNodeTransform);
  const t = node.transform;

  const commit = (
    field: 'position' | 'rotation' | 'scale',
    axis: 0 | 1 | 2,
    value: number,
  ) => {
    const next: Transform = cloneTransform(t);
    const vec = next[field] as Vec3;
    vec[axis] = value;
    // merge=true -> stable mergeKey so consecutive edits collapse to one undo.
    setNodeTransform(node.id, next, true);
  };

  const rotationDeg: Vec3 = [
    t.rotation[0] * RAD2DEG,
    t.rotation[1] * RAD2DEG,
    t.rotation[2] * RAD2DEG,
  ];

  return (
    <Section title="Transform">
      <Row label="Position">
        <Vec3Input
          value={t.position}
          step={0.05}
          onCommit={(axis, v) => commit('position', axis, v)}
        />
      </Row>
      <Row label="Rotation">
        <Vec3Input
          value={rotationDeg}
          step={1}
          onCommit={(axis, v) => commit('rotation', axis, v * DEG2RAD)}
        />
      </Row>
      <Row label="Scale">
        <Vec3Input
          value={t.scale}
          step={0.05}
          onCommit={(axis, v) => commit('scale', axis, v)}
        />
      </Row>
    </Section>
  );
}
