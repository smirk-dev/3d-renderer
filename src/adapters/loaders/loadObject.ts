// ---------------------------------------------------------------------------
// Loader registry — ports every format from the legacy single-file viewer.
//
// Each primary file is parsed by the matching three/addons loader, using a
// LoadingManager wired for companion-blob resolution (OBJ+MTL, glTF+bin, etc.).
// The result is normalized to a single THREE.Object3D root plus the embedded
// animation-clip count. Geometry-only formats are wrapped into a Mesh (or, for
// point clouds, a Points) so downstream traversal is uniform; the `renderAs`
// hint tells the domain converter which it is.
//
// Tradeoff: we deliberately do NOT alter materials, recenter, or fit here — that
// stays the domain/synchronizer's job. This module's sole concern is "bytes ->
// THREE scene graph", matching the legacy loadFile() switch one-to-one.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { TDSLoader } from 'three/addons/loaders/TDSLoader.js';
import { VRMLLoader } from 'three/addons/loaders/VRMLLoader.js';
import { VTKLoader } from 'three/addons/loaders/VTKLoader.js';
import { PCDLoader } from 'three/addons/loaders/PCDLoader.js';
import { XYZLoader } from 'three/addons/loaders/XYZLoader.js';
import { AMFLoader } from 'three/addons/loaders/AMFLoader.js';
import { USDZLoader } from 'three/addons/loaders/USDZLoader.js';
import { type BlobMap, findCompanion, makeManager } from './companions';

/** Result of loading one primary file: a root object + embedded clip count. */
export interface LoadedObject {
  root: THREE.Object3D;
  /** Number of embedded animation clips (not played here — Phase 4). */
  clips: number;
}

/**
 * Path the DRACOLoader looks in for its decoder. We vendor the decoder into
 * public/draco at build time (see ImportPipeline header) so glTF/Draco works
 * fully offline. Overridable for tests / fallback to a CDN.
 */
export let DRACO_DECODER_PATH = '/draco/';
export function setDracoDecoderPath(path: string): void {
  DRACO_DECODER_PATH = path;
}

function makeGLTFLoader(manager: THREE.LoadingManager): GLTFLoader {
  const loader = new GLTFLoader(manager);
  const draco = new DRACOLoader(manager);
  draco.setDecoderPath(DRACO_DECODER_PATH);
  loader.setDRACOLoader(draco);
  return loader;
}

/** Wrap a bare BufferGeometry as a named Mesh with no material (assigned later). */
function geometryToMesh(geo: THREE.BufferGeometry, name: string): THREE.Mesh {
  geo.computeVertexNormals?.();
  const mesh = new THREE.Mesh(geo);
  mesh.name = name;
  return mesh;
}

/** Wrap a point-cloud BufferGeometry as a Points object. */
function geometryToPoints(geo: THREE.BufferGeometry, name: string): THREE.Points {
  const hasColor = !!geo.getAttribute('color');
  const mat = new THREE.PointsMaterial({
    size: 0.02,
    sizeAttenuation: true,
    vertexColors: hasColor,
  });
  const points = new THREE.Points(geo, mat);
  points.name = name;
  return points;
}

/**
 * Load one primary file into a THREE root object.
 * @param ext   lowercase extension WITHOUT the dot (e.g. "glb").
 * @param url   object URL of the primary file.
 * @param name  original filename, used to name the produced root.
 * @param blobs companion blob map (textures, .bin, .mtl) for URL resolution.
 */
export async function loadObject(
  ext: string,
  url: string,
  name: string,
  blobs: BlobMap,
): Promise<LoadedObject> {
  const manager = makeManager(blobs);

  switch (ext) {
    case 'stl': {
      const geo = await new STLLoader(manager).loadAsync(url);
      return { root: geometryToMesh(geo, name), clips: 0 };
    }
    case 'ply': {
      const geo = await new PLYLoader(manager).loadAsync(url);
      // A PLY with faces is a mesh; a bare point set is rendered as points.
      const isMesh = !!geo.index || !!geo.getAttribute('normal');
      const root = isMesh ? geometryToMesh(geo, name) : geometryToPoints(geo, name);
      return { root, clips: 0 };
    }
    case 'obj': {
      const objLoader = new OBJLoader(manager);
      const mtlUrl = findCompanion(blobs, '.mtl');
      if (mtlUrl) {
        try {
          const mtl = await new MTLLoader(manager).loadAsync(mtlUrl);
          mtl.preload();
          objLoader.setMaterials(mtl);
        } catch {
          /* missing/broken MTL: fall back to whatever OBJ provides */
        }
      }
      const obj = await objLoader.loadAsync(url);
      obj.name = obj.name || name;
      return { root: obj, clips: 0 };
    }
    case 'gltf':
    case 'glb': {
      const gltf = await makeGLTFLoader(manager).loadAsync(url);
      const root = gltf.scene ?? new THREE.Group();
      root.name = root.name || name;
      return { root, clips: gltf.animations?.length ?? 0 };
    }
    case 'fbx': {
      const obj = await new FBXLoader(manager).loadAsync(url);
      obj.name = obj.name || name;
      return { root: obj, clips: obj.animations?.length ?? 0 };
    }
    case 'dae': {
      const collada = await new ColladaLoader(manager).loadAsync(url);
      const root = collada.scene;
      root.name = root.name || name;
      const clips = (root as THREE.Object3D & { animations?: unknown[] }).animations?.length ?? 0;
      return { root, clips };
    }
    case '3mf': {
      const obj = await new ThreeMFLoader(manager).loadAsync(url);
      obj.name = obj.name || name;
      return { root: obj, clips: 0 };
    }
    case '3ds': {
      const obj = await new TDSLoader(manager).loadAsync(url);
      obj.name = obj.name || name;
      return { root: obj, clips: 0 };
    }
    case 'wrl':
    case 'vrml': {
      const obj = await new VRMLLoader(manager).loadAsync(url);
      obj.name = obj.name || name;
      return { root: obj, clips: 0 };
    }
    case 'vtk': {
      const geo = await new VTKLoader(manager).loadAsync(url);
      return { root: geometryToMesh(geo, name), clips: 0 };
    }
    case 'pcd': {
      const points = await new PCDLoader(manager).loadAsync(url);
      points.name = points.name || name;
      return { root: points, clips: 0 };
    }
    case 'xyz': {
      const geo = await new XYZLoader(manager).loadAsync(url);
      return { root: geometryToPoints(geo, name), clips: 0 };
    }
    case 'amf': {
      const obj = await new AMFLoader(manager).loadAsync(url);
      obj.name = obj.name || name;
      return { root: obj, clips: 0 };
    }
    case 'usdz': {
      const obj = await new USDZLoader(manager).loadAsync(url);
      (obj as THREE.Object3D).name = (obj as THREE.Object3D).name || name;
      return { root: obj as THREE.Object3D, clips: 0 };
    }
    default:
      throw new Error(`Unsupported format: .${ext}`);
  }
}
