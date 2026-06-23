// ---------------------------------------------------------------------------
// CameraRig — the free "viewport" camera + orbit navigation.
//
// Ports the legacy viewer's perspective/orthographic swap and auto-fit framing
// into a reusable controller. Scene "camera nodes" (authored cameras) are a
// separate concept handled by the synchronizer; this rig is the user's
// navigation camera, like Blender's viewport camera.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Bounds } from '@domain/math';

export type Projection = 'perspective' | 'orthographic';

export class CameraRig {
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  controls: OrbitControls;
  projection: Projection = 'perspective';

  constructor(
    private dom: HTMLElement,
    private width: number,
    private height: number,
  ) {
    this.camera = this.makePerspective();
    this.controls = new OrbitControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
  }

  private makePerspective(): THREE.PerspectiveCamera {
    const c = new THREE.PerspectiveCamera(50, this.width / this.height, 0.01, 1_000_000);
    c.position.set(4, 3, 6);
    return c;
  }

  private makeOrtho(): THREE.OrthographicCamera {
    const aspect = this.width / this.height;
    const d = 5;
    const c = new THREE.OrthographicCamera(-d * aspect, d * aspect, d, -d, 0.01, 1_000_000);
    c.position.set(4, 3, 6);
    return c;
  }

  setProjection(projection: Projection): void {
    if (projection === this.projection) return;
    const pos = this.camera.position.clone();
    const tgt = this.controls.target.clone();
    this.projection = projection;
    this.camera = projection === 'orthographic' ? this.makeOrtho() : this.makePerspective();
    this.camera.position.copy(pos);
    this.controls.dispose();
    this.controls = new OrbitControls(this.camera, this.dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.copy(tgt);
    this.controls.update();
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    const aspect = width / height;
    if (this.camera instanceof THREE.PerspectiveCamera) {
      this.camera.aspect = aspect;
    } else {
      const d = this.camera.top;
      this.camera.left = -d * aspect;
      this.camera.right = d * aspect;
    }
    this.camera.updateProjectionMatrix();
  }

  /** Fit the camera to a world-space bounds (auto-frame). */
  frameBounds(bounds: Bounds): void {
    const min = new THREE.Vector3(...bounds.min);
    const max = new THREE.Vector3(...bounds.max);
    const center = min.clone().add(max).multiplyScalar(0.5);
    const size = max.clone().sub(min);
    const maxDim = Math.max(size.x, size.y, size.z) || 1;

    const cam = this.camera;
    if (cam instanceof THREE.PerspectiveCamera) {
      const fitDist = maxDim / (2 * Math.tan((cam.fov * Math.PI) / 360));
      const dist = fitDist * 1.6;
      cam.position.set(
        center.x + dist * 0.7,
        center.y + dist * 0.55,
        center.z + dist,
      );
      cam.near = Math.max(maxDim / 1000, 0.001);
      cam.far = maxDim * 1000;
    } else {
      const dist = maxDim * 1.4;
      cam.position.set(center.x + dist * 0.7, center.y + dist * 0.55, center.z + dist);
      const aspect = this.width / this.height;
      const d = maxDim * 0.8;
      cam.left = -d * aspect; cam.right = d * aspect;
      cam.top = d; cam.bottom = -d;
      cam.near = -maxDim * 1000; cam.far = maxDim * 1000;
    }
    cam.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.controls.maxDistance = maxDim * 50;
    this.controls.update();
  }

  update(): void {
    this.controls.update();
  }

  dispose(): void {
    this.controls.dispose();
  }
}
