import { useEffect, useMemo, useRef, useState } from 'react';
import { COMMANDS } from '@ui/commands/commandRegistry';
import styles from './chrome.module.css';

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = !q
      ? COMMANDS
      : COMMANDS.filter(
          (c) => c.title.toLowerCase().includes(q) || c.category.toLowerCase().includes(q),
        );
    return list.slice(0, 40);
  }, [query]);

  useEffect(() => { setSel(0); }, [query]);

  const run = (i: number) => {
    const cmd = results[i];
    if (!cmd) return;
    onClose();
    void cmd.run();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  return (
    <div className={styles.paletteOverlay} onMouseDown={onClose}>
      <div className={styles.palette} onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className={styles.paletteInput}
          placeholder="Run a command…  (type to filter)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
        />
        <div className={styles.paletteList}>
          {results.map((c, i) => (
            <div
              key={c.id}
              className={`${styles.paletteItem} ${i === sel ? styles.sel : ''}`}
              onMouseEnter={() => setSel(i)}
              onClick={() => run(i)}
            >
              <span>{c.title}</span>
              <span className={styles.paletteCat}>{c.shortcut ?? c.category}</span>
            </div>
          ))}
          {results.length === 0 && <div className={styles.paletteItem}>No matching commands</div>}
        </div>
      </div>
    </div>
  );
}
