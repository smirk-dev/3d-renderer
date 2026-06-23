// ---------------------------------------------------------------------------
// AssetBrowserPanel — the Shading-workspace library view.
//
// Renders the scene's asset library (geometries / materials / textures) as a
// browsable grid. It is a *read + navigate* surface: it never mutates assets
// directly (that goes through store actions / the material editor). The only
// write path is "Import…", which delegates to the loaders ImportPipeline and
// then commits the resulting bundle via the undoable `importBundle` action.
//
// Tradeoff: material→node selection is best-effort. There is no reverse index
// from MaterialId to the nodes that reference it, so we scan `scene.nodes` on
// click. For Phase-1 scene sizes this linear scan is negligible; a maintained
// index can come later if libraries grow large (see followups).
// ---------------------------------------------------------------------------

import { useMemo, useRef, useState } from 'react';
import { linearToHex, type NodeId, type MaterialId } from '@domain';
import type {
  GeometryAsset,
  MaterialAsset,
  TextureAsset,
} from '@domain/assets';
import { useEditorStore } from '@state/editorStore';
import { runtime } from '@state/runtime';
import { importFiles } from '@adapters/loaders/ImportPipeline';
import styles from './AssetBrowserPanel.module.css';

type Category = 'all' | 'geometries' | 'materials' | 'textures';

export default function AssetBrowserPanel() {
  const scene = useEditorStore((s) => s.scene);
  const select = useEditorStore((s) => s.select);
  const importBundle = useEditorStore((s) => s.importBundle);
  const log = useEditorStore((s) => s.log);

  const [category, setCategory] = useState<Category>('all');
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const assets = scene.assets;
  const geometries = useMemo(() => Object.values(assets.geometries), [assets.geometries]);
  const materials = useMemo(() => Object.values(assets.materials), [assets.materials]);
  const textures = useMemo(() => Object.values(assets.textures), [assets.textures]);

  const counts = {
    geometries: geometries.length,
    materials: materials.length,
    textures: textures.length,
  };
  const total = counts.geometries + counts.materials + counts.textures;

  // ---- material → node selection (best-effort reverse lookup) --------------
  const selectByMaterial = (materialId: MaterialId, name: string) => {
    const hits: NodeId[] = [];
    for (const node of Object.values(scene.nodes)) {
      if (node.materialIds?.includes(materialId)) hits.push(node.id);
    }
    if (hits.length) {
      select(hits, 'replace');
      log('info', `Selected ${hits.length} object(s) using "${name}"`);
    } else {
      log('info', `No objects use material "${name}"`);
    }
  };

  // ---- import flow ---------------------------------------------------------
  const triggerImport = () => fileInput.current?.click();

  const onFilesPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = ''; // allow re-importing the same file

    const engine = runtime.engine;
    if (!engine) {
      log('error', 'Import unavailable: render engine not ready');
      return;
    }

    setImporting(true);
    try {
      const result = await importFiles(files, engine.cache);
      importBundle(result.bundle);
      for (const w of result.warnings) log('warn', w);
      const names = result.primaryNames.join(', ') || `${files.length} file(s)`;
      const clips = result.animationClips
        ? ` (${result.animationClips} clip${result.animationClips === 1 ? '' : 's'})`
        : '';
      log('info', `Imported ${names}${clips}`);
    } catch (err) {
      log('error', `Import failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setImporting(false);
    }
  };

  const show = (c: Category) => category === 'all' || category === c;

  const tabs: { id: Category; label: string }[] = [
    { id: 'all', label: `All (${total})` },
    { id: 'geometries', label: `Geometry (${counts.geometries})` },
    { id: 'materials', label: `Materials (${counts.materials})` },
    { id: 'textures', label: `Textures (${counts.textures})` },
  ];

  return (
    <div className="panel">
      <div className="panel-header">
        <span>Assets</span>
        <button
          className="btn primary"
          onClick={triggerImport}
          disabled={importing}
          title="Import models, materials, or textures"
        >
          {importing ? 'Importing…' : 'Import…'}
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept=".glb,.gltf,.obj,.fbx,.stl,.ply,.png,.jpg,.jpeg,.webp,.hdr,.exr"
          className={styles.hiddenInput}
          onChange={onFilesPicked}
        />
      </div>

      <div className={styles.tabs}>
        {tabs.map((t) => (
          <button
            key={t.id}
            className={`${styles.tab} ${category === t.id ? styles.tabActive : ''}`}
            onClick={() => setCategory(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="panel-body">
        {total === 0 ? (
          <div className="empty-hint">
            No assets yet.
            <br />
            Add a primitive or use <strong>Import…</strong> to bring in models,
            materials, and textures.
          </div>
        ) : (
          <div className={styles.grid}>
            {show('geometries') &&
              geometries.map((g) => <GeometryCard key={g.id} asset={g} />)}
            {show('materials') &&
              materials.map((m) => (
                <MaterialCard
                  key={m.id}
                  asset={m}
                  onClick={() => selectByMaterial(m.id, m.name)}
                />
              ))}
            {show('textures') &&
              textures.map((t) => <TextureCard key={t.id} asset={t} />)}
          </div>
        )}
      </div>
    </div>
  );
}

// ---- cards -----------------------------------------------------------------

function GeometryCard({ asset }: { asset: GeometryAsset }) {
  return (
    <div className={styles.card} title={`${asset.name} — ${asset.source}`}>
      <div className={`${styles.thumb} ${styles.geoThumb}`}>
        <GeometryGlyph />
      </div>
      <div className={styles.cardName}>{asset.name}</div>
      <div className={styles.cardMeta}>
        {fmt(asset.stats.vertices)} v · {fmt(asset.stats.triangles)} tri
      </div>
    </div>
  );
}

function MaterialCard({
  asset,
  onClick,
}: {
  asset: MaterialAsset;
  onClick: () => void;
}) {
  const hex = linearToHex(asset.baseColor);
  return (
    <button
      className={`${styles.card} ${styles.cardButton}`}
      onClick={onClick}
      title={`Select objects using ${asset.name}`}
    >
      <div
        className={`${styles.thumb} ${styles.swatch}`}
        style={{ background: hex }}
      />
      <div className={styles.cardName}>{asset.name}</div>
      <div className={styles.cardMeta}>
        {asset.model} · {hex}
      </div>
    </button>
  );
}

function TextureCard({ asset }: { asset: TextureAsset }) {
  const isImage = isImageUrl(asset.source);
  return (
    <div className={styles.card} title={asset.name}>
      <div className={`${styles.thumb} ${styles.texThumb}`}>
        {isImage ? (
          <img className={styles.texImg} src={asset.source} alt={asset.name} />
        ) : (
          <TextureGlyph />
        )}
      </div>
      <div className={styles.cardName}>{asset.name}</div>
      <div className={styles.cardMeta}>{asset.colorSpace}</div>
    </div>
  );
}

// ---- helpers ---------------------------------------------------------------

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function isImageUrl(src: string): boolean {
  return (
    src.startsWith('http') ||
    src.startsWith('blob:') ||
    src.startsWith('data:image')
  );
}

function GeometryGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
      <path
        d="M12 2 21 7v10l-9 5-9-5V7z M12 2v20 M3 7l9 5 9-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TextureGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="9" cy="9" r="2" fill="currentColor" />
      <path d="M5 18l5-5 4 4 2-2 3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}
