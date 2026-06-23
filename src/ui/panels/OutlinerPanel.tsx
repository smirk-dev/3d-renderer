// ---------------------------------------------------------------------------
// OutlinerPanel — the scene tree (Blender's "Outliner").
//
// Renders the SceneDocument hierarchy as an indented, collapsible tree. It is a
// pure *view + intent* surface: every persistent mutation is delegated to an
// undoable store action (select / setNodeFlag / renameNode / reparentNode /
// deleteSelected / duplicateSelected / frameSelected / addPrimitive). The panel
// owns only ephemeral UI state — which subtrees are collapsed, which row is
// being renamed, drag/drop hover, and the context menu — none of which belongs
// in the serializable document.
//
// Tradeoffs: the tree is flattened once per render via getChildren recursion
// (cheap for editor-scale scenes; a windowed/virtualized list is the documented
// follow-up for very large scenes). Drag-to-reparent leans on the store/command
// cycle guard, so we only need to provide visual affordance here.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditorStore } from '@state/editorStore';
import {
  getChildren,
  type NodeId,
  type NodeType,
  type SceneNode,
  type LightKind,
} from '@domain';
import type { PrimitiveKind } from '@domain/assets';
import styles from './OutlinerPanel.module.css';

// ---- Icons -----------------------------------------------------------------

const TYPE_ICON: Record<NodeType, string> = {
  mesh: '🔻',
  group: '📁',
  empty: '◇',
  camera: '🎥',
  light: '💡',
  curve: '〰️',
  text: '🅰️',
  armature: '🦴',
  bone: '🦴',
  helper: '📐',
  volume: '☁️',
};

const LIGHT_ICON: Partial<Record<LightKind, string>> = {
  directional: '🔆',
  point: '💡',
  spot: '🔦',
  area: '🟨',
  hemisphere: '🌗',
};

function nodeIcon(node: SceneNode): string {
  if (node.type === 'light' && node.light) {
    return LIGHT_ICON[node.light.kind] ?? TYPE_ICON.light;
  }
  return TYPE_ICON[node.type] ?? '◇';
}

// The "＋ Add" menu mirrors store.addPrimitive's accepted kinds.
const PRIMITIVES: { kind: PrimitiveKind; label: string; icon: string }[] = [
  { kind: 'plane', label: 'Plane', icon: '▱' },
  { kind: 'cube', label: 'Cube', icon: '🔻' },
  { kind: 'sphere', label: 'UV Sphere', icon: '🔵' },
  { kind: 'icosphere', label: 'Ico Sphere', icon: '⚽' },
  { kind: 'cylinder', label: 'Cylinder', icon: '🛢️' },
  { kind: 'cone', label: 'Cone', icon: '🔺' },
  { kind: 'torus', label: 'Torus', icon: '🍩' },
  { kind: 'circle', label: 'Circle', icon: '⭕' },
];

// ---- Flattened row model ---------------------------------------------------

interface FlatRow {
  node: SceneNode;
  depth: number;
  hasChildren: boolean;
}

interface ContextMenuState {
  x: number;
  y: number;
  nodeId: NodeId;
}

const DROP_ROOT = '__root__';

// ---------------------------------------------------------------------------

export default function OutlinerPanel() {
  // Subscribe narrowly so the panel only re-renders on tree / selection / history
  // changes rather than on unrelated viewport or tool updates.
  const scene = useEditorStore((s) => s.scene);
  const selectionIds = useEditorStore((s) => s.selection.ids);
  const activeId = useEditorStore((s) => s.selection.activeId);
  // historyVersion participates so structural undo/redo refreshes the tree even
  // if React's identity check on `scene` would otherwise short-circuit.
  useEditorStore((s) => s.historyVersion);

  const select = useEditorStore((s) => s.select);
  const setNodeFlag = useEditorStore((s) => s.setNodeFlag);
  const renameNode = useEditorStore((s) => s.renameNode);
  const reparentNode = useEditorStore((s) => s.reparentNode);
  const deleteSelected = useEditorStore((s) => s.deleteSelected);
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected);
  const frameSelected = useEditorStore((s) => s.frameSelected);
  const addPrimitive = useEditorStore((s) => s.addPrimitive);

  // ---- Ephemeral UI state --------------------------------------------------
  const [collapsed, setCollapsed] = useState<Set<NodeId>>(() => new Set());
  const [renaming, setRenaming] = useState<NodeId | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // The current drop target: a node id, the root sentinel, or null.
  const [dropTarget, setDropTarget] = useState<NodeId | typeof DROP_ROOT | null>(null);
  const draggingRef = useRef<NodeId | null>(null);

  const selectedSet = useMemo(() => new Set(selectionIds), [selectionIds]);

  // Flatten the visible (non-collapsed) tree once per relevant change.
  const rows = useMemo<FlatRow[]>(() => {
    const out: FlatRow[] = [];
    const walk = (parentId: NodeId | null, depth: number) => {
      for (const node of getChildren(scene, parentId)) {
        const children = getChildren(scene, node.id);
        out.push({ node, depth, hasChildren: children.length > 0 });
        if (children.length && !collapsed.has(node.id)) {
          walk(node.id, depth + 1);
        }
      }
    };
    walk(null, 0);
    return out;
  }, [scene, collapsed]);

  const isEmpty = scene.rootIds.length === 0;

  // ---- Handlers ------------------------------------------------------------

  const toggleCollapse = useCallback((id: NodeId) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const handleSelect = useCallback(
    (e: React.MouseEvent, id: NodeId) => {
      const mode = e.shiftKey ? 'add' : e.ctrlKey || e.metaKey ? 'toggle' : 'replace';
      select([id], mode);
    },
    [select],
  );

  const commitRename = useCallback(
    (id: NodeId, value: string) => {
      const trimmed = value.trim();
      if (trimmed) renameNode(id, trimmed);
      setRenaming(null);
    },
    [renameNode],
  );

  const startRename = useCallback(
    (id: NodeId) => {
      if (!selectedSet.has(id)) select([id], 'replace');
      setRenaming(id);
      setMenu(null);
    },
    [select, selectedSet],
  );

  // ---- Drag & drop reparenting --------------------------------------------

  const onDragStart = useCallback(
    (e: React.DragEvent, id: NodeId) => {
      draggingRef.current = id;
      e.dataTransfer.effectAllowed = 'move';
      // Some browsers require data to be set for a drag to begin.
      e.dataTransfer.setData('text/plain', id);
    },
    [],
  );

  const onRowDragOver = useCallback(
    (e: React.DragEvent, id: NodeId) => {
      if (!draggingRef.current || draggingRef.current === id) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDropTarget(id);
    },
    [],
  );

  const onRowDrop = useCallback(
    (e: React.DragEvent, targetId: NodeId) => {
      e.preventDefault();
      e.stopPropagation();
      const dragged = draggingRef.current;
      draggingRef.current = null;
      setDropTarget(null);
      if (!dragged || dragged === targetId) return;
      // Cycle/self-parent guards live in the store command; just request it.
      reparentNode(dragged, targetId);
    },
    [reparentNode],
  );

  const onRootDragOver = useCallback((e: React.DragEvent) => {
    if (!draggingRef.current) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropTarget(DROP_ROOT);
  }, []);

  const onRootDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const dragged = draggingRef.current;
      draggingRef.current = null;
      setDropTarget(null);
      if (!dragged) return;
      // Drop onto empty area -> move to scene root.
      if (scene.nodes[dragged]?.parent != null) reparentNode(dragged, null);
    },
    [reparentNode, scene],
  );

  const onDragEnd = useCallback(() => {
    draggingRef.current = null;
    setDropTarget(null);
  }, []);

  // ---- Context menu --------------------------------------------------------

  const openMenu = useCallback(
    (e: React.MouseEvent, id: NodeId) => {
      e.preventDefault();
      // Right-click selects the row (Blender-style) unless it's already part of
      // the selection, so menu actions operate on the expected target(s).
      if (!selectedSet.has(id)) select([id], 'replace');
      setMenu({ x: e.clientX, y: e.clientY, nodeId: id });
    },
    [select, selectedSet],
  );

  // Dismiss menu / add-popover on any outside interaction or Escape.
  useEffect(() => {
    if (!menu && !addOpen) return;
    const close = () => {
      setMenu(null);
      setAddOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, addOpen]);

  const runMenuAction = useCallback(
    (action: 'delete' | 'duplicate' | 'rename' | 'frame', nodeId: NodeId) => {
      setMenu(null);
      switch (action) {
        case 'delete':
          if (!selectedSet.has(nodeId)) select([nodeId], 'replace');
          deleteSelected();
          break;
        case 'duplicate':
          if (!selectedSet.has(nodeId)) select([nodeId], 'replace');
          duplicateSelected();
          break;
        case 'rename':
          startRename(nodeId);
          break;
        case 'frame':
          if (!selectedSet.has(nodeId)) select([nodeId], 'replace');
          frameSelected();
          break;
      }
    },
    [deleteSelected, duplicateSelected, frameSelected, startRename, select, selectedSet],
  );

  // ---- Render --------------------------------------------------------------

  return (
    <div className={`panel ${styles.outliner}`}>
      <div className="panel-header">
        <span>Outliner</span>
        <div className={styles.addWrap}>
          <button
            className="btn icon"
            title="Add primitive"
            aria-label="Add primitive"
            onPointerDown={(e) => {
              e.stopPropagation();
              setAddOpen((o) => !o);
              setMenu(null);
            }}
          >
            ＋
          </button>
          {addOpen && (
            <div
              className={styles.addMenu}
              onPointerDown={(e) => e.stopPropagation()}
              role="menu"
            >
              {PRIMITIVES.map((p) => (
                <button
                  key={p.kind}
                  className={styles.menuItem}
                  role="menuitem"
                  onClick={() => {
                    addPrimitive(p.kind);
                    setAddOpen(false);
                  }}
                >
                  <span className={styles.menuIcon}>{p.icon}</span>
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div
        className="panel-body"
        style={{ padding: 0 }}
        onDragOver={onRootDragOver}
        onDrop={onRootDrop}
        // A bare left-click in the empty area clears selection (Blender-like).
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) useEditorStore.getState().clearSelection();
        }}
      >
        {isEmpty ? (
          <div className="empty-hint">
            Scene is empty.
            <br />
            Use the <strong>＋</strong> menu above to add a primitive.
          </div>
        ) : (
          <div
            className={`${styles.tree} ${dropTarget === DROP_ROOT ? styles.dropRoot : ''}`}
            role="tree"
            aria-label="Scene hierarchy"
          >
            {rows.map((row) => (
              <OutlinerRow
                key={row.node.id}
                row={row}
                isSelected={selectedSet.has(row.node.id)}
                isActive={row.node.id === activeId}
                isCollapsed={collapsed.has(row.node.id)}
                isDropTarget={dropTarget === row.node.id}
                isRenaming={renaming === row.node.id}
                onToggleCollapse={toggleCollapse}
                onSelect={handleSelect}
                onStartRename={setRenaming}
                onCommitRename={commitRename}
                onCancelRename={() => setRenaming(null)}
                onContextMenu={openMenu}
                onToggleFlag={setNodeFlag}
                onDragStart={onDragStart}
                onDragOver={onRowDragOver}
                onDrop={onRowDrop}
                onDragEnd={onDragEnd}
              />
            ))}
          </div>
        )}
      </div>

      {menu && (
        <ContextMenu
          menu={menu}
          onAction={runMenuAction}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

// ---- Row -------------------------------------------------------------------

interface RowProps {
  row: FlatRow;
  isSelected: boolean;
  isActive: boolean;
  isCollapsed: boolean;
  isDropTarget: boolean;
  isRenaming: boolean;
  onToggleCollapse: (id: NodeId) => void;
  onSelect: (e: React.MouseEvent, id: NodeId) => void;
  onStartRename: (id: NodeId) => void;
  onCommitRename: (id: NodeId, value: string) => void;
  onCancelRename: () => void;
  onContextMenu: (e: React.MouseEvent, id: NodeId) => void;
  onToggleFlag: (id: NodeId, flag: 'visible' | 'locked', value: boolean) => void;
  onDragStart: (e: React.DragEvent, id: NodeId) => void;
  onDragOver: (e: React.DragEvent, id: NodeId) => void;
  onDrop: (e: React.DragEvent, id: NodeId) => void;
  onDragEnd: (e: React.DragEvent) => void;
}

function OutlinerRow({
  row,
  isSelected,
  isActive,
  isCollapsed,
  isDropTarget,
  isRenaming,
  onToggleCollapse,
  onSelect,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onContextMenu,
  onToggleFlag,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: RowProps) {
  const { node, depth, hasChildren } = row;
  const rowClasses = [
    styles.row,
    isSelected ? styles.selected : '',
    isActive ? styles.active : '',
    isDropTarget ? styles.dropTarget : '',
    node.visible ? '' : styles.hidden,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={rowClasses}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={hasChildren ? !isCollapsed : undefined}
      draggable={!isRenaming}
      onClick={(e) => !isRenaming && onSelect(e, node.id)}
      onDoubleClick={() => onStartRename(node.id)}
      onContextMenu={(e) => onContextMenu(e, node.id)}
      onDragStart={(e) => onDragStart(e, node.id)}
      onDragOver={(e) => onDragOver(e, node.id)}
      onDrop={(e) => onDrop(e, node.id)}
      onDragEnd={onDragEnd}
    >
      <span className={styles.indent} style={{ width: depth * 14 }} aria-hidden />

      {hasChildren ? (
        <button
          className={styles.twisty}
          title={isCollapsed ? 'Expand' : 'Collapse'}
          aria-label={isCollapsed ? 'Expand' : 'Collapse'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse(node.id);
          }}
        >
          {isCollapsed ? '▸' : '▾'}
        </button>
      ) : (
        <span className={styles.twistySpacer} aria-hidden />
      )}

      <span className={styles.icon} aria-hidden>
        {nodeIcon(node)}
      </span>

      {isRenaming ? (
        <RenameInput
          initial={node.name}
          onCommit={(v) => onCommitRename(node.id, v)}
          onCancel={onCancelRename}
        />
      ) : (
        <span className={styles.name} title={node.name}>
          {node.name}
        </span>
      )}

      <span className={styles.toggles}>
        <button
          className={`${styles.toggle} ${node.visible ? '' : styles.toggleOff}`}
          title={node.visible ? 'Hide in viewport' : 'Show in viewport'}
          aria-label="Toggle visibility"
          aria-pressed={node.visible}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFlag(node.id, 'visible', !node.visible);
          }}
        >
          {node.visible ? '👁' : '🚫'}
        </button>
        <button
          className={`${styles.toggle} ${node.locked ? styles.toggleOn : ''}`}
          title={node.locked ? 'Unlock (allow selection)' : 'Lock selection'}
          aria-label="Toggle lock"
          aria-pressed={node.locked}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFlag(node.id, 'locked', !node.locked);
          }}
        >
          {node.locked ? '🔒' : '🔓'}
        </button>
      </span>
    </div>
  );
}

// ---- Inline rename input ---------------------------------------------------

function RenameInput({
  initial,
  onCommit,
  onCancel,
}: {
  initial: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  return (
    <input
      ref={ref}
      className={styles.renameInput}
      type="text"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={() => onCommit(value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') onCommit(value);
        else if (e.key === 'Escape') onCancel();
      }}
    />
  );
}

// ---- Context menu ----------------------------------------------------------

function ContextMenu({
  menu,
  onAction,
  onClose,
}: {
  menu: ContextMenuState;
  onAction: (action: 'delete' | 'duplicate' | 'rename' | 'frame', nodeId: NodeId) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Clamp the menu inside the viewport so it never overflows offscreen.
  const [pos, setPos] = useState({ x: menu.x, y: menu.y });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.min(menu.x, window.innerWidth - r.width - 4),
      y: Math.min(menu.y, window.innerHeight - r.height - 4),
    });
  }, [menu.x, menu.y]);

  const item = (
    label: string,
    icon: string,
    action: 'delete' | 'duplicate' | 'rename' | 'frame',
    danger = false,
  ) => (
    <button
      className={`${styles.menuItem} ${danger ? styles.menuDanger : ''}`}
      role="menuitem"
      onClick={() => onAction(action, menu.nodeId)}
    >
      <span className={styles.menuIcon}>{icon}</span>
      {label}
    </button>
  );

  return (
    <div
      ref={ref}
      className={styles.contextMenu}
      style={{ left: pos.x, top: pos.y }}
      role="menu"
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {item('Rename', '✏️', 'rename')}
      {item('Duplicate', '⧉', 'duplicate')}
      {item('Frame', '🎯', 'frame')}
      <div className={styles.menuDivider} />
      {item('Delete', '🗑️', 'delete', true)}
    </div>
  );
}
