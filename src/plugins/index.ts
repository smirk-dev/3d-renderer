// ---------------------------------------------------------------------------
// Plugins barrel + the singleton registry.
//
// Import from '@plugins' rather than reaching into individual files. The
// `pluginRegistry` singleton is constructed against the real editor store and
// comes with the first-party SamplePlugin pre-registered (but not yet
// activated — the host calls `activateAll()` once the store/engine are ready).
// ---------------------------------------------------------------------------

import { useEditorStore } from '@state/editorStore';
import { PluginRegistry } from './PluginRegistry';
import { SamplePlugin } from './builtin/SamplePlugin';

export type {
  EditorPlugin,
  PluginContext,
  PluginCommand,
  PluginTool,
  PluginPanel,
  PluginImporter,
  PluginExporter,
  PluginHotkey,
  EditorStore,
} from './types';

export { PluginRegistry } from './PluginRegistry';
export { SamplePlugin } from './builtin/SamplePlugin';

/**
 * App-wide registry singleton. Built-in plugins are registered here at module
 * load; the host (UI shell) invokes `pluginRegistry.activateAll()` after the
 * runtime is attached so plugin commands can safely touch the engine.
 */
export const pluginRegistry = new PluginRegistry(useEditorStore);
pluginRegistry.register(SamplePlugin);
