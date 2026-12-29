/**
 * Tileable (periodic) value-noise helpers used to bake the repeating detail textures
 * for terrain shading, ocean wave normals and cloud erosion. Pure math, no three.js.
 */

export function tileableValueNoise(size: number, cells: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  const lattice = new Float32Array(cells * cells);
  let a = seed >>> 0;
  for (let i = 0; i < lattice.length; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    lattice[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const scale = cells / size;
  for (let y = 0; y < size; y++) {
    const fy = y * scale;
    const iy = Math.floor(fy);
    const ty = fy - iy;
    const vy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
    const y0 = iy % cells;
    const y1 = (iy + 1) % cells;
    for (let x = 0; x < size; x++) {
      const fx = x * scale;
      const ix = Math.floor(fx);
      const tx = fx - ix;
      const vx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
      const x0 = ix % cells;
      const x1 = (ix + 1) % cells;
      const a00 = lattice[y0 * cells + x0];
      const a10 = lattice[y0 * cells + x1];
      const a01 = lattice[y1 * cells + x0];
      const a11 = lattice[y1 * cells + x1];
      out[y * size + x] = a00 + (a10 - a00) * vx + (a01 - a00) * vy + (a00 - a10 - a01 + a11) * vx * vy;
    }
  }
  return out;
}

/** Periodic fBm in 0..1 with `octaves` octaves starting at `baseCells` lattice cells. */
export function tileableFbm(size: number, baseCells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 0.5;
  let norm = 0;
  let cells = baseCells;
  for (let o = 0; o < octaves; o++) {
    const layer = tileableValueNoise(size, cells, seed + o * 977);
    for (let i = 0; i < out.length; i++) out[i] += layer[i] * amp;
    norm += amp;
    amp *= 0.5;
    cells *= 2;
    if (cells > size / 2) break;
  }
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}

/** Central-difference gradient of a periodic height field, returned as [dx, dy] pairs. */
export function tileableGradient(field: Float32Array, size: number): Float32Array {
  const out = new Float32Array(size * size * 2);
  for (let y = 0; y < size; y++) {
    const ym = ((y - 1 + size) % size) * size;
    const yp = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      out[(y * size + x) * 2] = field[y * size + xp] - field[y * size + xm];
      out[(y * size + x) * 2 + 1] = field[yp + x] - field[ym + x];
    }
  }
  return out;
}
