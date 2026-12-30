export type GpuTier = 'software' | 'low' | 'mid' | 'high';

export interface GpuInfo {
  tier: GpuTier;
  software: boolean;
  renderer: string;
  vendor: string;
  maxTextureSize: number;
}

export interface GpuClassificationHints {
  maxTextureSize?: number;
  mobile?: boolean;
  deviceMemoryGb?: number;
}

export interface PerformanceSnapshot {
  fps: number;
  frameMs: number;
  scale: number;
  baseRatio: number;
  effectiveRatio: number;
  tier: GpuTier;
  renderer: string;
  autoScale: boolean;
}

export interface ScalerOptions {
  enabled: boolean;
  minScale: number;
  maxScale: number;
  step: number;
  targetMs: number;
  cooldownSec: number;
  warmupSec: number;
}

const SOFTWARE_RE = /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i;
const HIGH_GPU_RE =
  /nvidia|geforce|\brtx\b|\bgtx\b|quadro|radeon (rx|pro)|apple m[1-9]|apple gpu|intel arc|adreno [789]\d\d|mali-g[789]|immortalis/i;
const LOW_GPU_RE =
  /intel.*(hd graphics|uhd graphics|iris|atom)|mali-[gt]?[3-6]|adreno [3-6]\d\d|powervr|vivante|apple a[0-9]/i;

/** Classifies a WebGL renderer string into a coarse capability tier. */
export function classifyGpu(renderer: string, hints: GpuClassificationHints = {}): GpuTier {
  const name = String(renderer || '');
  if (SOFTWARE_RE.test(name)) return 'software';
  if (HIGH_GPU_RE.test(name)) return 'high';
  if (LOW_GPU_RE.test(name)) return 'low';
  if (hints.maxTextureSize !== undefined && hints.maxTextureSize < 8192) return 'low';
  if (hints.mobile && (hints.deviceMemoryGb ?? 8) <= 3) return 'low';
  return 'mid';
}

/**
 * Probes WebGL once for the unmasked GPU name and returns a stable tier.
 * Falls back to `software` when no context is available.
 */
export function detectGpuInfo(): GpuInfo {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) {
      return { tier: 'software', software: true, renderer: 'No WebGL', vendor: '', maxTextureSize: 0 };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(
      gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || gl.getParameter(gl.RENDERER) || ''
    );
    const vendor = String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '' : '');
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const nav = navigator as Navigator & { deviceMemory?: number };
    const tier = classifyGpu(renderer, {
      maxTextureSize,
      mobile: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent),
      deviceMemoryGb: nav.deviceMemory,
    });
    return { tier, software: tier === 'software', renderer, vendor, maxTextureSize };
  } catch {
    return { tier: 'software', software: true, renderer: 'Unknown', vendor: '', maxTextureSize: 0 };
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Hysteresis-driven render-scale controller. Measures real frame time (unclamped) and steps
 * resolution down when frames are slow, back up when there is headroom, with a cooldown so
 * framebuffer reallocations never thrash. Pure logic, no WebGL dependency.
 */
export class ResolutionScaler {
  private options: ScalerOptions;
  private emaMs = 0;
  private elapsedSec = 0;
  private sinceAdjustSec = 0;
  private scale: number;

  constructor(options: Partial<ScalerOptions> = {}) {
    this.options = {
      enabled: true,
      minScale: 0.55,
      maxScale: 1,
      step: 0.1,
      targetMs: 17.5,
      cooldownSec: 1.5,
      warmupSec: 2,
      ...options,
    };
    this.scale = round2(Math.min(this.options.maxScale, Math.max(this.options.minScale, 1)));
  }

  public configure(next: Partial<ScalerOptions>): void {
    this.options = { ...this.options, ...next };
    this.scale = round2(Math.min(this.options.maxScale, Math.max(this.options.minScale, this.scale)));
  }

  public reset(): void {
    this.elapsedSec = 0;
    this.sinceAdjustSec = 0;
    this.emaMs = 0;
  }

  /** Feeds one measured frame time in ms; returns true when the render scale changed. */
  public update(frameMs: number): boolean {
    const dt = Math.min(500, Math.max(1, frameMs));
    this.emaMs = this.emaMs === 0 ? dt : this.emaMs * 0.88 + dt * 0.12;
    this.elapsedSec += dt / 1000;
    this.sinceAdjustSec += dt / 1000;
    const { enabled, minScale, maxScale, step, targetMs, cooldownSec, warmupSec } = this.options;
    if (!enabled || this.elapsedSec < warmupSec || this.sinceAdjustSec < cooldownSec) return false;

    let next = this.scale;
    if (this.emaMs > targetMs * 1.2) {
      next = round2(Math.max(minScale, this.scale - step));
    } else if (this.emaMs < targetMs * 0.72) {
      next = round2(Math.min(maxScale, this.scale + step));
    }
    if (next === this.scale) return false;
    this.scale = next;
    this.emaMs = dt;
    this.sinceAdjustSec = 0;
    return true;
  }

  public getScale(): number {
    return this.scale;
  }

  public getFps(): number {
    return this.emaMs > 0 ? Math.round(1000 / this.emaMs) : 0;
  }

  public getFrameMs(): number {
    return Math.round(this.emaMs * 10) / 10;
  }

  public getOptions(): Readonly<ScalerOptions> {
    return this.options;
  }
}
