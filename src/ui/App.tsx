// ---------------------------------------------------------------------------
// App — top-level composition: theme, global shortcuts, the dockable shell,
// command palette, welcome screen, and toasts. Deliberately thin; all real work
// lives in the shell + panels + store.
// ---------------------------------------------------------------------------

import { useEffect, useState } from 'react';
import { useEditorStore } from '@state/editorStore';
import { installShortcuts } from '@ui/commands/shortcuts';
import { pluginRegistry } from '@plugins';
import { EditorShell } from './shell/EditorShell';
import { CommandPalette } from './shell/CommandPalette';
import { WelcomeScreen } from './shell/WelcomeScreen';
import { Toaster } from './shell/Toaster';

export default function App() {
  const theme = useEditorStore((s) => s.preferences.theme);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [showWelcome, setShowWelcome] = useState(true);

  // Apply theme to <html>.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Global keyboard shortcuts.
  useEffect(() => {
    return installShortcuts({
      onCommandPalette: () => setPaletteOpen((v) => !v),
      onEscape: () => setPaletteOpen(false),
    });
  }, []);

  // Activate first-party plugins once.
  useEffect(() => {
    try { pluginRegistry.activateAll(); } catch { /* non-fatal */ }
  }, []);

  return (
    <>
      <EditorShell />
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
      {showWelcome && <WelcomeScreen onDismiss={() => setShowWelcome(false)} />}
      <Toaster />
    </>
  );
}
