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
  hCtx.fillStyle = '#384454';
  hCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 650; i++) {
    const y = (i * 17) % 512;
    const shade = 52 + ((i * 23) % 22);
    hCtx.fillStyle = `rgba(${shade}, ${shade + 9}, ${shade + 20}, 0.25)`;
    hCtx.fillRect(0, y, 512, 1);
  }
  // Subtle camo tone panels
  hCtx.fillStyle = 'rgba(26, 36, 48, 0.45)';
  hCtx.fillRect(0, 0, 128, 128);
  hCtx.fillRect(256, 128, 128, 128);
  hCtx.fillStyle = 'rgba(130, 150, 175, 0.24)';
  hCtx.fillRect(128, 64, 128, 64);
  hCtx.fillRect(384, 256, 128, 128);
  // Panel grid seams
  hCtx.strokeStyle = '#18202a';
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
  // Maintenance hatches & warning stencils
  hCtx.strokeStyle = 'rgba(245, 165, 36, 0.55)';
  hCtx.lineWidth = 2;
  hCtx.strokeRect(20, 146, 56, 28);
  hCtx.fillStyle = 'rgba(34, 211, 238, 0.65)';
  hCtx.fillRect(16, 128, 96, 5);
  hCtx.fillRect(384, 384, 96, 5);
  const hullAlbedo = finalize(new THREE.CanvasTexture(hullC), true, 2);

  const [bumpC, bCtx] = makeCanvas(512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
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
  // Fastener rivets along seams
  bCtx.fillStyle = '#b4b4b4';
  for (let x = 12; x < 512; x += 32) {
    for (let y = 12; y < 512; y += 32) {
      bCtx.fillRect(x, y, 3, 3);
    }
  }
  const hullBump = finalize(new THREE.CanvasTexture(bumpC), false, 2);

  // 2. Hostile obsidian-violet energy armor texture
  const [ehC, ehCtx] = makeCanvas(256, 256);
  ehCtx.fillStyle = '#1b1429';
  ehCtx.fillRect(0, 0, 256, 256);
  ehCtx.strokeStyle = '#d946ef';
  ehCtx.globalAlpha = 0.5;
  ehCtx.lineWidth = 3;
  ehCtx.beginPath();
  ehCtx.moveTo(0, 64);
  ehCtx.lineTo(256, 128);
  ehCtx.moveTo(0, 192);
  ehCtx.lineTo(256, 128);
  ehCtx.stroke();
  ehCtx.globalAlpha = 0.3;
  ehCtx.fillStyle = '#4c1d95';
  ehCtx.fillRect(32, 32, 64, 64);
  ehCtx.fillRect(140, 140, 84, 48);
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

/**
 * Redraws all 3 cockpit MFDs from live simulation telemetry (called ~6-8 Hz in cockpit mode).
 */
export function updateLiveMfds(tex: ProceduralTexturePack, hud: HudSnapshot | null): void {
  const drawFrame = (ctx: CanvasRenderingContext2D, title: string) => {
    ctx.fillStyle = '#06111e';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 248);
    ctx.fillStyle = '#22d3ee';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(title, 16, 28);
  };

  // LEFT MFD: Live Tactical Radar + RWR warning arcs
  const lc = tex.liveMfds.leftCtx;
  drawFrame(lc, 'TAC-RDR');
  lc.strokeStyle = 'rgba(34,211,238,0.32)';
  lc.lineWidth = 2;
  [36, 70, 102].forEach((r) => {
    lc.beginPath();
    lc.arc(128, 138, r, 0, Math.PI * 2);
    lc.stroke();
  });
  lc.beginPath();
  lc.moveTo(128, 36);
  lc.lineTo(128, 240);
  lc.moveTo(26, 138);
  lc.lineTo(230, 138);
  lc.stroke();
  lc.fillStyle = '#e0f7ff';
  lc.beginPath();
  lc.moveTo(128, 131);
  lc.lineTo(122, 144);
  lc.lineTo(134, 144);
  lc.closePath();
  lc.fill();
  if (hud) {
    for (const c of hud.radarContacts) {
      const px = 128 + c.dx * 96;
      const py = 138 + c.dz * 96;
      lc.fillStyle = c.missile ? '#facc15' : c.friendly ? '#22d3ee' : c.boss ? '#fb7185' : c.selected ? '#ffffff' : '#d946ef';
      const sz = c.boss ? 10 : c.selected ? 8 : 6;
      lc.fillRect(px - sz / 2, py - sz / 2, sz, sz);
    }
    for (const t of hud.rwrThreats) {
      const rad = ((t.angleDeg - 90) * Math.PI) / 180;
      lc.strokeStyle = t.kind === 'missile' ? '#fb7185' : '#f5a524';
      lc.lineWidth = 5;
      lc.beginPath();
      lc.arc(128, 138, 104, rad - 0.18, rad + 0.18);
      lc.stroke();
    }
    lc.fillStyle = '#94a3b8';
    lc.font = '13px monospace';
    lc.fillText(`${String(hud.headingDeg).padStart(3, '0')}°`, 188, 28);
  }
  tex.mfdLeft.needsUpdate = true;

  // CENTER MFD: Live Artificial Horizon (pitch/roll ladder) + G / AoA / Energy
  const cc = tex.liveMfds.centerCtx;
  drawFrame(cc, 'ATT / E-M');
  const pitchPx = hud ? hud.pitchDeg * 1.45 : 0;
  const rollRad = hud ? (-hud.rollDeg * Math.PI) / 180 : 0;
  cc.save();
  cc.beginPath();
  cc.rect(18, 40, 220, 165);
  cc.clip();
  cc.translate(128, 124);
  cc.rotate(rollRad);
  cc.translate(0, pitchPx);
  cc.fillStyle = 'rgba(14, 116, 178, 0.35)';
  cc.fillRect(-190, -180, 380, 180);
  cc.fillStyle = 'rgba(180, 110, 40, 0.32)';
  cc.fillRect(-190, 0, 380, 180);
  cc.strokeStyle = '#38e8ff';
  cc.lineWidth = 2.5;
  cc.beginPath();
  cc.moveTo(-160, 0);
  cc.lineTo(160, 0);
  cc.stroke();
  cc.strokeStyle = 'rgba(255,255,255,0.45)';
  cc.lineWidth = 1.5;
  [-30, -15, 15, 30].forEach((p) => {
    const y = -p * 1.45;
    cc.beginPath();
    cc.moveTo(-26, y);
    cc.lineTo(26, y);
    cc.stroke();
  });
  cc.restore();
  // Fixed boresight gull-wing
  cc.strokeStyle = '#f5a524';
  cc.lineWidth = 3;
  cc.beginPath();
  cc.moveTo(96, 124);
  cc.lineTo(118, 124);
  cc.lineTo(128, 132);
  cc.lineTo(138, 124);
  cc.lineTo(160, 124);
  cc.stroke();
  cc.fillStyle = '#e2f7ff';
  cc.font = 'bold 14px monospace';
  if (hud) {
    cc.fillText(`${hud.gLoad.toFixed(1)}G`, 20, 232);
    cc.fillText(`AOA ${hud.aoaDeg}°`, 92, 232);
    cc.fillText(`M${hud.mach.toFixed(2)}`, 188, 232);
  }
  tex.mfdCenter.needsUpdate = true;

  // RIGHT MFD: Live Systems & Ordnance Status
  const rc = tex.liveMfds.rightCtx;
  drawFrame(rc, 'ORD / SYS');
  const bars = hud
    ? [
        { label: 'SHD', pct: hud.shieldPct / 100, y: 74, col: '#22d3ee' },
        { label: 'HUL', pct: hud.hullPct / 100, y: 112, col: hud.hullPct < 30 ? '#fb7185' : '#f5a524' },
        { label: 'ION', pct: hud.ionChargePct / 100, y: 150, col: '#38bdf8' },
        { label: 'TMP', pct: hud.cannonHeatPct / 100, y: 188, col: hud.cannonOverheated ? '#fb7185' : '#fbbf24' },
        { label: 'FUL', pct: hud.fuelPct / 100, y: 226, col: '#34d399' },
      ]
    : [
        { label: 'SHD', pct: 1, y: 74, col: '#22d3ee' },
        { label: 'HUL', pct: 1, y: 112, col: '#f5a524' },
        { label: 'ION', pct: 1, y: 150, col: '#38bdf8' },
        { label: 'TMP', pct: 0.1, y: 188, col: '#fbbf24' },
        { label: 'FUL', pct: 1, y: 226, col: '#34d399' },
      ];
  bars.forEach((b) => {
    rc.fillStyle = '#94a3b8';
    rc.font = 'bold 14px monospace';
    rc.fillText(b.label, 18, b.y);
    rc.fillStyle = 'rgba(255,255,255,0.12)';
    rc.fillRect(62, b.y - 12, 174, 14);
    rc.fillStyle = b.col;
    rc.fillRect(62, b.y - 12, 174 * Math.max(0, Math.min(1, b.pct)), 14);
  });
  tex.mfdRight.needsUpdate = true;
}
