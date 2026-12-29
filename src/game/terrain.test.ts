import { describe, expect, test } from 'bun:test';
import { tileableFbm } from './noise';
import {
  ARENA_CLEAR_RADIUS,
  ARENA_MAX_TERRAIN_HEIGHT,
  buildTerrainData,
  createTerrainSpec,
  terrainHeightAboveSea,
} from './terrain';
import type { MissionId } from './types';

const MISSION_IDS: MissionId[] = ['redline', 'cloudbreak', 'ion_divide', 'black_zenith', 'gauntlet'];

describe('terrain model', () => {
  test('is deterministic for a given seed', () => {
    const a = createTerrainSpec('redline', 104729);
    const b = createTerrainSpec('redline', 104729);
    expect(terrainHeightAboveSea(1234, -2100, a)).toBe(terrainHeightAboveSea(1234, -2100, b));
    expect(a.islands).toEqual(b.islands);
  });

  test('keeps every mission arena below the AI flight floor and free of mainland', () => {
    for (const id of MISSION_IDS) {
      const spec = createTerrainSpec(id, 12345 + id.length);
      let maxArena = -Infinity;
      for (let i = 0; i < 700; i++) {
        const ang = (i * 2.399963) % (Math.PI * 2);
        const r = Math.sqrt((i + 0.5) / 700) * 3450;
        const h = terrainHeightAboveSea(Math.cos(ang) * r, Math.sin(ang) * r, spec);
        if (h > maxArena) maxArena = h;
      }
      expect(maxArena).toBeLessThanOrEqual(ARENA_MAX_TERRAIN_HEIGHT);
    }
  });

  test('raises mountains only beyond the arena clear radius', () => {
    const spec = createTerrainSpec('redline', 104729);
    for (let i = 0; i < 200; i++) {
      const ang = i * 0.37;
      const h = terrainHeightAboveSea(Math.cos(ang) * (ARENA_CLEAR_RADIUS - 60), Math.sin(ang) * (ARENA_CLEAR_RADIUS - 60), spec);
      expect(h).toBeLessThan(1);
    }
    let maxFar = -Infinity;
    for (let i = 0; i < 400; i++) {
      const ang = i * 0.61;
      const r = 6500 + (i % 7) * 700;
      const h = terrainHeightAboveSea(Math.cos(ang) * r, Math.sin(ang) * r, spec);
      if (h > maxFar) maxFar = h;
    }
    expect(maxFar).toBeGreaterThan(400);
  });

  test('grid sampling reproduces the analytic height at grid nodes', () => {
    const spec = { ...createTerrainSpec('ion_divide', 512039), gridN: 96 };
    const data = buildTerrainData(spec);
    for (const [i, j] of [
      [10, 10],
      [48, 48],
      [70, 30],
      [90, 80],
    ]) {
      const x = data.xs[i];
      const z = data.zs[j];
      expect(data.sampleHeight(x, z)).toBeCloseTo(data.heights[j * data.n + i], 3);
    }
    // Bilinear interpolation stays inside the cell range
    const mid = data.sampleHeight((data.xs[40] + data.xs[41]) / 2, (data.zs[40] + data.zs[41]) / 2);
    const lo = Math.min(data.heights[40 * data.n + 40], data.heights[41 * data.n + 41]);
    const hi = Math.max(data.heights[40 * data.n + 40], data.heights[41 * data.n + 41]);
    expect(mid).toBeGreaterThanOrEqual(lo - 1e-3);
    expect(mid).toBeLessThanOrEqual(hi + 1e-3);
  });
});

describe('tileable noise', () => {
  test('wraps seamlessly across the texture border', () => {
    const size = 64;
    const field = tileableFbm(size, 4, 4, 99);
    let seam = 0;
    let interior = 0;
    for (let i = 0; i < size; i++) {
      seam += Math.abs(field[i * size] - field[i * size + size - 1]);
      interior += Math.abs(field[i * size + 20] - field[i * size + 21]);
    }
    expect(seam / size).toBeLessThan((interior / size) * 2.5 + 0.01);
    for (let i = 0; i < field.length; i++) {
      expect(field[i]).toBeGreaterThanOrEqual(0);
      expect(field[i]).toBeLessThanOrEqual(1);
    }
  });
});
