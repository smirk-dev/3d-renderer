// ---------------------------------------------------------------------------
// MeshEditPanel — the edit-mode workbench (docked in the Modeling workspace).
//
// When the editor is NOT in edit mode it shows an "Enter Edit Mode" affordance
// (enabled only when an active mesh node is selected). In edit mode it exposes
// the element-mode selector, selection tools, the mesh operators (grouped),
// per-edge flags, and a mesh-analysis report.
//
// This panel is a thin view over the store: every persistent change routes
// through an existing store action (enterEditMode / setElementMode / applyMeshOp
// / setEdgeFlag / ...). It subscribes narrowly to `historyVersion` and the
// `edit`/`selection` slices so undo/redo and operator results always re-read
// fresh topology rather than holding a stale mesh reference. The analysis report
// is local, transient view state (it does not mutate the document).
// ---------------------------------------------------------------------------

import { useMemo, useState } from 'react';
import { useEditorStore } from '@state/editorStore';
import {
  analyzeMesh,
  UNIMPLEMENTED_OPS,
  type EditableMeshData,
  type ElementType,
  type MeshDiagnostics,
  type MeshOpName,
} from '@domain';
import styles from './MeshEditPanel.module.css';

const ELEMENT_MODES: { mode: ElementType; label: string }[] = [
  { mode: 'vertex', label: 'Vertex' },
  { mode: 'edge', label: 'Edge' },
  { mode: 'face', label: 'Face' },
];

export default function MeshEditPanel() {
  // Re-read on any history change (operators commit via the command layer) and
  // on edit/selection changes so counts + analysis stay fresh.
  useEditorStore((s) => s.historyVersion);
  const edit = useEditorStore((s) => s.edit);
  const scene = useEditorStore((s) => s.scene);
  const activeId = useEditorStore((s) => s.selection.activeId);

  const enterEditMode = useEditorStore((s) => s.enterEditMode);

  const activeNode = activeId ? scene.nodes[activeId] : undefined;
  const canEnter = !!activeNode && activeNode.type === 'mesh';

  return (
    <div className="panel">
      <div className="panel-header">
        <span>Mesh Edit</span>
        {edit.mode === 'edit' && edit.target ? (
          <span className={styles.subtitle}>{scene.nodes[edit.target]?.name ?? ''}</span>
        ) : null}
      </div>
      <div className="panel-body">
        {edit.mode === 'edit' ? (
          <EditWorkbench />
        ) : (
          <div>
            <p className="empty-hint">
              Not in edit mode.
              <br />
              {canEnter
                ? 'Enter edit mode to modify the active mesh topology.'
                : 'Select a mesh object to start editing its geometry.'}
            </p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button
                className="btn primary"
                disabled={!canEnter}
                title={canEnter ? 'Enter edit mode' : 'Select a mesh object first'}
                onClick={() => enterEditMode()}
              >
                Enter Edit Mode (Tab)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Edit-mode workbench
// ---------------------------------------------------------------------------

function EditWorkbench() {
  const edit = useEditorStore((s) => s.edit);
  const scene = useEditorStore((s) => s.scene);

  const setElementMode = useEditorStore((s) => s.setElementMode);
  const exitEditMode = useEditorStore((s) => s.exitEditMode);
  const selectAllEditElements = useEditorStore((s) => s.selectAllEditElements);
  const growEditSelection = useEditorStore((s) => s.growEditSelection);
  const shrinkEditSelection = useEditorStore((s) => s.shrinkEditSelection);
  const selectLinkedEdit = useEditorStore((s) => s.selectLinkedEdit);
  const loopSelectEdit = useEditorStore((s) => s.loopSelectEdit);
  const ringSelectEdit = useEditorStore((s) => s.ringSelectEdit);
  const applyMeshOp = useEditorStore((s) => s.applyMeshOp);
  const setEdgeFlag = useEditorStore((s) => s.setEdgeFlag);

  // Operator parameters (local, transient view state).
  const [insetThickness, setInsetThickness] = useState(0.2);
  const [bevelAmount, setBevelAmount] = useState(0.2);
  const [subdivideLevels, setSubdivideLevels] = useState(1);
  const [mergeDistance, setMergeDistance] = useState(0.001);
  const [crease, setCrease] = useState(0);

  const isVertex = edit.elementMode === 'vertex';
  const isEdge = edit.elementMode === 'edge';
  const isFace = edit.elementMode === 'face';

  const sel = edit.selection;
  const hasEdges = sel.edges.length > 0;

  // The active editable topology (for analysis). Read fresh from the scene.
  const topology = useMemo(() => {
    const node = edit.target ? scene.nodes[edit.target] : undefined;
    const assetId = node?.editableMeshId;
    return assetId ? scene.assets.editableMeshes[assetId]?.topology ?? null : null;
  }, [edit.target, scene]);

  const op = (name: MeshOpName, params?: Record<string, number | string>) => () =>
    applyMeshOp(name, params);

  return (
    <div>
      {/* ---- header: element mode + exit -------------------------------- */}
      <div className={styles.headerRow}>
        <div className={styles.segmented} role="group" aria-label="Element mode">
          {ELEMENT_MODES.map(({ mode, label }) => (
            <button
              key={mode}
              className={edit.elementMode === mode ? styles.segActive : undefined}
              aria-pressed={edit.elementMode === mode}
              onClick={() => setElementMode(mode)}
            >
              {label}
            </button>
          ))}
        </div>
        <button className="btn" onClick={() => exitEditMode()} title="Exit edit mode">
          Exit (Tab)
        </button>
      </div>

      {/* ---- selection summary ------------------------------------------ */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Selection</div>
        <div className={styles.counts}>
          <span className={styles.count}>
            Verts <b>{sel.verts.length}</b>
          </span>
          <span className={styles.count}>
            Edges <b>{sel.edges.length}</b>
          </span>
          <span className={styles.count}>
            Faces <b>{sel.faces.length}</b>
          </span>
        </div>
        <div className={`${styles.btnGrid} ${styles.two}`}>
          <button className="btn" onClick={() => selectAllEditElements()}>
            Select All
          </button>
          <button className="btn" onClick={() => selectLinkedEdit()}>
            Linked
          </button>
          <button className="btn" onClick={() => growEditSelection()}>
            Grow
          </button>
          <button className="btn" onClick={() => shrinkEditSelection()}>
            Shrink
          </button>
          <button
            className="btn"
            disabled={!isEdge || !hasEdges}
            title={isEdge ? 'Select edge loop' : 'Loop select requires edge mode'}
            onClick={() => loopSelectEdit()}
          >
            Loop
          </button>
          <button
            className="btn"
            disabled={!isEdge || !hasEdges}
            title={isEdge ? 'Select edge ring' : 'Ring select requires edge mode'}
            onClick={() => ringSelectEdit()}
          >
            Ring
          </button>
        </div>
      </div>

      <div className="divider" />

      {/* ---- Geometry --------------------------------------------------- */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Geometry</div>
        <div className={styles.btnGrid}>
          <button
            className="btn"
            disabled={!isFace}
            title={isFace ? 'Extrude selected faces' : 'Extrude requires face mode'}
            onClick={op('extrude')}
          >
            Extrude
          </button>
          <button
            className="btn"
            disabled={!isFace}
            title={isFace ? 'Inset selected faces' : 'Inset requires face mode'}
            onClick={op('inset', { thickness: insetThickness })}
          >
            Inset
          </button>
          <button className="btn" onClick={op('bevel', { amount: bevelAmount })} title="Bevel selection">
            Bevel
          </button>
          <button className="btn" onClick={op('subdivide', { levels: subdivideLevels })} title="Subdivide mesh">
            Subdivide
          </button>
          <button className="btn" onClick={op('triangulate')} title="Triangulate faces">
            Triangulate
          </button>
        </div>

        <div style={{ marginTop: 8 }}>
          <div className={styles.paramRow}>
            <label htmlFor="me-inset">Inset thickness</label>
            <input
              id="me-inset"
              type="number"
              min={0.001}
              max={0.99}
              step={0.01}
              value={insetThickness}
              onChange={(e) => setInsetThickness(clamp(Number(e.target.value), 0.001, 0.99))}
            />
          </div>
          <div className={styles.paramRow}>
            <label htmlFor="me-bevel">Bevel amount</label>
            <input
              id="me-bevel"
              type="number"
              min={0.001}
              max={1}
              step={0.01}
              value={bevelAmount}
              onChange={(e) => setBevelAmount(clamp(Number(e.target.value), 0.001, 1))}
            />
          </div>
          <div className={styles.paramRow}>
            <label htmlFor="me-subdiv">Subdivide levels</label>
            <input
              id="me-subdiv"
              type="number"
              min={1}
              max={4}
              step={1}
              value={subdivideLevels}
              onChange={(e) => setSubdivideLevels(clamp(Math.round(Number(e.target.value)), 1, 4))}
            />
          </div>
        </div>
      </div>

      <div className="divider" />

      {/* ---- Merge ------------------------------------------------------ */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Merge</div>
        <div className={styles.paramRow}>
          <label htmlFor="me-mergedist">Merge distance</label>
          <input
            id="me-mergedist"
            type="number"
            min={1e-6}
            step={0.001}
            value={mergeDistance}
            onChange={(e) => setMergeDistance(Math.max(1e-6, Number(e.target.value)))}
          />
        </div>
        <div className={`${styles.btnGrid} ${styles.two}`}>
          <button
            className="btn"
            onClick={op('mergeByDistance', { distance: mergeDistance })}
            title="Weld vertices within the merge distance"
          >
            Merge by Distance
          </button>
          <button
            className="btn"
            onClick={op('mergeSelected', { at: 'center' })}
            title="Merge selected vertices at their center"
          >
            Merge Selected
          </button>
        </div>
      </div>

      <div className="divider" />

      {/* ---- Topology --------------------------------------------------- */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Topology</div>
        <div className={styles.btnGrid}>
          <button
            className="btn"
            disabled={!isEdge}
            title={isEdge ? 'Dissolve selected edges' : 'Dissolve requires edge mode'}
            onClick={op('dissolveEdges')}
          >
            Dissolve Edges
          </button>
          <button
            className="btn"
            disabled={!isFace}
            title={isFace ? 'Separate selected faces into a new object' : 'Separate requires face mode'}
            onClick={op('separate')}
          >
            Separate
          </button>
          <button
            className="btn"
            title={isFace ? 'Delete selected faces' : 'Delete selected vertices'}
            onClick={op(isFace ? 'deleteFaces' : 'deleteVertices')}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="divider" />

      {/* ---- Normals ---------------------------------------------------- */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Normals</div>
        <div className={`${styles.btnGrid} ${styles.two}`}>
          <button className="btn" onClick={op('flipNormals')} title="Flip face normals">
            Flip Normals
          </button>
          <button className="btn" onClick={op('recalcNormals')} title="Recalculate outward normals">
            Recalculate Normals
          </button>
        </div>
      </div>

      <div className="divider" />

      {/* ---- Unimplemented (disabled, not faked) ------------------------ */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>More (coming later)</div>
        <div className={styles.btnGrid}>
          {UNIMPLEMENTED_OPS.map((name) => (
            <button key={name} className="btn" disabled title="Coming in a later phase">
              {capitalize(name)}
            </button>
          ))}
        </div>
      </div>

      <div className="divider" />

      {/* ---- Edge flags ------------------------------------------------- */}
      <div className={styles.section}>
        <div className={styles.sectionLabel}>Edge Flags</div>
        <div className={styles.sliderRow}>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={crease}
            disabled={!isEdge || !hasEdges}
            onChange={(e) => {
              const v = Number(e.target.value);
              setCrease(v);
              setEdgeFlag('crease', v);
            }}
            title={isEdge ? 'Edge crease weight' : 'Crease requires selected edges'}
          />
          <span className={styles.sliderVal}>{crease.toFixed(2)}</span>
        </div>
        <div className={`${styles.btnGrid} ${styles.two}`} style={{ marginBottom: 6 }}>
          <button
            className="btn"
            disabled={!isEdge || !hasEdges}
            onClick={() => setEdgeFlag('sharp', true)}
          >
            Mark Sharp
          </button>
          <button
            className="btn"
            disabled={!isEdge || !hasEdges}
            onClick={() => setEdgeFlag('sharp', false)}
          >
            Clear Sharp
          </button>
          <button
            className="btn"
            disabled={!isEdge || !hasEdges}
            onClick={() => setEdgeFlag('seam', true)}
          >
            Mark Seam
          </button>
          <button
            className="btn"
            disabled={!isEdge || !hasEdges}
            onClick={() => setEdgeFlag('seam', false)}
          >
            Clear Seam
          </button>
        </div>
      </div>

      <div className="divider" />

      {/* ---- Mesh analysis ---------------------------------------------- */}
      <AnalysisSection topology={topology} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mesh analysis report
// ---------------------------------------------------------------------------

function AnalysisSection({ topology }: { topology: EditableMeshData | null }) {
  const [report, setReport] = useState<MeshDiagnostics | null>(null);

  const runAnalysis = () => {
    if (!topology) {
      setReport(null);
      return;
    }
    setReport(analyzeMesh(topology));
  };

  return (
    <div className={styles.section}>
      <div className={styles.sectionLabel}>Mesh Analysis</div>
      <div className="row" style={{ justifyContent: 'flex-start' }}>
        <button className="btn" disabled={!topology} onClick={runAnalysis} title="Analyze active topology">
          Analyze
        </button>
      </div>
      {report ? (
        <div className={styles.report}>
          <ReportRow label="Vertices" value={report.vertices} />
          <ReportRow label="Faces" value={report.faces} />
          <ReportRow label="Triangles" value={report.triangles} />
          <ReportRow label="Quads" value={report.quads} />
          <ReportRow label="N-gons" value={report.ngons} warnIf />
          <ReportRow label="Non-manifold edges" value={report.nonManifoldEdges.length} warnIf />
          <ReportRow label="Boundary edges" value={report.boundaryEdges.length} warnIf />
          <ReportRow label="Isolated vertices" value={report.isolatedVertices.length} warnIf />
          <ReportRow label="Inconsistent edges" value={report.inconsistentEdges.length} warnIf />
          <ReportRow label="Degenerate faces" value={report.degenerateFaces.length} warnIf />
        </div>
      ) : null}
    </div>
  );
}

function ReportRow({
  label,
  value,
  warnIf = false,
}: {
  label: string;
  value: number;
  warnIf?: boolean;
}) {
  const warn = warnIf && value > 0;
  return (
    <div className={styles.reportRow}>
      <span>{label}</span>
      <b className={warn ? styles.warnValue : undefined}>{value}</b>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  if (Number.isNaN(v)) return lo;
  return Math.min(hi, Math.max(lo, v));
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
