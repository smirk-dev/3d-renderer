// ---------------------------------------------------------------------------
// Lighting rig.
//
// Two sources of light coexist:
//   1. Authored scene lights (light nodes) managed by the SceneSynchronizer.
//   2. A built-in "studio" 3-point rig that preserves the legacy viewer's look
//      so imported models are always lit even before the user adds lights.
//
// The studio rig auto-disables itself when the scene contains authored lights,
// matching the intuition that adding a light "takes over" the scene.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import type { WorldSettings } from '@domain/render';

export class Lighting {
  readonly group = new THREE.Group();
  private hemi: THREE.HemisphereLight;
  private key: THREE.DirectionalLight;
  private fill: THREE.DirectionalLight;
  private ambient: THREE.AmbientLight;

  constructor() {
    this.group.name = '__studio_lights';
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444455, 0.9);
    this.key = new THREE.DirectionalLight(0xffffff, 1.1);
    this.key.position.set(5, 10, 7.5);
    this.fill = new THREE.DirectionalLight(0xffffff, 0.5);
    this.fill.position.set(-6, 4, -5);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.25);
    this.group.add(this.hemi, this.key, this.fill, this.ambient);
  }

  /** Enable studio rig only when no authored lights exist. */
  setStudioEnabled(enabled: boolean): void {
    this.group.visible = enabled;
  }

  /** Scale the studio rig to the model so big/small imports stay lit nicely. */
  scaleToModel(maxDim: number): void {
    const m = maxDim || 1;
    this.key.position.set(m * 5, m * 10, m * 7);
    this.fill.position.set(-m * 6, m * 4, -m * 5);
  }

  applyWorld(world: WorldSettings, intensityScale = 1): void {
    this.ambient.intensity = world.ambientIntensity * intensityScale;
  }

  /** Legacy "light intensity" slider equivalent. */
  setMasterIntensity(v: number): void {
    this.key.intensity = v;
    this.hemi.intensity = v * 0.8;
    this.fill.intensity = v * 0.45;
  }

  dispose(): void {
    this.hemi.dispose();
    this.key.dispose();
    this.fill.dispose();
    this.ambient.dispose();
  }
}
