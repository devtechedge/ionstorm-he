import * as THREE from 'three';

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

  // 1. Brushed titanium / graphite hull panel seams (albedo + bump)
  const [hullC, hCtx] = makeCanvas(512, 512);
  hCtx.fillStyle = '#333d4b';
  hCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 600; i++) {
    const y = (i * 17) % 512;
    const shade = 48 + ((i * 23) % 18);
    hCtx.fillStyle = `rgba(${shade}, ${shade + 8}, ${shade + 18}, 0.25)`;
    hCtx.fillRect(0, y, 512, 1);
  }
  // Panel grid
  hCtx.strokeStyle = '#1b222c';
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
  // Rivets & subtle panel contrast
  hCtx.fillStyle = 'rgba(130, 148, 170, 0.2)';
  hCtx.fillRect(128, 64, 128, 64);
  hCtx.fillRect(256, 256, 128, 64);
  hCtx.fillStyle = 'rgba(34, 211, 238, 0.55)';
  hCtx.fillRect(16, 128, 96, 6);
  hCtx.fillRect(384, 384, 96, 6);
  const hullAlbedo = finalize(new THREE.CanvasTexture(hullC), true, 2);

  const [bumpC, bCtx] = makeCanvas(512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  bCtx.strokeStyle = '#202020';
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
  bCtx.fillStyle = '#a6a6a6';
  for (let x = 16; x < 512; x += 64) {
    for (let y = 16; y < 512; y += 64) {
      bCtx.fillRect(x, y, 4, 4);
    }
  }
  const hullBump = finalize(new THREE.CanvasTexture(bumpC), false, 2);

  // 2. Hostile obsidian-violet energy armor texture
  const [ehC, ehCtx] = makeCanvas(256, 256);
  ehCtx.fillStyle = '#1b1429';
  ehCtx.fillRect(0, 0, 256, 256);
  ehCtx.strokeStyle = '#d946ef';
  ehCtx.globalAlpha = 0.45;
  ehCtx.lineWidth = 3;
  ehCtx.beginPath();
  ehCtx.moveTo(0, 64);
  ehCtx.lineTo(256, 128);
  ehCtx.moveTo(0, 192);
  ehCtx.lineTo(256, 128);
  ehCtx.stroke();
  ehCtx.globalAlpha = 0.28;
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

  // 5. Cockpit MFD Displays (left radar, center horizon, right systems)
  const makeMfd = (draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#071320';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 244, 244);
    draw(ctx);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    textures.push(t);
    return t;
  };

  const mfdLeft = makeMfd((ctx) => {
    ctx.strokeStyle = 'rgba(34,211,238,0.45)';
    ctx.lineWidth = 2;
    [40, 74, 106].forEach((r) => {
      ctx.beginPath();
      ctx.arc(128, 134, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(128, 28);
    ctx.lineTo(128, 240);
    ctx.moveTo(22, 134);
    ctx.lineTo(234, 134);
    ctx.stroke();
    ctx.fillStyle = '#22d3ee';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('TAC-RDR', 18, 30);
    ctx.fillStyle = '#d946ef';
    ctx.fillRect(96, 86, 8, 8);
    ctx.fillRect(156, 102, 8, 8);
  });

  const mfdCenter = makeMfd((ctx) => {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
    ctx.fillRect(18, 42, 220, 86);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.fillRect(18, 128, 220, 96);
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(24, 128);
    ctx.lineTo(232, 128);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('ATT / ENG', 18, 30);
    ctx.fillStyle = '#f5a524';
    ctx.fillRect(34, 230, 188, 10);
  });

  const mfdRight = makeMfd((ctx) => {
    ctx.fillStyle = '#22d3ee';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('ORD / SYS', 18, 30);
    const bars = [
      { label: 'ION', pct: 0.9, y: 74, col: '#22d3ee' },
      { label: 'SHD', pct: 0.8, y: 120, col: '#38bdf8' },
      { label: 'ARM', pct: 1.0, y: 166, col: '#f5a524' },
      { label: 'TMP', pct: 0.35, y: 210, col: '#fb7185' },
    ];
    bars.forEach((b) => {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px monospace';
      ctx.fillText(b.label, 20, b.y);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(68, b.y - 12, 162, 14);
      ctx.fillStyle = b.col;
      ctx.fillRect(68, b.y - 12, 162 * b.pct, 14);
    });
  });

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

  return {
    hullAlbedo,
    hullBump,
    hostileHull,
    cloudPuff,
    glowSprite,
    mfdLeft,
    mfdRight,
    mfdCenter,
    platformDeck,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
