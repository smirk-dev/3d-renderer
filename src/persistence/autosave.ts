// ---------------------------------------------------------------------------
// autosave — periodic crash-recovery snapshots persisted to IndexedDB.
//
// Role: protect against tab crashes / accidental reloads by writing the current
// project to a local IndexedDB store on an interval. Recovery snapshots are full
// .u3dproj blobs (scene + packed geometry), so recover() can rehydrate the cache
// exactly like opening a saved file. We keep the last N snapshots and prune the
// rest, keyed by timestamp.
//
// Tradeoff: IndexedDB (not localStorage) because snapshots are binary Blobs that
// can be megabytes — well past localStorage's ~5MB string quota — and IndexedDB
// stores Blobs natively without base64 bloat. We hand-roll a tiny promise
// wrapper rather than add a dependency. Saves are guarded so a slow serialize
// can never overlap with the next tick.
// ---------------------------------------------------------------------------

import type { SceneDocument } from '@domain';
import type { RenderCache } from '@core/engine/RenderCache';
import { saveProjectBlob, loadProjectBlob } from './ProjectFormat';

const DB_NAME = 'u3d-autosave';
const DB_VERSION = 1;
const STORE = 'snapshots';
const MAX_SNAPSHOTS = 5;

interface SnapshotRecord {
  key: string;
  name: string;
  modified: number;
  blob: Blob;
}

export interface RecoveryEntry {
  key: string;
  name: string;
  modified: number;
}

export class AutosaveManager {
  private timer: ReturnType<typeof setInterval> | null = null;
  private saving = false;

  constructor(
    private getScene: () => SceneDocument,
    private getCache: () => RenderCache,
  ) {}

  /** Begin autosaving every `intervalSec` seconds. Restarting resets the timer. */
  start(intervalSec: number): void {
    this.stop();
    const ms = Math.max(1, intervalSec) * 1000;
    this.timer = setInterval(() => {
      void this.snapshot();
    }, ms);
  }

  /** Stop the autosave interval (does not delete existing snapshots). */
  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Write one snapshot now. Guards against overlap: if a previous serialize is
   * still running, this tick is skipped. Returns the new snapshot key, or null
   * if skipped/failed.
   */
  async snapshot(): Promise<string | null> {
    if (this.saving) return null;
    this.saving = true;
    try {
      const scene = this.getScene();
      const blob = await saveProjectBlob(scene, this.getCache());
      const modified = Date.now();
      const key = `auto-${modified}`;
      const record: SnapshotRecord = {
        key,
        name: scene.metadata?.name ?? 'Untitled',
        modified,
        blob,
      };
      await put(record);
      await this.prune();
      return key;
    } catch (err) {
      console.warn('AutosaveManager: snapshot failed', err);
      return null;
    } finally {
      this.saving = false;
    }
  }

  /** List recovery snapshots, newest first (metadata only — no blob payload). */
  async listRecovery(): Promise<RecoveryEntry[]> {
    const records = await getAll();
    return records
      .map((r) => ({ key: r.key, name: r.name, modified: r.modified }))
      .sort((a, b) => b.modified - a.modified);
  }

  /**
   * Rehydrate a snapshot into a SceneDocument, rebuilding geometry/materials in
   * the current cache. Returns null if the key is missing or unreadable.
   */
  async recover(key: string): Promise<SceneDocument | null> {
    const record = await get(key);
    if (!record) return null;
    try {
      return await loadProjectBlob(record.blob, this.getCache());
    } catch (err) {
      console.warn(`AutosaveManager: recover '${key}' failed`, err);
      return null;
    }
  }

  /** Delete a single snapshot by key. */
  async clear(key: string): Promise<void> {
    await del(key);
  }

  /** Keep only the most recent MAX_SNAPSHOTS, deleting older ones. */
  private async prune(): Promise<void> {
    const entries = await this.listRecovery();
    const stale = entries.slice(MAX_SNAPSHOTS);
    for (const e of stale) await del(e.key);
  }
}

// ---- minimal IndexedDB promise wrapper -------------------------------------

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in this environment'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = fn(tx.objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    });
  } finally {
    db.close();
  }
}

function put(record: SnapshotRecord): Promise<IDBValidKey> {
  return withStore('readwrite', (s) => s.put(record));
}

function get(key: string): Promise<SnapshotRecord | undefined> {
  return withStore<SnapshotRecord | undefined>('readonly', (s) => s.get(key));
}

function getAll(): Promise<SnapshotRecord[]> {
  return withStore<SnapshotRecord[]>('readonly', (s) => s.getAll());
}

function del(key: string): Promise<undefined> {
  return withStore<undefined>('readwrite', (s) => s.delete(key));
}
