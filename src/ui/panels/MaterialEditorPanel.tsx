// ---------------------------------------------------------------------------
// MaterialEditorPanel — the dedicated PBR material surface for the Shading
// workspace. Richer than the inspector's material section: a large live preview
// swatch, the full metal-rough parameter set, texture-slot rows, and a reserved
// node-graph area.
//
// It resolves a target material from the active selection's first material,
// falling back to the first material in the library so the panel is never empty
// when materials exist. All edits route through `store.updateMaterial`, which is
// undoable AND re-applies onto the live cached THREE material (no mesh rebuild).
//
// Texture assignment is intentionally a stub: there is no store action to import
// a texture and bind it to a material slot yet. We render the full slot UI
// (showing bound textures when present) and disable the "assign" affordance,
// recording the gap as a followup rather than mutating assets out-of-band.
// ---------------------------------------------------------------------------

import { useMemo } from 'react';
import { hexToLinear, linearToHex, type ColorRGB } from '@domain';
import type {
  AlphaMode,
  MaterialAsset,
  MaterialModel,
  TextureBinding,
} from '@domain/assets';
import { useEditorStore } from '@state/editorStore';
import styles from './MaterialEditorPanel.module.css';

const MODELS: MaterialModel[] = ['standard', 'physical', 'basic', 'points'];
const ALPHA_MODES: AlphaMode[] = ['opaque', 'mask', 'blend'];

type SlotKey = keyof MaterialAsset['maps'];
const TEXTURE_SLOTS: { key: SlotKey; label: string }[] = [
  { key: 'baseColor', label: 'Base Color' },
  { key: 'normal', label: 'Normal' },
  { key: 'metalnessRoughness', label: 'Metal · Rough' },
  { key: 'emissive', label: 'Emissive' },
  { key: 'ambientOcclusion', label: 'Ambient Occlusion' },
  { key: 'opacity', label: 'Opacity' },
];

export default function MaterialEditorPanel() {
  const scene = useEditorStore((s) => s.scene);
  const selectionIds = useEditorStore((s) => s.selection.ids);
  const activeId = useEditorStore((s) => s.selection.activeId);
  const updateMaterial = useEditorStore((s) => s.updateMaterial);

  const materials = scene.assets.materials;

  // Resolve the editable material: active node's first material → any selected
  // node's first material → first material in the library.
  const material = useMemo<MaterialAsset | null>(() => {
    const order = activeId ? [activeId, ...selectionIds] : selectionIds;
    for (const id of order) {
      const mid = scene.nodes[id]?.materialIds?.[0];
      if (mid && materials[mid]) return materials[mid];
    }
    const first = Object.values(materials)[0];
    return first ?? null;
  }, [scene.nodes, materials, selectionIds, activeId]);

  if (!material) {
    return (
      <div className="panel">
        <div className="panel-header">
          <span>Material</span>
        </div>
        <div className="panel-body">
          <div className="empty-hint">
            No materials in the scene.
            <br />
            Add a primitive or import a model to create one.
          </div>
        </div>
      </div>
    );
  }

  const m = material;
  const patch = (p: Partial<MaterialAsset>) => updateMaterial(m.id, p);
  const baseHex = linearToHex(m.baseColor);
  const emissiveHex = linearToHex(m.emissive);

  return (
    <div className="panel">
      <div className="panel-header">
        <span>Material</span>
        <span className={styles.headerName} title={m.id}>
          {m.name}
        </span>
      </div>

      <div className="panel-body">
        {/* ---- preview ---- */}
        <div
          className={styles.preview}
          style={{
            background: `radial-gradient(circle at 32% 28%, #ffffff55, transparent 42%), ${baseHex}`,
          }}
        >
          {m.emissiveIntensity > 0 && (m.emissive[0] || m.emissive[1] || m.emissive[2]) ? (
            <div
              className={styles.previewGlow}
              style={{ boxShadow: `0 0 36px 8px ${emissiveHex}` }}
            />
          ) : null}
          <span className={styles.previewLabel}>{m.model}</span>
        </div>

        {/* ---- identity ---- */}
        <div className={styles.section}>
          <div className="row">
            <span className="field-label">Model</span>
            <select
              value={m.model}
              onChange={(e) => patch({ model: e.target.value as MaterialModel })}
            >
              {MODELS.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ---- base / surface ---- */}
        <SectionTitle>Surface</SectionTitle>
        <div className={styles.section}>
          <ColorRow
            label="Base Color"
            hex={baseHex}
            onChange={(rgb) => patch({ baseColor: rgb })}
          />
          <SliderRow
            label="Metalness"
            value={m.metalness}
            onChange={(v) => patch({ metalness: v })}
          />
          <SliderRow
            label="Roughness"
            value={m.roughness}
            onChange={(v) => patch({ roughness: v })}
          />
          <SliderRow
            label="IOR"
            value={m.ior}
            min={1}
            max={2.5}
            step={0.01}
            onChange={(v) => patch({ ior: v })}
          />
          <SliderRow
            label="Normal Scale"
            value={m.normalScale}
            min={0}
            max={2}
            step={0.01}
            onChange={(v) => patch({ normalScale: v })}
          />
          <SliderRow
            label="AO Intensity"
            value={m.aoIntensity}
            onChange={(v) => patch({ aoIntensity: v })}
          />
        </div>

        {/* ---- emission ---- */}
        <SectionTitle>Emission</SectionTitle>
        <div className={styles.section}>
          <ColorRow
            label="Emissive"
            hex={emissiveHex}
            onChange={(rgb) => patch({ emissive: rgb })}
          />
          <SliderRow
            label="Intensity"
            value={m.emissiveIntensity}
            min={0}
            max={10}
            step={0.05}
            onChange={(v) => patch({ emissiveIntensity: v })}
          />
        </div>

        {/* ---- transparency ---- */}
        <SectionTitle>Transparency</SectionTitle>
        <div className={styles.section}>
          <div className="row">
            <span className="field-label">Alpha Mode</span>
            <select
              value={m.alphaMode}
              onChange={(e) => patch({ alphaMode: e.target.value as AlphaMode })}
            >
              {ALPHA_MODES.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </div>
          <SliderRow
            label="Opacity"
            value={m.opacity}
            onChange={(v) => patch({ opacity: v })}
          />
          {m.alphaMode === 'mask' && (
            <SliderRow
              label="Alpha Cutoff"
              value={m.alphaCutoff}
              onChange={(v) => patch({ alphaCutoff: v })}
            />
          )}
        </div>

        {/* ---- shading flags ---- */}
        <SectionTitle>Shading</SectionTitle>
        <div className={styles.section}>
          <CheckRow
            label="Double Sided"
            checked={m.doubleSided}
            onChange={(v) => patch({ doubleSided: v })}
          />
          <CheckRow
            label="Flat Shading"
            checked={m.flatShading}
            onChange={(v) => patch({ flatShading: v })}
          />
        </div>

        {/* ---- texture slots ---- */}
        <SectionTitle>Textures</SectionTitle>
        <div className={styles.section}>
          {TEXTURE_SLOTS.map((slot) => (
            <TextureSlotRow
              key={slot.key}
              label={slot.label}
              binding={m.maps[slot.key]}
              textureName={resolveTextureName(scene.assets.textures, m.maps[slot.key])}
            />
          ))}
          <p className={styles.note}>
            Texture import &amp; slot binding arrive with the asset-pipeline phase.
          </p>
        </div>

        {/* ---- reserved node graph ---- */}
        <SectionTitle>Node Graph</SectionTitle>
        <div className={styles.nodeGraph}>
          <div className={styles.nodeGraphInner}>
            <NodeGraphGlyph />
            <span>Node graph (coming in a later phase)</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- texture name resolution ----------------------------------------------

function resolveTextureName(
  textures: Record<string, { name: string }>,
  binding: TextureBinding | undefined,
): string | null {
  if (!binding) return null;
  return textures[binding.textureId]?.name ?? '(missing)';
}

// ---- reusable rows ---------------------------------------------------------

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <div className={styles.sectionTitle}>{children}</div>;
}

function ColorRow({
  label,
  hex,
  onChange,
}: {
  label: string;
  hex: string;
  onChange: (rgb: ColorRGB) => void;
}) {
  return (
    <div className="row">
      <span className="field-label">{label}</span>
      <div className={styles.colorControl}>
        <span className={styles.hexLabel}>{hex}</span>
        <input
          type="color"
          value={hex}
          onChange={(e) => onChange(hexToLinear(e.target.value))}
        />
      </div>
    </div>
  );
}

function SliderRow({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className={styles.sliderRow}>
      <span className="field-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <input
        type="number"
        className={styles.numInput}
        min={min}
        max={max}
        step={step}
        value={round(value)}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (!Number.isNaN(v)) onChange(clamp(v, min, max));
        }}
      />
    </div>
  );
}

function CheckRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="row" style={{ cursor: 'pointer' }}>
      <span className="field-label">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function TextureSlotRow({
  label,
  binding,
  textureName,
}: {
  label: string;
  binding: TextureBinding | undefined;
  textureName: string | null;
}) {
  return (
    <div className={styles.slotRow}>
      <div className={`${styles.slotSwatch} ${binding ? styles.slotBound : ''}`}>
        {binding ? <TextureGlyph /> : null}
      </div>
      <div className={styles.slotText}>
        <span className={styles.slotLabel}>{label}</span>
        <span className={styles.slotValue}>
          {textureName ?? 'None'}
          {binding ? ` · UV${binding.uvChannel}` : ''}
        </span>
      </div>
      <button
        className="btn"
        disabled
        title="Texture assignment is not available yet"
      >
        Assign
      </button>
    </div>
  );
}

// ---- glyphs / utils --------------------------------------------------------

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function TextureGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M5 17l4-4 3 3 3-3 4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function NodeGraphGlyph() {
  return (
    <svg viewBox="0 0 48 24" width="44" height="22" aria-hidden>
      <rect x="2" y="6" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="34" y="6" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M14 12h8m4 0h8" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="24" cy="12" r="2.4" fill="currentColor" />
    </svg>
  );
}
