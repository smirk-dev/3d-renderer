// ---------------------------------------------------------------------------
// Plugin API surface — the typed contract between the editor host and plugins.
//
// This module defines *only* types. It is the public ABI that first-party and
// (eventually) community plugins compile against, so it deliberately avoids
// importing React or Three.js: a plugin should be expressible as plain data +
// callbacks that drive the store. The host wires registrations into the live
// UI/engine later (see PluginRegistry + the UI shell).
//
// Key tradeoffs:
//  - Plugins act on the world exclusively through `ctx.store` (the same Zustand
//    store the UI uses). Persistent mutations therefore flow through undoable
//    store actions automatically — plugins cannot corrupt the scene graph or
//    bypass history.
//  - `PluginPanel.render` is typed as `() => unknown` for v1 so this layer has
//    zero React dependency; the UI shell narrows/wraps it when mounting. See
//    followups for the eventual `React.ReactNode` typing.
//  - No sandbox/isolation yet (v1 trusts first-party code). Untrusted community
//    plugins will need a Worker/VM boundary — noted as a followup.
// ---------------------------------------------------------------------------

import type { NodeBundle } from '@domain';
import type { useEditorStore } from '@state/editorStore';

/** The editor store type, threaded to plugins so they can read/dispatch. */
export type EditorStore = typeof useEditorStore;

// ---- Registrations ---------------------------------------------------------

/**
 * A named action invocable from the command palette, a menu, or a hotkey.
 * `run` receives the store so it can read state and call undoable actions.
 */
export interface PluginCommand {
  /** Stable, namespaced id, e.g. `sample.addCube`. Unique across all plugins. */
  id: string;
  /** Human-facing label shown in the command palette / menus. */
  title: string;
  /** Optional grouping label for palette/menu organization. */
  category?: string;
  /** Executes the command. Side effects must go through store actions. */
  run(store: EditorStore): void;
}

/** Cursor/interaction modes a plugin can contribute to the viewport toolbar. */
export interface PluginTool {
  id: string;
  title: string;
  /** Optional icon hint (name/glyph); the UI shell maps this to a real icon. */
  icon?: string;
  /** Invoked when the user activates the tool. */
  activate(store: EditorStore): void;
  /** Invoked when the user switches away from the tool. */
  deactivate?(store: EditorStore): void;
}

/**
 * A dockable panel contributed by a plugin. `render` is intentionally opaque
 * (`() => unknown`) at this layer to keep plugins React-free; the UI shell is
 * responsible for treating the return value as renderable content.
 */
export interface PluginPanel {
  id: string;
  title: string;
  /** Preferred dock location hint for the UI shell. */
  location?: 'left' | 'right' | 'bottom';
  /** Produces the panel body. Typed loosely on purpose — see module header. */
  render?: () => unknown;
}

/** Pulls external file data into the scene as an insertable NodeBundle. */
export interface PluginImporter {
  id: string;
  title: string;
  /** Lowercase extensions (no dot), e.g. `['obj', 'stl']`. */
  extensions: string[];
  /** Parse a file into a bundle the store can import undoably. */
  load(file: File): Promise<NodeBundle>;
}

/** Serializes (part of) the current scene out to a downloadable Blob. */
export interface PluginExporter {
  id: string;
  title: string;
  /** Extension (no dot) the exporter produces, e.g. `'gltf'`. */
  extension: string;
  /** MIME type for the produced Blob, when known. */
  mimeType?: string;
  /** Produce the serialized output from the current store state. */
  save(store: EditorStore): Promise<Blob>;
}

/** Binds a key combo to a registered command id. */
export interface PluginHotkey {
  /** Normalized combo string, e.g. `'mod+shift+c'` (`mod` = Ctrl/Cmd). */
  combo: string;
  /** The `PluginCommand.id` to invoke when the combo fires. */
  commandId: string;
}

// ---- Plugin + activation context ------------------------------------------

/**
 * The capability object handed to a plugin's `activate()`. Each `register*`
 * call funnels a typed registration into the PluginRegistry for the host to
 * consume. Registrations made during `activate` are tracked per-plugin so
 * `deactivate()` / `deactivateAll()` can remove them cleanly.
 */
export interface PluginContext {
  registerCommand(cmd: PluginCommand): void;
  registerTool(tool: PluginTool): void;
  registerPanel(panel: PluginPanel): void;
  registerImporter(imp: PluginImporter): void;
  registerExporter(exp: PluginExporter): void;
  registerHotkey(hotkey: PluginHotkey): void;
  /** The live editor store — read state, dispatch undoable actions. */
  store: EditorStore;
  /** Append a line to the editor console, tagged with the plugin name. */
  log(msg: string): void;
}

/**
 * A plugin: metadata plus an `activate` hook that registers its contributions.
 * `deactivate` is optional; the registry also auto-removes anything registered
 * through the context, so plugins only need `deactivate` for extra teardown.
 */
export interface EditorPlugin {
  id: string;
  name: string;
  version: string;
  activate(ctx: PluginContext): void;
  deactivate?(): void;
}
