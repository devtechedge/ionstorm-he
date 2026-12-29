import { createSeededRng } from './rng';
import type { MissionId } from './types';

/**
 * Deterministic terrain model shared by the renderer (mesh + ocean shallows) and the
 * simulation (ground collision, AI terrain avoidance). Pure math, no three.js.
 *
 * Layout: the combat arena (radius 3400 m around the origin) is open sea with a handful of
 * low islands (never above ARENA_MAX_TERRAIN_HEIGHT so AI flight floors stay valid), and the
 * mainland mountain ranges only begin beyond ARENA_CLEAR_RADIUS.
 */

export const ARENA_CLEAR_RADIUS = 3900;
export const ARENA_MAX_TERRAIN_HEIGHT = 150;

export interface TerrainIsland {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface TerrainSpec {
  seed: number;
  seaLevel: number;
  gridN: number;
  halfExtent: number;
  warp: number;
  centerX: number;
  centerZ: number;
  landDirX: number;
  landDirZ: number;
  maxPeak: number;
  islands: TerrainIsland[];
}

export interface TerrainData {
  spec: TerrainSpec;
  n: number;
  heights: Float32Array;
  xs: Float32Array;
  zs: Float32Array;
  minHeight: number;
  maxHeight: number;
  /** Bilinear height on the rendered grid (matches the mesh surface). */
  sampleHeight: (x: number, z: number) => number;
  /** Analytic height (used only to build the grid). */
  rawHeight: (x: number, z: number) => number;
}

function hash2(ix: number, iz: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, z: number, seed: number, octaves: number): number {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x, z, seed + o * 101);
    norm += amp;
    x = x * 2.03 + 19.1;
    z = z * 2.03 - 7.7;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Ridged multifractal (sharp crests, 0..1). */
export function ridged(x: number, z: number, seed: number, octaves: number): number {
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  let prev = 1;
  for (let o = 0; o < octaves; o++) {
    let n = 1 - Math.abs(2 * valueNoise(x, z, seed + o * 131) - 1);
    n *= n;
    sum += n * amp * prev;
    norm += amp;
    prev = Math.min(1, n * 1.6);
    x = x * 2.07 + 5.3;
    z = z * 2.07 - 11.9;
    amp *= 0.5;
  }
  return sum / norm;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Height above the sea surface (negative = sea floor). */
export function terrainHeightAboveSea(x: number, z: number, spec: TerrainSpec): number {
  const s = spec.seed;
  const floor = -52 + 36 * fbm(x * 0.00085, z * 0.00085, s + 71, 3);
  let h = floor;

  for (let i = 0; i < spec.islands.length; i++) {
    const isl = spec.islands[i];
    const d = Math.hypot(x - isl.x, z - isl.z);
    if (d >= isl.radius) continue;
    const shape = smoothstep(isl.radius, isl.radius * 0.18, d);
    const rough = 0.7 + 0.6 * fbm(x * 0.0075, z * 0.0075, s + 51 + i * 17, 3);
    const ih = isl.height * shape * rough - 16 * (1 - shape);
    if (ih > h) h = ih;
  }

  const r = Math.hypot(x, z);
  const ring = smoothstep(ARENA_CLEAR_RADIUS, ARENA_CLEAR_RADIUS + 1900, r);
  if (ring > 0) {
    const dirW = 0.62 + 0.38 * ((x * spec.landDirX + z * spec.landDirZ) / Math.max(r, 1));
    const coast = fbm(x * 0.00019, z * 0.00019, s + 11, 3);
    const landMask = smoothstep(0.34, 0.62, ring * dirW * (0.6 + 0.85 * coast));
    if (landMask > 0) {
      const m = ridged(x * 0.00038, z * 0.00038, s + 23, 5);
      const detail = fbm(x * 0.0019, z * 0.0019, s + 37, 4);
      const inland = 0.35 + 0.65 * smoothstep(0.2, 0.9, landMask);
      const land = 6 + spec.maxPeak * Math.pow(m, 1.55) * inland + detail * 55 * landMask;
      h = floor + (land - floor) * landMask;
    }
  }
  return h;
}

function makeIslands(
  rng: () => number,
  count: number,
  minR: number,
  maxR: number,
  minRadius: number,
  maxRadius: number
): TerrainIsland[] {
  const out: TerrainIsland[] = [];
  for (let i = 0; i < count; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = minR + rng() * (maxR - minR);
    const radius = minRadius + rng() * (maxRadius - minRadius);
    out.push({
      x: Math.cos(ang) * dist,
      z: Math.sin(ang) * dist - 350,
      radius,
      height: 42 + rng() * 68,
    });
  }
  return out;
}

export function createTerrainSpec(missionId: MissionId, seed: number): TerrainSpec {
  const rng = createSeededRng(seed ^ 0x7e44a1);
  const base: TerrainSpec = {
    seed,
    seaLevel: 0,
    gridN: 448,
    halfExtent: 15000,
    warp: 1.6,
    centerX: 0,
    centerZ: -300,
    landDirX: 0,
    landDirZ: -1,
    maxPeak: 1200,
    islands: [],
  };
  switch (missionId) {
    case 'redline':
      return { ...base, landDirX: 0.18, landDirZ: -0.98, maxPeak: 1300, islands: makeIslands(rng, 6, 520, 2600, 150, 420) };
    case 'cloudbreak':
      return { ...base, landDirX: -0.82, landDirZ: -0.57, maxPeak: 980, islands: makeIslands(rng, 5, 600, 2500, 170, 460) };
    case 'ion_divide':
      return { ...base, landDirX: 0.72, landDirZ: 0.69, maxPeak: 1050, islands: makeIslands(rng, 11, 420, 2900, 90, 250) };
    case 'black_zenith':
      return { ...base, seaLevel: -1800, landDirX: 0.3, landDirZ: -0.95, maxPeak: 1500, islands: [] };
    case 'gauntlet':
      return { ...base, landDirX: -0.4, landDirZ: 0.92, maxPeak: 1100, islands: makeIslands(rng, 9, 480, 2800, 110, 300) };
    default:
      return { ...base, islands: makeIslands(rng, 5, 520, 2600, 150, 400) };
  }
}

export function buildTerrainData(spec: TerrainSpec): TerrainData {
  const n = spec.gridN;
  const heights = new Float32Array(n * n);
  const xs = new Float32Array(n);
  const zs = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = -1 + (2 * i) / (n - 1);
    const w = Math.sign(u) * Math.pow(Math.abs(u), spec.warp) * spec.halfExtent;
    xs[i] = spec.centerX + w;
    zs[i] = spec.centerZ + w;
  }
  let minHeight = Infinity;
  let maxHeight = -Infinity;
  for (let j = 0; j < n; j++) {
    const z = zs[j];
    for (let i = 0; i < n; i++) {
      const h = spec.seaLevel + terrainHeightAboveSea(xs[i], z, spec);
      heights[j * n + i] = h;
      if (h < minHeight) minHeight = h;
      if (h > maxHeight) maxHeight = h;
    }
  }

  const invWarp = 1 / spec.warp;
  const sampleHeight = (x: number, z: number): number => {
    const dx = x - spec.centerX;
    const dz = z - spec.centerZ;
    const u = Math.sign(dx) * Math.pow(Math.min(1, Math.abs(dx) / spec.halfExtent), invWarp);
    const v = Math.sign(dz) * Math.pow(Math.min(1, Math.abs(dz) / spec.halfExtent), invWarp);
    const fi = Math.min(n - 1.001, Math.max(0, ((u + 1) / 2) * (n - 1)));
    const fj = Math.min(n - 1.001, Math.max(0, ((v + 1) / 2) * (n - 1)));
    const i0 = Math.floor(fi);
    const j0 = Math.floor(fj);
    const tx = fi - i0;
    const tz = fj - j0;
    const h00 = heights[j0 * n + i0];
    const h10 = heights[j0 * n + i0 + 1];
    const h01 = heights[(j0 + 1) * n + i0];
    const h11 = heights[(j0 + 1) * n + i0 + 1];
    return h00 + (h10 - h00) * tx + (h01 - h00) * tz + (h00 - h10 - h01 + h11) * tx * tz;
  };

  return {
    spec,
    n,
    heights,
    xs,
    zs,
    minHeight,
    maxHeight,
    sampleHeight,
    rawHeight: (x: number, z: number) => spec.seaLevel + terrainHeightAboveSea(x, z, spec),
  };
}
