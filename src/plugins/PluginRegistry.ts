// ---------------------------------------------------------------------------
// PluginRegistry — owns plugin lifecycle and collects their contributions.
//
// Responsibilities:
//  - register(plugin): record a plugin without activating it (lazy).
//  - activateAll(): build a per-plugin PluginContext and run activate(), routing
//    every register*() call into typed maps the host can query.
//  - deactivateAll(): tear down in reverse order, removing each plugin's
//    registrations and calling its optional deactivate().
//  - typed accessors: commands(), tools(), panels(), hotkeys(), findCommand(id).
//
// Tradeoffs:
//  - Registrations are keyed by `id` (commands/tools/panels) so a plugin can't
//    silently overwrite another's contribution — duplicates are rejected with a
//    console warning rather than throwing, so one bad plugin can't break the app.
//  - We track which ids each plugin contributed (`bookkeeping`) so deactivation
//    is precise and idempotent. This avoids a global rebuild on toggle.
//  - The store is injected once at construction so the registry stays decoupled
//    from import order; the singleton wires the real `useEditorStore`.
// ---------------------------------------------------------------------------

import type {
  EditorPlugin,
  EditorStore,
  PluginCommand,
  PluginContext,
  PluginExporter,
  PluginHotkey,
  PluginImporter,
  PluginPanel,
  PluginTool,
} from './types';

interface Bookkeeping {
  commandIds: Set<string>;
  toolIds: Set<string>;
  panelIds: Set<string>;
  importerIds: Set<string>;
  exporterIds: Set<string>;
  hotkeys: PluginHotkey[];
}

function emptyBookkeeping(): Bookkeeping {
  return {
    commandIds: new Set(),
    toolIds: new Set(),
    panelIds: new Set(),
    importerIds: new Set(),
    exporterIds: new Set(),
    hotkeys: [],
  };
}

export class PluginRegistry {
  private readonly store: EditorStore;

  /** Registered plugins in registration order; `active` gates activation. */
  private readonly plugins = new Map<string, { plugin: EditorPlugin; active: boolean }>();

  // Typed contribution maps (id -> registration).
  private readonly commandMap = new Map<string, PluginCommand>();
  private readonly toolMap = new Map<string, PluginTool>();
  private readonly panelMap = new Map<string, PluginPanel>();
  private readonly importerMap = new Map<string, PluginImporter>();
  private readonly exporterMap = new Map<string, PluginExporter>();
  private readonly hotkeyList: PluginHotkey[] = [];

  /** Per-plugin record of what it contributed, for precise teardown. */
  private readonly bookkeeping = new Map<string, Bookkeeping>();

  constructor(store: EditorStore) {
    this.store = store;
  }

  /** Record a plugin (does not activate it). Duplicate ids are ignored. */
  register(plugin: EditorPlugin): void {
    if (this.plugins.has(plugin.id)) {
      this.warn(`Plugin "${plugin.id}" is already registered; ignoring duplicate.`);
      return;
    }
    this.plugins.set(plugin.id, { plugin, active: false });
  }

  /** Activate every registered-but-inactive plugin. */
  activateAll(): void {
    for (const entry of this.plugins.values()) {
      if (!entry.active) this.activate(entry.plugin);
    }
  }

  /** Deactivate every active plugin (reverse registration order). */
  deactivateAll(): void {
    const active = [...this.plugins.values()].filter((e) => e.active).reverse();
    for (const entry of active) this.deactivate(entry.plugin);
  }

  // ---- Typed accessors -----------------------------------------------------

  commands(): PluginCommand[] {
    return [...this.commandMap.values()];
  }

  tools(): PluginTool[] {
    return [...this.toolMap.values()];
  }

  panels(): PluginPanel[] {
    return [...this.panelMap.values()];
  }

  hotkeys(): PluginHotkey[] {
    return [...this.hotkeyList];
  }

  importers(): PluginImporter[] {
    return [...this.importerMap.values()];
  }

  exporters(): PluginExporter[] {
    return [...this.exporterMap.values()];
  }

  findCommand(id: string): PluginCommand | undefined {
    return this.commandMap.get(id);
  }

  /** Run a registered command by id; returns false if not found. */
  runCommand(id: string): boolean {
    const cmd = this.commandMap.get(id);
    if (!cmd) return false;
    cmd.run(this.store);
    return true;
  }

  // ---- Lifecycle internals -------------------------------------------------

  private activate(plugin: EditorPlugin): void {
    const book = emptyBookkeeping();
    this.bookkeeping.set(plugin.id, book);
    const ctx = this.makeContext(plugin, book);
    try {
      plugin.activate(ctx);
      const entry = this.plugins.get(plugin.id);
      if (entry) entry.active = true;
    } catch (err) {
      // A failing plugin must not take down the host: roll back its partial
      // registrations and leave it inactive.
      this.removeContributions(book);
      this.bookkeeping.delete(plugin.id);
      this.warn(`Plugin "${plugin.id}" failed to activate: ${String(err)}`);
    }
  }

  private deactivate(plugin: EditorPlugin): void {
    const book = this.bookkeeping.get(plugin.id);
    if (book) this.removeContributions(book);
    this.bookkeeping.delete(plugin.id);
    const entry = this.plugins.get(plugin.id);
    if (entry) entry.active = false;
    try {
      plugin.deactivate?.();
    } catch (err) {
      this.warn(`Plugin "${plugin.id}" threw during deactivate: ${String(err)}`);
    }
  }

  /** Remove every contribution recorded in a plugin's bookkeeping. */
  private removeContributions(book: Bookkeeping): void {
    for (const id of book.commandIds) this.commandMap.delete(id);
    for (const id of book.toolIds) this.toolMap.delete(id);
    for (const id of book.panelIds) this.panelMap.delete(id);
    for (const id of book.importerIds) this.importerMap.delete(id);
    for (const id of book.exporterIds) this.exporterMap.delete(id);
    for (const hk of book.hotkeys) {
      const i = this.hotkeyList.indexOf(hk);
      if (i >= 0) this.hotkeyList.splice(i, 1);
    }
  }

  /** Build the capability object passed to a plugin's activate(). */
  private makeContext(plugin: EditorPlugin, book: Bookkeeping): PluginContext {
    return {
      store: this.store,
      log: (msg: string) =>
        this.store.getState().log('info', `[${plugin.name}] ${msg}`),

      registerCommand: (cmd) => {
        if (this.rejectDuplicate(this.commandMap, cmd.id, plugin, 'command')) return;
        this.commandMap.set(cmd.id, cmd);
        book.commandIds.add(cmd.id);
      },
      registerTool: (tool) => {
        if (this.rejectDuplicate(this.toolMap, tool.id, plugin, 'tool')) return;
        this.toolMap.set(tool.id, tool);
        book.toolIds.add(tool.id);
      },
      registerPanel: (panel) => {
        if (this.rejectDuplicate(this.panelMap, panel.id, plugin, 'panel')) return;
        this.panelMap.set(panel.id, panel);
        book.panelIds.add(panel.id);
      },
      registerImporter: (imp) => {
        if (this.rejectDuplicate(this.importerMap, imp.id, plugin, 'importer')) return;
        this.importerMap.set(imp.id, imp);
        book.importerIds.add(imp.id);
      },
      registerExporter: (exp) => {
        if (this.rejectDuplicate(this.exporterMap, exp.id, plugin, 'exporter')) return;
        this.exporterMap.set(exp.id, exp);
        book.exporterIds.add(exp.id);
      },
      registerHotkey: (hotkey) => {
        this.hotkeyList.push(hotkey);
        book.hotkeys.push(hotkey);
      },
    };
  }

  private rejectDuplicate(
    map: ReadonlyMap<string, unknown>,
    id: string,
    plugin: EditorPlugin,
    kind: string,
  ): boolean {
    if (map.has(id)) {
      this.warn(`Plugin "${plugin.id}" tried to register ${kind} "${id}" which already exists; ignoring.`);
      return true;
    }
    return false;
  }

  private warn(message: string): void {
    // Surface to the editor console when the store is available, and always to
    // the dev console so problems are visible during development.
    try {
      this.store.getState().log('warn', message);
    } catch {
      /* store not ready — fall through to console */
    }
    // eslint-disable-next-line no-console
    console.warn(`[PluginRegistry] ${message}`);
  }
}
