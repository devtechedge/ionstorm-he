import * as THREE from 'three';
import type { HudSnapshot } from './types';

export interface LiveMfdCanvases {
  leftCtx: CanvasRenderingContext2D;
  centerCtx: CanvasRenderingContext2D;
  rightCtx: CanvasRenderingContext2D;
}

export interface ProceduralTexturePack {
  hullAlbedo: THREE.CanvasTexture;
  hullBump: THREE.CanvasTexture;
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

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const textures: THREE.CanvasTexture[] = [];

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
  // Low-visibility tactical stealth tone panels
  hCtx.fillStyle = 'rgba(24, 34, 46, 0.52)';
  hCtx.fillRect(0, 0, 128, 128);
  hCtx.fillRect(256, 128, 128, 128);
  hCtx.fillRect(128, 320, 128, 64);
  hCtx.fillStyle = 'rgba(138, 160, 188, 0.28)';
  hCtx.fillRect(128, 64, 128, 64);
  hCtx.fillRect(384, 256, 128, 128);
  hCtx.fillRect(0, 256, 128, 64);
  // Subtle panel edge weathering highlights
  hCtx.strokeStyle = 'rgba(200, 218, 240, 0.14)';
  hCtx.lineWidth = 2;
  for (let x = 2; x < 512; x += 128) {
    hCtx.beginPath();
    hCtx.moveTo(x, 0);
    hCtx.lineTo(x, 512);
    hCtx.stroke();
  }
  // Crisp dark panel seams + swept stealth sawtooth splice
  hCtx.strokeStyle = '#141c26';
  hCtx.lineWidth = 3;
  for (let x = 0; x <= 512; x += 128) {
    hCtx.beginPath();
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

  const pack: ProceduralTexturePack = {
    hullAlbedo,
    hullBump,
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
