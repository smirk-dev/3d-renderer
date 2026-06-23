// ---------------------------------------------------------------------------
// ConsolePanel — scrollable, level-colored log of `store.console`.
//
// Role: renders the rolling LogLine buffer the store accumulates via `log()`,
// newest at the bottom, and auto-scrolls to follow new entries. A text filter
// (substring, case-insensitive) and a clear button keep it usable during a
// session.
//
// Tradeoff: the store currently exposes `log()` but no `clearConsole` action, so
// "Clear" only hides entries locally by remembering the timestamp cleared up to
// (entries are time-ordered and append-only). See followups for a real action.
// ---------------------------------------------------------------------------

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useEditorStore } from '@state/editorStore';
import styles from './ConsolePanel.module.css';

const ConsolePanel = () => {
  const lines = useEditorStore((s) => s.console);

  const [filter, setFilter] = useState('');
  // Timestamp threshold: entries with time <= this are treated as cleared. 0
  // means "show everything". Local-only until a store clear action exists.
  const [clearedAt, setClearedAt] = useState(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return lines.filter(
      (l) =>
        l.time > clearedAt &&
        (q === '' || l.message.toLowerCase().includes(q)),
    );
  }, [lines, filter, clearedAt]);

  // Track whether the user is pinned to the bottom so auto-scroll never yanks
  // them away while they're reading scrollback.
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
  };

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [visible]);

  // Re-pin to bottom whenever the panel first mounts with content.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  return (
    <div className="panel">
      <div className="panel-header">
        <span>Console</span>
        <div className={styles.tools}>
          <input
            type="text"
            className={styles.filter}
            placeholder="Filter…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            spellCheck={false}
          />
          <button
            className="btn icon"
            title="Clear console"
            onClick={() => setClearedAt(Date.now())}
            disabled={visible.length === 0}
            aria-label="Clear console"
          >
            {'⌫'}
          </button>
        </div>
      </div>

      <div ref={scrollRef} className={styles.log} onScroll={onScroll}>
        {visible.length === 0 ? (
          <div className="empty-hint">
            {lines.length === 0 ? 'No messages yet.' : 'No messages match the filter.'}
          </div>
        ) : (
          visible.map((l, i) => (
            <div key={`${l.time}-${i}`} className={`${styles.line} ${styles[l.level]}`}>
              <span className={styles.level}>{l.level}</span>
              <span className={styles.message}>{l.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default ConsolePanel;
