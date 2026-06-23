// ---------------------------------------------------------------------------
// Modifier stack editor.
//
// The store has no purpose-built action for adding/removing/toggling modifiers,
// so we patch the node's `modifiers` array via the generic, undoable command
// store.dispatch(updateNodeCommand(...)). This is a legitimate undoable mutation
// (NOT a direct scene mutation), but a typed `setModifiers` / `addModifier` /
// `removeModifier` store action that also kicks the ModifierEvaluator would be
// cleaner and is required before evaluation is wired — see followups.
// ---------------------------------------------------------------------------

import { useState } from 'react';
import {
  MODIFIER_DESCRIPTORS,
  updateNodeCommand,
  type ModifierInstance,
  type ModifierKind,
  type SceneNode,
} from '@domain';
import { useEditorStore } from '@state/editorStore';
import { Section } from './fields';
import styles from '../InspectorPanel.module.css';

const KINDS = Object.keys(MODIFIER_DESCRIPTORS) as ModifierKind[];

export function ModifierSection({ node }: { node: SceneNode }) {
  const dispatch = useEditorStore((s) => s.dispatch);
  const scene = useEditorStore((s) => s.scene);
  const [adding, setAdding] = useState<ModifierKind | ''>('');

  const modifiers = node.modifiers ?? [];

  const writeModifiers = (next: ModifierInstance[], label: string) => {
    dispatch(updateNodeCommand(scene, node.id, { modifiers: next }, label));
  };

  const addModifier = (kind: ModifierKind) => {
    const desc = MODIFIER_DESCRIPTORS[kind];
    const inst: ModifierInstance = {
      id: `mod_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      kind,
      name: desc.label,
      enabled: true,
      showInViewport: true,
      collapsed: false,
      params: { ...desc.defaults },
    };
    writeModifiers([...modifiers, inst], `Add ${desc.label}`);
  };

  const patchModifier = (id: string, p: Partial<ModifierInstance>, label: string) => {
    writeModifiers(
      modifiers.map((m) => (m.id === id ? { ...m, ...p } : m)),
      label,
    );
  };

  const removeModifier = (id: string) => {
    writeModifiers(
      modifiers.filter((m) => m.id !== id),
      'Remove modifier',
    );
  };

  return (
    <Section
      title="Modifiers"
      right={
        <div className={styles.addModifier}>
          <select
            value={adding}
            onChange={(e) => {
              const kind = e.target.value as ModifierKind | '';
              setAdding('');
              if (kind) addModifier(kind);
            }}
          >
            <option value="">+ Add Modifier</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {MODIFIER_DESCRIPTORS[k].label}
              </option>
            ))}
          </select>
        </div>
      }
    >
      {modifiers.length === 0 ? (
        <div className={styles.modifierEmpty}>No modifiers</div>
      ) : (
        <div className={styles.modifierList}>
          {modifiers.map((m) => (
            <div key={m.id} className={styles.modifierItem}>
              <div className={styles.modifierHead}>
                <button
                  className={styles.collapseBtn}
                  title={m.collapsed ? 'Expand' : 'Collapse'}
                  onClick={() =>
                    patchModifier(m.id, { collapsed: !m.collapsed }, 'Toggle modifier')
                  }
                >
                  {m.collapsed ? '▸' : '▾'}
                </button>
                <input
                  type="checkbox"
                  checked={m.enabled}
                  title="Enable modifier"
                  onChange={(e) =>
                    patchModifier(m.id, { enabled: e.target.checked }, 'Toggle modifier')
                  }
                />
                <span className={styles.modifierName}>{m.name}</span>
                <button
                  className={styles.removeBtn}
                  title="Remove modifier"
                  onClick={() => removeModifier(m.id)}
                >
                  ✕
                </button>
              </div>
              {!m.collapsed && (
                <div className={styles.modifierBody}>
                  <span className="muted" style={{ fontSize: 11 }}>
                    {MODIFIER_DESCRIPTORS[m.kind].label} parameters not yet editable.
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
