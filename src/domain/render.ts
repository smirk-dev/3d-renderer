// ---------------------------------------------------------------------------
// World, environment, and render settings.
// ---------------------------------------------------------------------------

import type { ColorRGB } from './math';
import type { TextureId } from './ids';

export type ToneMapping = 'none' | 'linear' | 'aces' | 'agx' | 'reinhard';
export type ShadingMode = 'solid' | 'wireframe' | 'material' | 'rendered';
export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';

export interface WorldSettings {
  /** Solid viewport/background color (linear). */
  backgroundColor: ColorRGB;
  /** Environment lighting (HDRI / equirect) texture, if any. */
  environmentTextureId: TextureId | null;
  environmentIntensity: number;
  /** Show the environment as the background vs. only using it for lighting. */
  showEnvironmentBackground: boolean;
  ambientIntensity: number;
}

export function defaultWorldSettings(): WorldSettings {
  return {
    backgroundColor: [0.05, 0.067, 0.09],
    environmentTextureId: null,
    environmentIntensity: 1,
    showEnvironmentBackground: false,
    ambientIntensity: 0.25,
  };
}

export interface RenderSettings {
  shadingMode: ShadingMode;
  toneMapping: ToneMapping;
  exposure: number;
  shadowQuality: ShadowQuality;
  /** Output resolution for export renders / screenshots. */
  outputWidth: number;
  outputHeight: number;
  /** Supersampling multiplier for high-res still export. */
  samples: number;
  transparentBackground: boolean;
}

export function defaultRenderSettings(): RenderSettings {
  return {
    shadingMode: 'material',
    toneMapping: 'aces',
    exposure: 1,
    shadowQuality: 'medium',
    outputWidth: 1920,
    outputHeight: 1080,
    samples: 1,
    transparentBackground: false,
  };
}
