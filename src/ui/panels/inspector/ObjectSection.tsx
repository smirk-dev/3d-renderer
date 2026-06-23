// ---------------------------------------------------------------------------
// Object header section: name, type (read-only), and visibility / lock flags.
//
// renameNode and setNodeFlag are first-class undoable store actions.
// ---------------------------------------------------------------------------

import type { SceneNode } from '@domain';
import { useEditorStore } from '@state/editorStore';
import { Section, Row, TextInput, Checkbox } from './fields';

export function ObjectSection({ node }: { node: SceneNode }) {
  const renameNode = useEditorStore((s) => s.renameNode);
  const setNodeFlag = useEditorStore((s) => s.setNodeFlag);

  return (
    <Section title="Object">
      <Row label="Name">
        <TextInput
          value={node.name}
          onCommit={(v) => renameNode(node.id, v || 'Object')}
        />
      </Row>
      <Row label="Type">
        <span className="muted" style={{ fontSize: 12, textTransform: 'capitalize' }}>
          {node.type}
        </span>
      </Row>
      <Row label="Visible">
        <Checkbox
          checked={node.visible}
          onChange={(v) => setNodeFlag(node.id, 'visible', v)}
        />
      </Row>
      <Row label="Locked">
        <Checkbox
          checked={node.locked}
          onChange={(v) => setNodeFlag(node.id, 'locked', v)}
        />
      </Row>
    </Section>
  );
}
