// ---------------------------------------------------------------------------
// Non-destructive modifier stack.
//
// A modifier instance is a pure, serializable description. Evaluation lives in
// the editor layer (ModifierEvaluator) and produces a derived render geometry
// from the node's source GeometryAsset, top of stack last. Each modifier is
// independently recomputable so the evaluator can cache intermediate results
// and only recompute from the first dirty modifier downward.
// ---------------------------------------------------------------------------

export type ModifierKind =
  | 'mirror'
  | 'array'
  | 'solidify'
  | 'subdivision'
  | 'decimate'
  | 'weld'
  | 'smooth'
  | 'boolean'
  | 'displace'
  | 'triangulate'
  | 'weightedNormals';

export interface ModifierInstance {
  id: string;
  kind: ModifierKind;
  name: string;
  enabled: boolean;
  /** Show effect in the viewport (vs. render only). */
  showInViewport: boolean;
  /** Collapsed state in the inspector UI. */
  collapsed: boolean;
  /** Kind-specific parameters; validated by the modifier's descriptor. */
  params: Record<string, unknown>;
}

/** Static metadata describing a modifier kind and its default parameters. */
export interface ModifierDescriptor {
  kind: ModifierKind;
  label: string;
  defaults: Record<string, unknown>;
}

export const MODIFIER_DESCRIPTORS: Record<ModifierKind, ModifierDescriptor> = {
  mirror: { kind: 'mirror', label: 'Mirror', defaults: { axis: 'x', merge: true, mergeThreshold: 0.001 } },
  array: { kind: 'array', label: 'Array', defaults: { count: 3, offset: [1, 0, 0] } },
  solidify: { kind: 'solidify', label: 'Solidify', defaults: { thickness: 0.05, offset: -1 } },
  subdivision: { kind: 'subdivision', label: 'Subdivision Surface', defaults: { levels: 1 } },
  decimate: { kind: 'decimate', label: 'Decimate', defaults: { ratio: 0.5 } },
  weld: { kind: 'weld', label: 'Weld', defaults: { distance: 0.001 } },
  smooth: { kind: 'smooth', label: 'Smooth', defaults: { factor: 0.5, iterations: 1 } },
  boolean: { kind: 'boolean', label: 'Boolean', defaults: { operation: 'difference', operandNodeId: null } },
  displace: { kind: 'displace', label: 'Displace', defaults: { strength: 0.1, textureId: null } },
  triangulate: { kind: 'triangulate', label: 'Triangulate', defaults: {} },
  weightedNormals: { kind: 'weightedNormals', label: 'Weighted Normals', defaults: {} },
};
