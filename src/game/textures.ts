import * as THREE from 'three';
import { createSeededRng } from './rng';
import type { HudSnapshot } from './types';

export interface LiveMfdCanvases {
  leftCtx: CanvasRenderingContext2D;
  centerCtx: CanvasRenderingContext2D;
  rightCtx: CanvasRenderingContext2D;
}

export interface ProceduralTexturePack {
  hullAlbedo: THREE.CanvasTexture;
  hullBump: THREE.CanvasTexture;
  hullNormal: THREE.DataTexture;
  platingAlbedo: THREE.CanvasTexture;
  platingNormal: THREE.DataTexture;
  platingOrm: THREE.CanvasTexture;
  hostileHull: THREE.CanvasTexture;
  cloudPuff: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  mfdLeft: THREE.CanvasTexture;
  mfdRight: THREE.CanvasTexture;
  mfdCenter: THREE.CanvasTexture;
  platformDeck: THREE.CanvasTexture;
  liveMfds: LiveMfdCanvases;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }
  return [canvas, ctx];
}


/** Tangent-space normal map (OpenGL convention) from the red channel of a height canvas. */
function normalMapFromHeight(ctx: CanvasRenderingContext2D, size: number, strength: number): THREE.DataTexture {
  const src = ctx.getImageData(0, 0, size, size).data;
  const out = new Uint8Array(size * size * 4);
  const h = (x: number, y: number): number => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      // Canvas rows run downward while texture v runs upward, hence +dy for the green channel
      const nx = -dx;
      const ny = dy;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      out[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const textures: THREE.Texture[] = [];

  const finalize = (tex: THREE.CanvasTexture, isColor: boolean, repeat = 1): THREE.CanvasTexture => {
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // 1. Brushed aerospace titanium / graphite hull panel seams (albedo + bump)
  const [hullC, hCtx] = makeCanvas(512, 512);
  hCtx.fillStyle = '#3b4859';
  hCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) {
    const y = (i * 17) % 512;
    const shade = 54 + ((i * 23) % 24);
    hCtx.fillStyle = `rgba(${shade}, ${shade + 10}, ${shade + 22}, 0.24)`;
    hCtx.fillRect(0, y, 512, 1);
  }
  // Low-visibility tactical stealth tone panels (subtle graphite-titanium shifts)
  hCtx.fillStyle = 'rgba(32, 44, 58, 0.22)';
  hCtx.fillRect(0, 0, 128, 128);
  hCtx.fillRect(256, 128, 128, 128);
  hCtx.fillRect(128, 320, 128, 64);
  hCtx.fillStyle = 'rgba(138, 160, 188, 0.14)';
  hCtx.fillRect(128, 64, 128, 64);
  hCtx.fillRect(384, 256, 128, 128);
  hCtx.fillRect(0, 256, 128, 64);
  // Subtle panel edge weathering highlights
  hCtx.strokeStyle = 'rgba(200, 218, 240, 0.1)';
  hCtx.lineWidth = 1.5;
  for (let x = 2; x < 512; x += 128) {
    hCtx.beginPath();
    hCtx.moveTo(x, 0);
    hCtx.lineTo(x, 512);
    hCtx.stroke();
  }
  // Crisp low-contrast panel seams + swept stealth sawtooth splice
  hCtx.strokeStyle = 'rgba(20, 28, 38, 0.42)';
  hCtx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 128) {
    hCtx.beginPath();
    hCtx.moveTo(0, 0);
    hCtx.moveTo(x, 0);
    hCtx.lineTo(x, 512);
    hCtx.stroke();
  }
  for (let y = 0; y <= 512; y += 64) {
    hCtx.beginPath();
    hCtx.moveTo(0, y);
    hCtx.lineTo(512, y);
    hCtx.stroke();
  }
  hCtx.lineWidth = 2;
  hCtx.beginPath();
  hCtx.moveTo(0, 192);
  hCtx.lineTo(128, 256);
  hCtx.lineTo(256, 192);
  hCtx.lineTo(384, 256);
  hCtx.lineTo(512, 192);
  hCtx.stroke();
  // Rivet dots along primary seams
  hCtx.fillStyle = 'rgba(20, 28, 38, 0.55)';
  for (let x = 8; x < 512; x += 16) {
    for (let y = 6; y < 512; y += 64) {
      hCtx.fillRect(x, y, 2, 2);
      hCtx.fillRect(x, Math.min(510, y + 52), 2, 2);
    }
  }
  // Maintenance hatches, rescue/intake chevrons & aerospace stencils
  hCtx.strokeStyle = 'rgba(245, 165, 36, 0.72)';
  hCtx.lineWidth = 2;
  hCtx.strokeRect(20, 142, 62, 32);
  hCtx.strokeRect(276, 398, 72, 28);
  hCtx.fillStyle = 'rgba(245, 165, 36, 0.65)';
  hCtx.beginPath();
  hCtx.moveTo(148, 96);
  hCtx.lineTo(166, 86);
  hCtx.lineTo(166, 106);
  hCtx.closePath();
  hCtx.fill();
  hCtx.fillStyle = 'rgba(34, 211, 238, 0.75)';
  hCtx.fillRect(16, 126, 96, 5);
  hCtx.fillRect(384, 382, 96, 5);
  hCtx.fillStyle = 'rgba(220, 234, 248, 0.55)';
  hCtx.font = 'bold 11px monospace';
  hCtx.fillText('VX-9', 28, 162);
  hCtx.fillText('NO STEP', 284, 416);
  hCtx.fillText('ION-BUS', 392, 376);
  const hullAlbedo = finalize(new THREE.CanvasTexture(hullC), true, 2);

  const [bumpC, bCtx] = makeCanvas(512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  // Subtle raised panel relief variation
  bCtx.fillStyle = '#8e8e8e';
  bCtx.fillRect(128, 64, 128, 64);
  bCtx.fillRect(384, 256, 128, 128);
  bCtx.fillStyle = '#737373';
  bCtx.fillRect(0, 0, 128, 128);
  bCtx.fillRect(256, 128, 128, 128);
  bCtx.strokeStyle = '#1d1d1d';
  bCtx.lineWidth = 4;
  for (let x = 0; x <= 512; x += 128) {
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, 512);
    bCtx.stroke();
  }
  for (let y = 0; y <= 512; y += 64) {
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(512, y);
    bCtx.stroke();
  }
  bCtx.lineWidth = 2.5;
  bCtx.beginPath();
  bCtx.moveTo(0, 192);
  bCtx.lineTo(128, 256);
  bCtx.lineTo(256, 192);
  bCtx.lineTo(384, 256);
  bCtx.lineTo(512, 192);
  bCtx.stroke();
  // Fastener rivets along seams
  bCtx.fillStyle = '#c4c4c4';
  for (let x = 10; x < 512; x += 24) {
    for (let y = 8; y < 512; y += 32) {
      bCtx.fillRect(x, y, 2.5, 2.5);
    }
  }
  const hullBump = finalize(new THREE.CanvasTexture(bumpC), false, 2);
  const hullNormal = normalMapFromHeight(bCtx, 512, 2.6);
  textures.push(hullNormal);

  // 2. Hostile obsidian-violet energy armor texture with faceted plate seams
  const [ehC, ehCtx] = makeCanvas(256, 256);
  ehCtx.fillStyle = '#181126';
  ehCtx.fillRect(0, 0, 256, 256);
  ehCtx.fillStyle = '#261a3b';
  ehCtx.fillRect(16, 16, 96, 80);
  ehCtx.fillRect(140, 132, 96, 92);
  ehCtx.fillStyle = '#362054';
  ehCtx.fillRect(136, 20, 88, 64);
  ehCtx.strokeStyle = '#0d0816';
  ehCtx.lineWidth = 4;
  ehCtx.strokeRect(4, 4, 248, 248);
  ehCtx.beginPath();
  ehCtx.moveTo(0, 128);
  ehCtx.lineTo(256, 128);
  ehCtx.moveTo(128, 0);
  ehCtx.lineTo(128, 256);
  ehCtx.stroke();
  ehCtx.strokeStyle = '#d946ef';
  ehCtx.globalAlpha = 0.62;
  ehCtx.lineWidth = 2.5;
  ehCtx.beginPath();
  ehCtx.moveTo(0, 56);
  ehCtx.lineTo(128, 128);
  ehCtx.lineTo(256, 56);
  ehCtx.moveTo(0, 200);
  ehCtx.lineTo(128, 128);
  ehCtx.lineTo(256, 200);
  ehCtx.stroke();
  ehCtx.globalAlpha = 1;
  const hostileHull = finalize(new THREE.CanvasTexture(ehC), true, 1);

  // 3. Soft radial cumulonimbus puff
  const [clC, clCtx] = makeCanvas(256, 256);
  const clGrad = clCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
  clGrad.addColorStop(0, 'rgba(248, 250, 255, 0.96)');
  clGrad.addColorStop(0.45, 'rgba(218, 228, 244, 0.72)');
  clGrad.addColorStop(0.75, 'rgba(130, 150, 185, 0.28)');
  clGrad.addColorStop(1, 'rgba(70, 95, 130, 0)');
  clCtx.fillStyle = clGrad;
  clCtx.fillRect(0, 0, 256, 256);
  const cloudPuff = new THREE.CanvasTexture(clC);
  cloudPuff.colorSpace = THREE.SRGBColorSpace;
  cloudPuff.needsUpdate = true;
  textures.push(cloudPuff);

  // 4. Glow sprite for flares, engine exhaust, energy bolts
  const [glC, glCtx] = makeCanvas(128, 128);
  const glGrad = glCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  glGrad.addColorStop(0, 'rgba(255,255,255,1)');
  glGrad.addColorStop(0.3, 'rgba(255,245,210,0.85)');
  glGrad.addColorStop(0.65, 'rgba(255,180,80,0.28)');
  glGrad.addColorStop(1, 'rgba(255,140,40,0)');
  glCtx.fillStyle = glGrad;
  glCtx.fillRect(0, 0, 128, 128);
  const glowSprite = new THREE.CanvasTexture(glC);
  glowSprite.colorSpace = THREE.SRGBColorSpace;
  glowSprite.needsUpdate = true;
  textures.push(glowSprite);

  // 5. Dynamic Live Cockpit MFD Canvases (updated during flight via updateLiveMfds)
  const [lC, leftCtx] = makeCanvas(256, 256);
  const [cC, centerCtx] = makeCanvas(256, 256);
  const [rC, rightCtx] = makeCanvas(256, 256);
  const mfdLeft = new THREE.CanvasTexture(lC);
  mfdLeft.colorSpace = THREE.SRGBColorSpace;
  textures.push(mfdLeft);
  const mfdCenter = new THREE.CanvasTexture(cC);
  mfdCenter.colorSpace = THREE.SRGBColorSpace;
  textures.push(mfdCenter);
  const mfdRight = new THREE.CanvasTexture(rC);
  mfdRight.colorSpace = THREE.SRGBColorSpace;
  textures.push(mfdRight);

  const liveMfds: LiveMfdCanvases = { leftCtx, centerCtx, rightCtx };

  // 6. Platform industrial deck markings
  const [pdC, pdCtx] = makeCanvas(512, 512);
  pdCtx.fillStyle = '#273240';
  pdCtx.fillRect(0, 0, 512, 512);
  pdCtx.strokeStyle = '#3b4b5e';
  pdCtx.lineWidth = 4;
  for (let i = 0; i <= 512; i += 64) {
    pdCtx.beginPath();
    pdCtx.moveTo(i, 0);
    pdCtx.lineTo(i, 512);
    pdCtx.moveTo(0, i);
    pdCtx.lineTo(512, i);
    pdCtx.stroke();
  }
  pdCtx.strokeStyle = '#f5a524';
  pdCtx.lineWidth = 10;
  pdCtx.beginPath();
  pdCtx.arc(256, 256, 150, 0, Math.PI * 2);
  pdCtx.stroke();
  pdCtx.strokeStyle = '#22d3ee';
  pdCtx.lineWidth = 6;
  pdCtx.beginPath();
  pdCtx.arc(256, 256, 95, 0, Math.PI * 2);
  pdCtx.stroke();
  const platformDeck = finalize(new THREE.CanvasTexture(pdC), true, 1);


  // 7. Industrial plating (albedo + normal + ORM) for towers, platforms and hostile hulls
  const PL = 512;
  const [, plHCtx] = makeCanvas(PL, PL);
  const [plA, plACtx] = makeCanvas(PL, PL);
  const [plO, plOCtx] = makeCanvas(PL, PL);
  plHCtx.fillStyle = '#808080';
  plHCtx.fillRect(0, 0, PL, PL);
  plACtx.fillStyle = '#8d97a6';
  plACtx.fillRect(0, 0, PL, PL);
  plOCtx.fillStyle = 'rgb(0,150,140)';
  plOCtx.fillRect(0, 0, PL, PL);
  const prng = createSeededRng(0x51a7e);
  const plateEdges: number[][] = [];
  for (let row = 0; row < 8; row++) {
    const edges: number[] = [0];
    let x = 0;
    while (x < PL) {
      const w = 64 + Math.floor(prng() * 3) * 32;
      const ww = Math.min(w, PL - x);
      const hs = Math.floor((prng() - 0.5) * 24);
      plHCtx.fillStyle = `rgb(${128 + hs},${128 + hs},${128 + hs})`;
      plHCtx.fillRect(x, row * 64, ww, 64);
      const tint = Math.floor((prng() - 0.5) * 30);
      plACtx.fillStyle = `rgb(${141 + tint},${151 + tint},${166 + tint})`;
      plACtx.fillRect(x, row * 64, ww, 64);
      plOCtx.fillStyle = `rgb(0,${150 + Math.floor((prng() - 0.5) * 60)},${140 + Math.floor((prng() - 0.5) * 50)})`;
      plOCtx.fillRect(x, row * 64, ww, 64);
      x += ww;
      if (x < PL) edges.push(x);
    }
    plateEdges.push(edges);
  }
  // Recessed seams between plates
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    plHCtx.fillStyle = '#2c2c2c';
    plHCtx.fillRect(0, y, PL, 3);
    plACtx.fillStyle = 'rgba(10,14,20,0.8)';
    plACtx.fillRect(0, y, PL, 2);
    plOCtx.fillStyle = 'rgb(0,235,110)';
    plOCtx.fillRect(0, y, PL, 2);
    for (const ex of plateEdges[row]) {
      plHCtx.fillStyle = '#2c2c2c';
      plHCtx.fillRect(ex, y, 3, 64);
      plACtx.fillStyle = 'rgba(10,14,20,0.8)';
      plACtx.fillRect(ex, y, 2, 64);
    }
  }
  // Rivet rows, weathering streaks, vents and hazard markings
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    for (let x = 8; x < PL; x += 16) {
      plHCtx.fillStyle = '#d0d0d0';
      plHCtx.fillRect(x, y + 7, 3, 3);
      plHCtx.fillRect(x, y + 54, 3, 3);
      plACtx.fillStyle = 'rgba(205,214,228,0.32)';
      plACtx.fillRect(x, y + 7, 2, 2);
      plACtx.fillRect(x, y + 54, 2, 2);
    }
    for (let s = 0; s < 5; s++) {
      const sx = Math.floor(prng() * PL);
      const len = 18 + Math.floor(prng() * 40);
      const grad = plACtx.createLinearGradient(0, y + 3, 0, y + 3 + len);
      grad.addColorStop(0, 'rgba(24,18,12,0.34)');
      grad.addColorStop(1, 'rgba(24,18,12,0)');
      plACtx.fillStyle = grad;
      plACtx.fillRect(sx, y + 3, 3 + Math.floor(prng() * 5), len);
      plOCtx.fillStyle = 'rgba(0,235,120,0.5)';
      plOCtx.fillRect(sx, y + 3, 5, len);
    }
  }
  for (let v = 0; v < 6; v++) {
    const vx = 16 + Math.floor(prng() * (PL - 96));
    const vy = Math.floor(prng() * 8) * 64 + 16;
    plHCtx.fillStyle = '#1c1c1c';
    plHCtx.fillRect(vx, vy, 48, 30);
    plACtx.fillStyle = '#0c1016';
    plACtx.fillRect(vx, vy, 48, 30);
    plOCtx.fillStyle = 'rgb(0,240,90)';
    plOCtx.fillRect(vx, vy, 48, 30);
    for (let k = 0; k < 5; k++) {
      plHCtx.fillStyle = '#a8a8a8';
      plHCtx.fillRect(vx + 3, vy + 4 + k * 5, 42, 2);
      plACtx.fillStyle = '#39424e';
      plACtx.fillRect(vx + 3, vy + 4 + k * 5, 42, 2);
    }
  }
  // Hazard stripe band and stencils
  plACtx.save();
  plACtx.beginPath();
  plACtx.rect(0, 3 * 64 + 22, PL, 18);
  plACtx.clip();
  for (let x = -32; x < PL + 32; x += 28) {
    plACtx.fillStyle = '#d9a520';
    plACtx.beginPath();
    plACtx.moveTo(x, 3 * 64 + 40);
    plACtx.lineTo(x + 14, 3 * 64 + 40);
    plACtx.lineTo(x + 32, 3 * 64 + 22);
    plACtx.lineTo(x + 18, 3 * 64 + 22);
    plACtx.closePath();
    plACtx.fill();
  }
  plACtx.restore();
  plOCtx.fillStyle = 'rgb(0,200,60)';
  plOCtx.fillRect(0, 3 * 64 + 22, PL, 18);
  plACtx.fillStyle = 'rgba(226,234,244,0.6)';
  plACtx.font = 'bold 13px monospace';
  plACtx.fillText('SECTOR 07 // LOAD CLASS IV', 14, 64 + 34);
  plACtx.fillText('CAUTION', 300, 5 * 64 + 34);
  plACtx.fillText('VX-LIFT 12', 150, 7 * 64 + 34);
  const platingAlbedo = finalize(new THREE.CanvasTexture(plA), true, 1);
  const platingOrm = finalize(new THREE.CanvasTexture(plO), false, 1);
  const platingNormal = normalMapFromHeight(plHCtx, PL, 3.2);
  textures.push(platingNormal);

  const pack: ProceduralTexturePack = {
    hullAlbedo,
    hullBump,
    hullNormal,
    platingAlbedo,
    platingNormal,
    platingOrm,
    hostileHull,
    cloudPuff,
    glowSprite,
    mfdLeft,
    mfdRight,
    mfdCenter,
    platformDeck,
    liveMfds,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };

  // Seed initial MFD artwork
  updateLiveMfds(pack, null);
  return pack;
}

/**
 * Redraws all 3 cockpit MFDs from live simulation telemetry (called ~6-8 Hz in cockpit mode).
 */
export function updateLiveMfds(tex: ProceduralTexturePack, hud: HudSnapshot | null): void {
  const drawFrame = (ctx: CanvasRenderingContext2D, title: string) => {
    ctx.fillStyle = '#040c17';
    ctx.fillRect(0, 0, 256, 256);
    // Subtle phosphor grid tint
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 32; i < 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 36);
      ctx.lineTo(i, 248);
      ctx.moveTo(8, i);
      ctx.lineTo(248, i);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(14, 116, 144, 0.22)';
    ctx.fillRect(6, 6, 244, 30);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.52)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 248);
    ctx.fillStyle = '#38e8ff';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(title, 14, 27);
  };

  // LEFT MFD: Live Tactical Radar + rotating sweep line + RWR warning arcs
  const lc = tex.liveMfds.leftCtx;
  drawFrame(lc, 'TAC-RDR');
  lc.strokeStyle = 'rgba(34,211,238,0.34)';
  lc.lineWidth = 2;
  [36, 68, 100].forEach((r) => {
    lc.beginPath();
    lc.arc(128, 140, r, 0, Math.PI * 2);
    lc.stroke();
  });
  // Compass ticks around outer ring
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const inner = i % 3 === 0 ? 90 : 95;
    lc.beginPath();
    lc.moveTo(128 + Math.cos(a) * inner, 140 + Math.sin(a) * inner);
    lc.lineTo(128 + Math.cos(a) * 102, 140 + Math.sin(a) * 102);
    lc.stroke();
  }
  lc.beginPath();
  lc.moveTo(128, 40);
  lc.lineTo(128, 240);
  lc.moveTo(28, 140);
  lc.lineTo(228, 140);
  lc.stroke();
  // Animated subtle radar sweep line
  const sweepAng = (Date.now() * 0.0022) % (Math.PI * 2);
  lc.strokeStyle = 'rgba(56, 232, 255, 0.55)';
  lc.lineWidth = 2;
  lc.beginPath();
  lc.moveTo(128, 140);
  lc.lineTo(128 + Math.cos(sweepAng) * 100, 140 + Math.sin(sweepAng) * 100);
  lc.stroke();
  // Ownship chevron
  lc.fillStyle = '#e0f7ff';
  lc.beginPath();
  lc.moveTo(128, 132);
  lc.lineTo(121, 146);
  lc.lineTo(135, 146);
  lc.closePath();
  lc.fill();
  if (hud) {
    for (const c of hud.radarContacts) {
      const px = 128 + c.dx * 94;
      const py = 140 + c.dz * 94;
      lc.fillStyle = c.missile ? '#facc15' : c.friendly ? '#22d3ee' : c.boss ? '#fb7185' : c.selected ? '#ffffff' : '#e879f9';
      const sz = c.boss ? 11 : c.selected ? 9 : 7;
      lc.fillRect(px - sz / 2, py - sz / 2, sz, sz);
      if (c.selected) {
        lc.strokeStyle = '#38e8ff';
        lc.lineWidth = 2;
        lc.strokeRect(px - 8, py - 8, 16, 16);
      }
    }
    for (const t of hud.rwrThreats) {
      const rad = ((t.angleDeg - 90) * Math.PI) / 180;
      lc.strokeStyle = t.kind === 'missile' ? '#fb7185' : '#f5a524';
      lc.lineWidth = 6;
      lc.beginPath();
      lc.arc(128, 140, 105, rad - 0.2, rad + 0.2);
      lc.stroke();
    }
    lc.fillStyle = '#e2f7ff';
    lc.font = 'bold 15px monospace';
    lc.fillText(`HDG ${String(hud.headingDeg).padStart(3, '0')}°`, 164, 27);
  }
  tex.mfdLeft.needsUpdate = true;

  // CENTER MFD: Live Artificial Horizon (pitch/roll ladder + labels) + G / AoA / Energy
  const cc = tex.liveMfds.centerCtx;
  drawFrame(cc, 'ATT / E-M');
  const pitchPx = hud ? hud.pitchDeg * 1.45 : 0;
  const rollRad = hud ? (-hud.rollDeg * Math.PI) / 180 : 0;
  cc.save();
  cc.beginPath();
  cc.rect(18, 44, 220, 158);
  cc.clip();
  cc.translate(128, 123);
  cc.rotate(rollRad);
  cc.translate(0, pitchPx);
  cc.fillStyle = 'rgba(14, 116, 178, 0.42)';
  cc.fillRect(-200, -190, 400, 190);
  cc.fillStyle = 'rgba(180, 104, 34, 0.38)';
  cc.fillRect(-200, 0, 400, 190);
  cc.strokeStyle = '#38e8ff';
  cc.lineWidth = 3;
  cc.beginPath();
  cc.moveTo(-170, 0);
  cc.lineTo(170, 0);
  cc.stroke();
  cc.strokeStyle = 'rgba(255,255,255,0.6)';
  cc.fillStyle = 'rgba(226,247,255,0.85)';
  cc.font = '11px monospace';
  cc.lineWidth = 2;
  [-30, -15, 15, 30].forEach((p) => {
    const y = -p * 1.45;
    cc.beginPath();
    cc.moveTo(-28, y);
    cc.lineTo(-10, y);
    cc.moveTo(10, y);
    cc.lineTo(28, y);
    cc.stroke();
    cc.fillText(`${Math.abs(p)}`, 32, y + 4);
  });
  cc.restore();
  cc.strokeStyle = 'rgba(34,211,238,0.45)';
  cc.lineWidth = 2;
  cc.strokeRect(18, 44, 220, 158);
  // Fixed boresight gull-wing
  cc.strokeStyle = '#f5a524';
  cc.lineWidth = 3.5;
  cc.beginPath();
  cc.moveTo(92, 123);
  cc.lineTo(116, 123);
  cc.lineTo(128, 132);
  cc.lineTo(140, 123);
  cc.lineTo(164, 123);
  cc.stroke();
  // Bottom telemetry readout bar
  cc.fillStyle = '#071829';
  cc.fillRect(16, 210, 224, 34);
  cc.fillStyle = '#e2f7ff';
  cc.font = 'bold 16px monospace';
  if (hud) {
    cc.fillText(`${hud.gLoad.toFixed(1)}G`, 22, 233);
    cc.fillStyle = hud.aoaDeg > 16 ? '#fb7185' : '#38e8ff';
    cc.fillText(`A${hud.aoaDeg}°`, 96, 233);
    cc.fillStyle = '#fbbf24';
    cc.fillText(`M${hud.mach.toFixed(2)}`, 172, 233);
  }
  tex.mfdCenter.needsUpdate = true;

  // RIGHT MFD: Live Systems & Ordnance Status with crisp numeric percentages
  const rc = tex.liveMfds.rightCtx;
  drawFrame(rc, 'ORD / SYS');
  const bars = hud
    ? [
        { label: 'SHD', pct: hud.shieldPct / 100, y: 76, col: '#22d3ee' },
        { label: 'HUL', pct: hud.hullPct / 100, y: 114, col: hud.hullPct < 30 ? '#fb7185' : '#f5a524' },
        { label: 'ION', pct: hud.ionChargePct / 100, y: 152, col: '#38bdf8' },
        { label: 'TMP', pct: hud.cannonHeatPct / 100, y: 190, col: hud.cannonOverheated ? '#fb7185' : '#fbbf24' },
        { label: 'FUL', pct: hud.fuelPct / 100, y: 228, col: '#34d399' },
      ]
    : [
        { label: 'SHD', pct: 1, y: 76, col: '#22d3ee' },
        { label: 'HUL', pct: 1, y: 114, col: '#f5a524' },
        { label: 'ION', pct: 1, y: 152, col: '#38bdf8' },
        { label: 'TMP', pct: 0.1, y: 190, col: '#fbbf24' },
        { label: 'FUL', pct: 1, y: 228, col: '#34d399' },
      ];
  bars.forEach((b) => {
    const clamped = Math.max(0, Math.min(1, b.pct));
    rc.fillStyle = '#cbd5e1';
    rc.font = 'bold 15px monospace';
    rc.fillText(b.label, 14, b.y);
    rc.fillStyle = 'rgba(255,255,255,0.12)';
    rc.fillRect(58, b.y - 14, 134, 17);
    rc.fillStyle = b.col;
    rc.fillRect(58, b.y - 14, 134 * clamped, 17);
    rc.fillStyle = '#f1f5f9';
    rc.font = 'bold 14px monospace';
    rc.fillText(`${Math.round(clamped * 100)}%`, 199, b.y);
  });
  tex.mfdRight.needsUpdate = true;
}
