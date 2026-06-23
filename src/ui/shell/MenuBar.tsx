import { useEffect, useRef, useState } from 'react';
import { COMMANDS, type EditorCommand } from '@ui/commands/commandRegistry';
import styles from './chrome.module.css';

type MenuName = 'File' | 'Edit' | 'Add' | 'Select' | 'Mesh' | 'View' | 'Transform' | 'Help';
const MENUS: MenuName[] = ['File', 'Edit', 'Add', 'Select', 'Mesh', 'View', 'Transform', 'Help'];

function commandsFor(name: MenuName): EditorCommand[] {
  if (name === 'Help') return [];
  return COMMANDS.filter((c) => c.category === name && !c.paletteOnly);
}

export function MenuBar() {
  const [open, setOpen] = useState<MenuName | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  return (
    <div className={styles.menubar} ref={ref}>
      <div className={styles.brand}>
        🧊 <span>Universal&nbsp;3D&nbsp;Studio</span> <small>v0.2 · Phase 1</small>
      </div>
      {MENUS.map((name) => (
        <div className={styles.menu} key={name}>
          <button
            className={`${styles.menuBtn} ${open === name ? styles.open : ''}`}
            onClick={() => setOpen(open === name ? null : name)}
            onMouseEnter={() => open && setOpen(name)}
          >
            {name}
          </button>
          {open === name && (
            <div className={styles.dropdown}>
              {name === 'Help' ? (
                <>
                  <a className={styles.item} href="/legacy/index.html" target="_blank" rel="noreferrer">
                    Open legacy viewer ↗
                  </a>
                  <div className={styles.item} onClick={() => setOpen(null)}>
                    Universal 3D Studio · v0.2.0
                  </div>
                </>
              ) : (
                commandsFor(name).map((cmd) => (
                  <div
                    key={cmd.id}
                    className={styles.item}
                    onClick={() => { setOpen(null); void cmd.run(); }}
                  >
                    <span>{cmd.title}</span>
                    {cmd.shortcut && <kbd>{cmd.shortcut}</kbd>}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
