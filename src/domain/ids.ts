// ---------------------------------------------------------------------------
// Branded identifier types + generation.
//
// Branding gives us compile-time safety so a NodeId can never be passed where
// an AssetId is expected, while remaining plain strings at runtime (cheap,
// serializable, debuggable).
// ---------------------------------------------------------------------------

declare const brand: unique symbol;
type Branded<T, B> = T & { readonly [brand]: B };

export type NodeId = Branded<string, 'NodeId'>;
export type AssetId = Branded<string, 'AssetId'>;
export type CollectionId = Branded<string, 'CollectionId'>;
export type MaterialId = Branded<string, 'MaterialId'>;
export type TextureId = Branded<string, 'TextureId'>;
export type ClipId = Branded<string, 'ClipId'>;
export type TrackId = Branded<string, 'TrackId'>;

function rand(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID().slice(0, 8);
  }
  // Fallback for non-secure contexts.
  return Math.random().toString(36).slice(2, 10);
}

function gen<T extends string>(prefix: string): T {
  return `${prefix}_${rand()}` as T;
}

export const newNodeId = () => gen<NodeId>('nd');
export const newAssetId = () => gen<AssetId>('as');
export const newCollectionId = () => gen<CollectionId>('co');
export const newMaterialId = () => gen<MaterialId>('mt');
export const newTextureId = () => gen<TextureId>('tx');
export const newClipId = () => gen<ClipId>('cl');
export const newTrackId = () => gen<TrackId>('tk');

/** Cast a raw string (e.g. from a loaded project file) to a typed id. */
export const asNodeId = (s: string) => s as NodeId;
export const asAssetId = (s: string) => s as AssetId;
export const asCollectionId = (s: string) => s as CollectionId;
export const asMaterialId = (s: string) => s as MaterialId;
