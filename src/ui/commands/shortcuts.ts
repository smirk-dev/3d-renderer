// ---------------------------------------------------------------------------
// Global keyboard map. Normalizes key events to a "combo" string and dispatches
// the matching editor command. Single-key accelerators are intentional (DCC
// apps are keyboard-first); they are suppressed while typing in form fields.
// ---------------------------------------------------------------------------

import { COMMANDS, findCommand } from './commandRegistry';
import { useEditorStore } from '@state/editorStore';

export interface ShortcutHandlers {
  onCommandPalette: () => void;
  onEscape?: () => void;
}

/** Edit-mode keymap, consulted before the global one when editing a mesh. */
const EDIT_KEYMAP: { combo: string; id: string }[] = [
  { combo: '1', id: 'mesh.vertexMode' },
  { combo: '2', id: 'mesh.edgeMode' },
  { combo: '3', id: 'mesh.faceMode' },
  { combo: 'a', id: 'mesh.selectAll' },
  { combo: 'x', id: 'mesh.delete' },
  { combo: 'delete', id: 'mesh.delete' },
  { combo: 'l', id: 'mesh.linked' },
  { combo: 'i', id: 'mesh.inset' },
];

const KEYMAP: { combo: string; id: string }[] = [
  { combo: 'ctrl+z', id: 'edit.undo' },
  { combo: 'ctrl+shift+z', id: 'edit.redo' },
  { combo: 'ctrl+y', id: 'edit.redo' },
  { combo: 'ctrl+n', id: 'file.new' },
  { combo: 'ctrl+o', id: 'file.open' },
  { combo: 'ctrl+s', id: 'file.save' },
  { combo: 'ctrl+i', id: 'file.import' },
  { combo: 'shift+d', id: 'edit.duplicate' },
  { combo: 'x', id: 'edit.delete' },
  { combo: 'delete', id: 'edit.delete' },
  { combo: 'a', id: 'select.all' },
  { combo: 'alt+a', id: 'select.none' },
  { combo: 'q', id: 'transform.select' },
  { combo: 'w', id: 'transform.move' },
  { combo: 'e', id: 'transform.rotate' },
  { combo: 'r', id: 'transform.scale' },
  { combo: 'g', id: 'view.toggleGrid' },
  { combo: 'f', id: 'view.frameSelected' },
  { combo: 'home', id: 'view.frameAll' },
  { combo: 'p', id: 'file.screenshot' },
  { combo: '1', id: 'ws.layout' },
  { combo: '2', id: 'ws.modeling' },
  { combo: '3', id: 'ws.shading' },
  { combo: '4', id: 'ws.uv' },
  { combo: '5', id: 'ws.animation' },
  { combo: '6', id: 'ws.render' },
];

function comboFromEvent(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('ctrl');
  if (e.shiftKey) parts.push('shift');
  if (e.altKey) parts.push('alt');
  let key = e.key.toLowerCase();
  if (key === ' ') key = 'space';
  parts.push(key);
  return parts.join('+');
}

function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export function installShortcuts(handlers: ShortcutHandlers): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { handlers.onEscape?.(); return; }
    if (isTypingTarget(e.target)) return;

    const combo = comboFromEvent(e);
    if (combo === 'ctrl+k' || combo === 'ctrl+shift+p') {
      e.preventDefault();
      handlers.onCommandPalette();
      return;
    }
    // Tab toggles edit mode in any context.
    if (combo === 'tab') {
      const cmd = findCommand('mode.toggleEdit');
      if (cmd) { e.preventDefault(); void cmd.run(); }
      return;
    }
    // Edit-mode keymap takes priority while editing a mesh.
    const editing = useEditorStore.getState().edit.mode === 'edit';
    const entry =
      (editing ? EDIT_KEYMAP.find((k) => k.combo === combo) : undefined) ??
      KEYMAP.find((k) => k.combo === combo);
    if (!entry) return;
    const cmd = findCommand(entry.id);
    if (!cmd) return;
    e.preventDefault();
    void cmd.run();
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

/** Resolve the display accelerator for a command id (for menus/tooltips). */
export function shortcutFor(id: string): string | undefined {
  return COMMANDS.find((c) => c.id === id)?.shortcut;
}
