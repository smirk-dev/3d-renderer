// ---------------------------------------------------------------------------
// Persistence barrel — the public surface of the project save/load/export layer.
//
// Import from '@persistence' rather than reaching into individual modules. This
// keeps the native .u3dproj format, autosave/recovery, interchange exporters,
// and schema migrations behind one stable entry point.
// ---------------------------------------------------------------------------

export { PROJECT_SCHEMA_VERSION, migrate } from './migrations';

export type { U3DProject } from './ProjectFormat';
export { saveProjectBlob, loadProjectBlob } from './ProjectFormat';

export type { BufferEntry } from './BufferStore';
export { packGeometryBuffers, rebuildGeometries } from './BufferStore';

export type { ExportFormat, ExportResult } from './exporters';
export { exportScene } from './exporters';

export type { RecoveryEntry } from './autosave';
export { AutosaveManager } from './autosave';
