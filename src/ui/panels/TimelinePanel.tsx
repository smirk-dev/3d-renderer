// ---------------------------------------------------------------------------
// TimelinePanel — playback transport + frame scrubber + dope-sheet placeholder.
//
// Role: surfaces `scene.animation` (fps / frameStart / frameEnd / current /
// playing) as a Blender-style timeline. It drives playback by advancing the
// current frame on a requestAnimationFrame loop while `playing` is true, looping
// within [frameStart, frameEnd] at the clip fps, and writing each step back
// through the transient `setFrame` store action (intentionally NOT undoable).
//
// Tradeoffs: there is no `updateAnimation` store action yet, so the editable
// frameStart/frameEnd/fps fields can only clamp the *current* frame today; the
// range/fps values render read-only-ish (local intent shown, see followups).
// The dope-sheet track area is a deliberate empty placeholder for Phase 4.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef } from 'react';
import { useEditorStore } from '@state/editorStore';
import styles from './TimelinePanel.module.css';

/** Clamp `n` into the inclusive [min, max] range. */
function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

const TimelinePanel = () => {
  const animation = useEditorStore((s) => s.scene.animation);
  const setFrame = useEditorStore((s) => s.setFrame);
  const setPlaying = useEditorStore((s) => s.setPlaying);

  const { fps, frameStart, frameEnd, current, playing } = animation;

  // ---- playback loop -------------------------------------------------------
  // A single rAF loop owns frame advancement while `playing`. We accumulate real
  // elapsed time and step whole frames at `fps`, so playback speed is wall-clock
  // accurate regardless of display refresh rate. Latest range/fps are read from
  // refs so the effect doesn't restart (and lose its phase) on every edit.
  const rangeRef = useRef({ frameStart, frameEnd, fps });
  rangeRef.current = { frameStart, frameEnd, fps };

  const currentRef = useRef(current);
  currentRef.current = current;

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;

    const tick = (now: number) => {
      const { frameStart: fs, frameEnd: fe, fps: f } = rangeRef.current;
      const dt = (now - last) / 1000;
      last = now;
      const frameDur = 1 / Math.max(1, f);
      acc += dt;

      if (acc >= frameDur) {
        const steps = Math.floor(acc / frameDur);
        acc -= steps * frameDur;
        const span = Math.max(1, fe - fs + 1);
        let next = currentRef.current + steps;
        // Loop within the inclusive [frameStart, frameEnd] range.
        if (next > fe) next = fs + ((next - fs) % span);
        if (next < fs) next = fs;
        currentRef.current = next;
        setFrame(next);
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, setFrame]);

  // ---- transport handlers --------------------------------------------------
  const jumpStart = useCallback(() => setFrame(frameStart), [setFrame, frameStart]);
  const jumpEnd = useCallback(() => setFrame(frameEnd), [setFrame, frameEnd]);
  const togglePlay = useCallback(() => setPlaying(!playing), [setPlaying, playing]);

  const onScrub = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setFrame(clamp(Number(e.target.value), frameStart, frameEnd));
    },
    [setFrame, frameStart, frameEnd],
  );

  // Editable range/fps fields: no updateAnimation action exists yet, so we can
  // only keep `current` inside the (existing) range. See followups.
  const onCurrentField = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const v = Number(e.target.value);
      if (Number.isFinite(v)) setFrame(clamp(v, frameStart, frameEnd));
    },
    [setFrame, frameStart, frameEnd],
  );

  // Playhead position as a percentage across the ruler.
  const span = Math.max(1, frameEnd - frameStart);
  const playheadPct = clamp(((current - frameStart) / span) * 100, 0, 100);

  return (
    <div className="panel">
      <div className="panel-header">
        <span>Timeline</span>
        <span className={styles.frameReadout}>
          {Math.round(current)} <span className="muted">/ {frameEnd}</span>
        </span>
      </div>

      <div className={styles.transport}>
        <button
          className="btn icon"
          title="Jump to start"
          onClick={jumpStart}
          aria-label="Jump to start"
        >
          {'⏮'}
        </button>
        <button
          className={`btn icon ${playing ? 'active' : ''}`}
          title={playing ? 'Pause' : 'Play'}
          onClick={togglePlay}
          aria-label={playing ? 'Pause' : 'Play'}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <button
          className="btn icon"
          title="Jump to end"
          onClick={jumpEnd}
          aria-label="Jump to end"
        >
          {'⏭'}
        </button>

        <div className={styles.spacer} />

        <label className={styles.fieldGroup} title="Frames per second">
          <span className="field-label">FPS</span>
          <input
            type="number"
            className={styles.miniField}
            value={fps}
            min={1}
            readOnly
            title="FPS editing pending an updateAnimation store action"
          />
        </label>
      </div>

      <div className={styles.scrubRow}>
        <label className={styles.fieldGroup} title="Range start">
          <span className="field-label">Start</span>
          <input
            type="number"
            className={styles.miniField}
            value={frameStart}
            readOnly
            title="Range editing pending an updateAnimation store action"
          />
        </label>

        <input
          type="range"
          className={styles.scrubber}
          min={frameStart}
          max={frameEnd}
          step={1}
          value={clamp(Math.round(current), frameStart, frameEnd)}
          onChange={onScrub}
          aria-label="Frame scrubber"
        />

        <label className={styles.fieldGroup} title="Range end">
          <span className="field-label">End</span>
          <input
            type="number"
            className={styles.miniField}
            value={frameEnd}
            readOnly
            title="Range editing pending an updateAnimation store action"
          />
        </label>

        <label className={styles.fieldGroup} title="Current frame">
          <span className="field-label">Frame</span>
          <input
            type="number"
            className={styles.miniField}
            value={Math.round(current)}
            min={frameStart}
            max={frameEnd}
            onChange={onCurrentField}
          />
        </label>
      </div>

      {/* Dope-sheet style track area: a ruler with a draggable playhead overlay
          and an empty hint until tracks land in Phase 4. */}
      <div className={styles.dopeSheet}>
        <div className={styles.ruler}>
          <input
            type="range"
            className={styles.playheadInput}
            min={frameStart}
            max={frameEnd}
            step={1}
            value={clamp(Math.round(current), frameStart, frameEnd)}
            onChange={onScrub}
            aria-label="Playhead"
          />
          <div className={styles.playhead} style={{ left: `${playheadPct}%` }} />
        </div>
        <div className={styles.trackArea}>
          <div className="empty-hint">No animation tracks yet — Phase 4</div>
        </div>
      </div>
    </div>
  );
};

export default TimelinePanel;
