// ---------------------------------------------------------------------------
// SamplePlugin — a working reference plugin that exercises the whole API.
//
// It is intentionally small but real: every contribution it makes is functional
// and routes through undoable store actions, so it doubles as living
// documentation for plugin authors. Pre-registered into the singleton registry
// in index.ts.
//
// Demonstrated capabilities:
//  - registerCommand: `sample.addCube` adds a cube via the store (undoable).
//  - registerCommand: `sample.frameAll` fits the view to the scene.
//  - registerHotkey:  binds `mod+shift+c` to `sample.addCube`.
//  - registerTool / registerPanel: minimal stubs showing those surfaces.
// ---------------------------------------------------------------------------

import type { EditorPlugin } from '../types';

export const SamplePlugin: EditorPlugin = {
  id: 'sample',
  name: 'Sample Plugin',
  version: '1.0.0',

  activate(ctx) {
    // --- Commands ---------------------------------------------------------
    ctx.registerCommand({
      id: 'sample.addCube',
      title: 'Add Cube (Sample)',
      category: 'Sample',
      run: (store) => {
        // Undoable: addPrimitive dispatches an addNodesCommand through History.
        store.getState().addPrimitive('cube');
      },
    });

    ctx.registerCommand({
      id: 'sample.frameAll',
      title: 'Frame All (Sample)',
      category: 'Sample',
      run: (store) => {
        store.getState().frameAll();
      },
    });

    // --- Hotkey -----------------------------------------------------------
    // `mod` resolves to Ctrl on Windows/Linux and Cmd on macOS in the host.
    ctx.registerHotkey({ combo: 'mod+shift+c', commandId: 'sample.addCube' });

    // --- Tool (stub) ------------------------------------------------------
    // Shows how a plugin contributes a viewport tool. This one simply switches
    // the built-in transform mode to translate, demonstrating store access.
    ctx.registerTool({
      id: 'sample.move',
      title: 'Sample Move',
      icon: 'move',
      activate: (store) => store.getState().setTransformMode('translate'),
      deactivate: (store) => store.getState().setTransformMode('select'),
    });

    // --- Panel (stub) -----------------------------------------------------
    // render() is typed as () => unknown at this layer; the UI shell wraps it.
    // We return a plain descriptor so the contribution is inspectable without
    // pulling React into the plugin subsystem.
    ctx.registerPanel({
      id: 'sample.panel',
      title: 'Sample Panel',
      location: 'right',
      render: () => ({ kind: 'sample-panel', hint: 'Wired by the UI shell.' }),
    });

    ctx.log('Sample plugin activated.');
  },

  deactivate() {
    // The registry auto-removes this plugin's commands/tools/panels/hotkeys.
    // Nothing extra to tear down here.
  },
};
