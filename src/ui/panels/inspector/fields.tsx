// ---------------------------------------------------------------------------
// Small, reusable inspector field primitives.
//
// These are intentionally dumb/controlled widgets: they render a value and call
// back on change. All persistence decisions (which store action, undo merging)
// live in the panels that compose them — keeping these free of store coupling
// makes them trivially reusable across the Object / Transform / Material /
// Light / Camera / World sections.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from '../InspectorPanel.module.css';

/** A labelled section with an optional collapse toggle. */
export function Section(props: {
  title: string;
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className={styles.section}>
      <div className={styles.sectionHead}>
        <span>{props.title}</span>
        {props.right}
      </div>
      <div className={styles.sectionBody}>{props.children}</div>
    </div>
  );
}

/** Label on the left, control on the right. */
export function Row(props: { label: string; children: ReactNode }) {
  return (
    <div className="row">
      <span className="field-label">{props.label}</span>
      <div className={styles.control}>{props.children}</div>
    </div>
  );
}

/**
 * Numeric input that commits a parsed float while the user edits, but keeps its
 * own draft string so partial input ("-", "1.") isn't clobbered by re-renders.
 * `onCommit` fires on every valid change (so drag-style edits coalesce into one
 * undo step upstream) and again on blur.
 */
export function NumberInput(props: {
  value: number;
  onCommit: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  title?: string;
}) {
  const [draft, setDraft] = useState(() => fmt(props.value));
  const editing = useRef(false);

  // Sync external changes (undo, gizmo drag) only when the field isn't focused.
  useEffect(() => {
    if (!editing.current) setDraft(fmt(props.value));
  }, [props.value]);

  const commit = (raw: string) => {
    const n = parseFloat(raw);
    if (!Number.isNaN(n)) {
      const clamped = clamp(n, props.min, props.max);
      props.onCommit(clamped);
    }
  };

  return (
    <input
      type="number"
      className={styles.numInput}
      value={draft}
      step={props.step ?? 0.01}
      min={props.min}
      max={props.max}
      title={props.title}
      onFocus={() => (editing.current = true)}
      onChange={(e) => {
        editing.current = true;
        setDraft(e.target.value);
        commit(e.target.value);
      }}
      onBlur={(e) => {
        editing.current = false;
        commit(e.target.value);
        setDraft(fmt(clamp(parseFloat(e.target.value) || 0, props.min, props.max)));
      }}
    />
  );
}

/** Three inline numeric inputs labelled X / Y / Z. */
export function Vec3Input(props: {
  value: readonly [number, number, number];
  onCommit: (axis: 0 | 1 | 2, v: number) => void;
  step?: number;
}) {
  const axes: Array<['X' | 'Y' | 'Z', 0 | 1 | 2]> = [
    ['X', 0],
    ['Y', 1],
    ['Z', 2],
  ];
  return (
    <div className={styles.vec3}>
      {axes.map(([label, i]) => (
        <div key={label} className={styles.axis} data-axis={label.toLowerCase()}>
          <span>{label}</span>
          <NumberInput
            value={props.value[i]}
            step={props.step}
            onCommit={(v) => props.onCommit(i, v)}
          />
        </div>
      ))}
    </div>
  );
}

/** Slider + numeric readout, both editing the same 0..1-style value. */
export function Slider(props: {
  value: number;
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  const min = props.min ?? 0;
  const max = props.max ?? 1;
  const step = props.step ?? 0.01;
  return (
    <div className={styles.slider}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={props.value}
        onChange={(e) => props.onCommit(parseFloat(e.target.value))}
      />
      <NumberInput
        value={props.value}
        min={min}
        max={max}
        step={step}
        onCommit={props.onCommit}
      />
    </div>
  );
}

/** sRGB color swatch bound to an external hex string. */
export function ColorInput(props: { hex: string; onCommit: (hex: string) => void }) {
  return (
    <input
      type="color"
      value={props.hex}
      onChange={(e) => props.onCommit(e.target.value)}
    />
  );
}

export function TextInput(props: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState(props.value);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(props.value);
  }, [props.value]);
  return (
    <input
      type="text"
      value={draft}
      placeholder={props.placeholder}
      onFocus={() => (editing.current = true)}
      onChange={(e) => {
        setDraft(e.target.value);
        props.onCommit(e.target.value);
      }}
      onBlur={() => (editing.current = false)}
    />
  );
}

export function Checkbox(props: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <label className={styles.checkbox}>
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      {props.label ? <span>{props.label}</span> : null}
    </label>
  );
}

export function Select<T extends string>(props: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <select value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
      {props.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function fmt(v: number): string {
  if (!Number.isFinite(v)) return '0';
  // Trim float noise without committing to a fixed precision.
  return String(Math.round(v * 1e4) / 1e4);
}

function clamp(v: number, min?: number, max?: number): number {
  if (min !== undefined && v < min) return min;
  if (max !== undefined && v > max) return max;
  return v;
}
