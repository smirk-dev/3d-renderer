import { useEffect, useRef, useState } from 'react';
import { useEditorStore, type LogLine } from '@state/editorStore';
import styles from './chrome.module.css';

interface Toast extends LogLine { id: number; }
let counter = 0;

/** Surfaces new console log lines as transient toasts (the Console panel keeps
 * the full history). */
export function Toaster() {
  const log = useEditorStore((s) => s.console);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seen = useRef(0);

  useEffect(() => {
    if (log.length > seen.current) {
      const fresh = log.slice(seen.current).map((l) => ({ ...l, id: counter++ }));
      seen.current = log.length;
      setToasts((t) => [...t, ...fresh]);
      fresh.forEach((f) => {
        const ttl = f.level === 'error' ? 6000 : 3000;
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== f.id)), ttl);
      });
    }
  }, [log]);

  return (
    <div className={styles.toaster}>
      {toasts.map((t) => (
        <div key={t.id} className={`${styles.toast} ${styles[t.level]}`}>{t.message}</div>
      ))}
    </div>
  );
}
