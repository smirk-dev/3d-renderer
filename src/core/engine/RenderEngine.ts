// ---------------------------------------------------------------------------
// RenderEngine — the imperative rendering core.
//
// Owns the WebGLRenderer, THREE.Scene, camera rig, lighting, helpers, content
// group, and the render loop. It is intentionally framework-agnostic (no React,
// no Zustand): the UI mounts it into a DOM node and drives it through this API,
// while the SceneSynchronizer populates `contentGroup` from the domain model.
//
// Ported from the legacy single-file viewer (renderer setup, tone mapping,
// grid/axes, auto-fit framing, screenshot) and restructured for extension.
// ---------------------------------------------------------------------------

import * as THREE from 'three';
import { CameraRig, type Projection } from './CameraRig';
import { Lighting } from './Lighting';
import { RenderCache } from './RenderCache';
import type { Bounds } from '@domain/math';
import type { ToneMapping } from '@domain/render';

const TONE_MAP: Record<ToneMapping, THREE.ToneMapping> = {
  none: THREE.NoToneMapping,
  linear: THREE.LinearToneMapping,
  aces: THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping,
  reinhard: THREE.ReinhardToneMapping,
};

export interface FrameInfo {
  /** Seconds since last frame. */
  delta: number;
  elapsed: number;
}

export interface EngineStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export class RenderEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  /** All authored node objects live under here (managed by the synchronizer). */
  readonly contentGroup = new THREE.Group();
  readonly rig: CameraRig;
  readonly lighting = new Lighting();
  readonly cache = new RenderCache();

  private grid: THREE.GridHelper;
  private axes: THREE.AxesHelper;
  private clock = new THREE.Clock();
  private raf = 0;
  private resizeObserver: ResizeObserver;
  private frameCbs = new Set<(info: FrameInfo) => void>();
  private fpsFrames = 0;
  private fpsLast = 0;
  private fpsValue = 0;
  private disposed = false;

  constructor(private container: HTMLElement) {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';

    this.scene.background = new THREE.Color('#0d1117');
    this.scene.add(this.lighting.group);
    this.scene.add(this.contentGroup);

    this.grid = new THREE.GridHelper(20, 20, 0x444c56, 0x21262d);
    this.axes = new THREE.AxesHelper(3);
    this.axes.visible = false;
    this.scene.add(this.grid, this.axes);

    this.rig = new CameraRig(this.renderer.domElement, width, height);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.fpsLast = performance.now();
    this.start();
  }

  // ---- render loop --------------------------------------------------------
  private start(): void {
    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const delta = this.clock.getDelta();
      const elapsed = this.clock.elapsedTime;
      for (const cb of this.frameCbs) cb({ delta, elapsed });
      this.rig.update();
      this.renderer.render(this.scene, this.rig.camera);
      this.tickFps();
    };
    this.raf = requestAnimationFrame(loop);
  }

  private tickFps(): void {
    this.fpsFrames++;
    const now = performance.now();
    if (now - this.fpsLast >= 1000) {
      this.fpsValue = this.fpsFrames;
      this.fpsFrames = 0;
      this.fpsLast = now;
    }
  }

  /** Register a per-frame callback (animation mixer, gizmo, etc). */
  onFrame(cb: (info: FrameInfo) => void): () => void {
    this.frameCbs.add(cb);
    return () => this.frameCbs.delete(cb);
  }

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.rig.resize(w, h);
    this.renderer.setSize(w, h);
  }

  // ---- world / appearance -------------------------------------------------
  setBackground(color: THREE.ColorRepresentation): void {
    if (this.scene.background instanceof THREE.Color) this.scene.background.set(color);
    else this.scene.background = new THREE.Color(color);
  }
  setEnvironment(tex: THREE.Texture | null, showBackground: boolean): void {
    this.scene.environment = tex;
    if (tex && showBackground) this.scene.background = tex;
  }
  setToneMapping(mode: ToneMapping): void {
    this.renderer.toneMapping = TONE_MAP[mode];
  }
  setExposure(value: number): void {
    this.renderer.toneMappingExposure = value;
  }
  setProjection(projection: Projection): void {
    this.rig.setProjection(projection);
  }

  // ---- helpers ------------------------------------------------------------
  setGridVisible(v: boolean): void { this.grid.visible = v; }
  setAxesVisible(v: boolean): void { this.axes.visible = v; }
  setGridScale(maxDim: number): void {
    const size = (maxDim || 5) * 4;
    this.scene.remove(this.grid);
    this.grid.geometry.dispose();
    const visible = this.grid.visible;
    this.grid = new THREE.GridHelper(size, 20, 0x444c56, 0x21262d);
    this.grid.visible = visible;
    this.scene.add(this.grid);
    this.axes.scale.setScalar((maxDim || 3) / 3);
  }

  // ---- framing ------------------------------------------------------------
  contentBounds(): Bounds | null {
    const box = new THREE.Box3().setFromObject(this.contentGroup);
    if (box.isEmpty()) return null;
    return {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    };
  }
  frameContent(): void {
    const b = this.contentBounds();
    if (b) this.rig.frameBounds(b);
  }
  frameBounds(b: Bounds): void { this.rig.frameBounds(b); }

  // ---- picking ------------------------------------------------------------
  /** Raycast from normalized device coords [-1,1]; returns the hit Object3D. */
  raycast(ndcX: number, ndcY: number): THREE.Intersection[] {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.rig.camera);
    return ray.intersectObjects(this.contentGroup.children, true);
  }

  // ---- export -------------------------------------------------------------
  async screenshot(width?: number, height?: number): Promise<Blob> {
    // Optionally render at a higher resolution for export.
    if (width && height) {
      const prevSize = new THREE.Vector2();
      this.renderer.getSize(prevSize);
      this.renderer.setSize(width, height, false);
      this.rig.resize(width, height);
      this.renderer.render(this.scene, this.rig.camera);
      const blob = await this.canvasBlob();
      this.renderer.setSize(prevSize.x, prevSize.y, false);
      this.rig.resize(prevSize.x, prevSize.y);
      return blob;
    }
    this.renderer.render(this.scene, this.rig.camera);
    return this.canvasBlob();
  }
  private canvasBlob(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      this.renderer.domElement.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))));
    });
  }

  // ---- stats --------------------------------------------------------------
  getStats(): EngineStats {
    const info = this.renderer.info;
    const c = this.cache.stats();
    return {
      fps: this.fpsValue,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: c.geometries,
      textures: c.textures,
    };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.frameCbs.clear();
    this.rig.dispose();
    this.lighting.dispose();
    this.cache.disposeAll();
    this.grid.geometry.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
